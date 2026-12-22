/**
 * Radar nacional: lista resumida dos concursos com inscrição aberta ou por abrir.
 * As fichas de content/concursos.json vêm do edital; o radar vem de levantamento em
 * notícias e diz isso na página. Quem já passou do prazo sai no build e no navegador.
 */
const { UF_NOMES, brDate, slugify } = require('./concursos');
const EM = { AC: 'no', AL: 'em', AP: 'no', AM: 'no', BA: 'na', CE: 'no', DF: 'no', ES: 'no', GO: 'em', MA: 'no', MT: 'em', MS: 'em', MG: 'em', PA: 'no', PB: 'na', PR: 'no', PE: 'em', PI: 'no', RJ: 'no', RN: 'no', RS: 'no', RO: 'em', RR: 'em', SC: 'em', SP: 'em', SE: 'em', TO: 'no' };
const noEstado = uf => `${EM[uf] || 'em'} ${UF_NOMES[uf]}`;
const ativos = (radar, hoje) => radar.itens.filter(i => i.fim >= hoje);
const teto = i => Math.max(0, ...(String(i.salario).match(/[\d.]+,\d\d/g) || []).map(v => Number(v.replace(/\./g, '').replace(',', '.'))));
const somaVagas = l => l.reduce((s, i) => s + (i.vagas || 0), 0);
const prazo = i => i.inicio ? `de ${brDate(i.inicio)} a ${brDate(i.fim)}` : `até ${brDate(i.fim)}`;
const nome = i => i.orgao + (i.cargos ? ` (${i.cargos})` : '');
const lista = l => l.length < 2 ? l.join('') : l.slice(0, -1).join('; ') + ' e ' + l.at(-1);

/** Perguntas com resposta calculada da própria lista: nada é escrito à mão. */
function perguntas(uf, itens) {
  const onde = uf ? noEstado(uf) : 'no Brasil', out = [];
  const maior = itens.filter(teto).sort((a, b) => teto(b) - teto(a))[0];
  const medio = itens.filter(i => i.nivel.includes('Médio'));
  const proximos = itens.slice(0, 3);
  const mais = itens.filter(i => i.vagas).sort((a, b) => b.vagas - a.vagas).slice(0, 3);
  out.push({ q: `Quais concursos ${onde} fecham a inscrição primeiro?`, a: `${lista(proximos.map(i => `${nome(i)}, inscrição ${prazo(i)}`))}.` });
  if (mais.length) out.push({ q: `Qual concurso ${onde} tem mais vagas em 2027?`, a: `${lista(mais.map(i => `${nome(i)}, com ${i.vagas.toLocaleString('pt-BR')} ${i.vagas === 1 ? 'vaga' : 'vagas'}`))}.` });
  if (medio.length) out.push({ q: `Tem concurso de nível médio ${onde} com inscrição em janeiro ou fevereiro de 2027?`, a: `Sim. ${medio.length === 1 ? 'Há 1 seleção' : `São ${medio.length} seleções`} com cargo de nível médio, entre elas ${lista(medio.slice(0, 4).map(nome))}. Confira os requisitos do cargo no edital.` });
  if (maior) out.push({ q: `Qual concurso ${onde} paga mais?`, a: `Nesta lista, ${nome(maior)}, com salário de ${maior.salario}. O valor varia conforme o cargo e a jornada.` });
  return out;
}

module.exports = { ativos, teto, somaVagas, prazo, nome, noEstado, perguntas, slugify };
