set -euo pipefail
mkdir -p out
git clone -q --depth 30 "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" -b main w
cd w && git log -1 --format='main=%H %s' && cd ..
python lab-src/lab/audit.py w | tee out/audit-antes.txt
