# Compara dois builds de public/: páginas alteradas e impressão digital comercial por página (sem rede, sem eventos).
import sys, os, re, json, collections
A, B = sys.argv[1], sys.argv[2]
def files(root):
    out = {}
    for d, _, fs in os.walk(root):
        if any(x in d for x in ("/assets", "/amostras")): continue
        for f in fs:
            if f.endswith((".html", ".xml", ".md", ".txt", ".json")): out[os.path.relpath(os.path.join(d, f), root)] = os.path.join(d, f)
    return out
fa, fb = files(A), files(B)
novos = sorted(set(fb) - set(fa)); sumidos = sorted(set(fa) - set(fb))
mud = sorted(k for k in set(fa) & set(fb) if open(fa[k], "rb").read() != open(fb[k], "rb").read())
print(f"COMPARA arquivos: novos={len(novos)} removidos={len(sumidos)} alterados={len(mud)}")
print("  removidos:", sumidos[:10]); print("  novos:", novos[:10])
grp = collections.Counter(k.split("/")[0] if "/" in k else k for k in mud); print("  alterados por pasta:", dict(grp.most_common(12)))
def campos(h):
    g = lambda p: (lambda m: m.group(1).strip() if m else None)(re.search(p, h, re.S | re.I))
    ld = re.findall(r'<script[^>]+ld\+json[^>]*>(.*?)</script>', h, re.S)
    offers = []
    for b in ld:
        for m in re.finditer(r'"@type":"Offer".*?"price":"([^"]+)".*?"availability":"([^"]+)"', b): offers.append(m.groups())
    return {
        "title": g(r"<title>(.*?)</title>"), "canonical": g(r'rel="canonical" href="([^"]+)"'), "robots": g(r'name="robots" content="([^"]+)"'),
        "h1": re.sub(r"<[^>]+>|\s+", " ", g(r"<h1[^>]*>(.*?)</h1>") or "").strip(),
        "compra": sorted(set(re.findall(r'href="([^"]*(?:/comprar|checkout|/amostras/|stripe|pix)[^"]*)"', h, re.I))),
        "dataattrs": sorted(set(re.findall(r'\sdata-(?:produto|product|slug|price|preco|track|evento|event|checkout|ga|gtm|cta|espiar|titulo)[a-z-]*="[^"]*"', h, re.I))),
        "precos": sorted(collections.Counter(re.findall(r"R\$\s?[\d.]+,\d{2}", re.sub(r"<script.*?</script>", "", h, flags=re.S))).items()),
        "offers": sorted(offers), "scripts": sorted(set(re.findall(r'<script[^>]+src="([^"]+)"', h))),
    }
diffs = collections.defaultdict(list)
for k in mud:
    if not k.endswith(".html"): continue
    a, b = campos(open(fa[k], encoding="utf-8").read()), campos(open(fb[k], encoding="utf-8").read())
    for c in a:
        if a[c] != b[c]: diffs[c].append(k)
for c, v in diffs.items():
    print(f"  DIFERENCA[{c}] {len(v)}: {v[:8]}")
    if c in ("title", "h1", "canonical", "robots", "compra", "offers", "precos"):
        for k in v[:3]:
            a, b = campos(open(fa[k], encoding="utf-8").read()), campos(open(fb[k], encoding="utf-8").read()); print(f"     {k}: {str(a[c])[:160]} => {str(b[c])[:160]}")
if not diffs: print("  sem diferencas em title/h1/canonica/robots/compra/atributos/precos/ofertas/scripts")
json.dump({"alterados": mud, "novos": novos, "removidos": sumidos, "diffs": diffs}, open(sys.argv[3], "w"), ensure_ascii=False)
