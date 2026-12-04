/**
 * "Explique meu erro" com IA no caderno de erros (04/12/2026).
 *
 * A pessoa cola a questão que errou (enunciado e alternativas), diz o que marcou e, se souber,
 * o gabarito. O Gemini — o mesmo do corretor de redação — devolve a resposta explicada, por que
 * a alternativa marcada está errada, o conceito-chave, a pegadinha e como revisar.
 *
 * Grátis: 3 explicações por mês (por conexão e por aparelho). Trilha Plus: 60 por mês.
 * Entra por api/forms.js com kind 'ia' (o plano tem 12 funções, todas ocupadas).
 */

const crypto = require('crypto');
const loja = require('./assinaturas');

const MODELO = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const LIMITE_GRATIS = 3;
const LIMITE_PLUS = 60;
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
const chaveUso = id => `ia-uso/${hash(id)}.json`;
async function lerUso(id) {
  const { GetObjectCommand } = require('@aws-sdk/client-s3');
  try { const o = await s3().send(new GetObjectCommand({ Bucket: BALDE(), Key: chaveUso(id) })); return JSON.parse(await o.Body.transformToString()).n || 0; }
  catch { return 0; }
}
async function gravarUso(id, n) {
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  await s3().send(new PutObjectCommand({ Bucket: BALDE(), Key: chaveUso(id), Body: JSON.stringify({ n, em: new Date().toISOString() }), ContentType: 'application/json' }));
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    entendeu: { type: 'BOOLEAN', description: 'false se o texto não for uma questão de prova ou estiver incompleto demais' },
    aviso: { type: 'STRING', description: 'o que falta, quando entendeu=false; vazio se tudo certo' },
    resposta: { type: 'STRING', description: 'a alternativa correta (letra, ou CERTO/ERRADO) e o texto dela' },
    confianca: { type: 'STRING', description: 'alta, média ou baixa' },
    explicacao: { type: 'STRING', description: 'por que a resposta correta está correta, em 3 a 6 frases' },
    por_que_errou: { type: 'STRING', description: 'por que a alternativa que o aluno marcou está errada; vazio se ele não informou' },
    conceito_chave: { type: 'STRING', description: 'a regra, o conceito ou o artigo que decide a questão' },
    pegadinha: { type: 'STRING', description: 'a armadilha da banca nesta questão, se houver' },
    como_revisar: { type: 'ARRAY', items: { type: 'STRING' }, description: '2 a 4 ações curtas de revisão' },
    motivo_sugerido: { type: 'STRING', description: 'nao-sabia, confundiu, leitura, pegadinha ou distracao' }
  },
  required: ['entendeu', 'aviso', 'resposta', 'confianca', 'explicacao', 'por_que_errou', 'conceito_chave', 'pegadinha', 'como_revisar', 'motivo_sugerido']
};

function instrucao({ materia, marcada, gabarito }) {
  return `Você é professor de cursinho para concursos públicos brasileiros. Explique a questão abaixo a um aluno que errou.
Matéria informada: ${materia || 'não informada'}
Alternativa que o aluno marcou: ${marcada || 'não informada'}
Gabarito oficial informado pelo aluno: ${gabarito || 'não informado'}

Regras:
1. Se o aluno informou o gabarito oficial, explique a partir dele. Se não informou, indique a resposta mais provável e diga a confiança com honestidade.
2. Cite lei, artigo, súmula ou autor só se tiver certeza de que existem e dizem isso; nunca invente número de artigo, data ou jurisprudência. Se a questão depender de norma que pode ter mudado, avise.
3. Explique por que a alternativa marcada está errada sem humilhar o aluno.
4. Linguagem simples, direta, em português do Brasil.
5. Se o texto não for uma questão de prova, devolva entendeu=false e explique no aviso o que colar.`;
}

async function explicar(dados) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error('ia_sem_chave'), { status: 503 });
  const parts = [{ text: instrucao(dados) }, { text: 'Questão:\n\n' + dados.questao }];
  const modelos = [...new Set([MODELO, 'gemini-3-flash-preview', 'gemini-3.1-flash-lite'])];
  let r, j = {};
  for (const [i, m] of modelos.entries()) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 40000);
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      signal: ctl.signal, method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA } })
    }).catch(e => ({ ok: false, status: 504, json: async () => ({ error: e.name }) }));
    clearTimeout(timer);
    j = await r.json().catch(() => ({}));
    if (r.ok || ![404, 429, 500, 503, 504].includes(r.status)) break;
    if (i < modelos.length - 1) await new Promise(ok => setTimeout(ok, 700));
  }
  if (!r.ok) throw Object.assign(new Error('gemini_' + r.status), { status: 502 });
  const txt = (((j.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text || '').join('') || '';
  return JSON.parse(txt);
}

module.exports = async (req, res) => {
  const b = (req.body && typeof req.body === 'object') ? req.body : {};
  res.setHeader('Cache-Control', 'private, no-store');
  const questao = String(b.questao || '').trim().slice(0, 6000);
  if (questao.split(/\s+/).length < 8) return res.status(400).json({ error: 'Cole o enunciado e as alternativas da questão (ou o item, se for certo ou errado).' });
  const mes = new Date().toISOString().slice(0, 7);
  let ids, limite, plano;
  const assinante = b.chave ? await loja.pessoaPorChave(b.chave).catch(() => null) : null;
  if (assinante && loja.ativa(assinante)) { ids = [`plus:${hash(assinante.email)}:${mes}`]; limite = LIMITE_PLUS; plano = 'plus'; }
  else {
    const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',')[0].trim();
    ids = [`gratis:ip:${hash(ip || 'sem-ip')}:${mes}`];
    const v = String(b.visitor_id || '').slice(0, 120);
    if (/^[A-Za-z0-9:_-]{8,120}$/.test(v)) ids.push(`gratis:v:${hash(v)}:${mes}`);
    limite = LIMITE_GRATIS; plano = 'gratis';
  }
  try {
    const usos = await Promise.all(ids.map(lerUso));
    const usados = Math.max(...usos);
    if (usados >= limite) {
      return res.status(429).json({
        error: plano === 'plus' ? `Você já usou as ${LIMITE_PLUS} explicações deste mês. Elas renovam no dia 1º.`
          : `Você já usou as ${LIMITE_GRATIS} explicações grátis deste mês. No Trilha Plus são ${LIMITE_PLUS} por mês.`,
        plano, plus: plano === 'gratis' ? '/plus' : null
      });
    }
    const out = await explicar({ questao, materia: String(b.materia || '').slice(0, 80), marcada: String(b.marcada || '').slice(0, 300), gabarito: String(b.gabarito || '').slice(0, 300) });
    const contou = out.entendeu !== false;
    if (contou) await Promise.all(ids.map((id, i) => gravarUso(id, usos[i] + 1))).catch(e => console.error('ia_uso', e.message));
    return res.status(200).json({ ok: true, plano, restantes: Math.max(0, limite - usados - (contou ? 1 : 0)), resultado: out });
  } catch (e) {
    console.error('ia_explica', e && e.message);
    return res.status(e && e.status === 503 ? 503 : 502).json({ error: 'A explicação não pôde ser gerada agora. Tente de novo em instantes.' });
  }
};
