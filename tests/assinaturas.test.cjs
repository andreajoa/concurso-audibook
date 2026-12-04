/**
 * Trilha Plus no R2: quem assinou, a chave, o bônus de quem compra apostila e o caderno guardado.
 * O R2 é trocado por um mapa em memória com ETag, para testar a regra e não a rede.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const loja = require('../lib/assinaturas');

function memoria() {
  const m = new Map(); let n = 0;
  return {
    m,
    async ler(k) { return m.has(k) ? { valor: JSON.parse(m.get(k).v), etag: m.get(k).e } : null; },
    async gravar(k, v, { seEtag, seNovo } = {}) {
      if (seNovo && m.has(k)) return false;
      if (seEtag && (!m.has(k) || m.get(k).e !== seEtag)) return false;
      m.set(k, { v: JSON.stringify(v), e: '"e' + (++n) + '"' }); return true;
    }
  };
}
test.afterEach(() => loja.usarArmazenamento(null));

test('assinatura paga cria chave, e a chave não muda quando renova', async () => {
  loja.usarArmazenamento(memoria());
  const a = await loja.registrar({ email: 'QA-Plus@Example.com', subscription: 'sub_1', status: 'ativa', valeAte: '2099-01-01T00:00:00Z' });
  assert.match(a.chave, /^[a-f0-9]{48}$/);
  const b = await loja.registrar({ email: 'qa-plus@example.com', subscription: 'sub_1', status: 'ativa', valeAte: '2099-02-01T00:00:00Z' });
  assert.equal(b.chave, a.chave);
  assert.equal((await loja.pessoaPorChave(a.chave)).email, 'qa-plus@example.com');
  const c = await loja.atualizarPorAssinatura('sub_1', 'encerrada', '2020-01-01T00:00:00Z');
  assert.equal(loja.ativa(c), false);
});

test('bônus de quem compra apostila: 30 dias, uma vez por compra, sem encurtar assinatura paga', async () => {
  loja.usarArmazenamento(memoria());
  const b1 = await loja.registrar({ email: 'qa-bonus@example.com', status: 'bonus', origem: 'cs_1' });
  assert.equal(b1.status, 'bonus'); assert.ok(loja.ativa(b1));
  const fim1 = b1.vale_ate;
  const b2 = await loja.registrar({ email: 'qa-bonus@example.com', status: 'bonus', origem: 'cs_1' });
  assert.equal(b2.vale_ate, fim1, 'a mesma compra não renova o bônus');
  await loja.registrar({ email: 'qa-pago@example.com', subscription: 'sub_9', status: 'ativa', valeAte: '2099-01-01T00:00:00Z' });
  const pago = await loja.registrar({ email: 'qa-pago@example.com', status: 'bonus', origem: 'cs_2' });
  assert.equal(pago.status, 'ativa'); assert.equal(pago.vale_ate, '2099-01-01T00:00:00Z');
});

test('caderno: grava só com a revisão lida; outra gravação no meio vira conflito', async () => {
  loja.usarArmazenamento(memoria());
  const p = await loja.registrar({ email: 'qa-cad@example.com', subscription: 'sub_c', status: 'ativa', valeAte: '2099-01-01T00:00:00Z' });
  const r1 = await loja.puxarCaderno(p.chave);
  assert.deepEqual(r1.estado, { versao: 1, itens: [] });
  assert.equal((await loja.gravarCaderno(p.chave, { versao: 1, itens: [1] }, r1.revisao)).ok, true);
  const r2 = await loja.puxarCaderno(p.chave);
  assert.equal((await loja.gravarCaderno(p.chave, { versao: 1, itens: [2] }, r1.revisao)).motivo, 'conflito');
  assert.equal((await loja.gravarCaderno(p.chave, { versao: 1, itens: [1, 2] }, r2.revisao)).ok, true);
  assert.deepEqual((await loja.puxarCaderno(p.chave)).estado.itens, [1, 2]);
});

test('chave desconhecida e assinatura vencida não abrem o caderno', async () => {
  loja.usarArmazenamento(memoria());
  assert.equal((await loja.puxarCaderno('b'.repeat(48))).motivo, 'chave');
  const p = await loja.registrar({ email: 'qa-venc@example.com', subscription: 'sub_v', status: 'ativa', valeAte: '2020-01-01T00:00:00Z' });
  assert.equal((await loja.puxarCaderno(p.chave)).motivo, 'inativa');
});
