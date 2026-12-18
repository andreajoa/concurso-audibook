const { chromium } = require('playwright'); const fs = require('fs');
const UA = 'TrilhaAprovaSiteAudit/1.0 (+https://www.concursotrilhaaprova.online)';
(async () => {
  const br = await chromium.launch(); const ctx = await br.newContext({ userAgent: UA });
  const save = async (name, url) => { try { const r = await ctx.request.get(url, { timeout: 90000 }); const b = await r.body(); fs.writeFileSync('pdfs/' + name + '.pdf', b); console.log('PDF', name, r.status(), b.length, r.headers()['content-type']); } catch (e) { console.log('PDF', name, 'ERRO', String(e).slice(0, 120)); } };
  await save('aparecida-compl2', 'https://sistemas.institutoverbena.ufg.br/2026/concurso-prefeitura-aparecida-de-goiania-educacao/sistema/arquivos/editais/Edital_Complementar_N%C2%BA_2_Concurso_P%C3%BAblico_da_Secretaria_de_Educa%C3%A7%C3%A3o_da_Prefeitura_Municipal_de_Aparecida_de_Goi%C3%A2nia-GO_3.pdf');
  await save('aparecida-consolidado2', 'https://sistemas.institutoverbena.ufg.br/2026/concurso-prefeitura-aparecida-de-goiania-educacao/sistema/arquivos/editais/Edital_Consolidado_Concurso_P%C3%BAblico_da_Secretaria_de_Educa%C3%A7%C3%A3o_da_Prefeitura_Municipal_de_Aparecida_de_Goi%C3%A2nia-GO_2.pdf');
  await save('santos-do-20261204', 'https://diariooficial.santos.sp.gov.br/edicoes/inicio/download/2026-12-04');
  const pg = await ctx.newPage();
  await pg.goto('https://concursos.policiamilitar.sp.gov.br/concursos/edital-dp-4-321-26-concurso-para-aluno-soldado-pm/', { waitUntil: 'networkidle', timeout: 60000 });
  const pdfs = await pg.$$eval('a', as => as.map(a => [a.innerText.trim().slice(0, 80), a.href]).filter(([t, h]) => /\.pdf/i.test(h)));
  console.log('PMSP_PDFS', pdfs.length, JSON.stringify(pdfs.slice(0, 6)));
  const ed = pdfs.find(([t, h]) => /edital/i.test(t + h) && !/retifica|resultado|convoca/i.test(t)) || pdfs[0];
  if (ed) await save('pmsp-edital', ed[1]);
  await br.close();
})();
