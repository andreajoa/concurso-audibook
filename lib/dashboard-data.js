const { getProduct } = require('./catalog');
// 13/12/2026: o checkout de teste da auditoria pré-live (auditoria@concursotrilhaaprova.online) não aparece no painel do dono
const isTest = session => /@(example\.com|example\.org|example\.net)$|^auditoria@concursotrilhaaprova\.online$/i.test(String(session.customer_details?.email || session.customer_email || '').trim()) || /^(qa|test|automation)$/i.test(session.metadata?.analytics_source || '');
const DECLINE_LABELS = {
  insufficient_funds: 'Saldo insuficiente',
  do_not_honor: 'Recusado pelo banco',
  generic_decline: 'Cartão recusado pelo banco',
  card_not_supported: 'Cartão não aceito (bandeira ou débito)',
  transaction_not_allowed: 'Transação bloqueada pelo banco',
  authentication_required: 'Confirmação 3DS não concluída',
  expired_card: 'Cartão vencido',
  incorrect_cvc: 'CVC incorreto',
  incorrect_number: 'Número do cartão incorreto',
  invalid_expiry_month: 'Validade inválida',
  invalid_expiry_year: 'Validade inválida',
  fraudulent: 'Bloqueado por antifraude',
  lost_card: 'Cartão bloqueado/perdido',
  stolen_card: 'Cartão bloqueado',
  try_again_later: 'Banco pediu para tentar novamente',
  currency_not_supported: 'Cartão não aceita cobrança em BRL',
  payment_intent_payment_attempt_failed: 'Falha na tentativa (Pix/cartão)'
};
function paymentDetail(session) {
  if (!session || session.payment_status === 'paid') return '';
  const pi = session.payment_intent && typeof session.payment_intent === 'object' ? session.payment_intent : null;
  if (!pi) {
    if (session.metadata?.analytics_medium === 'support_recovery') return 'Link de recuperação enviado (aguardando cliente)';
    return 'Abriu o checkout sem enviar pagamento';
  }
  const err = pi.last_payment_error;
  if (err) {
    const code = err.decline_code || err.code || '';
    const label = DECLINE_LABELS[code] || code || err.message || 'Falha no pagamento';
    return `Recusado: ${label}`;
  }
  if (pi.status === 'requires_action') {
    if (pi.next_action?.type === 'pix_display_qr_code') return 'Pix gerado (aguardando pagamento)';
    return 'Aguardando confirmação do banco (3DS)';
  }
  if (pi.status === 'processing') return 'Pagamento em processamento';
  return 'Abriu o checkout sem concluir';
}
function commercialData(sessions, usage, truncated) {
  const rows = sessions.filter(s => s.metadata?.site_id === 'concurso_audiobook' && s.metadata?.project_id === 'concurso_audiobook' && s.livemode !== false && !isTest(s));
  const usageMap = new Map(usage.map(item => [item.stripe_session_id, item]));
  const paid = rows.filter(s => s.payment_status === 'paid');
  const byEmail = new Map();
  for (const s of paid) { const email = String(s.customer_details?.email || s.customer_email || '').toLowerCase(); if (email) byEmail.set(email, (byEmail.get(email) || 0) + 1); }
  const products = new Map();
  for (const s of paid) { const slug = s.metadata.product_slug; const p = products.get(slug) || {slug,name:getProduct(slug)?.shortName || slug,paid:0,revenue_cents:0};p.paid++;if(s.currency === 'brl')p.revenue_cents+=Number(s.amount_total||0);products.set(slug,p); }
  const daily = new Map();
  for(const s of paid){const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s.created*1000));daily.set(day,(daily.get(day)||0)+1);}
  return {truncated, checkout_count:rows.length,paid_orders:paid.length,
    revenue_cents:paid.filter(s=>s.currency==='brl').reduce((sum,s)=>sum+Number(s.amount_total||0),0),
    other_currency_orders:paid.filter(s=>s.currency!=='brl').length,
    pending:rows.filter(s=>s.payment_status!=='paid'&&s.status==='open').length,
    expired:rows.filter(s=>s.payment_status!=='paid'&&s.status==='expired').length,
    repeat_buyers:[...byEmail.values()].filter(n=>n>1).length,
    products:[...products.values()],daily:[...daily].map(([day,paid])=>({day,paid})),
    rows:rows.slice(0,100).map(s=>({name:s.customer_details?.name||s.metadata?.buyer_name||'',email:s.customer_details?.email||s.customer_email||'',
      product:getProduct(s.metadata.product_slug)?.shortName||s.metadata.product_slug,product_slug:s.metadata.product_slug||'',
      payment_status:s.payment_status,status:s.status,payment_detail:paymentDetail(s),amount_total:Number(s.amount_total||0),currency:s.currency,
      created_at:new Date(s.created*1000).toISOString(),local_compra:s.metadata?.compra_local||'',locais_acesso:s.metadata?.acesso_locais||'',aparelhos:String(s.metadata?.acesso_aparelhos||'').split(',').filter(Boolean).length,access_count:usageMap.get(s.id)?.access_count??null,
      pdf_downloads:usageMap.get(s.id)?.pdf_downloads??null,audio_plays:usageMap.get(s.id)?.audio_plays??null}))};
}
module.exports={commercialData,paymentDetail};
