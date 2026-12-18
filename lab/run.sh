cd /tmp && npm init -y >/dev/null && npm i -s playwright@1.49.1 >/dev/null 2>&1 && npx playwright install --with-deps chromium >/dev/null 2>&1
cd "$GITHUB_WORKSPACE" && NODE_PATH=/tmp/node_modules node -e "
const { chromium } = require('playwright');
(async () => { const br = await chromium.launch(); const pg = await (await br.newContext({ userAgent: 'TrilhaAprovaSiteAudit/1.0 (+https://www.concursotrilhaaprova.online)' })).newPage();
await pg.goto('https://doe.sp.gov.br/executivo/secretaria-da-seguranca-publica/comunicado-n-dp-34-321-26-20261126133616191662315606', { waitUntil: 'networkidle', timeout: 60000 });
const t = (await pg.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
const i = t.search(/Comunicado/i); console.log('INICIO', t.slice(i, i + 700));
for (const p of ['fevereiro de 2027','exames? de conhecimentos (gerais )?ser','data prevista','vagas','R\\\\$ ?\\\\d','escolaridade|ensino m[ée]dio','Publicado em|Edi[çc][ãa]o|\\\\d{2}/\\\\d{2}/2026']) { const re = new RegExp(p, 'gi'); let m, n = 0; while ((m = re.exec(t)) && n < 2) { console.log('[' + p + ']', t.slice(Math.max(0, m.index - 140), m.index + 180)); n++; } if (!n) console.log('[' + p + '] 0'); }
await br.close(); })();"
