# Auditoria de todas as URLs do sitemap (Search Essentials): status, robots, noindex, canônica,
# títulos/H1/descrições duplicados, órfãos, links internos quebrados, JSON-LD válido, Product x preço visível, imagens.
import sys, re, json, os, html as H, urllib.request, urllib.robotparser, concurrent.futures as cf, collections, urllib.parse as up
W, OUT = sys.argv[1], sys.argv[2]
BASE = os.environ.get("BASE", "https://www.concursotrilhaaprova.online").rstrip("/")
ORIGIN = "https://www.concursotrilhaaprova.online"
UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 TrilhaAudit"
def get(u, method="GET"):
    req = urllib.request.Request(u, headers={"User-Agent": UA}, method=method)
    class NR(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k): return None
    op = urllib.request.build_opener(NR)
    try:
        r = op.open(req, timeout=40); return r.status, dict((k.lower(), v) for k, v in r.headers.items()), r.read().decode("utf-8", "replace") if method == "GET" else ""
    except urllib.error.HTTPError as e:
        return e.code, dict((k.lower(), v) for k, v in e.headers.items()), ""
    except Exception as e:
        return 0, {}, str(e)
st, hd, rob = get(BASE + "/robots.txt")
rp = urllib.robotparser.RobotFileParser(); rp.parse(rob.splitlines())
st, hd, sm = get(BASE + "/sitemap.xml")
locs = re.findall(r"<loc>([^<]+)</loc>", sm)
pages = [l for l in locs if not re.search(r"\.(jpg|jpeg|png|webp|svg|pdf|mp4)$", l, re.I)]
print("robots status ok; sitemap status", st, "locs", len(locs), "paginas", len(pages))
def norm(u):
    u = up.urljoin(ORIGIN + "/", u); p = up.urlsplit(u)
    if p.netloc not in ("www.concursotrilhaaprova.online", "concursotrilhaaprova.online"): return None
    path = re.sub(r"\.html$", "", p.path) or "/"
    if path != "/" : path = path.rstrip("/")
    return ORIGIN + path + (("?" + p.query) if p.query else "")
def text_visible(h):
    h = re.sub(r"(?is)<(script|style|noscript|template)[^>]*>.*?</\1>", " ", h)
    return H.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", h)))
def audit(u):
    path = up.urlsplit(u).path
    st, hd, h = get(BASE + path)
    r = {"url": u, "status": st, "location": hd.get("location"), "xrobots": hd.get("x-robots-tag")}
    if st != 200: return r
    g = lambda pat: (lambda m: H.unescape(re.sub(r"\s+", " ", m.group(1))).strip() if m else None)(re.search(pat, h, re.S | re.I))
    r["title"] = g(r"<title[^>]*>(.*?)</title>")
    h1s = [H.unescape(re.sub(r"<[^>]+>|\s+", " ", x)).strip() for x in re.findall(r"<h1\b[^>]*>(.*?)</h1>", h, re.S | re.I)]
    r["h1"] = h1s
    r["desc"] = g(r'<meta\s+name="description"\s+content="([^"]*)"')
    r["canonical"] = g(r'<link\s+rel="canonical"\s+href="([^"]+)"')
    r["robots"] = g(r'<meta\s+name="robots"\s+content="([^"]+)"')
    r["lang"] = g(r"<html[^>]*\blang=\"([^\"]+)\"")
    r["viewport"] = bool(re.search(r'<meta\s+name="viewport"', h, re.I))
    lds, ldbad = [], 0
    for blk in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', h, re.S | re.I):
        try: lds.append(json.loads(blk))
        except Exception: ldbad += 1
    r["ld_invalid"] = ldbad
    def walk(o):
        if isinstance(o, dict):
            yield o
            for v in o.values(): yield from walk(v)
        elif isinstance(o, list):
            for v in o: yield from walk(v)
    nodes = [n for ld in lds for n in walk(ld)]
    vis = text_visible(h)
    prods = [n for n in nodes if n.get("@type") == "Product"]
    pinfo = []
    for p in prods:
        offs = p.get("offers"); offs = offs if isinstance(offs, list) else [offs] if offs else []
        for o in offs:
            price = str(o.get("price", ""))
            try: br = "R$ " + f"{float(price):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
            except Exception: br = None
            pinfo.append({"name": p.get("name"), "sku": p.get("sku"), "price": price, "visivel": bool(br and br.replace(" ", " ") in vis or br and br in vis),
                          "availability": o.get("availability"), "rating": "aggregateRating" in p or "review" in p,
                          "return": json.dumps(o.get("hasMerchantReturnPolicy"), ensure_ascii=False)[:300] if o.get("hasMerchantReturnPolicy") else None})
    r["products"] = pinfo
    faqs = [n for n in nodes if n.get("@type") == "FAQPage"]
    r["faq_q"] = [q.get("name") for f in faqs for q in (f.get("mainEntity") or []) if isinstance(q, dict)]
    r["faq_q_visiveis"] = sum(1 for q in r["faq_q"] if q and q[:40] in vis)
    imgs = re.findall(r"<img\b[^>]*>", h, re.I)
    r["img_total"] = len(imgs)
    r["img_sem_alt"] = sum(1 for i in imgs if not re.search(r'\balt="', i))
    r["img_sem_dim"] = sum(1 for i in imgs if not (re.search(r"\bwidth=", i) and re.search(r"\bheight=", i)))
    hrefs = re.findall(r'<a\b[^>]*\bhref="([^"#][^"]*)"', h, re.I)
    r["links"] = sorted({n for n in (norm(H.unescape(x)) for x in hrefs if not x.startswith(("mailto:", "tel:", "javascript:"))) if n})
    r["bytes"] = len(h)
    return r
