const { chromium } = require('playwright');
const UA = 'TrilhaAprovaSiteAudit/1.0 (+https://www.concursotrilhaaprova.online)';
(async () => {
  const br = await chromium.launch(); const ctx = await br.newContext({ userAgent: UA });
  const show = async (nome, url, pats) => {
    const pg = await ctx.newPage();
    try {
      const r = await pg.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
      const t = (await pg.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
      console.log(`== ${nome} status=${r && r.status()} len=${t.length} titulo=${(await pg.title()).slice(0, 90)}`);
      for (const p of pats) { const re = new RegExp(p, 'gi'); let m, n = 0; while ((m = re.exec(t)) && n < 3) { console.log(`  [${p}] …${t.slice(Math.max(0, m.index - 160), m.index + 200)}…`); n++; } if (!n) console.log(`  [${p}] 0`); }
      if (nome === 'pmsp') { const links = await pg.$$eval('a', as => as.map(a => [a.innerText.trim().slice(0, 70), a.href]).filter(([t, h]) => /comunicado|retifica|prorroga|DP-?\d+/i.test(t + h))); console.log('  LINKS', JSON.stringify(links.slice(0, 10))); }
    } catch (e) { console.log(`== ${nome} ERRO ${String(e).slice(0, 140)}`); }
    await pg.close();
  };
  await show('doe-dp34', 'https://doe.sp.gov.br/executivo/secretaria-da-seguranca-publica/comunicado-n-dp-34-321-26-20261126133616191662315606', ['07/01/2027', '08/01/2027', 'prorroga', 'inscri[çc][õo]es', 'DP-4/321/26']);
  await show('pmsp', 'https://concursos.policiamilitar.sp.gov.br/concursos/edital-dp-4-321-26-concurso-para-aluno-soldado-pm/', ['07/01/2027', '22/12/2026', 'prorroga', 'inscri[çc]', 'vagas', 'R\\$ ?110']);
  await br.close();
})();
