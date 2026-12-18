set -uo pipefail
S="$GITHUB_WORKSPACE"
cd /tmp && npm init -y >/dev/null && npm i -s playwright@1.49.1 >/dev/null 2>&1 && npx playwright install --with-deps chromium >/dev/null 2>&1
cd "$S" && NODE_PATH=/tmp/node_modules node lab-src/lab/fontes_b.cjs
git clone -q --depth 1 "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" -b claude/seo-a-links-faq w
python3 - <<'PY'
import json, re
c = json.load(open("w/products/catalog.json")); v = c.values() if isinstance(c, dict) else c
for p in v:
    if not isinstance(p, dict): continue
    s = json.dumps(p, ensure_ascii=False)
    if p.get("slug","").startswith(("aparecida","simulados-aparecida")):
        for m in re.finditer(r'"([A-Za-z_.]+)": "([^"]{0,90}09/12/2026[^"]{0,60})"', s): print("APA", p["slug"][:40], m.group(1), "|", m.group(2)[:150])
    if p.get("slug") == "pm-sp-aluno-soldado-2027":
        print("PMSP", p.get("active"), json.dumps(p.get("exam"), ensure_ascii=False), [ (k, (p.get("storefront") or {}).get(k)) for k in ("inscricoes","edital","banca") ])
        for m in re.finditer(r'"([A-Za-z_.]+)": "([^"]{0,80}(?:inscri|22/12|07/01)[^"]{0,80})"', s): print("PMSP_TXT", m.group(1), "|", m.group(2)[:170])
d = json.load(open("w/content/concursos.json"))
print("PMSP_NO_PORTAL", [e["id"] for e in d if "policia" in e["id"] or "pm-sp" in json.dumps(e.get("produtos"))])
print("SP_SAOPAULO", [e["id"] for e in d if e["uf"]=="SP" and e["municipio"]=="São Paulo"])
PY
