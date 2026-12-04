const { trackHandler } = require('../lib/analytics');
const metricas = require('../lib/metricas');
const base = trackHandler();
// /api/metric chega aqui por rewrite (vercel.json): uso das ferramentas e dos anúncios, gravado no R2.
module.exports = (req, res) => (req.query?.op === 'metric' ? metricas.handler(req, res) : base(req, res));
