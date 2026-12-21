const { request, baseUrl } = require('./stripe');
const { getSellableProduct } = require('./catalog');
const { bumpFor } = require('./funnel');
const { localDoPedido } = require('./geo');

const SITE_ID = 'concurso_audiobook';
const PROJECT_ID = 'concurso_audiobook';
const CHECKOUT_TTL_SECONDS = 24 * 60 * 60 - 60;
const TRILHA_PMC_ID = process.env.STRIPE_PMC_ID || 'pmc_1Uk9axG3HxcyUpFW98sKQAsb';
const TRILHA_LOGO_FILE_ID = process.env.STRIPE_LOGO_FILE_ID || 'file_1Uk9ezG3HxcyUpFWmQuLDysV';
const clean = (value, max = 160) => String(value || '').trim().slice(0, max);

async function createCheckout(req, slug, options = {}) {
  const product = getSellableProduct(slug);
  if (!product) throw new Error('Produto indisponível.');
  const origin = baseUrl(req);
  const analytics = options.analytics || {};
  const consent = options.marketingConsent === true ? 'true' : 'false';
  const embedded = options.embedded === true;

  const nowSec = Math.floor(Date.now() / 1000);
  const couponRem = Number.isFinite(options.expiresAtMs) ? Math.floor(options.expiresAtMs / 1000) - nowSec : null;
  // Stripe Checkout exige expires_at entre 30 min e 24 h; Pix aceita a partir de 60 s.
  const sessionTtl = couponRem !== null ? Math.max(1800, Math.min(CHECKOUT_TTL_SECONDS, couponRem)) : CHECKOUT_TTL_SECONDS;
  const pixTtl = couponRem !== null ? Math.max(300, Math.min(CHECKOUT_TTL_SECONDS, couponRem)) : CHECKOUT_TTL_SECONDS;

  const params = {
    mode: 'payment',
    customer_creation: 'always',
    locale: 'pt-BR',
    // 01/12/2026: 24 h (era 1 h). Uma compradora escolheu Pix 35 min depois de abrir o checkout e o QR (válido 1 h)
    // morreu junto com a sessão 25 min depois, sem pagar. A Stripe aceita no máximo 24 h; 23h59 evita recusa por relógio.
    expires_at: String(nowSec + sessionTtl),
    // 07/12/2026: configuração dedicada da Trilha Aprova na Stripe (Cartão + Pix + Apple Pay + Google Pay),
    // sem mexer nas configurações padrão de outras marcas que usam a mesma conta. STRIPE_PIX_ENABLED=false volta a só cartão.
    ...(process.env.STRIPE_PIX_ENABLED !== 'false' ? {
      payment_method_configuration: TRILHA_PMC_ID,
      'payment_method_options[pix][expires_after_seconds]': String(pixTtl)
    } : {
      'payment_method_types[0]': 'card'
    }),
    // Pix exists only in BRL. With Adaptive Pricing on, Stripe opened the checkout in US$ for visitors it
    // located abroad (or behind a VPN) and the Pix option vanished; every product here is priced for Brazil.
    'adaptive_pricing[enabled]': 'false',
    // 17/11/2026: recuperação nativa da Stripe — desligada quando há cupom com prazo para o link de 30 dias
    // não reviver o desconto depois da expiração.
    'after_expiration[recovery][enabled]': couponRem !== null ? 'false' : 'true',
    // 07/12/2026: identidade própria da Trilha Aprova no Checkout (nome, cores e sufixo na fatura),
    // isolada por sessão sem afetar nenhuma outra marca na conta Stripe.
    'branding_settings[display_name]': 'Trilha Aprova',
    'branding_settings[button_color]': '#08284f',
    'branding_settings[background_color]': '#fbf8f1',
    'branding_settings[border_style]': 'rounded',
    ...(!embedded && TRILHA_LOGO_FILE_ID ? {
      'branding_settings[logo][type]': 'file',
      'branding_settings[logo][file]': TRILHA_LOGO_FILE_ID
    } : {}),
    // 07/12/2026: pagamento único sem setup_future_usage ('off_session' gerava aviso de "pagamentos futuros"
    // e causava recusa em cartões virtuais temporários/débito no Brasil). O upsell segue via checkout normal.
    'billing_address_collection': 'auto',
    'line_items[0][quantity]': 1,
    'payment_intent_data[description]': clean(`Trilha Aprova — ${product.shortName || product.name}`, 200),
    'payment_intent_data[statement_descriptor_suffix]': 'TRILHAAPROVA',
    'metadata[site_id]': SITE_ID,
    'metadata[project_id]': PROJECT_ID,
    'metadata[product_slug]': product.slug,
    'metadata[marketing_consent]': consent,
    'payment_intent_data[metadata][site_id]': SITE_ID,
    'payment_intent_data[metadata][project_id]': PROJECT_ID,
    'payment_intent_data[metadata][product_slug]': product.slug,
    'payment_intent_data[metadata][marketing_consent]': consent
  };

  if (options.name) {
    const buyerName = clean(options.name, 120);
    if (buyerName) params['metadata[buyer_name]'] = buyerName;
  }

  if (embedded) {
    params.ui_mode = 'embedded';
    params.return_url = `${origin}/obrigado.html?session_id={CHECKOUT_SESSION_ID}`;
    params.redirect_on_completion = 'always';
  } else {
    params.success_url = `${origin}/obrigado.html?session_id={CHECKOUT_SESSION_ID}`;
    params.cancel_url = `${origin}/comprar.html?produto=${encodeURIComponent(slug)}&cancelado=1`;
  }

  // Cidade/UF de onde a compra foi feita (lib/geo.js) — aparece no dashboard.
  const local = localDoPedido(req);
  if (local) params['metadata[compra_local]'] = local;

  if (options.email) {
    const email = clean(options.email, 240).toLowerCase();
    params.customer_email = email;
    // O recibo acompanha o acesso. Forçar o envio pela conta compartilhada expõe o contato de outra marca.
  }

  for (const [name, value] of Object.entries({
    visitor_id: analytics.visitorId,
    session_id: analytics.sessionId,
    source: analytics.source,
    medium: analytics.medium,
    campaign: analytics.campaign
  })) {
    const v = clean(value, name === 'campaign' ? 240 : 120);
    if (!v) continue;
    params[`metadata[analytics_${name}]`] = v;
    params[`payment_intent_data[metadata][analytics_${name}]`] = v;
  }

  // Oferta (upsell/downsell pago por checkout): o preço vem do servidor (lib/funnel), nunca do navegador.
  const offerCents = Number.isInteger(options.priceCents) && options.priceCents > 0 ? options.priceCents : null;
  if (options.offer) {
    params['metadata[offer]'] = clean(options.offer, 20);
    params['payment_intent_data[metadata][offer]'] = clean(options.offer, 20);
  }
  const stablePrice = offerCents ? null : process.env[product.stripePriceEnv];
  if (stablePrice) {
    params['line_items[0][price]'] = stablePrice;
  } else {
    params['line_items[0][price_data][currency]'] = product.currency;
    params['line_items[0][price_data][unit_amount]'] = offerCents || product.priceCents;
    params['line_items[0][price_data][product_data][name]'] = product.name;
    params['line_items[0][price_data][product_data][description]'] = product.description;
  }

  // Order bump: segunda apostila no mesmo pagamento, com preço especial.
  const bump = options.bump === true ? bumpFor(product.slug) : null;
  if (bump) {
    params['line_items[1][quantity]'] = 1;
    params['line_items[1][price_data][currency]'] = product.currency;
    params['line_items[1][price_data][unit_amount]'] = bump.priceCents;
    params['line_items[1][price_data][product_data][name]'] = bump.name + ' (oferta no checkout)';
    params['metadata[bump_slugs]'] = bump.slug;
    params['payment_intent_data[metadata][bump_slugs]'] = bump.slug;
  }

  return request('/checkout/sessions', { method: 'POST', params });
}

async function createHostedCheckout(req, slug, options = {}) {
  return createCheckout(req, slug, { ...options, embedded: false });
}

module.exports = { SITE_ID, PROJECT_ID, CHECKOUT_TTL_SECONDS, createCheckout, createHostedCheckout };
