const { chromium } = require('playwright');
const B = process.env.BASE || 'http://127.0.0.1:4173';
const P = (process.env.PAGES || '/,/ferramentas,/concursos,/concursos/sp/santos,/concursos/sp/matao,/banco-de-questoes,/banco-de-questoes/ebserh26,/apostilas/secretario-de-unidade-escolar-ibam-santos-2026').split(',');
(async () => {
  const br = await chromium.launch(); let falhas = 0;
  for (const w of [320, 390, 1366]) {
    const ctx = await br.newContext({ viewport: { width: w, height: 900 }, isMobile: w < 800, javaScriptEnabled: process.env.NOJS ? false : true });
    for (const p of P) {
      const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e).slice(0, 100)));
      const r = await pg.goto(B + p, { waitUntil: 'load', timeout: 60000 });
      const m = await pg.evaluate(() => {
        const de = document.documentElement;
        const vazios = [...document.querySelectorAll('h1,h2,h3')].filter(h => !h.innerText.trim() && !h.querySelector('img[alt]')).length;
        const faq = [...document.querySelectorAll('.faq-item summary')].filter(s => !s.innerText.trim()).length;
        return { over: de.scrollWidth - de.clientWidth, vazios, faq, broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.loading !== 'lazy').length };
      });
      const ok = r && r.status() === 200 && m.over <= 1 && !m.vazios && !m.faq && !m.broken && !errs.length;
      if (!ok) falhas++;
      console.log(`${ok ? 'OK ' : 'FALHA'} ${w}px ${r && r.status()} ${p} overflow=${m.over} titulos_vazios=${m.vazios} faq_vazio=${m.faq} img_quebrada=${m.broken} erros=${errs.length}`);
      await pg.close();
    }
    await ctx.close();
  }
  await br.close(); process.exit(falhas ? 1 : 0);
})();
