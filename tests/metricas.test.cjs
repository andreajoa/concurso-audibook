const test = require('node:test');
const assert = require('node:assert/strict');
const { limpar, resumir, origemDe } = require('../lib/metricas');

const req = { headers: { 'x-vercel-ip-city': 'Jo%C3%A3o%20Pessoa', 'x-vercel-ip-country-region': 'pb', 'x-vercel-ip-country': 'BR' } };
const V1 = '11111111-1111-4111-8111-111111111111', V2 = '22222222-2222-4222-8222-222222222222';

test('limpar aceita evento válido e preenche cidade, UF e origem', () => {
  const e = limpar({ kind: 'tool_use', id: 'cronograma', action: 'gerar', visitor_id: V1, referrer: 'https://www.google.com/', device: 'mobile', path: '/ferramentas/cronograma?x=1' }, req, 0);
  assert.equal(e.k, 'tool_use'); assert.equal(e.c, 'João Pessoa'); assert.equal(e.uf, 'PB'); assert.equal(e.o, 'Google'); assert.equal(e.p, '/ferramentas/cronograma');
});

test('limpar recusa tipo desconhecido, id inválido e visitante de QA', () => {
  assert.equal(limpar({ kind: 'hack', id: 'x1', visitor_id: V1 }, req), null);
  assert.equal(limpar({ kind: 'tool_use', id: '<script>', visitor_id: V1 }, req), null);
  assert.equal(limpar({ kind: 'tool_use', id: 'edital', visitor_id: 'qa-teste-1234' }, req), null);
});

test('origemDe: utm > domínio > direto', () => {
  assert.equal(origemDe('ig', ''), 'Instagram');
  assert.equal(origemDe('', 'https://chatgpt.com/'), 'ChatGPT');
  assert.equal(origemDe('', 'https://concursotrilhaaprova.online/x'), 'Direto');
  assert.equal(origemDe('', ''), 'Direto');
});

test('resumir separa abrir de usar, mede retorno e conversão', () => {
  const dia = d => Date.parse(`2026-12-0${d}T15:00:00Z`);
  const ev = [
    { t: dia(1), k: 'tool_open', id: 'cronograma', v: V1, o: 'Google', c: 'Sumé', uf: 'PB' },
    { t: dia(1), k: 'tool_use', id: 'cronograma', a: 'gerar', v: V1, o: 'Google', c: 'Sumé', uf: 'PB' },
    { t: dia(2), k: 'tool_use', id: 'cronograma', a: 'gerar', v: V1, o: 'Google', c: 'Sumé', uf: 'PB' },
    { t: dia(3), k: 'compra', id: 'apostila', v: V1 },
    { t: dia(4), k: 'tool_open', id: 'edital', v: V2, o: 'Direto' },
    { t: dia(4), k: 'ad_view', id: 'plus', v: V2 },
    { t: dia(4), k: 'ad_click', id: 'plus', v: V2 }
  ];
  const r = resumir(ev, { hoje: '2026-12-04', dias: 7 });
  assert.equal(r.resumo.pessoas, 1);
  assert.equal(r.resumo.abriram, 2);
  assert.equal(r.resumo.compra, 1);
  const cron = r.ferramentas.find(f => f.id === 'cronograma');
  assert.equal(cron.usaram, 1); assert.equal(cron.voltaram, 1); assert.equal(cron.usos, 2);
  assert.equal(r.ferramentas.find(f => f.id === 'edital').usaram, 0);
  assert.deepEqual(r.retorno.find(x => x.dias === 1), { dias: 1, elegiveis: 1, voltaram: 1, taxa: 100 });
  assert.equal(r.origens[0].origem, 'Google');
  assert.equal(r.locais[0].local, 'Sumé · PB');
  assert.deepEqual(r.anuncios[0], { id: 'plus', viram: 1, cliques: 1, pessoas_clicaram: 1, taxa: 100 });
  assert.equal(r.diario.length, 7);
});
