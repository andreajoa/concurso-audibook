import fitz, re, os
def txt(f):
    try: return [p.get_text() for p in fitz.open(f)]
    except Exception as e: return [f"ERRO {e}"]
def show(f, pats, n=6, w=170):
    pages = txt("pdfs/" + f + ".pdf"); full = re.sub(r"\s+", " ", " ".join(pages))
    print(f"\n== {f} paginas={len(pages)}")
    for p in pats:
        hits = [full[max(0, m.start()-w):m.end()+w] for m in re.finditer(p, full, re.I)][:n]
        print(f"  [{p}] {len(hits)}"); [print("   >", h) for h in hits[:3]]
    return pages
show("aparecida-compl2", [r"15/12/2026", r"31/01/2027", r"prorroga", r"aplica[çc][ãa]o d[ao]s? provas?"])
show("aparecida-consolidado2", [r"31/01/2027", r"15/12/2026", r"data prov[áa]vel|ser[ãa]o aplicadas"], n=4)
pages = txt("pdfs/santos-do-20261204.pdf")
print("\n== santos DO paginas", len(pages))
for i, t in enumerate(pages):
    s = re.sub(r"\s+", " ", t)
    if re.search(r"73/2026", s) and re.search(r"classifica", s, re.I):
        for cargo in ["AGENTE DE PORTARIA", "INSPETOR DE ALUNOS", "SECRET[AÁ]RIO DE UNIDADE ESCOLAR"]:
            m = re.search(cargo, s, re.I)
            if m: print(f"  p{i+1} {cargo}:", s[max(0, m.start()-220):m.end()+80])
        m = re.search(r"classifica[çc][ãa]o[^.]{0,160}", s, re.I); print(f"  p{i+1} CLASSIF:", m.group(0) if m else "")
if os.path.exists("pdfs/pmsp-edital.pdf"):
    show("pmsp-edital", [r"5\.482,51", r"28/02/2027|28 de fevereiro de 2027", r"2\.000 \(duas mil\)|2\.000 vagas", r"ensino m[ée]dio", r"22/12/2026|22 de dezembro"], n=3)
