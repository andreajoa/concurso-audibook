/**
 * Trilha Plus — o que a pessoa faz sozinha, sem login (04/12/2026).
 * Entra por api/forms.js com kind 'plus' (o plano tem 12 funções, todas ocupadas).
 *
 *   op 'status'   { chave }       → plano, situação, válido até
 *   op 'cancelar' { chave }       → cancela a renovação no Stripe; vale até o fim do mês pago
 *   op 'bonus'    { session_id }  → quem comprou apostila ganha 30 dias de Plus (uma vez por compra)
 *
 * A chave (link do e-mail) é a identidade, como no caderno de erros.
 */

const loja = require('./assinaturas');
const { request, verifyPurchase } = require('./stripe');

const SITUACAO = {
  ativa: 'Ativo — renova todo mês',
  cancelando: 'Cancelado — continua valendo até o fim do mês pago',
  bonus: 'Bônus de quem comprou apostila',
  atrasada: 'Pagamento em atraso',
  encerrada: 'Encerrado',
  pendente: 'Aguardando pagamento'
};

function resumo(p) {
  return {
    ok: true, ativo: loja.ativa(p), status: p.status, situacao: SITUACAO[p.status] || p.status,
    vale_ate: p.vale_ate || null, pode_cancelar: Boolean(p.stripe_subscription) && p.status === 'ativa'
  };
}

module.exports = async (req, res) => {
  const b = (req.body && typeof req.body === 'object') ? req.body : {};
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (b.op === 'bonus') {
      const compra = await verifyPurchase(String(b.session_id || '').slice(0, 300)).catch(() => null);
      if (!compra || !compra.email) return res.status(403).json({ error: 'Não encontramos a compra deste link.' });
      const p = await loja.registrar({ email: compra.email, status: 'bonus', origem: compra.session.id, plano: 'plus' });
      if (!p) return res.status(400).json({ error: 'Não foi possível liberar o bônus.' });
      return res.status(200).json({ ...resumo(p), chave: p.chave });
    }

    const p = await loja.pessoaPorChave(b.chave);
    if (!p) return res.status(401).json({ error: 'Esta chave não abre nenhum Trilha Plus. Confira o link do e-mail.' });

    if (b.op === 'cancelar') {
      if (!p.stripe_subscription || p.status !== 'ativa') return res.status(200).json(resumo(p));
      const sub = await request(`/subscriptions/${encodeURIComponent(p.stripe_subscription)}`, {
        method: 'POST', params: { cancel_at_period_end: 'true' }
      });
      const vale = sub && (sub.current_period_end || sub.cancel_at);
      const novo = await loja.atualizarPorAssinatura(p.stripe_subscription, 'cancelando', vale ? new Date(vale * 1000).toISOString() : p.vale_ate);
      return res.status(200).json(resumo(novo || p));
    }

    return res.status(200).json(resumo(p));
  } catch (e) {
    console.error('plus', e && e.message);
    return res.status(503).json({ error: 'Não foi possível consultar agora. Tente de novo em instantes.' });
  }
};
