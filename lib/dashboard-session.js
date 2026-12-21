const { hkdfSync, randomBytes, createCipheriv, createDecipheriv } = require('node:crypto');

const NAME = '__Host-ta_dashboard';
const ATTRS = 'Path=/; Secure; HttpOnly; SameSite=Strict';
const DAYS = 90;

// O CRM exige a credencial em cada consulta. Só o servidor abre a sessão
// e o CRM continua a validar a senha, inclusive depois de uma troca.
function sessionKey() {
  const secret = process.env.DASHBOARD_SESSION_SECRET || process.env.ACCESS_SIGNING_SECRET ||
    process.env.R2_SECRET_ACCESS_KEY;
  if (!secret || secret.length < 32) throw new Error('Sessão do painel indisponível.');
  return hkdfSync('sha256', secret, '', 'trilha-aprova/dashboard/session/v1', 32);
}

function saveSession(res, key, remember) {
  const seconds = remember ? DAYS * 86400 : 12 * 3600;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sessionKey(), iv);
  const body = JSON.stringify({ key, expires: Date.now() + seconds * 1000 });
  const token = Buffer.concat([iv, cipher.update(body, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  res.setHeader('Set-Cookie', NAME + '=' + token.toString('base64url') + '; ' + ATTRS +
    (remember ? '; Max-Age=' + seconds : ''));
}

function readSession(req) {
  const value = req.cookies?.[NAME];
  if (!value || value.length > 2048) return '';
  try {
    const token = Buffer.from(value, 'base64url');
    const cipher = createDecipheriv('aes-256-gcm', sessionKey(), token.subarray(0, 12));
    cipher.setAuthTag(token.subarray(-16));
    const payload = Buffer.concat([cipher.update(token.subarray(12, -16)), cipher.final()]);
    const { key, expires } = JSON.parse(payload.toString('utf8'));
    return typeof key === 'string' && expires > Date.now() ? key : '';
  } catch {
    return '';
  }
}

function clearSession(res) {
  res.setHeader('Set-Cookie', NAME + '=; ' + ATTRS + '; Max-Age=0');
}

module.exports = { saveSession, readSession, clearSession };
