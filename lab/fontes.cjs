const { chromium } = require('playwright');
const UA = 'TrilhaAprovaSiteAudit/1.0 (+https://www.concursotrilhaaprova.online)';
const U = [
  ['PM-SP', 'https://concursos.policiamilitar.sp.gov.br/concursos/edital-dp-4-321-26-concurso-para-aluno-soldado-pm/', /inscri|prova|vagas|taxa|exame|prorroga/i],
  ['CEBRASPE-SEAP-PE', 'https://www.cebraspe.org.br/concursos/seap_pe_26', /inscri|prova|vagas|taxa|prorroga|situa/i],
  ['VERBENA', 'https://sistemas.institutoverbena.ufg.br/2026/concurso-prefeitura-aparecida-de-goiania-educacao/', /complementar/i]];
(async () => {
  const br = await chromium.launch(); const ctx = await br.newContext({ userAgent: UA });
  for (const [n, u, re] of U) {
    const pg = await ctx.newPage();
    try {
      const r = await pg.goto(u, { waitUntil: 'networkidle', timeout: 60000 });
      const t = (await pg.innerText('body')).replace(/\s+/g, ' ');
      const lines = t.split(/(?<=[.;:])\s|\s(?=\d{2}\/\d{2}\/\d{4})/).filter(x => re.test(x)).slice(0, 14).map(x => x.slice(0, 200));
      console.log(`== ${n} status=${r && r.status()} chars=${t.length}\n  ` + lines.join('\n  '));
      const links = await pg.$$eval('a', as => as.map(a => [a.innerText.trim().slice(0, 90), a.href]).filter(([t]) => /complementar|retifica|prorroga|edital/i.test(t)).slice(0, 8));
      console.log('  LINKS ' + JSON.stringify(links));
    } catch (e) { console.log(`== ${n} ERRO ${String(e).slice(0, 160)}`); }
    await pg.close();
  }
  const ctx2 = await br.newContext({ viewport: { width: 390, height: 900 } }); const pg = await ctx2.newPage();
  await pg.goto('https://www.concursotrilhaaprova.online/concursos', { waitUntil: 'networkidle' });
  console.log('VAZIO', JSON.stringify(await pg.$$eval('h1,h2,h3', hs => hs.filter(h => !h.innerText.trim()).map(h => h.outerHTML.slice(0, 200)))));
  await br.close();
})();
