const crypto = require('crypto');
const { verifyPurchase, updateSessionMetadata, baseUrl } = require('../lib/stripe');
const { sendAccessEmail } = require('../lib/email');
const trava = require('../lib/acesso-email');
const { getProduct, catalog } = require('../lib/catalog');
const { rpc } = require('../lib/crm-rpc');
const footer = require('fs').readFileSync(require('path').join(__dirname, '../lib/site-footer.html'), 'utf8');
const { signedProductAssets } = require('../lib/r2');
const { localDoPedido, somarLocal } = require('../lib/geo');

const esc = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* MODO DONO — ver a entrega por dentro, sem comprar.
 *
 * O endereço de uma apostila pode ser aberto em qualquer computador, celular ou
 * navegador. Se não houver compra validada nem passe de proprietário naquele
 * navegador, a própria página pede a senha do dashboard. A senha é enviada por
 * POST, nunca precisa ficar gravada no link e, depois de validada, o servidor
 * cria um passe HttpOnly de 12 horas e volta para o mesmo URL limpo da apostila.
 *
 * Assim o link permanece portátil sem transformar PDF e audiobook pagos em
 * conteúdo público. O cliente continua entrando pela compra/recuperação normal.
 */
const PASSE = 'ta_dono';
const DURACAO_PASSE_MS = 12 * 60 * 60 * 1000;
const DURACAO_PASSE_SEGUNDOS = Math.floor(DURACAO_PASSE_MS / 1000);

function segredoDoPasse() {
  const base = process.env.R2_SECRET_ACCESS_KEY || process.env.STRIPE_SECRET_KEY || '';
  return base.length >= 20 ? base : null;
}

function assinarPasse(expiraEm) {
  const segredo = segredoDoPasse();
  if (!segredo) return null;
  const firma = crypto.createHmac('sha256', segredo).update('dono.' + expiraEm).digest('base64url');
  return expiraEm + '.' + firma;
}

