#!/usr/bin/env python3
"""Auditoria de conteúdo dos PDFs entregues (somente leitura).

Baixa do R2 o PDF de cada produto ativo do catálogo, extrai o texto e procura
citações de normas revogadas ou alteradas e afirmações que envelhecem. Cada
ocorrência precisa de leitura humana: citar uma lei revogada como histórico é
correto; apresentá-la como vigente não é.

O relatório com os trechos vai para o rascunho privado do release (nunca para o
log, que é público). O log mostra só contagens.
"""
import concurrent.futures as cf
import json
import os
import re
import tempfile
from pathlib import Path

import boto3
import fitz  # pymupdf

PADROES = [
    ("LDB-35A", r"\b35-A\b"),
    ("PNE-13005", r"13\.005"),
    ("L8666", r"8\.666"),
    ("L10520", r"10\.520"),
    ("RDC-12462", r"12\.462"),
    ("D7611", r"7\.611"),
    ("D6571", r"6\.571"),
    ("D10502", r"10\.502"),
    ("FUNDEB-11494", r"11\.494"),
    ("COTAS-12990", r"12\.990"),
    ("BNCF-2-2019", r"CNE/CP\s*(?:n[ºo°.]*\s*)?0?2(?:/|,\s*de\s*20\s*de\s*dezembro\s*de\s*)2019"),
    ("PNA-9765", r"9\.765"),
    ("ABUSO-4898", r"4\.898"),
    ("IMPROB-CULPA", r"improbidade[^.;]{0,120}culpos|culpos[^.;]{0,120}improbidade"),
    ("IMPROB-PRESCR", r"cinco anos após o término"),
    ("ESPANHOL-11161", r"11\.161"),
    ("LIC-MODALIDADES", r"tomada de preços|modalidade (?:de )?convite"),
    ("EM-1800H", r"1\.800 horas"),
    ("EM-13415", r"13\.415"),
    ("DCNEM-3-2018", r"CNE/CEB\s*(?:n[ºo°.]*\s*)?0?3(?:/|,\s*de\s*21\s*de\s*novembro\s*de\s*)2018"),
    ("COFEN-358", r"358/2009|358,\s*de\s*2009|COFEN\s*n?[ºo°.]*\s*358\b"),
    ("CT-MANDATO", r"Conselho Tutelar[^.]{0,200}\b(?:três|3) anos|\b(?:três|3) anos[^.]{0,100}Conselho Tutelar"),
    ("CT-RECONDUCAO", r"permitida uma recondução"),
    ("CTB-20PONTOS", r"20 \(vinte\) pontos|\b20 pontos"),
    ("IDOSO-NOME", r"Estatuto do Idoso"),
    ("LDB-5692", r"5\.692"),
    ("BNCC-PREREQ", r"BNCC[^.]{0,200}pré-requisito|pré-requisito[^.]{0,200}BNCC"),
]
RX = [(i, re.compile(p, re.I)) for i, p in PADROES]
GAB = re.compile(r"(?m)^\s*(\d{1,4})\s*[.)–-]\s*([A-E])\b")
NUM = r"(\d{1,3}(?:\.\d{3})+|\d+)"


def alegado(produto):
    """Páginas e questões anunciadas no catálogo (descrição, provas e itens)."""
    texto = json.dumps({k: produto.get(k) for k in ("description", "seoDescription", "proofPoints", "includes", "faqExtra", "storefront")},
                       ensure_ascii=False)
    pag = sorted({int(x.replace(".", "")) for x in re.findall(NUM + r"\s*páginas", texto)})
    qst = sorted({int(x.replace(".", "")) for x in re.findall(NUM + r"\s*questões", texto)})
    return pag, qst


def auditar(s3, slug, produto):
    chave = produto["assets"]["pdfKey"]
    with tempfile.TemporaryDirectory() as d:
        arq = Path(d) / "a.pdf"
        s3.download_file("apostila", chave, str(arq))
        doc = fitz.open(arq)
        achados, gab, chars = [], set(), 0
        for n, pg in enumerate(doc, 1):
            bruto = pg.get_text()
            chars += len(bruto)
            for m in GAB.finditer(bruto):
                gab.add(int(m.group(1)))
            t = re.sub(r"\s+", " ", bruto.replace("-\n", ""))
            for i, rx in RX:
                for m in rx.finditer(t):
                    a, b = max(0, m.start() - 320), min(len(t), m.end() + 320)
                    achados.append({"padrao": i, "pagina": n, "trecho": t[a:b]})
        paginas = len(doc)
    pag, qst = alegado(produto)
    return {"slug": slug, "paginas_pdf": paginas, "chars": chars, "maior_numero_gabarito": max(gab) if gab else 0,
            "paginas_anunciadas": pag, "questoes_anunciadas": qst, "achados": achados}


def main():
    cat = json.loads(Path("products/catalog.json").read_text())
    cat = cat.get("products", cat)
    s3 = boto3.client("s3", endpoint_url="https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com",
                      aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"], aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
                      region_name="auto")
    alvos = [(s, p) for s, p in cat.items() if p.get("active") and (p.get("assets") or {}).get("pdfKey")]
    print("produtos ativos com PDF:", len(alvos), flush=True)
    rel, erros = [], []
    with cf.ThreadPoolExecutor(6) as ex:
        fut = {ex.submit(auditar, s3, s, p): s for s, p in alvos}
        for f in cf.as_completed(fut):
            try:
                r = f.result()
                rel.append(r)
                cont = {}
                for a in r["achados"]:
                    cont[a["padrao"]] = cont.get(a["padrao"], 0) + 1
                print(f"{r['slug']}: {r['paginas_pdf']} págs (anunciadas {r['paginas_anunciadas']}), "
                      f"gabarito até {r['maior_numero_gabarito']} (anunciadas {r['questoes_anunciadas']}) | {cont}", flush=True)
            except Exception as e:  # noqa: BLE001
                erros.append({"slug": fut[f], "erro": repr(e)[:300]})
                print("ERRO", fut[f], repr(e)[:200], flush=True)
    rel.sort(key=lambda r: r["slug"])
    Path("auditoria-conteudo.json").write_text(json.dumps({"produtos": rel, "erros": erros}, ensure_ascii=False, indent=1))
    print("total de ocorrências:", sum(len(r["achados"]) for r in rel), "| erros:", len(erros))


if __name__ == "__main__":
    main()
