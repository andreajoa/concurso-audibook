/**
 * Assinaturas guardadas no R2 (04/12/2026).
 *
 * A primeira versão guardava assinantes e cadernos em tabelas da Neon criadas
 * por uma migração manual (migrations/20260914-caderno-assinatura.sql) que
 * nunca chegou a rodar: o repositório não tem DATABASE_URL. Resultado: o
 * checkout do caderno respondia "indisponível" desde setembro. O R2 já guarda
 * tudo o que é pago no site e tem credenciais no servidor, então assinantes e
 * cadernos passam a morar lá — mesma regra de negócio, sem depender de banco.
 *
 * Objetos (prefixo assinaturas/v1/):
 *   pessoa/<h(email)>.json   quem assinou, chave, plano, status, vale_ate, ids do Stripe
 *   chave/<h(chave)>.json    aponta para a pessoa
 *   sub/<id do Stripe>.json  aponta para a pessoa
 *   caderno/<h(email)>.json  { estado, revisao } — gravação condicional pelo ETag
 *
 * A chave (48 hex) é a identidade, como já era: chega por e-mail e abre o
 * caderno e o Plus em qualquer aparelho. Nunca é girada para quem já tem uma.
 */

const crypto = require('crypto');

const P = 'assinaturas/v1/';
const CHAVE_RE = /^[a-f0-9]{48}$/;
const h = v => crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 40);
const agoraIso = () => new Date().toISOString();

let _s3 = null;
function s3() {
  if (_s3) return _s3;
  const { S3Client } = require('@aws-sdk/client-s3');
  if (!process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) throw new Error('r2_sem_credenciais');
  _s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID || 'dbad4dc0550693a69d5956df7344e001'}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY }
  });
  return _s3;
}
const BALDE = () => process.env.R2_BUCKET || 'apostila';

/** Armazenamento trocável nos testes: { ler(chave) -> {valor, etag}|null, gravar(chave, valor, {seEtag, seNovo}) -> bool }. */
const r2 = {
  async ler(key) {
    const { GetObjectCommand } = require('@aws-sdk/client-s3');
    try {
      const o = await s3().send(new GetObjectCommand({ Bucket: BALDE(), Key: key }));
      return { valor: JSON.parse(await o.Body.transformToString()), etag: o.ETag };
    } catch (e) {
      if (e && (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404)) return null;
      throw e;
    }
  },
  async gravar(key, valor, { seEtag, seNovo } = {}) {
    const { PutObjectCommand } = require('@aws-sdk/client-s3');
    try {
      await s3().send(new PutObjectCommand({
        Bucket: BALDE(), Key: key, Body: JSON.stringify(valor), ContentType: 'application/json',
        ...(seEtag ? { IfMatch: seEtag } : {}), ...(seNovo ? { IfNoneMatch: '*' } : {})
      }));
      return true;
    } catch (e) {
      if (e && (e.name === 'PreconditionFailed' || e.$metadata?.httpStatusCode === 412)) return false;
      throw e;
    }
  }
};
let store = r2;
function usarArmazenamento(s) { store = s || r2; }

const limpa = (v, max = 160) => String(v || '').trim().slice(0, max);

/** Plano liberado agora? 'cancelando' continua valendo até o fim do período pago. */
function ativa(p, agora = Date.now()) {
  if (!p) return false;
  if (!['ativa', 'cancelando', 'bonus'].includes(p.status)) return false;
  return !p.vale_ate || Date.parse(p.vale_ate) > agora;
}

async function pessoaPorEmail(email) {
  const r = await store.ler(`${P}pessoa/${h(email)}.json`);
  return r ? r.valor : null;
}
async function pessoaPorChave(chave) {
  chave = limpa(chave, 60).toLowerCase();
  if (!CHAVE_RE.test(chave)) return null;
  const ref = await store.ler(`${P}chave/${h(chave)}.json`);
  if (!ref) return null;
  const r = await store.ler(`${P}pessoa/${ref.valor.p}.json`);
  return r && r.valor.chave === chave ? r.valor : null;
}

/**
 * Cria ou atualiza o assinante. Quem já tem chave mantém a mesma.
 * Bônus (Plus de cortesia para quem compra apostila) nunca encurta uma assinatura paga
 * e nunca é renovado duas vezes pela mesma compra (origem).
 */
