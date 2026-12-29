const test = require('node:test');
const assert = require('node:assert');
const { sellable } = require('../lib/exam-watch');
const { buildTaxonomyHubs } = require('../lib/taxonomy');

const DEPOIS = new Date('2027-04-12T15:00:00Z');

test('concurso suspenso não sai de venda quando a data do edital antigo passa', () => {
  const p = { active: true, exam: { date: '2027-04-04', suspended: true } };
  assert.strictEqual(sellable(p, DEPOIS), true);
  assert.strictEqual(sellable({ ...p, active: false }, DEPOIS), false);
  assert.strictEqual(sellable({ active: true, exam: { date: '2027-04-04' } }, DEPOIS), false);
});

test('página de categoria já publicada continua quando as provas passam', () => {
  const catalog = Object.values(require('../products/catalog.json')).filter(p => p.kind !== 'simulados');
  const abertos = catalog.filter(p => sellable(p, DEPOIS)), arquivo = catalog.filter(p => !sellable(p, DEPOIS));
  const hoje = buildTaxonomyHubs(catalog.filter(p => sellable(p, new Date('2026-12-29T15:00:00Z')))).allHubs.map(h => h.path);
  const publicadas = new Set(hoje);
  const depois = buildTaxonomyHubs(abertos, arquivo, x => publicadas.has(x)).allHubs;
  assert.deepStrictEqual(hoje.filter(x => !depois.some(h => h.path === x)), []);
  for (const h of depois) assert.ok(h.items.length || (h.arquivo.length && h.complementary.length), h.path + ' ficou vazia');
});

test('sem página publicada, categoria abaixo do mínimo não é criada', () => {
  const p = { slug: 'x', contest: 'Prefeitura', examBoard: 'ITAME', audience: '', name: 'X', storefront: { concurso: {} } };
  assert.strictEqual(buildTaxonomyHubs([], [p]).allHubs.length, 0);
});
