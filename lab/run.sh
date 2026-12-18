set -uo pipefail
LOTE=B; BASEB=claude/seo-a-links-faq; NOVA=claude/seo-b-editorial; export PAGES=/concursos,/concursos/sp/sao-paulo,/concursos/go/aparecida-de-goiania,/concursos/sp/santos,/apostilas/pm-sp-aluno-soldado-2027,/apostilas/aparecida-de-goiania-pe1-pedagogia-2026,/apostilas/agente-de-portaria-ibam-santos-2026; S="$GITHUB_WORKSPACE"; PATCH="$S/lab-src/lab/patch_${LOTE,,}.py"
mkdir -p out; FAIL=0
git clone -q --depth 5 "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" -b "$BASEB" w
cd w; git config user.name "github-actions[bot]"; git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
echo "BASE $BASEB $(git rev-parse HEAD)"
npm ci --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund >/dev/null 2>&1
node scripts/build-seo.cjs >/tmp/build-base.log 2>&1 || { echo "BUILD BASE FALHOU"; tail -5 /tmp/build-base.log; exit 1; }
cp -r public /tmp/pub_base; git checkout -q -- public; git clean -fdq public
git checkout -q -B "$NOVA"
python "$PATCH" || exit 1
[ "$LOTE" = A ] && cp "$S/lab-src/lab/descoberta-interna.test.cjs" tests/descoberta-interna.test.cjs
node scripts/build-seo.cjs >/tmp/build.log 2>&1 || { echo "BUILD CANDIDATA FALHOU"; tail -8 /tmp/build.log; exit 1; }
python "$S/lab-src/lab/compare.py" /tmp/pub_base public "$S/out/compara.json"
for t in test verify verify:seo verify:scrollcraft; do
  if npm run -s $t >/tmp/$t.log 2>&1; then echo "GATE $t OK $(grep -E '^# (pass|fail)' /tmp/$t.log | tr '\n' ' ')"; else echo "GATE $t FALHOU $(grep -E '^# (pass|fail)' /tmp/$t.log | tr '\n' ' ')"; grep -E '^not ok' /tmp/$t.log | head -8; FAIL=1; fi
done
(node scripts/preview.cjs 4173 >/tmp/preview.log 2>&1 &) ; for i in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:4173/ && break; sleep 1; done
BASE=http://127.0.0.1:4173 python "$S/lab-src/lab/crawl.py" . "$S/out/crawl.json" > "$S/out/crawl.txt" 2>&1 || FAIL=1
grep -E '^\[|robots status' "$S/out/crawl.txt" | head -20
python "$S/lab-src/lab/bfs.py" "$S/out/crawl.json" || FAIL=1
cd /tmp && npm init -y >/dev/null && npm i -s playwright@1.49.1 >/dev/null 2>&1 && npx playwright install --with-deps chromium >/dev/null 2>&1; cd "$S/w"
NODE_PATH=/tmp/node_modules node "$S/lab-src/lab/mobile_local.cjs" > "$S/out/mobile.txt" 2>&1; M=$?
echo "MOBILE rc=$M ok=$(grep -c '^OK' "$S/out/mobile.txt") falhas=$(grep -c '^FALHA' "$S/out/mobile.txt")"; grep '^FALHA' "$S/out/mobile.txt" | head -5; [ $M = 0 ] || FAIL=1
NOJS=1 PAGES=${NOJS_PAGES:-/,/ferramentas,/banco-de-questoes} NODE_PATH=/tmp/node_modules node "$S/lab-src/lab/mobile_local.cjs" > "$S/out/nojs.txt" 2>&1; M=$?
echo "SEM_JS rc=$M ok=$(grep -c '^OK' "$S/out/nojs.txt")"; [ $M = 0 ] || FAIL=1
git add -A scripts lib content tests public
echo "ARQUIVOS_NO_COMMIT=$(git diff --cached --name-only | wc -l) codigo=$(git diff --cached --name-only | grep -v '^public/' | tr '\n' ' ')"
if [ "$FAIL" = 0 ]; then
  git commit -q -F "$S/lab-src/lab/msg_$LOTE.txt" && git push -q -f origin "$NOVA" && echo "PUSH $NOVA $(git rev-parse HEAD)"
