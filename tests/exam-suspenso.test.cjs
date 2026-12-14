const test = require('node:test');
const assert = require('node:assert');
const { examStatus, sellable, inscricoesTexto } = require('../lib/exam-watch');
const { dueStep } = require('../lib/recovery');

const p = { slug: 'x', active: true, exam: { date: '2027-04-11', confirmed: false, suspended: true, suspendedTitle: 'Concurso suspenso pelo TCE-MA em 11/12/2026' } };

test('concurso suspenso: painel mostra suspensão, sem contagem regressiva', () => {
  const s = examStatus(p, new Date('2026-12-14T12:00:00Z'));
  assert.strictEqual(s.stage, 'suspenso');
  assert.strictEqual(s.daysLeft, null);
});

test('concurso suspenso continua à venda (o material vale para a prova remarcada)', () => {
  assert.strictEqual(sellable(p, new Date('2026-12-14T12:00:00Z')), true);
});

test('concurso suspenso: e-mail de véspera de prova não dispara', () => {
  const criado = Date.parse('2027-03-20T12:00:00Z') / 1000;
  assert.strictEqual(dueStep(p, criado, new Date('2027-04-01T12:00:00Z')), null);
});

test('inscrições suspensas não viram "encerradas" quando a data antiga passa', () => {
  const t = 'Suspensas pelo TCE-MA em 11/12/2026 (no edital: 05/01/2027 a 04/02/2027)';
  assert.strictEqual(inscricoesTexto(t, '2027-03-01'), t);
});
