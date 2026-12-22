const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs');
const rd = require('../lib/radar'), { UF_NOMES } = require('../lib/concursos');
const radar = JSON.parse(fs.readFileSync('content/radar-concursos.json', 'utf8'));
test('radar: cada linha tem UF, órgão, nível e datas válidas, sem repetição', () => {
  const vistos = new Set();
  for (const i of radar.itens) {
    assert.ok(i.uf === 'BR' || UF_NOMES[i.uf], i.orgao);
    assert.ok(i.orgao && i.nivel.length && /^\d{4}-\d\d-\d\d$/.test(i.fim), i.orgao);
    if (i.inicio) assert.ok(i.inicio <= i.fim, i.orgao);
    if (i.prova) assert.ok(i.prova > i.fim, i.orgao);
    const k = [i.orgao, i.cargos, i.taxa, i.fim].join('|');
    assert.ok(!vistos.has(k), 'repetido: ' + k); vistos.add(k);
  }
});
test('radar: concurso vencido sai da lista', () => {
  assert.deepEqual(rd.ativos({ itens: [{ fim: '2027-01-04' }, { fim: '2027-01-05' }] }, '2027-01-05'), [{ fim: '2027-01-05' }]);
});
test('radar: concurso suspenso do Governo do Maranhão fica fora', () => {
  assert.ok(!radar.itens.some(i => i.uf === 'MA' && /SEDUC|SEAD|AGED|DETRAN|SEPLAN/i.test(i.orgao)));
});
