'use strict';
/*
 * Métricas das ferramentas gratuitas e dos anúncios do próprio portal (04/12/2026).
 *
 * Pedido do André: saber se as ferramentas realmente ajudam — quantas pessoas
 * usam, de onde vieram, de que cidade, se quem usou hoje voltou depois e se o
 * uso vira cadastro no Clube ou compra. Também mede a visualização e o clique
 * de cada anúncio em vídeo espalhado pelas páginas.
 *
 * Por que no R2 e não no Neon: a função crm_track_event do banco só aceita os
 * eventos que já existiam ("invalid_event" para qualquer nome novo), e o
 * repositório não tem acesso de administrador ao banco. O R2 já guarda as
 * apostilas, é privado e o servidor tem as chaves. Cada evento vira um arquivo
 * pequeno; o painel junta os de cada dia fechado num arquivo só na primeira
 * leitura (compactação preguiçosa), então abrir o painel continua rápido.
 *
 * Privacidade: só o identificador anônimo do navegador (o mesmo do rastreio
 * que já existe), nunca nome, e-mail ou IP. O navegador só envia com o
 * consentimento de cookies de análise.
 */
const crypto = require('crypto');

const PREFIXO = 'metricas/v1';
const TIPOS = new Set(['tool_open', 'tool_use', 'ad_view', 'ad_click', 'clube', 'compra']);
const ID_RE = /^[a-z0-9][a-z0-9-]{1,79}$/;
const ACAO_RE = /^[a-z0-9-]{0,40}$/;
const VISITANTE_RE = /^[A-Za-z0-9:_-]{8,120}$/;
const BOT_RE = /bot|crawler|spider|crawling|headless|slurp|bingpreview|facebookexternalhit|googleother|lighthouse/i;
const TZ = 'America/Sao_Paulo';

function header(req, nome) {
  const v = req.headers?.[nome] ?? req.headers?.[nome.toLowerCase()];
  return Array.isArray(v) ? String(v[0] || '') : String(v || '');
}
function decodificar(v) { try { return decodeURIComponent(v || ''); } catch { return String(v || ''); } }
function texto(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : ''; }
function lerCorpo(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  try { return JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '{}')); } catch { return {}; }
}
function mesmaOrigem(req) {
  const origem = header(req, 'origin');
  if (!origem) return true;
  try { const host = header(req, 'x-forwarded-host').split(',')[0].trim() || header(req, 'host'); return new URL(origem).hostname === host; } catch { return false; }
}

/** "2026-12-04" no fuso de Brasília. */
function diaDe(ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); }
function somaDias(dia, n) { const d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function diferencaDias(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000); }

/** Origem legível: utm_source > domínio de quem indicou > direto. */
function origemDe(fonte, referencia) {
  const f = texto(fonte, 60).toLowerCase();
  const mapa = [[/google/, 'Google'], [/instagram|^ig$/, 'Instagram'], [/facebook|^fb$/, 'Facebook'], [/tiktok/, 'TikTok'], [/youtube/, 'YouTube'],
    [/whatsapp|wa\.me/, 'WhatsApp'], [/bing/, 'Bing'], [/chatgpt|openai/, 'ChatGPT'], [/perplexity/, 'Perplexity'], [/gemini/, 'Gemini'], [/e-?mail|newsletter|brevo|novamail/, 'E-mail'],
    [/duckduckgo/, 'DuckDuckGo'], [/yahoo/, 'Yahoo']];
  for (const [re, nome] of mapa) if (re.test(f)) return nome;
  if (f && f !== 'direct' && f !== 'direto') return f.slice(0, 40);
  let host = '';
  try { host = new URL(texto(referencia, 500)).hostname.replace(/^www\./, ''); } catch { host = ''; }
  if (!host || /concursotrilhaaprova\.online$/.test(host)) return 'Direto';
  for (const [re, nome] of mapa) if (re.test(host)) return nome;
  return host.slice(0, 40);
}

/** Valida e reduz o que chegou do navegador. Devolve null quando não serve. */
function limpar(corpo, req, agora = Date.now()) {
  const k = texto(corpo.kind, 20), id = texto(corpo.id, 80).toLowerCase(), a = texto(corpo.action, 40).toLowerCase();
  const v = texto(corpo.visitor_id, 120), s = texto(corpo.session_id, 120);
  if (!TIPOS.has(k) || !ID_RE.test(id) || !ACAO_RE.test(a) || !VISITANTE_RE.test(v) || (s && !VISITANTE_RE.test(s))) return null;
  if (/^qa-/.test(v) || /^qa-/.test(s)) return null;
  const caminho = texto(corpo.path, 300).split('?')[0] || '/';
  return {
    t: agora, k, id, a, v, s,
    o: origemDe(corpo.source, corpo.referrer),
    m: texto(corpo.medium, 40).toLowerCase(),
    c: texto(decodificar(header(req, 'x-vercel-ip-city') || header(req, 'cf-ipcity')), 80),
    uf: texto(decodificar(header(req, 'x-vercel-ip-country-region') || header(req, 'cf-region-code')), 10).toUpperCase(),
    pais: texto(header(req, 'x-vercel-ip-country') || header(req, 'cf-ipcountry'), 4).toUpperCase(),
    d: ['mobile', 'tablet', 'desktop'].includes(corpo.device) ? corpo.device : '',
    p: caminho
  };
}

