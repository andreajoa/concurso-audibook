set -euo pipefail
mkdir -p out prev
git clone -q --depth 5 "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" -b main w
gh run download 50225273570 -R "$REPO" -n out -D prev
python lab-src/lab/inv2.py w prev/crawl.json
cd /tmp && npm init -y >/dev/null && npm i -s playwright@1.49.1 >/dev/null && npx playwright install --with-deps chromium >/dev/null 2>&1
cd "$GITHUB_WORKSPACE" && NODE_PATH=/tmp/node_modules node lab-src/lab/mobile.cjs
