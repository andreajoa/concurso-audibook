/**
 * Banco de questões reais (04/12/2026) — provas oficiais publicadas pela própria banca.
 * Entra por api/forms.js com kind 'questoes' (o plano tem 12 funções, todas ocupadas).
 *
 *   op 'indice'                          → cadernos disponíveis (banca, concurso, ano, cargo, matérias)
 *   op 'lote'     { c, materia?, n, sem } → questões SEM o gabarito
 *   op 'responder'{ c, id, resposta }     → certo/errado + gabarito oficial (conta no limite grátis)
 *
 * Grátis: 10 respostas por dia (por conexão e por aparelho). Trilha Plus: sem limite.
 * As questões moram no R2 (banco/v1/), nunca no repositório público.
 */

const crypto = require('crypto');
const loja = require('./assinaturas');

const P = 'banco/v1/';
const LIMITE_GRATIS_DIA = 10;
const hash = v => crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 32);

let _s3 = null;
function s3() {
  if (_s3) return _s3;
  const { S3Client } = require('@aws-sdk/client-s3');
  _s3 = new S3Client({ region: 'auto', endpoint: `https://${process.env.R2_ACCOUNT_ID || 'dbad4dc0550693a69d5956df7344e001'}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY } });
  return _s3;
}
const BALDE = () => process.env.R2_BUCKET || 'apostila';

async function lerJson(key) {
  const { GetObjectCommand } = require('@aws-sdk/client-s3');
  try { const o = await s3().send(new GetObjectCommand({ Bucket: BALDE(), Key: key })); return JSON.parse(await o.Body.transformToString()); }
  catch (e) { if (e && (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404)) return null; throw e; }
}
async function gravarJson(key, v) {
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  await s3().send(new PutObjectCommand({ Bucket: BALDE(), Key: key, Body: JSON.stringify(v), ContentType: 'application/json' }));
}

// cache em memória da instância
let _indice = null, _indiceEm = 0;
const _cad = new Map();
async function indice() {
  if (_indice && Date.now() - _indiceEm < 10 * 60e3) return _indice;
  const v = await lerJson(P + 'indice.json');
  _indice = (v && v.cadernos || []).slice().sort((a, b) => (b.ano || 0) - (a.ano || 0) || a.concurso.localeCompare(b.concurso) || a.cargo.localeCompare(b.cargo));
  _indiceEm = Date.now();
  return _indice;
}
async function caderno(i) {
  const idx = await indice();
  const c = idx[Number(i)];
  if (!c) return null;
  if (_cad.has(c.arquivo)) return _cad.get(c.arquivo);
  const qs = await lerJson(P + c.arquivo);
  if (_cad.size > 40) _cad.delete(_cad.keys().next().value);
  _cad.set(c.arquivo, qs || []);
  return qs || [];
}

const publica = q => ({
  id: q.id, banca: q.banca, concurso: q.concurso, ano: q.ano, cargo: q.cargo, num: q.num, materia: q.materia,
  enunciado: q.enunciado, apoio: q.apoio || null, alternativas: q.alternativas,
  fonte: { descricao: q.fonte && q.fonte.descricao, prova: q.fonte && q.fonte.prova, pagina: q.fonte && q.fonte.pagina }
});

function embaralha(a, semente) {
  let s = parseInt(hash(semente).slice(0, 8), 16) || 1;
  const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

async function plano(req, b) {
  const assinante = b.chave ? await loja.pessoaPorChave(b.chave).catch(() => null) : null;
  if (assinante && loja.ativa(assinante)) return { plano: 'plus', ids: [] };
  const dia = new Date().toISOString().slice(0, 10);
  const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',')[0].trim();
  const ids = [`q:ip:${hash(ip || 'sem-ip')}:${dia}`];
  const v = String(b.visitor_id || '').slice(0, 120);
  if (/^[A-Za-z0-9:_-]{8,120}$/.test(v)) ids.push(`q:v:${hash(v)}:${dia}`);
  return { plano: 'gratis', ids };
}
const chaveUso = id => `banco-uso/${hash(id)}.json`;
async function usos(ids) { return Promise.all(ids.map(async id => ((await lerJson(chaveUso(id)).catch(() => null)) || {}).n || 0)); }

module.exports = async (req, res) => {
  const b = (req.body && typeof req.body === 'object') ? req.body : {};
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (b.op === 'indice') {
      const idx = await indice();
      return res.status(200).json({ ok: true, total: idx.reduce((s, c) => s + c.total, 0),
        cadernos: idx.map((c, i) => ({ c: i, slug: c.concurso_slug, banca: c.banca, concurso: c.concurso, ano: c.ano, cargo: c.cargo, total: c.total, materias: c.materias })) });
    }
    if (b.op === 'lote') {
      const qs = await caderno(b.c);
      if (!qs) return res.status(404).json({ error: 'Prova não encontrada. Atualize a página.' });
      const sem = new Set(Array.isArray(b.sem) ? b.sem.slice(0, 500).map(String) : []);
      const materia = String(b.materia || '');
      let lista = qs.filter(q => (!materia || q.materia === materia) && !sem.has(q.id));
      const n = Math.max(1, Math.min(40, Number(b.n) || 10));
      lista = b.ordem === 'prova' ? lista.sort((x, y) => x.num - y.num) : embaralha(lista.slice(), `${b.c}|${materia}|${Date.now() >> 16}|${Math.random()}`);
      return res.status(200).json({ ok: true, restam: Math.max(0, lista.length - n), questoes: lista.slice(0, n).map(publica) });
    }
    if (b.op === 'responder') {
      const resposta = String(b.resposta || '').toUpperCase();
      if (!/^[A-E]$/.test(resposta)) return res.status(400).json({ error: 'Escolha uma alternativa.' });
      const qs = await caderno(b.c);
      const q = qs && qs.find(x => x.id === String(b.id || ''));
      if (!q) return res.status(404).json({ error: 'Questão não encontrada.' });
      const pl = await plano(req, b);
      let restantes = null;
      if (pl.plano === 'gratis') {
        const u = await usos(pl.ids);
        const usados = Math.max(...u);
        if (usados >= LIMITE_GRATIS_DIA) {
          return res.status(429).json({ error: `Você respondeu as ${LIMITE_GRATIS_DIA} questões grátis de hoje. Amanhã tem mais — ou resolva sem limite no Trilha Plus.`, plus: '/plus', plano: 'gratis' });
        }
        await Promise.all(pl.ids.map((id, i) => gravarJson(chaveUso(id), { n: u[i] + 1 }))).catch(e => console.error('banco_uso', e.message));
        restantes = LIMITE_GRATIS_DIA - usados - 1;
      }
      return res.status(200).json({ ok: true, certa: resposta === q.gabarito, gabarito: q.gabarito, plano: pl.plano, restantes });
    }
    return res.status(400).json({ error: 'Operação inválida.' });
  } catch (e) {
    console.error('questoes', e && e.message);
    return res.status(503).json({ error: 'O banco de questões não respondeu agora. Tente de novo em instantes.' });
  }
};
