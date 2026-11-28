// Auditoria de responsividade: abre cada página em várias larguras (celular → monitor)
// e mede o que vaza para fora da tela ou fica cortado dentro de uma caixa.
// Uso: node scripts/responsive-audit.mjs            (serve public/ localmente, com cleanUrls)
//      AUDIT_BASE=https://www.concursotrilhaaprova.online node scripts/responsive-audit.mjs
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';

const root = path.resolve('public');
const OUT = path.resolve('responsive-artifacts');
fs.mkdirSync(OUT, { recursive: true });

const WIDTHS = (process.env.AUDIT_WIDTHS || '320,360,375,390,414,768,834,1024,1280,1366,1440,1920')
  .split(',').map(Number);
const SHOT_WIDTHS = new Set([360, 768, 1440]);

function listPages() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!['assets', 'amostras', 'gsc'].includes(e.name)) walk(p); continue; }
      if (!e.name.endsWith('.html')) continue;
      let rel = '/' + path.relative(root, p).split(path.sep).join('/');
      rel = rel.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
      out.push(rel === '' ? '/' : rel);
    }
  };
  walk(root);
  const extra = (process.env.AUDIT_EXTRA || '').split(',').filter(Boolean);
  const only = process.env.AUDIT_ONLY ? new RegExp(process.env.AUDIT_ONLY) : null;
  return [...new Set([...out, ...extra])].filter((u) => !only || only.test(u)).sort();
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.json': 'application/json',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain', '.xml': 'application/xml' };
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const tries = [u, u + '.html', path.posix.join(u, 'index.html')];
      for (const t of tries) {
        const f = path.join(root, t);
        if (f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile()) {
          res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
          return fs.createReadStream(f).pipe(res);
        }
      }
      if (u.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{}'); }
      res.writeHead(404); res.end('nf');
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// roda dentro da página
function measure() {
  const vw = window.innerWidth;
  const doc = document.documentElement;
  const sel = (el) => {
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && parts.length < 4; n = n.parentElement) {
      let s = n.tagName.toLowerCase();
      if (n.id) { s += '#' + n.id; parts.unshift(s); break; }
      const c = [...n.classList].slice(0, 2).join('.');
      if (c) s += '.' + c;
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  const visible = (el, cs) => cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity !== 0;
  const inFixed = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const clippedBy = (el) => {
    for (let n = el.parentElement; n && n !== document.body && n !== doc; n = n.parentElement) {
      const ox = getComputedStyle(n).overflowX;
      if (ox !== 'visible') return n;
    }
    return null;
  };
  const docOverflow = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;
  const bodyOX = getComputedStyle(document.body).overflowX + '/' + getComputedStyle(doc).overflowX;
  const offenders = [];
  const diag = [];
  const scrollers = [];
  const all = document.body.querySelectorAll('*');
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (!visible(el, cs)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // caixas com rolagem horizontal escondendo conteúdo
    if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 4) {
      const isCarousel = cs.scrollSnapType !== 'none' || /carousel|slider|rail|strip|track|scroller|marquee|chips|tabs|nav|menu/i.test(el.className + ' ' + (el.parentElement?.className || ''));
      scrollers.push({ sel: sel(el), hidden: el.scrollWidth - el.clientWidth, hasTable: !!el.querySelector('table'), isCarousel });
    }
    if (r.right > vw + 1 || r.left < -1) {
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      if (r.right < -500 || r.left > vw + 500 || el.closest('[aria-hidden="true"],.form-trap,.visually-hidden,.sr-only')) continue; // armadilha anti-robô / leitor de tela
      if (diag.length < 6 && r.right > vw + 1) diag.push(sel(el) + ` [${Math.round(r.left)}..${Math.round(r.right)}]` + (inFixed(el) ? ' fixed' : '') + (clippedBy(el) ? ' clip:' + sel(clippedBy(el)).split(' > ').pop() : ''));
      const clip = clippedBy(el);
      if (clip) continue; // o pai já recorta/rola: reportado como scroller se for o caso
      if (inFixed(el)) continue;
      offenders.push({ el, sel: sel(el), right: Math.round(r.right), left: Math.round(r.left), w: Math.round(r.width) });
    }
  }
  // só o offender mais externo de cada cadeia
  const set = new Set(offenders.map((o) => o.el));
  const outer = offenders.filter((o) => { for (let n = o.el.parentElement; n; n = n.parentElement) if (set.has(n)) return false; return true; })
    .map(({ el, ...rest }) => rest);
  // texto pequeno demais no celular
  let tiny = 0; const tinySamples = [];
  if (vw <= 480) {
    for (const el of all) {
      if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 2)) continue;
      const cs = getComputedStyle(el);
      if (!visible(el, cs)) continue;
      const fs = parseFloat(cs.fontSize);
      const r = el.getBoundingClientRect();
      if (fs > 0 && fs < 11 && r.width > 0) { tiny++; if (tinySamples.length < 3) tinySamples.push(sel(el) + ' ' + fs + 'px'); }
    }
  }
  // rastreio: o elemento mais profundo cujo conteúdo (inclusive ::before/::after) passa da tela sem nada recortando
  if (docOverflow > 1) {
    const cands = [];
    for (const el of all) {
      const cs = getComputedStyle(el);
      if (!visible(el, cs) || cs.position === 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      const ext = cs.overflowX === 'visible' ? r.left + el.scrollWidth : r.right;
      if ((ext > vw + 1 || r.right > vw + 1) && !clippedBy(el) && !inFixed(el)) cands.push(el);
    }
    const cs2 = new Set(cands);
    const deep = cands.filter((el) => ![...el.querySelectorAll('*')].some((d) => cs2.has(d)));
    for (const el of deep.slice(0, 4)) {
      const b = getComputedStyle(el, '::before'), a = getComputedStyle(el, '::after');
      diag.unshift('DEEP ' + sel(el) + ` sw=${el.scrollWidth} cw=${el.clientWidth} r=${Math.round(el.getBoundingClientRect().right)}` + (b.content !== 'none' ? ` ::before(${b.position},w=${b.width},l=${b.left},r=${b.right})` : '') + (a.content !== 'none' ? ` ::after(${a.position},w=${a.width},l=${a.left},r=${a.right})` : ''));
    }
  }
  return { docOverflow, bodyOX, diag: docOverflow > 1 ? diag : [], offenders: outer.slice(0, 8), offenderCount: outer.length, scrollers: scrollers.slice(0, 8), tiny, tinySamples };
}