async function registrar({ email, chave, plano = 'plus', customer, subscription, status = 'ativa', valeAte = null, origem = '' }) {
  email = limpa(email, 240).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const id = h(email);
  const atual = await pessoaPorEmail(email);
  const novaChave = (atual && atual.chave) || (CHAVE_RE.test(chave || '') ? chave : crypto.randomBytes(24).toString('hex'));
  let p = atual ? { ...atual } : { email, chave: novaChave, criado_em: agoraIso(), bonus: [] };
  p.bonus = Array.isArray(p.bonus) ? p.bonus : [];
  if (status === 'bonus') {
    if (origem && p.bonus.includes(origem)) return p;                       // a mesma compra não dá bônus duas vezes
    if (origem) p.bonus.push(origem);
    const pago = p.stripe_subscription && ['ativa', 'cancelando', 'atrasada'].includes(p.status);
    if (!pago) {
      const base = ativa(p) && p.vale_ate ? Math.max(Date.parse(p.vale_ate), Date.now()) : Date.now();
      p.status = 'bonus';
      p.plano = plano;
      p.vale_ate = valeAte || new Date(base + 30 * 864e5).toISOString();
    }
  } else {
    Object.assign(p, {
      plano, status, vale_ate: valeAte,
      ...(customer ? { stripe_customer: limpa(customer, 80) } : {}),
      ...(subscription ? { stripe_subscription: limpa(subscription, 80) } : {})
    });
  }
  p.atualizado_em = agoraIso();
  await store.gravar(`${P}pessoa/${id}.json`, p);
  await store.gravar(`${P}chave/${h(p.chave)}.json`, { p: id });
  if (p.stripe_subscription) await store.gravar(`${P}sub/${limpa(p.stripe_subscription, 80)}.json`, { p: id });
  return p;
}

/** Renovou, atrasou ou cancelou no Stripe. Nunca apaga o caderno. */
async function atualizarPorAssinatura(subscription, status, valeAte) {
  const ref = await store.ler(`${P}sub/${limpa(subscription, 80)}.json`);
  if (!ref) return null;
  const r = await store.ler(`${P}pessoa/${ref.valor.p}.json`);
  if (!r) return null;
  const p = { ...r.valor, status, vale_ate: valeAte || r.valor.vale_ate, atualizado_em: agoraIso() };
  await store.gravar(`${P}pessoa/${ref.valor.p}.json`, p);
  return p;
}

/** Caderno guardado: { ok, estado, revisao, vale_ate } ou { ok:false, motivo }. */
async function puxarCaderno(chave) {
  const p = await pessoaPorChave(chave);
  if (!p) return { ok: false, motivo: 'chave' };
  if (!ativa(p)) return { ok: false, motivo: 'inativa' };
  const r = await store.ler(`${P}caderno/${h(p.email)}.json`);
  return { ok: true, estado: r ? r.valor.estado : { versao: 1, itens: [] }, revisao: r ? r.etag : null, vale_ate: p.vale_ate || null };
}

/** Grava só se ninguém gravou desde a leitura (ETag). { ok } ou { ok:false, motivo:'conflito'|'grande'|... }. */
async function gravarCaderno(chave, estado, revisao) {
  const p = await pessoaPorChave(chave);
  if (!p) return { ok: false, motivo: 'chave' };
  if (!ativa(p)) return { ok: false, motivo: 'inativa' };
  if (Buffer.byteLength(JSON.stringify(estado)) > 2 * 1024 * 1024) return { ok: false, motivo: 'grande' };
  const ok = await store.gravar(`${P}caderno/${h(p.email)}.json`, { estado, gravado_em: agoraIso() },
    revisao ? { seEtag: revisao } : { seNovo: true });
  return ok ? { ok: true } : { ok: false, motivo: 'conflito' };
}

/** O armazenamento responde? (antes de abrir um checkout que cobra) */
async function pronto() {
  try { await store.ler(`${P}saude.json`); return true; } catch (e) { console.error('assinaturas_r2', e.message); return false; }
}

module.exports = {
  ativa, registrar, atualizarPorAssinatura, pessoaPorChave, pessoaPorEmail,
  puxarCaderno, gravarCaderno, pronto, usarArmazenamento, CHAVE_RE
};
