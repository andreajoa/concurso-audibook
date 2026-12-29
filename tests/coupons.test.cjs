const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCoupon, applyDiscount } = require('../lib/coupons');

test('TRILHA10 aplica 10% de desconto antes das 23h de 07/12/2026 (BRT)', () => {
  const before = new Date('2026-12-07T22:59:59-03:00');
  const c = validateCoupon(' trilha10 ', before);
  assert.equal(c.valid, true);
  assert.equal(c.code, 'TRILHA10');
  assert.equal(c.percent, 10);
  assert.equal(applyDiscount(4090, c), 3681);
});

test('TRILHA10 expira automaticamente após 23h de 07/12/2026 (BRT)', () => {
  const after = new Date('2026-12-07T23:00:01-03:00');
  const c = validateCoupon('TRILHA10', after);
  assert.equal(c.valid, false);
  assert.equal(c.expired, true);
  assert.match(c.error, /expirou/i);
});

test('cupom desconhecido ou vazio é recusado', () => {
  assert.equal(validateCoupon('').valid, false);
  assert.equal(validateCoupon('NAOEXISTE').valid, false);
});

test('e-mail do cupom renderiza layout da Trilha Aprova com código, preço com 10% OFF e prazo 23h', () => {
  const { couponRecoveryEmailHtml } = require('../lib/email');
  const { getProduct } = require('../lib/catalog'); // o teste é do layout: não depende de a prova já ter passado
  const product = getProduct('banestes-tecnico-bancario-2026');
  const coupon = validateCoupon('TRILHA10', new Date('2026-12-07T18:00:00-03:00'));
  const html = couponRecoveryEmailHtml({
    name: 'Andrea', product, coupon, finalCents: applyDiscount(product.priceCents, coupon),
    origin: 'https://www.concursotrilhaaprova.online',
    ctaUrl: 'https://www.concursotrilhaaprova.online/comprar?produto=banestes-tecnico-bancario-2026&cupom=TRILHA10'
  });
  assert.ok(html.includes('TRILHA10'));
  assert.ok(html.includes('R$ 36,81'));
  assert.ok(html.includes('23h'));
  assert.ok(html.includes('trilha-aprova-logo.webp'));
  assert.ok(!/vastara|coreunit/i.test(html));
});
