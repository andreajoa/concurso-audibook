#!/usr/bin/env python3
"""Auditoria da lei seca dos PDFs entregues (somente leitura).

Procura texto revogado misturado ao texto vigente: sites oficiais (Planalto, ALESP,
Banco Central) mostram a redação antiga riscada ao lado da nova, e uma cópia em texto
perde o risco. O sinal é o mesmo dispositivo (Art. N, § N, Parágrafo único, inciso)
duas vezes seguidas, sem outro rótulo no meio, com anotação legislativa entre os dois
("Redação dada", "Incluído", "Revogado", "(NR)").

Os trechos vão para o rascunho privado do release; o log público mostra só contagens.
"""
import bisect
import concurrent.futures as cf
import json
import os
import re
import tempfile
from pathlib import Path

import boto3
import fitz  # pymupdf

ROT = re.compile(r"(?m)(?:^(?:\*\*|> )?|(?<=\d{4}\) ))(Artigo\s+\d+(?:\.\d{3})*(?:-[A-Z])?|Art\.\s*\d+(?:\.\d{3})*(?:º|°|o)?(?:-[A-Z])?"
                 r"|§\s*\d+(?:º|°|o)?(?:-[A-Z])?|Parágrafo único|[IVXL]{1,6}(?:-[A-Z])?\s*[-–])")
ANOT = re.compile(r"\((?:Redação dada|Incluíd|Revogad|Acrescid|Vide|Renumerad|NR\))|\(NR\)|redação dada pela", re.I)
ALT = re.compile(r"(?m)^\s*(?:[A-E]\)|\([A-E]\)|[A-E] )")


def norm(s):
    return re.sub(r"\s+", "", s).replace("–", "-").replace("°", "º").replace("o", "º").rstrip(".")


def varrer(t):
    out, prev, prevpos, prevend = [], None, 0, 0
    for m in ROT.finditer(t):
        ls = t.rfind("\n", 0, m.start()) + 1
        if ALT.match(t, ls):
            prev = None
            continue
        le = t.find("\n", m.end())
        le = len(t) if le < 0 else le
        if m.group(1).startswith("Artigo") and not t[m.end():le].strip():
            continue  # cabeçalho "Artigo N" sozinho na linha (formato ALESP)
        k = norm(m.group(1))
        if k == prev and m.start() - prevpos < 2500 and ANOT.search(t, prevend, m.start() + 400):
            out.append((prevpos, t[max(0, prevpos - 10):m.start() + 220]))
        prev, prevpos, prevend = k, m.start(), m.end()
    return out


def auditar(s3, slug, produto):
    with tempfile.TemporaryDirectory() as d:
        arq = Path(d) / "a.pdf"
        s3.download_file("apostila", produto["assets"]["pdfKey"], str(arq))
        doc = fitz.open(arq)
        partes, inicios, pos = [], [], 0
        for pg in doc:
            tx = pg.get_text().replace("-\n", "") + "\n"
            inicios.append(pos)
            partes.append(tx)
            pos += len(tx)
    t = "".join(partes)
    pares = [{"pagina": bisect.bisect_right(inicios, p), "trecho": tr} for p, tr in varrer(t)]
    return {"slug": slug, "pares": pares}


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
                print(f"{r['slug']}: {len(r['pares'])} pares suspeitos", flush=True)
            except Exception as e:  # noqa: BLE001
                erros.append({"slug": fut[f], "erro": repr(e)[:300]})
                print("ERRO", fut[f], repr(e)[:200], flush=True)
    rel.sort(key=lambda r: (-len(r["pares"]), r["slug"]))
    Path("auditoria-lei-seca.json").write_text(json.dumps({"produtos": rel, "erros": erros}, ensure_ascii=False, indent=1))
    print("total:", sum(len(r["pares"]) for r in rel), "| produtos com pares:", sum(1 for r in rel if r["pares"]), "| erros:", len(erros))


if __name__ == "__main__":
    main()
