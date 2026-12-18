set -euo pipefail
mkdir -p pdfs
cd /tmp && npm init -y >/dev/null && npm i -s playwright@1.49.1 >/dev/null && npx playwright install --with-deps chromium >/dev/null 2>&1
cd "$GITHUB_WORKSPACE" && NODE_PATH=/tmp/node_modules node lab-src/lab/pdfs.cjs
python -m pip install -q pymupdf
python lab-src/lab/pdfs.py
