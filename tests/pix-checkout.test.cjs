const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// Capture the params sent to Stripe instead of calling it.
const stripePath = path.resolve(__dirname, '../lib/stripe.js');
const sent = [];
require.cache[stripePath] = { id: stripePath, filename: stripePath, loaded: true,
  exports: { request: async (url, options) => { sent.push(options.params); return { id: 'cs_test', url: 'https://checkout' }; },
             baseUrl: () => 'https://www.concursotrilhaaprova.online' } };
const { createCheckout } = require('../lib/checkout-hosted');
const req = { headers: { host: 'www.concursotrilhaaprova.online' } };

test('card only when STRIPE_PIX_ENABLED=false', async () => {
  process.env.STRIPE_PIX_ENABLED = 'false';
  await createCheckout(req, 'redacao-nivel-fundamental-2026', { embedded: true });
  const params = sent.at(-1);
  assert.equal(params['payment_method_types[0]'], 'card');
  assert.equal(params['payment_method_types[1]'], undefined);
  assert.equal(params.payment_method_configuration, undefined);
});

test('Pix, Card and Wallets join via dedicated Trilha PMC with Trilha branding', async () => {
  delete process.env.STRIPE_PIX_ENABLED;
  await createCheckout(req, 'redacao-nivel-fundamental-2026', { embedded: true, name: 'Maria Silva', email:'cliente@example.invalid' });
  const params = sent.at(-1);
  assert.equal(params.customer_email, 'cliente@example.invalid');
  assert.equal(params['payment_intent_data[receipt_email]'], undefined);
  assert.equal(params.payment_method_configuration, 'pmc_1Uk9axG3HxcyUpFW98sKQAsb');
  assert.equal(params['payment_method_options[pix][expires_after_seconds]'], String(24 * 60 * 60 - 60));
  assert.equal(params['payment_method_options[card][setup_future_usage]'], undefined, 'pagamento único não deve pedir autorização de cobranças futuras');
  assert.ok(String(params['payment_intent_data[description]'] || '').startsWith('Trilha Aprova — '), 'descrição identifica Trilha Aprova');
  assert.equal(params['payment_intent_data[statement_descriptor_suffix]'], 'TRILHAAPROVA');
  assert.equal(params['branding_settings[display_name]'], 'Trilha Aprova');
  assert.equal(params['branding_settings[logo][file]'], undefined, 'Stripe recusa logo em embedded');
  assert.equal(params['after_expiration[recovery][enabled]'], 'true');
  assert.equal(params['metadata[buyer_name]'], 'Maria Silva');
  const ttl = Number(params.expires_at) - Math.floor(Date.now() / 1000);
  assert.ok(ttl > 23 * 3600 && ttl <= 24 * 3600, 'checkout e QR do Pix valem 24 h (limite da Stripe)');
  assert.equal(params['adaptive_pricing[enabled]'], 'false', 'Pix needs the checkout to stay in BRL');

  // Hosted inclui o logo oficial da Trilha Aprova; cupom com prazo desliga recovery de 30 dias
  await createCheckout(req, 'redacao-nivel-fundamental-2026', { embedded: false, expiresAtMs: Date.now() + 7200 * 1000 });
  const hosted = sent.at(-1);
  assert.equal(hosted['branding_settings[logo][type]'], 'file');
  assert.equal(hosted['branding_settings[logo][file]'], 'file_1Uk9ezG3HxcyUpFWmQuLDysV');
  assert.equal(hosted['after_expiration[recovery][enabled]'], 'false');
  delete process.env.STRIPE_PIX_ENABLED;
});