with cf.ThreadPoolExecutor(6) as ex: res = list(ex.map(audit, pages))
by = {r["url"].rstrip("/") if r["url"] != ORIGIN + "/" else r["url"]: r for r in res}
crit, warn = collections.defaultdict(list), collections.defaultdict(list)
for r in res:
    u = r["url"]
    if r["status"] != 200: crit["status_nao_200_no_sitemap"].append(f'{u} {r["status"]} -> {r.get("location")}'); continue
    if not rp.can_fetch("Googlebot", u): crit["sitemap_bloqueado_robots"].append(u)
    if (r["robots"] and "noindex" in r["robots"]) or (r["xrobots"] and "noindex" in r["xrobots"]): crit["sitemap_com_noindex"].append(u)
    if not r["canonical"]: crit["sem_canonica"].append(u)
    elif norm(r["canonical"]) != norm(u): warn["canonica_aponta_outra"].append(f'{u} -> {r["canonical"]}')
    if not r["title"]: crit["sem_title"].append(u)
    if len(r["h1"]) != 1: warn["h1_diferente_de_1"].append(f'{u} {len(r["h1"])}')
    if not r["desc"]: warn["sem_description"].append(u)
    elif re.search(r"\b(de|do|da|para|e|em|a|o)\.$", r["desc"]): warn["description_truncada"].append(f'{u} :: {r["desc"][-60:]}')
    if not r["viewport"]: crit["sem_viewport"].append(u)
    if r["lang"] != "pt-BR": warn["lang"].append(f'{u} {r["lang"]}')
    if r["ld_invalid"]: crit["jsonld_invalido"].append(u)
    for p in r["products"]:
        if not p["visivel"]: crit["preco_schema_nao_visivel"].append(f'{u} {p["price"]}')
        if p["rating"]: crit["rating_no_schema"].append(u)
        if p["sku"] and len(str(p["sku"])) > 50: warn["sku_maior_50"].append(f'{u} {len(str(p["sku"]))} {p["sku"]}')
    if r["faq_q"] and r["faq_q_visiveis"] < len(r["faq_q"]): warn["faq_schema_nao_visivel"].append(f'{u} {r["faq_q_visiveis"]}/{len(r["faq_q"])}')
    if r["img_sem_alt"]: warn["img_sem_alt"].append(f'{u} {r["img_sem_alt"]}')
    if r["img_sem_dim"]: warn["img_sem_dimensoes"].append(f'{u} {r["img_sem_dim"]}')
ok = [r for r in res if r["status"] == 200]
for campo in ("title", "desc"):
    c = collections.Counter(r[campo] for r in ok if r[campo])
    for v, n in c.items():
        if n > 1: warn[f"{campo}_duplicado"].append(f'{n}x {v[:90]} :: ' + ", ".join(up.urlsplit(r["url"]).path for r in ok if r[campo] == v)[:400])
c = collections.Counter(r["h1"][0] for r in ok if r["h1"])
for v, n in c.items():
    if n > 1: warn["h1_duplicado"].append(f'{n}x {v[:90]}')
inbound = collections.Counter()
for r in ok:
    for l in set(r["links"]):
        if l != norm(r["url"]): inbound[l] += 1
for r in ok:
    if inbound[norm(r["url"])] == 0: crit["orfa_sem_link_interno"].append(r["url"])
    elif inbound[norm(r["url"])] <= 2: warn["poucos_links_entrada(<=2)"].append(f'{r["url"]} {inbound[norm(r["url"])]}')
sitemapset = {norm(u) for u in pages}
alvos = sorted({l for r in ok for l in r["links"]} - sitemapset)
def chk(l):
    p = up.urlsplit(l); s, hd2, _ = get(BASE + p.path + (("?" + p.query) if p.query else ""), "GET"); return l, s, hd2.get("location")
with cf.ThreadPoolExecutor(6) as ex: ext = list(ex.map(chk, [a for a in alvos if rp.can_fetch("Googlebot", a)]))
for l, s, loc in ext:
    if s >= 400 or s == 0: crit["link_interno_quebrado"].append(f"{l} {s}")
    elif s in (301, 302, 307, 308): warn["link_interno_redireciona"].append(f"{l} {s} -> {loc}")
    else: warn["link_interno_200_fora_do_sitemap"].append(l)
json.dump({"res": res, "crit": crit, "warn": warn}, open(OUT, "w"), ensure_ascii=False)
print("\n== CRITICOS"); [print(f"[{k}] {len(v)}\n  " + "\n  ".join(v[:40])) for k, v in crit.items()]
print("\n== AVISOS"); [print(f"[{k}] {len(v)}\n  " + "\n  ".join(v[:25])) for k, v in warn.items()]
print("\n== TIPOS DE PAGINA (por 1o segmento)", collections.Counter(up.urlsplit(r["url"]).path.split("/")[1] or "/" for r in ok).most_common())