function passeValido(valor) {
  const partes = String(valor || '').split('.');
  if (partes.length !== 2) return false;
  const expiraEm = Number(partes[0]);
  if (!Number.isFinite(expiraEm) || expiraEm < Date.now()) return false;
  const esperado = assinarPasse(expiraEm);
  if (!esperado) return false;
  const a = Buffer.from(String(valor));
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function lerCookie(req, nome) {
  const bruto = String(req.headers.cookie || '');
  for (const parte of bruto.split(';')) {
    const corte = parte.indexOf('=');
    if (corte > 0 && parte.slice(0, corte).trim() === nome) return decodeURIComponent(parte.slice(corte + 1).trim());
  }
  return '';
}

async function senhaDoPainelConfere(senha) {
  if (senha.length < 20 || senha.length > 256) return false;
  try {
    await rpc('crm_dashboard_activity', { p_admin_key: senha, p_days: 1 });
    return true;
  } catch { return false; }
}

async function lerFormulario(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Object.fromEntries(new URLSearchParams(req.body));
  if (Buffer.isBuffer(req.body)) return Object.fromEntries(new URLSearchParams(req.body.toString('utf8')));

  const partes = [];
  let total = 0;
  for await (const pedaco of req) {
    total += pedaco.length;
    if (total > 4096) throw new Error('formulario_grande');
    partes.push(pedaco);
  }
  return Object.fromEntries(new URLSearchParams(Buffer.concat(partes).toString('utf8')));
}

function gravarPasse(res) {
  const passe = assinarPasse(Date.now() + DURACAO_PASSE_MS);
  if (!passe) return false;
  res.setHeader('Set-Cookie', `${PASSE}=${encodeURIComponent(passe)}; HttpOnly; Secure; SameSite=Strict; Path=/api/access-page; Max-Age=${DURACAO_PASSE_SEGUNDOS}`);
  return true;
}

function seletorDeApostilas(slugAtual) {
  const itens = Object.values(catalog).map(p =>
    `<a class="button-link${p.slug === slugAtual ? '' : ' alt'}" style="padding:8px 12px;font-size:13px" href="/api/access-page?slug=${encodeURIComponent(p.slug)}">${esc(p.shortName || p.name)}</a>`).join('');
  return '<div class="portal-card" style="margin-bottom:18px"><p style="margin:0 0 10px;font-size:12px;letter-spacing:1.2px;color:#66717e">MODO DONO — VOCÊ ESTÁ VENDO EXATAMENTE A PÁGINA QUE O CLIENTE RECEBE</p>' +
    `<div style="display:flex;flex-wrap:wrap;gap:8px">${itens}</div></div>`;
}

// Cliente com mais de uma apostila na mesma compra (order bump / upsell): botões para alternar.
function seletorDoCliente(sessionId, slugs, slugAtual) {
  if (!slugs || slugs.length < 2) return '';
  const itens = slugs.map(s => getProduct(s)).filter(Boolean).map(p =>
    `<a class="button-link${p.slug === slugAtual ? '' : ' alt'}" style="padding:8px 12px;font-size:13px" href="/api/access-page?session_id=${encodeURIComponent(sessionId)}&slug=${encodeURIComponent(p.slug)}">${esc(p.shortName || p.name)}</a>`).join('');
  return '<div class="portal-card" style="margin-bottom:18px"><p style="margin:0 0 10px;font-size:12px;letter-spacing:1.2px;color:#66717e">SUAS APOSTILAS NESTA COMPRA</p>' +
    `<div style="display:flex;flex-wrap:wrap;gap:8px">${itens}</div></div>`;
}

function telaLoginDono(slug, mensagem = '') {
  const product = getProduct(slug) || getProduct(Object.keys(catalog)[0]);
  const slugSeguro = product ? product.slug : String(slug || '');
  const nome = product ? (product.shortName || product.name) : 'Apostila';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Acesso do proprietário | Trilha Aprova</title><link rel="stylesheet" href="/store.css"><link rel="stylesheet" href="/trilha.css"><link rel="stylesheet" href="/site-footer.css"></head><body class="portal"><header class="portal-header"><div class="shell"><a href="/" class="ta-brand"><img src="/assets/trilha-aprova-logo.webp" alt="Trilha Aprova" style="width:112px;height:54px;object-fit:contain"></a><a class="button-link alt" style="padding:8px 11px" href="/recuperar.html">Recuperar acesso de cliente</a></div></header><main class="portal-main shell" style="max-width:760px"><section class="portal-card" style="margin:42px auto;max-width:560px"><span class="eyebrow">ACESSO DO PROPRIETÁRIO</span><h1 style="margin-bottom:8px">${esc(nome)}</h1><p style="color:#66717e">Este link funciona em qualquer navegador ou dispositivo. Para manter PDFs e audiobooks protegidos, confirme a mesma senha usada no dashboard da Trilha Aprova.</p>${mensagem ? `<p role="alert" style="padding:10px 12px;border-radius:10px;background:#fff1f1;color:#8a1c1c">${esc(mensagem)}</p>` : ''}<form method="post" action="/api/access-page" autocomplete="on"><input type="hidden" name="slug" value="${esc(slugSeguro)}"><label for="senha-dono" style="display:block;font-weight:700;margin:18px 0 7px">Senha do dashboard</label><input id="senha-dono" name="admin" type="password" autocomplete="current-password" required style="width:100%;box-sizing:border-box;padding:13px 14px;border:1px solid #cfd6df;border-radius:10px;font:inherit"><button class="button-link" type="submit" style="margin-top:14px;border:0;cursor:pointer">Abrir apostilas e audiobooks</button></form><p class="legal-note" style="margin-top:18px">Depois da validação, este navegador permanece autorizado por 12 horas. Em outro navegador ou aparelho, basta abrir o mesmo link e informar a senha novamente.</p></section></main>${footer}</body></html>`;
}

/* Trava do e-mail da compra (ver lib/acesso-email.js): sem passe neste navegador, a página
   não mostra o material — oferece mandar o link para a caixa de entrada de quem pagou. */
function telaTravaEmail(sessionId, slug, email, estado = '') {
  const mascara = esc(trava.mascararEmail(email));
  const aviso = estado === 'enviado'
    ? `<p role="status" style="padding:12px 14px;border-radius:10px;background:#eef8f1;color:#1d5b36">Pronto! Enviamos um link de acesso para <strong>${mascara}</strong>. Abra o e-mail (confira também spam e promoções) e toque em <strong>Abrir meu material</strong>.</p>`
    : estado === 'limite'
      ? `<p role="alert" style="padding:12px 14px;border-radius:10px;background:#fff6e5;color:#7a4b00">Este material já está liberado no número máximo de aparelhos desta compra (${trava.maxAparelhos()}). O acesso é pessoal. Se você trocou de celular ou computador, <a href="/contato">fale com o suporte</a> para liberar o aparelho novo.</p>`
    : estado === 'erro'
      ? `<p role="alert" style="padding:12px 14px;border-radius:10px;background:#fff1f1;color:#8a1c1c">Não conseguimos enviar agora. Tente de novo em alguns minutos ou fale com o suporte.</p>`
      : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Confirme seu acesso | Trilha Aprova</title><link rel="stylesheet" href="/store.css"><link rel="stylesheet" href="/trilha.css"><link rel="stylesheet" href="/site-footer.css"></head><body class="portal"><header class="portal-header"><div class="shell"><a href="/" class="ta-brand"><img src="/assets/trilha-aprova-logo.webp" alt="Trilha Aprova" style="width:112px;height:54px;object-fit:contain"></a></div></header><main class="portal-main shell" style="max-width:760px"><section class="portal-card" style="margin:42px auto;max-width:560px"><span class="eyebrow">ACESSO PROTEGIDO</span><h1 style="margin-bottom:8px">Confirme pelo e-mail da compra</h1><p style="color:#66717e">Seu material é pessoal e abre apenas pelo e-mail usado no pagamento: <strong>${mascara}</strong>. Vamos mandar um link de acesso para essa caixa de entrada. Depois de abrir pelo e-mail, este navegador fica liberado por 30 dias (até ${trava.maxAparelhos()} aparelhos por compra).</p>${aviso}<form method="post" action="/api/access-page"><input type="hidden" name="acao" value="enviar-acesso"><input type="hidden" name="session_id" value="${esc(sessionId)}"><input type="hidden" name="slug" value="${esc(slug || '')}"><button class="button-link" type="submit" style="margin-top:10px;border:0;cursor:pointer">${estado === 'enviado' ? 'Enviar de novo' : 'Enviar link para ' + mascara}</button></form><p class="legal-note" style="margin-top:18px">Este não é o seu e-mail? Então este acesso pertence a outra pessoa. Para comprar o seu, visite <a href="/apostilas-para-concurso">nossas apostilas</a>.</p></section></main>${footer}</body></html>`;
}

function responderTrava(res, sessionId, slug, email, estado = '', status = 403) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  return res.end(telaTravaEmail(sessionId, slug, email, estado));
}

