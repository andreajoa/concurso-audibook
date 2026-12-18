// Travas de descoberta (18/12/2026). Rodam depois do build-seo, sobre o HTML gerado:
// 1) toda URL do sitemap é alcançável por links HTML a partir da página inicial;
// 2) FAQ visível e JSON-LD nunca saem com pergunta ou resposta em branco;
// 3) e-mail no <body> fica dentro de <!--email_off--> (senão a Cloudflare cria o link /cdn-cgi/l/email-protection, que dá 404);
// 4) cargo de edital listado no portal com apostila no site tem link na página da cidade (à venda ou como página de arquivo);
// 5) meta description cortada não termina em preposição solta.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cn = require('../lib/concursos.js');

const ROOT = path.join(__dirname, '..');
const PUB = path.join(ROOT, 'public');
const ORIGIN = 'https://www.concursotrilhaaprova.online';
const HOSTS = new Set(['www.concursotrilhaaprova.online', 'concursotrilhaaprova.online']);

function norm(href) {
  if (/^(mailto:|tel:|javascript:|#|data:)/i.test(href)) return null;
  let u;
  try { u = new URL(href.replace(/&amp;/g, '&'), ORIGIN + '/'); } catch { return null; }
  if (!HOSTS.has(u.host)) return null;
  let p = u.pathname.replace(/\.html$/, '').replace(/\/index$/, '/');
  if (p !== '/') p = p.replace(/\/$/, '');
  return ORIGIN + p;
}
function arquivo(url) {
  const p = url.slice(ORIGIN.length) || '/';
  if (p === '/') return path.join(PUB, 'index.html');
  const a = path.join(PUB, p + '.html');
  return fs.existsSync(a) ? a : path.join(PUB, p, 'index.html');
}
const sitemap = [...fs.readFileSync(path.join(PUB, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(m => norm(m[1])).filter(u => u && !/\.(pdf|jpe?g|png|webp|xml|txt|md|json)$/i.test(u));
const html = {};
for (const u of sitemap) { const f = arquivo(u); html[u] = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; }
const corpo = h => h.slice(Math.max(0, h.indexOf('<body')));
const semBlocos = h => corpo(h).replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--email_off-->[\s\S]*?<!--\/email_off-->/gi, ' ');
const texto = h => semBlocos(h).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');

test('toda URL do sitemap tem arquivo HTML gerado', () => {
  assert.deepEqual(sitemap.filter(u => html[u] === null), []);
});

test('toda URL do sitemap é alcançável por links HTML a partir da página inicial', () => {
  const raiz = ORIGIN + '/';
  assert.ok(html[raiz], 'página inicial fora do sitemap');
  const visto = new Set([raiz]);
  const fila = [raiz];
  while (fila.length) {
    const u = fila.shift();
    for (const m of html[u].matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) {
      const d = norm(m[1]);
      if (d && d in html && !visto.has(d)) { visto.add(d); fila.push(d); }
    }
  }
  assert.deepEqual(sitemap.filter(u => !visto.has(u)), [], 'URLs do sitemap sem caminho a partir da home');
});

test('FAQ: JSON-LD e HTML visível sem pergunta ou resposta em branco', () => {
  const ruins = [];
  const walk = (o, f) => { if (Array.isArray(o)) o.forEach(x => walk(x, f)); else if (o && typeof o === 'object') { f(o); Object.values(o).forEach(x => walk(x, f)); } };
  for (const u of sitemap) {
    const h = html[u];
    if (/<summary>\s*<h3>\s*<\/h3>\s*<\/summary>/.test(h)) ruins.push(u + ' (pergunta visível vazia)');
    const visivel = texto(h);
    for (const m of h.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      walk(JSON.parse(m[1]), n => {
        if (n['@type'] !== 'FAQPage') return;
        for (const q of n.mainEntity || []) {
          const nome = String(q.name || '').trim();
          const resp = String((q.acceptedAnswer && q.acceptedAnswer.text) || '').trim();
          if (!nome || !resp) ruins.push(u + ' (JSON-LD sem name/text)');
          else if (!visivel.includes(nome.slice(0, 50))) ruins.push(u + ' (pergunta do JSON-LD não aparece na página): ' + nome.slice(0, 60));
        }
      });
    }
  }
  assert.deepEqual(ruins, []);
});

test('e-mail no corpo da página fica fora da ofuscação da Cloudflare', () => {
  const ruins = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!['assets', 'amostras', 'gsc'].includes(e.name)) walk(p); return; }
    if (!e.name.endsWith('.html')) return;
    const resto = semBlocos(fs.readFileSync(p, 'utf8'));
    if (/mailto:/i.test(resto) || /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(resto.replace(/<[^>]*>/g, ' '))) ruins.push(path.relative(PUB, p));
  });
  walk(PUB);
  assert.deepEqual(ruins, []);
});

test('apostila de edital do portal tem link na página da cidade', () => {
  const hoje = new Date().toISOString().slice(0, 10);
  const faltam = [];
  for (const e of JSON.parse(fs.readFileSync(path.join(ROOT, 'content/concursos.json'), 'utf8'))) {
    const c = cn.normalize(e, hoje);
    const f = path.join(PUB, c.path + '.html');
    if (!fs.existsSync(f)) continue;
    const pagina = fs.readFileSync(f, 'utf8');
    for (const slug of e.produtos || []) {
      if (!fs.existsSync(path.join(PUB, 'apostilas', slug + '.html'))) continue;
      if (!pagina.includes(`href="/apostilas/${slug}"`)) faltam.push(`${c.path} -> /apostilas/${slug}`);
    }
  }
  assert.deepEqual(faltam, []);
});

test('meta description não termina em preposição solta', () => {
  const ruins = sitemap.filter(u => {
    const m = /<meta name="description" content="([^"]*)"/.exec(html[u]);
    return m && /\s(de|do|da|dos|das|e|em|para|a|o|com)\.$/i.test(m[1]);
  });
  assert.deepEqual(ruins, []);
});
