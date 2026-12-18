const { chromium } = require('playwright');
const B = 'https://www.concursotrilhaaprova.online';
const P = ['/', '/concursos', '/concursos/go/aparecida-de-goiania', '/concursos/sp/santos', '/apostilas/pm-sp-aluno-soldado-2027', '/apostilas/agente-de-portaria-ibam-santos-2026',
  '/apostilas/portugues-completo-concursos', '/apostilas/informatica-para-concursos', '/banco-de-questoes/ebserh26', '/materias/como-ler-um-edital-de-concurso-sem-perder-nada-importante', '/apostilas-para-concurso', '/ferramentas/cronograma-de-estudos'];
(async () => {
  const br = await chromium.launch();
  for (const w of [320, 390, 1366]) {
    const ctx = await br.newContext({ viewport: { width: w, height: 900 }, isMobile: w < 800, userAgent: w < 800 ? 'Mozilla/5.0 (Linux; Android 10) Mobile TrilhaAudit' : undefined });
    for (const p of P) {
      const pg = await ctx.newPage(); const errs = [];
      pg.on('pageerror', e => errs.push(String(e).slice(0, 120)));
      pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)); });
      const r = await pg.goto(B + p, { waitUntil: 'networkidle', timeout: 60000 }).catch(e => null);
      const m = await pg.evaluate(() => {
        const de = document.documentElement;
        const over = [...document.querySelectorAll('body *')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > de.clientWidth + 2; }).slice(0, 3).map(e => e.tagName + '.' + (e.className || '').toString().slice(0, 30));
        const imgs = [...document.images]; const broken = imgs.filter(i => i.complete && i.naturalWidth === 0 && !i.loading?.includes('lazy')).map(i => i.src.slice(-60));
        const h1 = [...document.querySelectorAll('h1')].map(h => h.innerText.trim().slice(0, 70));
        const emptyH = [...document.querySelectorAll('h1,h2,h3')].filter(h => !h.innerText.trim()).length;
        return { sw: de.scrollWidth, cw: de.clientWidth, over, broken, links: document.querySelectorAll('a[href]').length, h1, emptyH };
      });
      console.log(`${w}px ${r ? r.status() : 'ERR'} ${p} overflow=${m.sw > m.cw + 1 ? m.sw - m.cw + 'px ' + m.over.join(',') : 'nao'} imgs_quebradas=${m.broken.length} links=${m.links} h1=${m.h1.length} titulos_vazios=${m.emptyH} erros=${errs.length ? errs.join(' | ') : 0}`);
      await pg.close();
    }
    await ctx.close();
  }
  await br.close();
})();
