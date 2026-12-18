set -euo pipefail
mkdir -p out
git clone -q --depth 30 "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" -b "${ALVO:-main}" w
cd w && git log -1 --format='alvo=%H %s' && cd ..
BASE="${BASE:-https://www.concursotrilhaaprova.online}" python lab-src/lab/crawl.py w out/crawl.json | tee out/crawl.txt
