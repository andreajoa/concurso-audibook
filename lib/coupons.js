'use strict';

/**
 * Cupons de desconto da Trilha Aprova com validade real conferida no servidor.
 * Funciona igualmente para Cartão e Pix, sem depender de promo code da conta Stripe.
 */
const COUPONS = {
  TRILHA10: {
    code: 'TRILHA10',
    off: 0.10,
    percent: 10,
    // 07/12/2026 às 23:00 (horário de Brasília, UTC-3)
    expiresAt: '2026-12-07T23:00:00-03:00',
    expiresLabel: 'hoje (07/12/2026) às 23h',
    expiredLabel: 'às 23h de 07/12/2026'
  },
  // Ano Novo: e-mail para quem já comprou
  CLIENTE20: {
    code: 'CLIENTE20',
    off: 0.20,
    percent: 20,
    // 02/01/2027 às 23:00 (horário de Brasília, UTC-3)
    expiresAt: '2027-01-02T23:00:00-03:00',
    expiresLabel: 'sábado (02/01/2027) às 23h',
    expiredLabel: 'às 23h de 02/01/2027'
  }
};

function normalizeCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
}

function validateCoupon(rawCode, now = new Date()) {
  const code = normalizeCode(rawCode);
  if (!code) return { valid: false, reason: 'empty', error: 'Digite um código de desconto.' };
  const coupon = COUPONS[code];
  if (!coupon) return { valid: false, reason: 'not_found', error: 'Código de desconto inválido.' };
  const expiresMs = Date.parse(coupon.expiresAt);
  if (!Number.isFinite(expiresMs) || now.getTime() > expiresMs) {
    return {
      valid: false,
      expired: true,
      reason: 'expired',
      code: coupon.code,
      expiresAt: coupon.expiresAt,
      error: `O cupom ${coupon.code} expirou ${coupon.expiredLabel}.`
    };
  }
  return {
    valid: true,
    code: coupon.code,
    off: coupon.off,
    percent: coupon.percent,
    expiresAt: coupon.expiresAt,
    expiresMs,
    expiresLabel: coupon.expiresLabel
  };
}

function applyDiscount(priceCents, coupon) {
  return Math.max(100, Math.round(Number(priceCents) * (1 - coupon.off)));
}

module.exports = { COUPONS, normalizeCode, validateCoupon, applyDiscount };
