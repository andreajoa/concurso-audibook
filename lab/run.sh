set -euo pipefail
git clone -q --depth 5 "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" -b main w
python lab-src/lab/inv3.py w
cd /tmp && npm init -y >/dev/null && npm i -s playwright@1.49.1 >/dev/null && npx playwright install --with-deps chromium >/dev/null 2>&1
cd "$GITHUB_WORKSPACE" && NODE_PATH=/tmp/node_modules node lab-src/lab/fontes.cjs
