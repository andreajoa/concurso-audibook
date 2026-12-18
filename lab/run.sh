set -uo pipefail
S="$GITHUB_WORKSPACE"
git clone -q --depth 5 "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" -b main w; cd w
npm ci --no-audit --no-fund >/dev/null 2>&1
python "$S/lab-src/lab/patch_a.py"; cp "$S/lab-src/lab/descoberta-interna.test.cjs" tests/
node scripts/build-seo.cjs >/tmp/b.log 2>&1 || tail -5 /tmp/b.log
node --test tests/descoberta-interna.test.cjs 2>&1 | grep -E "^not ok|'[^']+\.html'|actual|\+ |\- " | head -40
grep -n "writeFileSync" scripts/build-seo.cjs | cut -c1-160 | head -30
for f in $(node -e "
const fs=require('fs'),p=require('path');const o=[];const w=d=>fs.readdirSync(d,{withFileTypes:true}).forEach(e=>{const q=p.join(d,e.name);if(e.isDirectory()){if(!['assets','amostras','gsc'].includes(e.name))w(q);return}if(!e.name.endsWith('.html'))return;const h=fs.readFileSync(q,'utf8');const b=h.slice(Math.max(0,h.indexOf('<body'))).replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--email_off-->[\s\S]*?<!--\/email_off-->/gi,' ');if(/mailto:/i.test(b)||/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(b.replace(/<[^>]*>/g,' ')))o.push(q)});w('public');console.log(o.slice(0,12).join(' '))"); do
  echo "== $f tracked=$(git ls-files --error-unmatch $f >/dev/null 2>&1 && echo sim || echo nao) gerado=$(grep -c "$(basename $f .html)" scripts/build-seo.cjs)"
  node -e "const h=require('fs').readFileSync('$f','utf8');const b=h.slice(Math.max(0,h.indexOf('<body'))).replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--email_off-->[\s\S]*?<!--\/email_off-->/gi,' ');const m=b.match(/.{0,70}(mailto:|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}).{0,30}/);console.log('   ',m&&m[0])"
done
