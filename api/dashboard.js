const { saveSession, readSession, clearSession } = require('../lib/dashboard-session');
const { request, baseUrl } = require('../lib/stripe');
const { rpc } = require('../lib/crm-rpc');
const { commercialData } = require('../lib/dashboard-data');
const { catalog, getSellableProduct } = require('../lib/catalog');
const { examWatch } = require('../lib/exam-watch');
const { validateCoupon, applyDiscount } = require('../lib/coupons');
const { sendCouponRecoveryEmail } = require('../lib/email');
const metricas = require('../lib/metricas');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({error:'Método não permitido.'}); }
  const session = req.headers['x-dashboard-session'] === '1';
  if (session && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') {
    return res.status(403).json({ error: 'Origem inválida.' });
  }
  if (session && req.body?.action === 'logout') {
    clearSession(res);
    return res.status(200).json({ ok: true });
  }
  const supplied = String(req.headers['x-dashboard-key'] || '');
  const key = supplied || (session ? readSession(req) : '');
  if(key.length<20||key.length>256)return res.status(401).json({error:'Acesso negado.'});

  if (req.body?.action === 'send_coupon_email') {
    try { await rpc('crm_dashboard_activity', { p_admin_key: key, p_days: 1 }); }
    catch { return res.status(401).json({ error: 'Não foi possível validar o acesso.' }); }
    const email = String(req.body.email || '').trim().toLowerCase().slice(0, 240);
    const slug = String(req.body.slug || '').trim().slice(0, 120);
    const name = String(req.body.name || '').trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'E-mail inválido.' });
    const product = getSellableProduct(slug);
    if (!product) return res.status(400).json({ error: 'Apostila indisponível para venda.' });
    const coupon = validateCoupon(req.body.coupon || 'TRILHA10');
    if (!coupon.valid) return res.status(400).json({ error: coupon.error });
    const finalCents = applyDiscount(product.priceCents, coupon);
    const origin = baseUrl(req);
    const ctaUrl = `${origin}/comprar?produto=${encodeURIComponent(product.slug)}&cupom=${encodeURIComponent(coupon.code)}&email=${encodeURIComponent(email)}`;
    try {
      const sent = await sendCouponRecoveryEmail({
        to: email, name, product, coupon, finalCents, origin, ctaUrl,
        idempotencyKey: `coupon-${coupon.code}-${email}-${product.slug}`
      });
      return res.status(200).json({ ok: true, sentTo: email, product: product.shortName, coupon: coupon.code, finalCents, provider: sent?.provider || 'ok' });
    } catch (error) {
      console.error('dashboard_coupon_email', error);
      return res.status(502).json({ error: 'Falha ao enviar o e-mail: ' + (error?.message || 'erro no provedor') });
    }
  }

  const days=Number(req.body?.days||30);
  if(![1,7,30,90].includes(days))return res.status(400).json({error:'Período inválido.'});
  let activity;
  try { activity=await rpc('crm_dashboard_activity',{p_admin_key:key,p_days:days}); }
  catch { return res.status(401).json({error:'Não foi possível validar o acesso. Confira a credencial e tente novamente.'}); }
  if (session && supplied) {
    try { saveSession(res, key, req.body?.remember === true); }
    catch { return res.status(503).json({ error: 'Não foi possível iniciar a sessão. Tente novamente.' }); }
  }
  // As datas de prova vêm do catálogo, não do processador de pagamento:
  // o aviso de desativar a apostila precisa aparecer mesmo com a Stripe fora do ar.
  const exams=examWatch(catalog);
  // Uso das ferramentas grátis e dos anúncios do portal (R2). Nunca derruba o painel: sem dados, a seção avisa.
  const ferramentasP=Promise.race([metricas.resumo(days),new Promise(ok=>setTimeout(()=>ok(null),20000))]).catch(e=>{console.error('metricas_painel',e?.name||e);return null;});
  try {
    const all=[];let after='',truncated=false;
    for(let page=0;page<20;page++){
      const params={limit:100,'created[gte]':Math.floor(new Date(activity.since).getTime()/1000),'expand[]':'data.payment_intent'};
      if(after)params.starting_after=after;
      const result=await request('/checkout/sessions',{method:'GET',params});
      const rows=Array.isArray(result.data)?result.data:[];all.push(...rows);
      truncated=Boolean(result.has_more);
      if(!truncated||!rows.length)break;
      after=rows[rows.length-1].id;
    }
    const ids=all.filter(s=>s.metadata?.site_id==='concurso_audiobook'&&s.metadata?.project_id==='concurso_audiobook').map(s=>s.id);
    const usage=[];
    for(let i=0;i<ids.length;i+=100)usage.push(...await rpc('crm_order_usage_batch',{p_admin_key:key,p_sessions:ids.slice(i,i+100)}));
    const ferramentas=await ferramentasP;
    return res.status(200).json({activity,exams,ferramentas,commerce:commercialData(all,usage,truncated)});
  } catch {
    const ferramentas=await ferramentasP;
    return res.status(200).json({activity,exams,ferramentas,commerce:null,warning:'Os pagamentos não puderam ser consultados agora. Os indicadores de visitas continuam disponíveis.'});
  }
};
