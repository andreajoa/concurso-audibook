import sys, json, re, html as H, urllib.request, collections
W, C = sys.argv[1], sys.argv[2]
d = json.load(open(C)); res = d["res"]
print("== paginas com link /cdn-cgi")
for r in res:
    if any("/cdn-cgi/" in l for l in r.get("links", [])): print("  ", r["url"])
print("== H1 duplicados")
c = collections.defaultdict(list)
for r in res:
    if r.get("h1"): c[r["h1"][0]].append(r["url"])
for k, v in c.items():
    if len(v) > 1: print("  ", k, v, [next(x["title"] for x in res if x["url"] == u) for u in v])
print("== HTML linkado (200) fora do sitemap, sem extensao de arquivo")
for x in d["warn"].get("link_interno_200_fora_do_sitemap", []):
    if not re.search(r"\.(pdf|xml|txt|md|json|mp3|jpg|png|webp)(\?|$)", x): print("  ", x)
cat = json.load(open(W + "/products/catalog.json"))
cat = cat if isinstance(cat, dict) else {p["slug"]: p for p in cat}
print("== catalogo: chaves de topo", list(cat)[:3], len(cat))
for s in ["agente-de-portaria-ibam-santos-2026","inspetor-de-alunos-ibam-santos-2026","secretario-de-unidade-escolar-ibam-santos-2026","professor-adjunto-i-ibam-santos-2026","detran-sp-agente-de-transito-2026","matao-sp-assistente-administrativo-2026","pm-sp-aluno-soldado-2027","portugues-completo-concursos","informatica-para-concursos"]:
    p = cat.get(s)
    if not p: print("\n##", s, "NAO ENCONTRADO"); continue
    sf = p.get("storefront", {})
    print("\n##", s, "| active", p.get("active"), "| kind", p.get("kind"), "| exam", p.get("exam"), "| board", p.get("examBoard"))
    for k in ["shortName","name","title","audience","description","headline","subtitle","price","priceCents"]:
        if k in p: print(f"  {k}: {str(p[k])[:400]}")
    for k in ["concurso","hero","headline","subtitle","lead","tagline","kicker","promise"]:
        if k in sf: print(f"  sf.{k}: {json.dumps(sf[k], ensure_ascii=False)[:700]}")
    print("  sf.keys:", list(sf.keys())[:40])
    print("  keys:", [k for k in p.keys()][:60])
    print("  proofPoints:", json.dumps(p.get("proofPoints"), ensure_ascii=False)[:900])
    st = p.get("stats") or p.get("counts") or {}
    print("  stats:", json.dumps(st, ensure_ascii=False)[:400])
    ch = (p.get("assets") or {}).get("chapters") or []
    print("  chapters:", len(ch), [c.get("title") for c in ch][:20])
    print("  faqExtra q:", [f.get("q") for f in p.get("faqExtra", [])][:10])
src = open(W + "/scripts/build-seo.cjs", encoding="utf-8").read()
cats = open(W + "/products/catalog.json", encoding="utf-8").read()
for frase in ["A matéria que mais cai", "Todo o programa de Português", "todos os editais", "todos os concursos"]:
    print(f"\n== '{frase}': build-seo={src.count(frase)} catalog={cats.count(frase)}")
    for m in re.finditer(re.escape(frase), cats): print("   cat:", cats[max(0,m.start()-200):m.end()+150].replace("\n"," "))
    for m in re.finditer(re.escape(frase), src): print("   src:", src[max(0,m.start()-150):m.end()+150].replace("\n"," "))
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"}
def txt(u):
    try:
        h = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40).read().decode("utf-8", "replace")
    except Exception as e: return f"ERRO {e}"
    h = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", h)
    return re.sub(r"\s+", " ", H.unescape(re.sub(r"<[^>]+>", " ", h)))
pm = cat.get("pm-sp-aluno-soldado-2027", {}).get("storefront", {}).get("concurso", {})
fontes = ["https://www.ibamsp-concursos.org.br/informacoes/178/", "https://www.ibamsp-concursos.org.br/informacoes/176/", "https://www.ibamsp-concursos.org.br/informacoes/174/", "https://www.ibamsp-concursos.org.br/informacoes/179/",
          "https://sistemas.institutoverbena.ufg.br/2026/concurso-prefeitura-aparecida-de-goiania-educacao/", "https://www.cebraspe.org.br/concursos/seap_pe_26"]
for k in ("url", "sourceUrl", "editalUrl", "fonte"):
    if isinstance(pm, dict) and pm.get(k): fontes.append(pm[k])
fontes.append("https://www.vunesp.com.br/PMES2601")
for u in fontes:
    t = txt(u); print(f"\n== FONTE {u} ({len(t)} chars)\n   {t[:2500]}")