else echo "NAO PUBLICADO: gate falhou"; exit 1; fi
set -uo pipefail
LOTE=B; BASEB=claude/seo-a-links-faq; NOVA=claude/seo-b-editorial; export PAGES=/concursos,/concursos/sp/sao-paulo,/concursos/go/aparecida-de-goiania,/concursos/sp/santos,/apostilas/pm-sp-aluno-soldado-2027,/apostilas/aparecida-de-goiania-pe1-pedagogia-2026,/apostilas/agente-de-portaria-ibam-santos-2026; S="$GITHUB_WORKSPACE"; PATCH="$S/lab-src/lab/patch_${LOTE,,}.py"
mkdir -p out; FAIL=0
git clone -q --depth 5 "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" -b "$BASEB" w
cd w; git config user.name "github-actions[bot]"; git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
echo "BASE $BASEB $(git rev-parse HEAD)"
npm ci --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund >/dev/null 2>&1
node scripts/build-seo.cjs >/tmp/build-base.log 2>&1 || { echo "BUILD BASE FALHOU"; tail -5 /tmp/build-base.log; exit 1; }
cp -r public /tmp/pub_base; git checkout -q -- public; git clean -fdq public
git checkout -q -B "$NOVA"
python "$PATCH" || exit 1
[ "$LOTE" = A ] && cp "$S/lab-src/lab/descoberta-interna.test.cjs" tests/descoberta-interna.test.cjs
node scripts/build-seo.cjs >/tmp/build.log 2>&1 || { echo "BUILD CANDIDATA FALHOU"; tail -8 /tmp/build.log; exit 1; }
python "$S/lab-src/lab/compare.py" /tmp/pub_base public "$S/out/compara.json"
for t in test verify verify:seo verify:scrollcraft; do
  if npm run -s $t >/tmp/$t.log 2>&1; then echo "GATE $t OK $(grep -E '^# (pass|fail)' /tmp/$t.log | tr '\n' ' ')"; else echo "GATE $t FALHOU $(grep -E '^# (pass|fail)' /tmp/$t.log | tr '\n' ' ')"; grep -E '^not ok' /tmp/$t.log | head -8; FAIL=1; fi
done
(node scripts/preview.cjs 4173 >/tmp/preview.log 2>&1 &) ; for i in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:4173/ && break; sleep 1; done
BASE=http://127.0.0.1:4173 python "$S/lab-src/lab/crawl.py" . "$S/out/crawl.json" > "$S/out/crawl.txt" 2>&1 || FAIL=1
grep -E '^\[|robots status' "$S/out/crawl.txt" | head -20
python "$S/lab-src/lab/bfs.py" "$S/out/crawl.json" || FAIL=1
cd /tmp && npm init -y >/dev/null && npm i -s playwright@1.49.1 >/dev/null 2>&1 && npx playwright install --with-deps chromium >/dev/null 2>&1; cd "$S/w"
NODE_PATH=/tmp/node_modules node "$S/lab-src/lab/mobile_local.cjs" > "$S/out/mobile.txt" 2>&1; M=$?
echo "MOBILE rc=$M ok=$(grep -c '^OK' "$S/out/mobile.txt") falhas=$(grep -c '^FALHA' "$S/out/mobile.txt")"; grep '^FALHA' "$S/out/mobile.txt" | head -5; [ $M = 0 ] || FAIL=1
NOJS=1 PAGES=${NOJS_PAGES:-/,/ferramentas,/banco-de-questoes} NODE_PATH=/tmp/node_modules node "$S/lab-src/lab/mobile_local.cjs" > "$S/out/nojs.txt" 2>&1; M=$?
echo "SEM_JS rc=$M ok=$(grep -c '^OK' "$S/out/nojs.txt")"; [ $M = 0 ] || FAIL=1
git add -A scripts lib content tests public
echo "ARQUIVOS_NO_COMMIT=$(git diff --cached --name-only | wc -l) codigo=$(git diff --cached --name-only | grep -v '^public/' | tr '\n' ' ')"
if [ "$FAIL" = 0 ]; then
  git commit -q -F "$S/lab-src/lab/msg_$LOTE.txt" && git push -q -f origin "$NOVA" && echo "PUSH $NOVA $(git rev-parse HEAD)"
else echo "NAO PUBLICADO: gate falhou"; exit 1; fi
