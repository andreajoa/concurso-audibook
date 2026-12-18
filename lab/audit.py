import sys, re, os, json, glob, urllib.request, urllib.robotparser
W = sys.argv[1]
SITE = "https://www.concursotrilhaaprova.online"
UA = {"User-Agent": "Mozilla/5.0 (compatible; TrilhaLinkAudit/1.0)"}
TARGETS = ["aparecida-de-goiania-agente-educativo-2026","aparecida-de-goiania-auxiliar-de-secretaria-2026",
  "pm-sp-aluno-soldado-2027","policia-penal-pe-2026","agente-de-portaria-ibam-santos-2026",
  "secretario-de-unidade-escolar-ibam-santos-2026","inspetor-de-alunos-ibam-santos-2026"]
PAGES = ["/concursos/go/aparecida-de-goiania","/concursos/go","/concursos/sp/santos","/concursos/sp","/concursos/pe","/concursos/pe/recife","/concursos/sp/sao-paulo"] + ["/apostilas/"+t for t in TARGETS]
def get(u):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30)
        return r.status, r.geturl(), dict(r.headers), r.read().decode("utf-8","replace")
    except urllib.error.HTTPError as e:
        return e.code, u, dict(e.headers), e.read().decode("utf-8","replace")
def info(html):
    t = re.search(r"<title>(.*?)</title>", html, re.S); h1 = re.search(r"<h1[^>]*>(.*?)</h1>", html, re.S)
    can = re.search(r'<link[^>]+rel="canonical"[^>]+href="([^"]+)"', html)
    rob = re.search(r'<meta[^>]+name="robots"[^>]+content="([^"]+)"', html)
    desc = re.search(r'<meta[^>]+name="description"[^>]+content="([^"]+)"', html)
    types = re.findall(r'"@type"\s*:\s*"([^"]+)"', html)
    hrefs = re.findall(r'<a\b[^>]*href="([^"]+)"', html)
    return dict(title=t and re.sub(r"\s+"," ",t.group(1)).strip(), h1=h1 and re.sub(r"<[^>]+>|\s+"," ",h1.group(1)).strip(),
      canonical=can and can.group(1), robots=rob and rob.group(1), desc=desc and desc.group(1), ldtypes=sorted(set(types)), hrefs=hrefs)
print("== PRODUCAO")
for p in PAGES:
    st, fu, hd, html = get(SITE+p)
    i = info(html)
    ap = sorted({h for h in i["hrefs"] if "/apostilas/" in h})
    print(f"\n# {p} -> {st} final={fu} xrobots={hd.get('X-Robots-Tag') or hd.get('x-robots-tag')}")
    for k in ("title","h1","canonical","robots","desc","ldtypes"): print(f"  {k}: {i[k]}")
    print(f"  links_total={len(i['hrefs'])} links_apostilas={len(ap)}")
    for h in ap: print("   ->", h)
    tgt = [t for t in TARGETS if any(t in h for h in i["hrefs"])]
    print("  alvos_linkados:", tgt)
print("\n== ROBOTS")
rp = urllib.robotparser.RobotFileParser(); rp.set_url(SITE+"/robots.txt"); rp.read()
for p in PAGES: print(f"  {p}: googlebot_pode={rp.can_fetch('Googlebot', SITE+p)}")
print("\n== SITEMAP (producao)")
st, fu, hd, sm = get(SITE+"/sitemap.xml"); locs = re.findall(r"<loc>([^<]+)</loc>", sm)
print("  status", st, "urls", len(locs))
for p in PAGES: print(f"  {p}: no_sitemap={any(l.rstrip('/').endswith(p) for l in locs)}")
print("\n== LINKS INTERNOS NO REPO (public/**/*.html) apontando para cada alvo")
files = glob.glob(os.path.join(W,"public","**","*.html"), recursive=True)
for t in TARGETS:
    src = []
    for f in files:
        if f.endswith(t+".html"): continue
        s = open(f, encoding="utf-8", errors="replace").read()
        if re.search(r'href="[^"]*/apostilas/'+re.escape(t)+r'(\.html)?/?(["#?])', s): src.append(os.path.relpath(f, W))
    print(f"  {t}: {len(src)} paginas -> {src[:25]}")