// ---------------------------------------------------------------- armazenamento (R2)
let _s3 = null;
function s3() {
  if (_s3) return _s3;
  const { S3Client } = require('@aws-sdk/client-s3');
  const conta = process.env.R2_ACCOUNT_ID || 'dbad4dc0550693a69d5956df7344e001';
  if (!process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) throw new Error('r2_sem_credenciais');
  _s3 = new S3Client({ region: 'auto', endpoint: `https://${conta}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY } });
  return _s3;
}
const BALDE = () => process.env.R2_BUCKET || 'apostila';

async function gravar(chave, objeto) {
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  await s3().send(new PutObjectCommand({ Bucket: BALDE(), Key: chave, Body: JSON.stringify(objeto), ContentType: 'application/json' }));
}
async function ler(chave) {
  const { GetObjectCommand } = require('@aws-sdk/client-s3');
  try {
    const r = await s3().send(new GetObjectCommand({ Bucket: BALDE(), Key: chave }));
    return JSON.parse(await r.Body.transformToString());
  } catch (e) {
    if (e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}
async function listar(prefixo) {
  const { ListObjectsV2Command } = require('@aws-sdk/client-s3');
  const chaves = []; let token;
  for (let i = 0; i < 200; i++) {
    const r = await s3().send(new ListObjectsV2Command({ Bucket: BALDE(), Prefix: prefixo, ContinuationToken: token, MaxKeys: 1000 }));
    for (const o of r.Contents || []) chaves.push(o.Key);
    if (!r.IsTruncated) break;
    token = r.NextContinuationToken;
  }
  return chaves;
}
async function lerVarios(chaves) {
  const out = [];
  for (let i = 0; i < chaves.length; i += 32) {
    const lote = await Promise.all(chaves.slice(i, i + 32).map(k => ler(k).catch(() => null)));
    for (const e of lote) if (e && TIPOS.has(e.k)) out.push(e);
  }
  return out;
}

/** Eventos de um dia: arquivo compacto se o dia já fechou; senão, os arquivos soltos. */
async function eventosDoDia(dia, hoje) {
  if (dia < hoje) {
    const pronto = await ler(`${PREFIXO}/dia/${dia}.json`);
    if (pronto && Array.isArray(pronto.eventos)) return pronto.eventos;
  }
  const eventos = await lerVarios(await listar(`${PREFIXO}/bruto/${dia}/`));
  if (dia < hoje) await gravar(`${PREFIXO}/dia/${dia}.json`, { dia, gerado: new Date().toISOString(), eventos }).catch(() => {});
  return eventos;
}

// ---------------------------------------------------------------- entrada: POST /api/metric
async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  if (!mesmaOrigem(req)) return res.status(403).end();
  if (BOT_RE.test(header(req, 'user-agent'))) return res.status(204).end();
  if (Number(header(req, 'content-length') || 0) > 4000) return res.status(413).end();
  const ev = limpar(lerCorpo(req), req);
  if (!ev) return res.status(400).end();
  try {
    await gravar(`${PREFIXO}/bruto/${diaDe(ev.t)}/${ev.t}-${crypto.randomBytes(5).toString('hex')}.json`, ev);
  } catch (e) {
    console.error('metrica_nao_gravada', e?.name || e);
    return res.status(202).end();
  }
  return res.status(204).end();
}

// ---------------------------------------------------------------- resumo para o /dashboard
const NOMES = {
  'corretor': 'Correção de Redação', 'caderno': 'Caderno de erros', 'cronograma': 'Cronograma de estudos', 'edital': 'Edital verticalizado',
  'acertos': 'Calculadora de acertos', 'trilha': 'Trilha do dia'
};
function nomeFerramenta(id) { return NOMES[id] || id; }

function contarPor(lista, chave) {
  const m = new Map();
  for (const x of lista) { const k = chave(x); if (!k) continue; m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/** Cálculo puro (testável): recebe os eventos do período e devolve o que o painel mostra. */
function resumir(eventos, { hoje, dias }) {
  const inicio = somaDias(hoje, -(dias - 1));
  const ev = eventos.filter(e => { const d = diaDe(e.t); return d >= inicio && d <= hoje; }).map(e => ({ ...e, dia: diaDe(e.t) }));
  const usos = ev.filter(e => e.k === 'tool_use');
  const aberturas = ev.filter(e => e.k === 'tool_open');

  // por ferramenta
  const ids = [...new Set([...usos, ...aberturas].map(e => e.id))];
  const ferramentas = ids.map(id => {
    const ab = new Set(aberturas.filter(e => e.id === id).map(e => e.v));
    const us = usos.filter(e => e.id === id);
    const pessoas = new Set(us.map(e => e.v));
    for (const v of pessoas) ab.add(v);
    const voltaram = [...pessoas].filter(v => new Set(us.filter(e => e.v === v).map(e => e.dia)).size >= 2).length;
    return { id, nome: nomeFerramenta(id), abriram: ab.size, usaram: pessoas.size, usos: us.length,
      exemplos: us.filter(e => e.a === 'exemplo').length, voltaram,
      origem: (contarPor([...new Map(us.map(e => [e.v, e])).values()], e => e.o)[0] || [''])[0] };
  }).sort((a, b) => b.usaram - a.usaram || b.abriram - a.abriram);

  // pessoas (cada visitante conta uma vez, pela primeira vez que usou no período)
  const primeiro = new Map();
  for (const e of usos.slice().sort((a, b) => a.t - b.t)) if (!primeiro.has(e.v)) primeiro.set(e.v, e);
  const pessoasUso = [...primeiro.values()];
  const origens = contarPor(pessoasUso, e => e.o || 'Direto').slice(0, 10).map(([origem, pessoas]) => ({ origem, pessoas }));
  const locais = contarPor(pessoasUso, e => [e.c || 'Não identificada', e.uf].filter(Boolean).join(' · ')).slice(0, 10).map(([local, pessoas]) => ({ local, pessoas }));
  const aparelhos = contarPor(pessoasUso, e => e.d || 'desconhecido').map(([aparelho, pessoas]) => ({ aparelho, pessoas }));

  // retorno: quem usou voltou a usar em outro dia, em até N dias depois do primeiro uso
  const diasPorPessoa = new Map();
  for (const e of usos) { if (!diasPorPessoa.has(e.v)) diasPorPessoa.set(e.v, new Set()); diasPorPessoa.get(e.v).add(e.dia); }
  const retorno = [1, 7, 30].map(n => {
    let elegiveis = 0, voltaram = 0;
    for (const [v, ds] of diasPorPessoa) {
      const ord = [...ds].sort(); const f = ord[0];
      if (diferencaDias(f, hoje) < n) continue;
      elegiveis++;
      if (ord.some(d => d > f && diferencaDias(f, d) <= n)) voltaram++;
    }
    return { dias: n, elegiveis, voltaram, taxa: elegiveis ? Math.round(1000 * voltaram / elegiveis) / 10 : null };
  });
  const usaramHoje = new Set(usos.filter(e => e.dia === hoje).map(e => e.v));
  const voltaramHoje = [...usaramHoje].filter(v => [...(diasPorPessoa.get(v) || [])].some(d => d < hoje)).length;

  // conversão: usou uma ferramenta e depois entrou no Clube ou comprou
  const conv = tipo => [...primeiro.entries()].filter(([v, e]) => ev.some(x => x.k === tipo && x.v === v && x.t >= e.t)).length;

  // anúncios do portal
  const anuncios = [...new Set(ev.filter(e => e.k === 'ad_view' || e.k === 'ad_click').map(e => e.id))].map(id => {
    const vistos = new Set(ev.filter(e => e.k === 'ad_view' && e.id === id).map(e => e.v));
    const cliques = ev.filter(e => e.k === 'ad_click' && e.id === id);
    const quemClicou = new Set(cliques.map(e => e.v));
    return { id, viram: vistos.size, cliques: cliques.length, pessoas_clicaram: quemClicou.size,
      taxa: vistos.size ? Math.round(1000 * quemClicou.size / vistos.size) / 10 : null };
  }).sort((a, b) => b.viram - a.viram);

  // série diária
  const diario = [];
  for (let d = inicio; d <= hoje; d = somaDias(d, 1)) {
    const doDia = usos.filter(e => e.dia === d);
    diario.push({ dia: d, pessoas: new Set(doDia.map(e => e.v)).size, usos: doDia.length });
  }

  return {
    dias, inicio, hoje,
    resumo: { pessoas: primeiro.size, usos: usos.length, abriram: new Set(aberturas.map(e => e.v)).size,
      usaram_hoje: usaramHoje.size, voltaram_hoje: voltaramHoje,
      clube: conv('clube'), compra: conv('compra') },
    ferramentas, origens, locais, aparelhos, retorno, anuncios, diario
  };
}

const CACHE = { chave: '', em: 0, valor: null };
/** Lê o período no R2 e resume. Para o retorno de 30 dias, lê também os 30 dias anteriores ao período. */
async function resumo(dias) {
  const hoje = diaDe(Date.now());
  const chave = `${hoje}:${dias}`;
  if (CACHE.chave === chave && Date.now() - CACHE.em < 60000) return CACHE.valor;
  const lista = [];
  for (let i = dias - 1; i >= 0; i--) lista.push(somaDias(hoje, -i));
  const eventos = [];
  for (let i = 0; i < lista.length; i += 10) {
    const lote = await Promise.all(lista.slice(i, i + 10).map(d => eventosDoDia(d, hoje)));
    for (const l of lote) eventos.push(...l);
  }
  const valor = resumir(eventos, { hoje, dias });
  Object.assign(CACHE, { chave, em: Date.now(), valor });
  return valor;
}

module.exports = { handler, limpar, resumir, resumo, origemDe, diaDe, TIPOS };
