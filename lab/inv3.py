import sys, re, json, urllib.request
W = sys.argv[1]
UA = {"User-Agent": "TrilhaAprovaSiteAudit/1.0 (+https://www.concursotrilhaaprova.online)"}
def g(u): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read().decode("utf-8", "replace")
S = "https://www.concursotrilhaaprova.online"
for p in ["/apostilas/pm-sp-aluno-soldado-2027", "/concursos/sp/santos", "/banco-de-questoes/ebserh26", "/"]:
    h = g(S + p)
    ctx = [h[max(0, m.start()-120):m.end()+60].replace("\n", " ") for m in re.finditer(r"cdn-cgi/l/email-protection", h)][:1]
    print("CDN", p, h.count("cdn-cgi/l/email-protection"), ctx)
    print("  mailto_raw", h.count("mailto:"), "| email_plain", h.count("suporte@concursotrilhaaprova"), "| footer_banco", "/banco-de-questoes\"" in h)
cat = open(W + "/products/catalog.json", encoding="utf-8").read()
print("APARECIDA 09/12 no catalogo:", len(re.findall(r"09/12/2026", cat)), [cat[m.start()-90:m.end()+20].replace("\n", " ") for m in re.finditer(r"09/12/2026", cat)][:3])
c = json.loads(cat)
for s in ["portugues-completo-concursos", "informatica-para-concursos"]:
    sf = c[s]["storefront"]; print("BULLETS", s, json.dumps(sf.get("bullets"), ensure_ascii=False)[:700]); print("  subheadline", sf.get("subheadline")); print("  seoTitle", c[s].get("seoTitle"), "| seoDesc", c[s].get("seoDescription"))
src = open(W + "/scripts/build-seo.cjs", encoding="utf-8").read()
i = src.find("public/index.html"); print("INDEX refs", src.count("public/index.html"), src[i-200:i+80].replace("\n", " ") if i > 0 else "")
print("preview.cjs:", open(W + "/scripts/preview.cjs").read()[:600].replace("\n", " | "))