const pages = listPages();
let base = process.env.AUDIT_BASE;
let server;
if (!base) { const s = await serve(); server = s.srv; base = s.base; }
const isLocal = base.startsWith('http://127.0.0.1');
console.log(`Auditando ${pages.length} páginas × ${WIDTHS.length} larguras em ${base}`);

const browser = await chromium.launch();
const results = [];
const CONC = Number(process.env.AUDIT_CONC || 4);
let idx = 0;
async function worker() {
  const ctx = await browser.newContext({ viewport: { width: WIDTHS[0], height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  if (isLocal) await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => (r.request().resourceType() === 'stylesheet' && /fonts\.googleapis/.test(r.request().url())) ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('cookie-consent', 'essential'); localStorage.setItem('ta-cookie-consent', 'essential'); } catch {} });
  const page = await ctx.newPage();
  while (idx < pages.length) {
    const url = pages[idx++];
    try {
      await page.setViewportSize({ width: WIDTHS[0], height: 900 });
      await page.goto(base + url, { waitUntil: 'load', timeout: 45000 });
      await page.waitForTimeout(400);
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: w < 700 ? 800 : 900 });
        await page.waitForTimeout(120);
        const m = await page.evaluate(measure);
        results.push({ url, w, ...m });
        const bad = m.docOverflow > 1 || m.offenderCount > 0 || m.scrollers.some((s) => s.hasTable || (!s.isCarousel && w >= 1024));
        if (bad && SHOT_WIDTHS.has(w) && results.filter((r) => r.shot).length < 60) {
          const name = (url.replace(/[^a-z0-9]+/gi, '_') || 'home') + `_${w}.png`;
          await page.screenshot({ path: path.join(OUT, name), fullPage: false }).catch(() => {});
          results[results.length - 1].shot = name;
        }
      }
    } catch (e) {
      results.push({ url, w: 0, error: String(e).slice(0, 200) });
    }
  }
  await ctx.close();
}
await Promise.all(Array.from({ length: CONC }, worker));
// prints de conferência: AUDIT_SHOTS="url@largura@seletor;..."
if (process.env.AUDIT_SHOTS) {
  const ctx = await browser.newContext({ deviceScaleFactor: 1, reducedMotion: 'reduce' });
  if (isLocal) await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  for (const item of process.env.AUDIT_SHOTS.split(';').filter(Boolean)) {
    const [url, w, selector] = item.split('@');
    await page.setViewportSize({ width: +w, height: +w < 700 ? 800 : 900 });
    await page.goto(base + url, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(500);
    const name = 'shot_' + (url.replace(/[^a-z0-9]+/gi, '_') || 'home') + '_' + w + '.png';
    const loc = selector ? page.locator(selector).first() : null;
    if (loc && await loc.count()) {
      await loc.scrollIntoViewIfNeeded();
      const box = await loc.boundingBox();
      await page.screenshot({ path: path.join(OUT, name), fullPage: true, clip: { x: 0, y: box.y + (await page.evaluate(() => scrollY)), width: +w, height: Math.min(box.height, 1600) } }).catch((e) => console.log('shot fail', name, String(e).slice(0, 120)));
    } else await page.screenshot({ path: path.join(OUT, name) });
  }
  await ctx.close();
}
await browser.close();
server?.close();

fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 1));
// resumo legível
const fails = [];
const warns = [];
for (const r of results) {
  if (r.error) { fails.push(`${r.url} ERRO ${r.error}`); continue; }
  if (r.docOverflow > 1) fails.push(`${r.url} @${r.w}px página rola na horizontal (+${r.docOverflow}px) ← ${r.offenders.map((o) => `${o.sel} [${o.left}..${o.right}]`).join(' | ') || 'diag: ' + (r.diag || []).join(' | ')}`);
  else if (r.offenderCount) fails.push(`${r.url} @${r.w}px conteúdo cortado fora da tela (overflow-x ${r.bodyOX}) ← ${r.offenders.map((o) => `${o.sel} [${o.left}..${o.right}]`).join(' | ')}`);
  for (const s of r.scrollers) {
    if (s.hasTable) fails.push(`${r.url} @${r.w}px tabela com ${s.hidden}px escondidos na rolagem ← ${s.sel}`);
    else if (!s.isCarousel && r.w >= 1024) warns.push(`${r.url} @${r.w}px caixa rolável no desktop (${s.hidden}px) ← ${s.sel}`);
  }
  if (r.tiny > 0) warns.push(`${r.url} @${r.w}px ${r.tiny} textos <11px ← ${r.tinySamples.join(' | ')}`);
}
// agrupa linhas iguais por url+motivo para o resumo
const compact = (arr) => {
  const map = new Map();
  for (const line of arr) {
    const key = line.replace(/ @\d+px/, '').replace(/[+\d.]+px\)/g, 'Npx)').replace(/\[-?\d+\.\.-?\d+\]/g, '').replace(/\d+px escondidos/, 'Npx escondidos').replace(/\(\d+px\)/, '');
    const w = (line.match(/@(\d+)px/) || [])[1];
    if (!map.has(key)) map.set(key, { line, ws: [] });
    map.get(key).ws.push(w);
  }
  return [...map.values()].map((v) => `${v.line}   [larguras: ${v.ws.join(',')}]`);
};
const F = compact(fails), W = compact(warns);
const summary = `# Auditoria responsiva\n\n${pages.length} páginas × ${WIDTHS.length} larguras (${WIDTHS.join(', ')}).\n\n## Problemas (${F.length})\n${F.map((l) => '- ' + l).join('\n') || 'nenhum'}\n\n## Avisos (${W.length})\n${W.slice(0, 300).map((l) => '- ' + l).join('\n') || 'nenhum'}\n`;
fs.writeFileSync(path.join(OUT, 'SUMMARY.md'), summary);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.slice(0, 900000));
console.log(summary.slice(0, 20000));
if (F.length && process.env.AUDIT_STRICT === '1') process.exit(1);