function enderecoLimpo(sessionId, slug) {
  return '/acesso?session_id=' + encodeURIComponent(sessionId) + (slug ? '&slug=' + encodeURIComponent(slug) : '');
}

async function enviarLinkDaCompra(req, purchase, slug) {
  const nomes = purchase.slugs.map(s => getProduct(s)?.name).filter(Boolean).join(' + ');
  const janela = Math.floor(Date.now() / (10 * 60 * 1000));
  return sendAccessEmail({
    to: purchase.email,
    productName: nomes || getProduct(purchase.slug).name,
    accessUrl: trava.linkDeAcesso(baseUrl(req), purchase.session.id, purchase.email, slug),
    idempotencyKey: `acesso-trava-${purchase.session.id}-${janela}`
  });
}

function responderLoginDono(res, slug, mensagem = '', status = 200) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  return res.end(telaLoginDono(slug, mensagem));
}

module.exports = async (req, res) => {
  try {
    const consulta = req.query || {};
    const primeiroSlug = Object.keys(catalog)[0];
    const slugSolicitado = String(consulta.slug || primeiroSlug);

    // Em qualquer navegador, o mesmo link abre um login seguro do proprietário.
    // A senha vai por POST e nunca precisa ser adicionada ao URL compartilhável.
    if (String(req.method || 'GET').toUpperCase() === 'POST') {
      const formulario = await lerFormulario(req);
      if (formulario.acao === 'enviar-acesso') {
        const sid = String(formulario.session_id || '');
        const pedido = String(formulario.slug || '');
        const compra = await verifyPurchase(sid);
        if (!compra || !compra.email) {
          res.statusCode = 303;
          res.setHeader('Location', '/recuperar.html');
          return res.end();
        }
        const slugValido = compra.slugs.includes(pedido) ? pedido : '';
        try {
          await enviarLinkDaCompra(req, compra, slugValido);
          return responderTrava(res, sid, slugValido, compra.email, 'enviado', 200);
        } catch (error) {
          console.error('acesso_trava_envio', error);
          return responderTrava(res, sid, slugValido, compra.email, 'erro', 503);
        }
      }
      const slug = String(formulario.slug || slugSolicitado || primeiroSlug);
      const senha = String(formulario.admin || '');
      if (!segredoDoPasse() || !(await senhaDoPainelConfere(senha))) {
        return responderLoginDono(res, slug, 'Senha não reconhecida. Use a mesma senha do dashboard.', 401);
      }
      if (!gravarPasse(res)) return responderLoginDono(res, slug, 'Não foi possível criar o acesso seguro agora.', 503);
      res.statusCode = 303;
      res.setHeader('Location', '/api/access-page?slug=' + encodeURIComponent(slug));
      return res.end();
    }

    // Compatibilidade com o modo antigo ?admin=...; valida e limpa o endereço.
    const senha = String(consulta.admin || '');
    if (senha) {
      if (!segredoDoPasse() || !(await senhaDoPainelConfere(senha))) {
        return responderLoginDono(res, slugSolicitado, 'Senha não reconhecida. Use a mesma senha do dashboard.', 401);
      }
      if (!gravarPasse(res)) return responderLoginDono(res, slugSolicitado, 'Não foi possível criar o acesso seguro agora.', 503);
      res.statusCode = 302;
      res.setHeader('Location', '/api/access-page?slug=' + encodeURIComponent(slugSolicitado));
      return res.end();
    }

    const dono = passeValido(lerCookie(req, PASSE));
    let product = null;
    let seletorCliente = '';
    if (dono) {
      product = getProduct(slugSolicitado) || getProduct(primeiroSlug);
    } else {
      const sessionId = String(consulta.session_id || '');
      if (!sessionId) return responderLoginDono(res, slugSolicitado);

      const purchase = await verifyPurchase(sessionId);
      if (!purchase) {
        res.statusCode = 302;
        res.setHeader('Location', '/recuperar.html');
        return res.end();
      }
      const pedido = String(consulta.slug || '');
      const slugPedido = purchase.slugs.includes(pedido) ? pedido : '';

      // Trava (só compras novas — lib/acesso-email.js): e-mail da compra + limite de aparelhos.
      if (trava.travaAtiva(purchase.session)) {
        if (!purchase.email || !trava.segredo()) return responderTrava(res, sessionId, slugPedido, purchase.email || '', 'erro', 503);
        const token = String(consulta.t || '');
        const tokenOk = token ? trava.tokenConfere(sessionId, purchase.email, token) : false;
        if (token && !tokenOk) return responderTrava(res, sessionId, slugPedido, purchase.email);
        if (!trava.passeValido(req, purchase.session, purchase.email)) {
          // Libera este aparelho só com o link do e-mail ou no navegador que acabou de pagar.
          if (!tokenOk && !trava.podeReivindicarPrimeiroNavegador(purchase.session)) return responderTrava(res, sessionId, slugPedido, purchase.email);
          const novo = trava.novoAparelho(purchase.session);
          if (!novo) return responderTrava(res, sessionId, slugPedido, purchase.email, 'limite');
          await updateSessionMetadata(sessionId, novo.metadata);
          res.setHeader('Set-Cookie', trava.cookieDoPasse(req, sessionId, purchase.email, novo.aparelho));
        }
        if (token) {
          // Tira o token do endereço (histórico, prints e cabeçalho Referer).
          res.statusCode = 303;
          res.setHeader('Location', enderecoLimpo(sessionId, slugPedido));
          return res.end();
        }
      }
      // Cidades de onde a compradora abre o material (dashboard). Só grava quando aparece cidade nova.
      const novaLista = somarLocal(purchase.session.metadata?.acesso_locais, localDoPedido(req));
      if (novaLista) await updateSessionMetadata(sessionId, { acesso_locais: novaLista }).catch(error => console.error('acesso_local', error));
      product = getProduct(slugPedido || purchase.slug);
      seletorCliente = seletorDoCliente(sessionId, purchase.slugs, product.slug);
    }

    const assets = await signedProductAssets(product);
    const tracks = assets.tracks.map((track, index) => `<div class="track" data-row="${index}"><button class="track-play" type="button" data-play="${index}" data-src="${esc(track.streamUrl)}">▶</button><div class="track-copy"><b>${esc(track.title)}</b><small>${esc(track.subtitle)}</small></div><a class="track-download" href="${esc(track.downloadUrl)}" aria-label="Baixar ${esc(track.title)}">↓</a></div>`).join('');
    // Curso de Redação: atalho para a Correção Trilha Aprova (bônus do curso).
    // Trilha Plus (04/12/2026): quem comprou apostila libera 30 dias de Plus, uma vez por compra.
    const plusUi = dono ? '' : `<div class="portal-card" id="plus-bonus" style="display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin:0 0 18px;border:2px solid #15756e;background:#f3faf8"><span style="font-size:30px" aria-hidden="true">★</span><span style="flex:1;min-width:220px"><b style="color:#08284f;font-size:17px">Seu bônus: 30 dias de Trilha Plus</b><br><small style="color:#4d5d6c">20 correções de redação com IA por mês e caderno de erros em todos os aparelhos. Sem cartão.</small></span><button type="button" class="button-link" data-plus-bonus style="border:0;cursor:pointer">Liberar meu bônus</button><small data-plus-msg style="flex-basis:100%;color:#33506a"></small></div><script>(()=>{const b=document.querySelector('[data-plus-bonus]'),m=document.querySelector('[data-plus-msg]');if(!b)return;b.onclick=()=>{b.disabled=true;m.textContent='Liberando…';fetch('/api/forms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'plus',op:'bonus',session_id:${JSON.stringify(String(consulta.session_id || ''))}})}).then(r=>r.json().then(j=>{if(!r.ok)throw new Error(j.error||'Não foi possível liberar agora.');return j})).then(j=>{try{localStorage.setItem('trilha:ferramentas:v1:chave-caderno',JSON.stringify(j.chave))}catch(e){}const ate=j.vale_ate?new Date(j.vale_ate).toLocaleDateString('pt-BR'):'';m.innerHTML='Pronto: Plus ativo neste aparelho'+(ate?' até '+ate:'')+'. <a href="/corretor">Corrigir uma redação</a> · <a href="/ferramentas/caderno-de-erros">Abrir o caderno</a> · <a href="/plus">Ver meu Plus</a>';b.hidden=true}).catch(e=>{m.textContent=e.message;b.disabled=false})}})();</script>`;
    const corretorUi = product.kind === 'curso' ? `<a class="portal-card" style="display:flex;align-items:center;gap:14px;margin:0 0 18px;text-decoration:none;border:2px solid #caa65a;background:#fffdf7" href="/corretor?session_id=${esc(encodeURIComponent(String(consulta.session_id || '')))}"><span style="font-size:34px">✍️</span><span><b style="color:#08284f;font-size:18px">Enviar minha redação para a Correção Trilha Aprova</b><br><small style="color:#66717e">Envie a foto da sua redação e receba nota, erros corrigidos, dicas e a versão reescrita.</small></span></a>` : '';
    // Produto só em PDF (caderno de simulados) não mostra o player de áudio.
    const audioUi = assets.tracks.length ? `<div class="tabs"><button class="active" type="button">▶ Audiobook</button><a class="button-link alt" style="padding:9px 12px" href="${esc(assets.pdf)}" target="_blank" rel="noopener">▤ Abrir PDF</a></div><audio id="portal-player" class="player" controls preload="metadata"></audio><div class="speed"><button data-speed="1" class="active">1×</button><button data-speed="1.25">1.25×</button><button data-speed="1.5">1.5×</button><button data-speed="2">2×</button></div><p id="now-playing" style="font-size:12px;color:#66717e"></p><div class="track-list">${tracks}</div>` : `<div class="tabs"><a class="button-link alt" style="padding:9px 12px" href="${esc(assets.pdf)}" target="_blank" rel="noopener">▤ Abrir PDF</a></div>`;
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Minha área | Trilha Aprova</title><link rel="stylesheet" href="/store.css"><link rel="stylesheet" href="/trilha.css"><link rel="stylesheet" href="/site-footer.css"><link rel="stylesheet" href="/newsletter.css"></head><body class="portal"><header class="portal-header"><div class="shell"><a href="/" class="ta-brand"><img src="/assets/trilha-aprova-logo.webp" alt="Trilha Aprova" style="width:112px;height:54px;object-fit:contain"></a><a class="button-link alt" style="padding:8px 11px" href="/recuperar.html">Recuperar acesso</a></div></header><main class="portal-main shell">${dono ? seletorDeApostilas(product.slug) : seletorCliente}<div class="portal-title"><div><span class="eyebrow">MINHA TRILHA</span><h1>${esc(product.shortName || product.name)}</h1><p style="color:#66717e;margin:0">${esc(product.edition)} • ${esc(product.audience)}</p></div><a class="button-link" href="${esc(assets.pdfDownload)}">↓ Baixar PDF</a></div>${corretorUi}${plusUi}<div class="portal-grid"><aside class="portal-card"><img class="portal-cover" src="${esc(assets.cover)}" alt="Capa da apostila">${audioUi}</aside><section class="portal-card"><iframe src="${esc(assets.pdf)}#view=FitH&toolbar=1&navpanes=0" class="pdf-frame" title="Leitor da apostila"></iframe></section></div><p class="legal-note" style="text-align:center;margin-top:22px">Acesso pessoal Trilha Aprova. Os links de arquivo são temporários e protegidos.</p></main>${footer}<script src="/cookie-consent.js" defer></script><script src="/newsletter.js" defer></script><script>(()=>{const p=document.getElementById('portal-player');if(!p)return;const buttons=[...document.querySelectorAll('[data-play]')],rows=[...document.querySelectorAll('[data-row]')];let current=-1,speed=1;function ui(){rows.forEach((r,i)=>{const b=buttons[i],on=i===current,playing=on&&!p.paused&&!p.ended;r.classList.toggle('active',on);b.textContent=playing?'⏸':'▶'});if(current>=0)document.getElementById('now-playing').textContent=(p.paused?'Selecionado: ':'Tocando: ')+rows[current].querySelector('b').textContent}buttons.forEach((b,i)=>b.onclick=()=>{if(i===current){p.paused?p.play():p.pause();return}p.pause();current=i;p.src=b.dataset.src;p.playbackRate=speed;p.load();p.play().catch(()=>{});ui()});document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>{speed=Number(b.dataset.speed);p.playbackRate=speed;document.querySelectorAll('[data-speed]').forEach(x=>x.classList.toggle('active',x===b))});p.onplay=ui;p.onpause=ui;p.onended=()=>{ui();if(current<buttons.length-1)buttons[current+1].click()}})();</script>${dono ? '' : '<script src="/analytics-crm.js"></script><script src="/access-tracking.js"></script>'}</body></html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(200).send(html);
  } catch (error) {
    console.error('access-page', error);
    return res.status(500).send('Não foi possível carregar seu material agora.');
  }
};
