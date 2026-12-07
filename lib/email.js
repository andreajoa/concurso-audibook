const crypto = require('crypto');

function escapeHtml(value='') {
  return String(value).replace(/[&<>\"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]));
}

function fromAddress() {
  return process.env.EMAIL_FROM || 'Trilha Aprova <novidades@concursotrilhaaprova.online>';
}

/* Transbordo (pedido do André, 27/11/2026): Resend primeiro; quando o Resend bate o limite → Brevo;
   quando o Brevo bate → NovaMail. Follow-ups (recuperação de checkout, marketing) saem sempre pelo
   NovaMail e voltam para o Resend se o NovaMail falhar. Resend, Brevo e Gmail SMTP continuam ligados. */
class ProviderLimitError extends Error {}
const isLimit=(status,text)=>status===429||/quota|limit|exceeded|too many|credits?/i.test(String(text||''));
const NOVAMAIL_URL=()=>(process.env.NOVAMAIL_API_URL||'https://api.novamail.nexaclouds.online').replace(/\/$/,'');
// O NovaMail envia pelo domínio verificado nele (mail.concursotrilhaaprova.online), com o mesmo nome.
const novamailFrom=()=>process.env.NOVAMAIL_FROM||fromAddress().replace(/@(?:[a-z0-9-]+\.)*concursotrilhaaprova\.online/i,'@mail.concursotrilhaaprova.online');

async function sendWithResend({ to, subject, html, text, scheduledAt, tags, idempotencyKey, replyTo }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  const body = { from:fromAddress(), to:[to], subject, html, text:text || undefined };
  if (replyTo) body.reply_to = replyTo;
  if (scheduledAt) body.scheduled_at = scheduledAt;
  if (Array.isArray(tags) && tags.length) body.tags = tags;
  const headers={ Authorization:`Bearer ${apiKey}`, 'Content-Type':'application/json' };
  if (idempotencyKey) headers['Idempotency-Key']=String(idempotencyKey).slice(0,256);
  const response = await fetch('https://api.resend.com/emails', { method:'POST', headers, body:JSON.stringify(body) });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) {
    const msg=data.message || `Resend failed: ${response.status}`;
    if (isLimit(response.status, `${data.name||''} ${msg}`)) throw new ProviderLimitError(msg);
    throw new Error(msg);
  }
  return data;
}

function brevoAddress(v) {
  const m=String(v).match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m?{name:m[1].trim()||undefined,email:m[2].trim()}:{email:String(v).trim()};
}

async function sendWithBrevo({ to, subject, html, text, scheduledAt, tags, replyTo }) {
  const apiKey=process.env.BREVO_API_KEY;
  if (!apiKey) return null;
  const response=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':apiKey,'Content-Type':'application/json',accept:'application/json'},
    body:JSON.stringify({sender:brevoAddress(fromAddress()),to:[{email:to}],replyTo:replyTo?brevoAddress(replyTo):undefined,subject,htmlContent:html,textContent:text||undefined,scheduledAt:scheduledAt||undefined,tags:Array.isArray(tags)?tags.map(t=>`${t.name}:${t.value}`):undefined})});
  const data=await response.json().catch(()=>({}));
  if (!response.ok||!data.messageId) {
    const msg=`${data.code||''} ${data.message||response.status}`;
    if (isLimit(response.status,msg)) throw new ProviderLimitError(msg);
    throw new Error(`Brevo failed: ${msg}`);
  }
  return {id:data.messageId};
}

async function sendWithNovaMail({ to, subject, html, text, scheduledAt, tags, idempotencyKey, replyTo }) {
  const apiKey=process.env.NOVAMAIL_API_KEY;
  if (!apiKey) return null;
  const headers={Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'};
  if (idempotencyKey) headers['Idempotency-Key']=String(idempotencyKey).slice(0,256);
  const response=await fetch(`${NOVAMAIL_URL()}/emails`,{method:'POST',headers,body:JSON.stringify({from:novamailFrom(),to:[to],subject,html,text:text||undefined,reply_to:replyTo?[replyTo]:undefined,scheduled_at:scheduledAt||undefined,tags:Array.isArray(tags)?tags:undefined})});
  const data=await response.json().catch(()=>({}));
  if (!response.ok||!data.id) throw new Error(`NovaMail failed: ${data.message||response.status}`);
  return data;
}

async function sendWithSmtp({ to, subject, html, replyTo }) {
  const user=process.env.SMTP_USER,pass=process.env.SMTP_APP_PASSWORD;
  if (!user || !pass) return null;
  const nodemailer=require('nodemailer');
  const transporter=nodemailer.createTransport({service:'gmail',auth:{user,pass}});
  return transporter.sendMail({from:fromAddress(),to,subject,html,replyTo});
}

async function deliver(message, {followUp=false}={}) {
  if (followUp) {
    try { const nm=await sendWithNovaMail(message); if (nm) return {provider:'novamail',id:nm.id||null}; }
    catch (error) { console.warn('[email] NovaMail falhou num follow-up; usando o Resend:', error.message); }
  }
  try { const resend=await sendWithResend(message); if (resend) return {provider:'resend',id:resend.id||null}; }
  catch (error) { if (!(error instanceof ProviderLimitError)) throw error; }
  try { const brevo=await sendWithBrevo(message); if (brevo) return {provider:'brevo',id:brevo.id||null}; }
  catch (error) { if (!(error instanceof ProviderLimitError)) throw error; }
  const nm=await sendWithNovaMail(message);
  if (nm) return {provider:'novamail',id:nm.id||null};
  const smtp=await sendWithSmtp(message);
  if (smtp) return {provider:'smtp',id:smtp.messageId||null};
  throw new Error('No email provider configured.');
}

function shell({ eyebrow, title, body, ctaLabel, ctaUrl, footer='' }) {
  const cta=ctaUrl?`<p style="margin:28px 0"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#08284f;color:#fff;text-decoration:none;padding:15px 22px;border-radius:999px;font-weight:800">${escapeHtml(ctaLabel||'Continuar')}</a></p>`:'';
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#fbf8f1;font-family:Arial,sans-serif;color:#18283d"><div style="max-width:680px;margin:0 auto;padding:26px 16px"><div style="background:#08284f;color:#fff;padding:30px;border-radius:22px 22px 0 0"><p style="margin:0 0 8px;color:#e2c887;font-size:11px;font-weight:800;letter-spacing:.14em">TRILHA APROVA • ${escapeHtml(eyebrow)}</p><h1 style="margin:0;font-family:Georgia,serif;font-weight:400;font-size:34px;line-height:1.08">${escapeHtml(title)}</h1></div><div style="background:#fff;padding:30px;border:1px solid rgba(8,40,79,.12);border-top:0;border-radius:0 0 22px 22px;font-size:15px;line-height:1.65">${body}${cta}${footer}<hr style="border:0;border-top:1px solid rgba(8,40,79,.12);margin:28px 0 20px"><p style="margin:0;color:#6d7785;font-size:12px"><strong style="color:#08284f">Trilha Aprova</strong><br>Materiais digitais para preparação em concursos públicos.</p></div></div></body></html>`;
}

function accessEmailHtml({ productName, accessUrl }) {
  const body=`<p>Seu pagamento de <strong>${escapeHtml(productName)}</strong> foi confirmado e sua trilha de estudo já está liberada.</p><p>Você pode ler o PDF na plataforma, baixar a apostila e ouvir ou baixar o audiobook por capítulos quando esses formatos estiverem incluídos no produto.</p><div style="padding:17px;border-radius:15px;background:#fbf8f1;border-left:4px solid #caa65a"><strong style="color:#08284f">Guarde este e-mail.</strong><p style="margin:6px 0 0;color:#697586">Ele contém seu caminho de volta ao material. Se perder o acesso, use o mesmo e-mail da compra na recuperação da Trilha Aprova.</p></div>`;
  return shell({eyebrow:'COMPRA APROVADA',title:'Sua trilha está liberada.',body,ctaLabel:'Abrir meu material',ctaUrl:accessUrl,footer:'<p style="color:#405047">Estude com direção, revise com constância e use o material para identificar onde ainda precisa reforçar.<br><strong>Trilha Aprova</strong></p>'});
}

async function sendAccessEmail({to,productName,accessUrl,idempotencyKey}) {
  return deliver({to,subject:`Trilha Aprova — seu acesso a ${productName}`,html:accessEmailHtml({productName,accessUrl}),tags:[{name:'type',value:'purchase'}],idempotencyKey});
}

/* A chave do caderno é a identidade da pessoa, e este e-mail é o único lugar
   onde ela existe: o site não tem senha e o banco guarda só o valor. Por isso
   o texto pede para guardar antes de pedir qualquer outra coisa. */
async function sendCadernoKeyEmail({to,chave,accessUrl}) {
  const body=`<p>Seu <strong>Trilha Plus</strong> está ativo: 20 correções de redação com IA por mês e o caderno de erros sincronizado — o que você anota no celular aparece no computador, e a fila de revisão continua de onde parou.</p><p>Corretor de redação: <a href="${escapeHtml(String(accessUrl).replace(/\/ferramentas\/caderno-de-erros/,'/corretor'))}">abrir com a sua chave</a> · Minha assinatura e cancelamento: <a href="${escapeHtml(String(accessUrl).replace(/\/ferramentas\/caderno-de-erros/,'/plus'))}">página do Plus</a>.</p><p>Abra o link abaixo uma vez em cada aparelho que você usa para estudar. Ele guarda a chave ali e não pergunta mais nada — não há senha para esquecer.</p><div style="padding:17px;border-radius:15px;background:#fbf8f1;border-left:4px solid #caa65a"><strong style="color:#08284f">Guarde este e-mail.</strong><p style="margin:6px 0 0;color:#697586">Esta chave é o seu acesso e não pode ser recuperada em nenhuma outra tela. Se apagar o e-mail, escreva a chave em outro lugar: <code style="font-family:monospace;word-break:break-all">${escapeHtml(chave)}</code></p></div>`;
  return deliver({to,subject:'Trilha Aprova — a chave do seu Trilha Plus',html:shell({eyebrow:'ASSINATURA ATIVA',title:'Seu Trilha Plus está ativo.',body,ctaLabel:'Abrir meu caderno',ctaUrl:accessUrl}),tags:[{name:'type',value:'subscription'}]});
}

async function sendAbandonedCheckoutEmail({to,productName,returnUrl}) {
  const body=`<p>Você chegou até a etapa de pagamento de <strong>${escapeHtml(productName)}</strong>, mas a compra não foi concluída.</p><p>Se foi apenas uma interrupção, você pode retomar com calma. Se decidiu não comprar, não precisa fazer nada.</p>`;
  return deliver({to,subject:'Trilha Aprova — quer retomar sua compra?',html:shell({eyebrow:'CHECKOUT EM ABERTO',title:'Sua trilha ficou pelo caminho.',body,ctaLabel:'Retomar compra',ctaUrl:returnUrl}),tags:[{name:'type',value:'checkout_recovery'}]},{followUp:true});
}

async function sendPaymentFailedEmail({to,productName,returnUrl}) {
  const body=`<p>A tentativa de pagamento de <strong>${escapeHtml(productName)}</strong> não foi confirmada.</p><p>Isso pode acontecer por limite, validação do banco ou uma interrupção temporária. Nenhuma nova cobrança será feita por este e-mail.</p>`;
  return deliver({to,subject:'Trilha Aprova — pagamento não concluído',html:shell({eyebrow:'PAGAMENTO NÃO CONFIRMADO',title:'Sua compra ainda não foi concluída.',body,ctaLabel:'Tentar novamente',ctaUrl:returnUrl}),tags:[{name:'type',value:'payment_failed'}]});
}

/** Sequência de recuperação por apostila (lib/recovery.js). 'pix' é transacional; os demais levam descadastro. */
async function sendRecoveryEmail({to,step,product,ctaUrl,origin,now=new Date(),pix,idempotencyKey}) {
  const {recoveryContent}=require('./recovery');
  const c=recoveryContent(step,product,{origin,now,ctaUrl,pix});
  if(!c) return null;
  const unsub=step==='pix'?'':unsubscribeUrl(to,origin);
  const footer=unsub?`<p style="margin-top:24px;color:#7b8490;font-size:11px">Você recebeu esta mensagem porque iniciou a compra e autorizou novidades da Trilha Aprova. <a href="${escapeHtml(unsub)}" style="color:#7b8490">Não quero mais receber estes lembretes</a>.</p>`:'';
  const url=step==='pix'&&pix?.url?pix.url:ctaUrl;
  return deliver({to,subject:c.subject,html:shell({eyebrow:c.eyebrow,title:c.title,body:c.body,ctaLabel:c.cta,ctaUrl:url,footer}),idempotencyKey,tags:[{name:'type',value:step==='pix'?'pix_pending':'checkout_recovery'},{name:'step',value:step},{name:'product',value:String(product.slug).slice(0,250).replace(/[^a-zA-Z0-9_-]/g,'_')}]},{followUp:step!=='pix'});
}

function unsubscribeToken(email) {
  const secret=process.env.UNSUBSCRIBE_SECRET;
  if(!secret) return '';
  return crypto.createHmac('sha256',secret).update(String(email).toLowerCase()).digest('hex');
}

function unsubscribeUrl(email, origin) {
  const token=unsubscribeToken(email);
  return token?`${origin.replace(/\/$/,'')}/api/unsubscribe?email=${encodeURIComponent(email)}&token=${token}`:'';
}

async function sendMarketingEmail({to,subject,title,bodyHtml,ctaLabel,ctaUrl,origin,scheduledAt,campaign='apostilas',idempotencyKey}) {
  const unsub=unsubscribeUrl(to,origin);
  const footer=unsub?`<p style="margin-top:24px;color:#7b8490;font-size:11px">Você recebeu esta mensagem porque autorizou novidades da Trilha Aprova. <a href="${escapeHtml(unsub)}" style="color:#7b8490">Cancelar e-mails promocionais</a>.</p>`:'';
  return deliver({to,subject,html:shell({eyebrow:'NOVIDADES E MATERIAIS',title,body:bodyHtml,ctaLabel,ctaUrl,footer}),scheduledAt,idempotencyKey,tags:[{name:'type',value:'marketing'},{name:'campaign',value:campaign}]},{followUp:true});
}

async function sendContactEmail({name,phone,email,subject,message,requestId}) {
  const body=`<p><strong>Nome:</strong> ${escapeHtml(name)}</p><p><strong>Telefone:</strong> ${escapeHtml(phone)}</p><p><strong>E-mail:</strong> ${escapeHtml(email)}</p><p><strong>Assunto:</strong> ${escapeHtml(subject)}</p><hr><p style="white-space:pre-wrap">${escapeHtml(message)}</p>`;
  return deliver({to:'suporte@concursotrilhaaprova.online',replyTo:email,subject:`[Contato Trilha Aprova] ${subject}`,html:shell({eyebrow:'FORMULÁRIO DE CONTATO',title:'Uma nova mensagem chegou.',body}),idempotencyKey:`contact-${requestId}`,tags:[{name:'type',value:'contact'}]});
}

/* Clube de membros (13/11/2026): confirmação do cadastro com o desconto. */
async function sendMemberEmail({to,name,confirmUrl}) {
  const body=`<p>Olá${name?', '+escapeHtml(name):''}! Falta um clique para entrar no <strong>Clube Trilha Aprova</strong>.</p><p>Como membro você ganha <strong>15% de desconto na primeira apostila</strong> e <strong>10% em todas as compras seguintes</strong>, e recebe por e-mail cada apostila nova assim que sai um edital.</p><p>O desconto é aplicado sozinho no checkout quando você compra com este mesmo e-mail, neste aparelho.</p>`;
  return deliver({to,subject:'Trilha Aprova — confirme seu cadastro e ganhe 15% de desconto',html:shell({eyebrow:'CLUBE TRILHA APROVA',title:'Seu desconto de membro está esperando.',body,ctaLabel:'Confirmar e ativar meu desconto',ctaUrl:confirmUrl}),tags:[{name:'type',value:'member'}],idempotencyKey:`member-${String(to).toLowerCase()}-${new Date().toISOString().slice(0,10)}`});
}

/* E-mail de recuperação com cupom de desconto por tempo limitado (layout Bold Promo do NovaMail na paleta Trilha Aprova). */
function couponRecoveryEmailHtml({name,product,coupon,finalCents,origin,ctaUrl}) {
  const shortName=product.shortName||product.name;
  const brl=c=>'R$ '+(Number(c||0)/100).toFixed(2).replace('.',',');
  const cover=product.storefront?.cover3d?`${origin}${product.storefront.cover3d}`:'';
  const C={navy:'#08284f',navyDeep:'#041a35',gold:'#caa65a',goldLight:'#e2c887',green:'#287054',cream:'#f7f1e5',ink:'#10243d',paper:'#fbf8f1',soft:'#dfe6f0'};
  const DISPLAY="Georgia,'Times New Roman',serif";
  const BODY="Arial,Helvetica,sans-serif";
  const MONO="'JetBrains Mono',Menlo,Consolas,monospace";
  const href=escapeHtml(ctaUrl);
  const greeting=name?`Olá, ${escapeHtml(name)}!`:'Olá!';
  const row=(bg,pad,inner)=>`<tr><td align="center" style="background:${bg};padding:${pad}">${inner}</td></tr>`;
  const chunky=(text,bg,color)=>`<a href="${href}" target="_blank" style="display:block;background:${bg};border:3px solid ${C.navyDeep};border-radius:8px;box-shadow:6px 6px 0 ${C.navyDeep};padding:16px 12px;font-family:${BODY};font-weight:900;font-size:21px;line-height:26px;letter-spacing:.03em;color:${color};text-align:center;text-transform:uppercase;text-decoration:none">${escapeHtml(text)}</a>`;
  const wave=(from,to,flip=false)=>`<tr><td style="background:${from};line-height:0;font-size:0"><div style="height:36px;background:${to};border-radius:${flip?'45% 55%':'55% 45%'} 0 0 / 100% 100% 0 0"></div></td></tr>`;
  const icon=(glyph,title,text)=>`<td class="nm-col" width="33%" align="center" valign="top" style="padding:0 8px"><div style="width:52px;height:52px;border-radius:14px;background:${C.cream};color:${C.navy};font:800 24px/52px Arial,sans-serif;text-align:center;margin:0 auto">${glyph}</div><div style="font-family:${BODY};font-weight:700;font-size:16px;line-height:21px;color:#ffffff;padding-top:12px">${title}</div><div style="font-family:${BODY};font-size:13px;line-height:19px;color:${C.soft};padding-top:6px">${text}</div></td>`;
  const coverBox=cover
    ?`<img src="${escapeHtml(cover)}" width="150" alt="${escapeHtml(shortName)}" style="display:block;width:100%;max-width:150px;height:auto;margin:0 auto 10px;border:0">`
    :`<div style="height:96px;border-radius:8px;background:${C.gold};background-image:linear-gradient(135deg,${C.goldLight},${C.navy})"></div>`;

  const logo=`${origin}/assets/trilha-aprova-logo.webp`;
  const rows=[
    row(C.navy,'16px 22px',`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td width="118" valign="middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${C.gold};background-image:linear-gradient(135deg,${C.goldLight},${C.gold});border:3px solid ${C.navyDeep};border-radius:10px;padding:14px 12px;white-space:nowrap;text-align:center;vertical-align:middle;font-family:${BODY};font-weight:900;font-size:21px;line-height:24px;color:${C.navyDeep}">${escapeHtml(String(coupon.percent))}% OFF</td></tr></table></td>
      <td valign="middle" align="right" style="font-family:${BODY};font-weight:700;font-size:14px;line-height:21px;color:#ffffff;text-transform:uppercase">Desconto exclusivo na sua apostila<br>Válido até <span style="color:${C.goldLight}">hoje (07/12) às 23h</span></td>
    </tr></table>`),
    row(C.paper,'28px 28px 8px',`<img src="${escapeHtml(logo)}" width="146" alt="Trilha Aprova" style="display:block;width:146px;max-width:100%;height:auto;margin:0 auto 6px;border:0">
      <div class="nm-hero" style="font-family:${DISPLAY};font-weight:700;font-size:62px;line-height:64px;letter-spacing:-1px;color:${C.navy};padding-top:6px">Últimas Horas</div>
      <div style="font-family:${BODY};font-size:17px;line-height:26px;color:${C.ink};padding:16px 6px 4px">${greeting} Vimos que você tentou concluir a compra de <strong>${escapeHtml(shortName)}</strong> hoje. Já normalizamos o pagamento (Pix e cartão crédito ou pré-pago) e liberamos <strong>${escapeHtml(String(coupon.percent))}% de desconto</strong> para você finalizar até as 23h de hoje.</div>`),
    row(C.paper,'18px 32px 6px',`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.navy};border-radius:16px;border:4px solid #ffffff;box-shadow:0 10px 26px rgba(8,40,79,.12)"><tr>
      <td class="nm-col" width="46%" align="center" valign="middle" style="padding:22px 12px;font-family:${BODY};color:#ffffff"><div style="font-weight:700;font-size:16px;letter-spacing:1px;color:${C.soft}">DESCONTO</div><div style="font-family:${DISPLAY};font-weight:700;font-size:58px;line-height:56px;color:${C.goldLight}">${escapeHtml(String(coupon.percent))}%</div><div style="font-family:${BODY};font-weight:900;font-size:24px;line-height:28px;color:${C.goldLight}">OFF</div></td>
      <td class="nm-col" width="54%" align="center" valign="middle" style="padding:22px 16px;border-left:2px solid rgba(255,255,255,.35);font-family:${BODY};color:#ffffff"><div style="font-weight:700;font-size:15px;color:${C.soft};text-decoration:line-through">${brl(product.priceCents)}</div><div style="font-family:${DISPLAY};font-weight:700;font-size:40px;line-height:44px;color:${C.goldLight}">${brl(finalCents)}</div><div style="font-weight:700;font-size:13px;line-height:18px;letter-spacing:.5px;color:#ffffff;padding-top:4px">PAGAMENTO ÚNICO · PIX OU CARTÃO</div></td>
    </tr></table>`),
    row(C.paper,'16px 52px 4px',`<div style="border:3px dashed ${C.navy};border-radius:12px;padding:14px 10px;background:#ffffff;font-family:${MONO};font-weight:700;font-size:21px;line-height:26px;color:${C.navy};text-align:center">Cupom: ${escapeHtml(coupon.code)}</div>`),
    row(C.paper,'22px 32px 30px',chunky('Pagar com 10% OFF agora →',C.goldLight,C.navyDeep)),
    wave(C.paper,C.navy),
    row(C.navy,'12px 28px 4px',`<div style="font-family:${MONO};font-weight:600;font-size:12px;letter-spacing:1.5px;color:${C.goldLight}">FORMAS DE PAGAMENTO LIBERADAS</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px"><tr>
        <td width="50%" align="center" style="border-right:1px solid rgba(255,255,255,.35);padding:4px 8px 14px;font-family:${BODY};color:#ffffff"><div style="font-size:22px;line-height:26px;color:${C.goldLight};font-weight:900">PIX</div><div style="font-weight:700;font-size:16px;padding-top:4px">Liberação na hora</div></td>
        <td width="50%" align="center" style="padding:4px 8px 14px;font-family:${BODY};color:#ffffff"><div style="font-size:22px;line-height:26px;color:${C.goldLight};font-weight:900">CARTÃO</div><div style="font-weight:700;font-size:16px;padding-top:4px">Crédito ou pré-pago</div></td>
      </tr></table>`),
    row(C.navy,'6px 24px 10px',`<div style="border-top:1px solid rgba(255,255,255,.3);padding-top:24px;font-family:${DISPLAY};font-weight:700;font-size:32px;line-height:38px;color:#ffffff">O que você recebe na hora</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr>${icon('✓','PDF completo','Material direto pelo edital, pronto para ler ou baixar.')}${icon('♪','Audiobook incluso','Capítulos em áudio para revisar em qualquer lugar.')}${icon('⚡','Acesso imediato','Link no seu e-mail assim que o pagamento confirmar.')}</tr></table>`),
    row(C.navy,'26px 28px 10px',`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:5px solid ${C.gold};border-radius:20px"><tr>
      <td class="nm-col" width="40%" align="center" valign="middle" style="padding:20px 8px 20px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};border-radius:12px"><tr><td align="center" style="padding:12px;font-family:${BODY}">${coverBox}<div style="font-weight:700;font-size:13px;color:${C.ink};line-height:1.35">${escapeHtml(shortName)}</div><div style="font-weight:800;font-size:14px;color:${C.green};padding-top:4px">${brl(finalCents)} (${escapeHtml(String(coupon.percent))}% OFF)</div></td></tr></table></td>
      <td class="nm-col" width="60%" valign="middle" style="padding:20px 20px 20px 12px;font-family:${BODY};color:${C.navy}"><div style="font-family:${DISPLAY};font-weight:700;font-size:26px;line-height:31px">Sua apostila pronta para estudar.</div><div style="font-size:15px;line-height:28px;padding-top:10px;color:${C.ink}"><span style="color:${C.green};font-weight:900">✔</span> Pagamento único, sem assinatura<br><span style="color:${C.green};font-weight:900">✔</span> Checkout seguro (Pix ou cartão)<br><span style="color:${C.green};font-weight:900">✔</span> PDF + questões comentadas + áudio<br><span style="color:${C.green};font-weight:900">✔</span> Suporte humano respondendo este e-mail</div></td>
    </tr></table>`),
    row(C.navy,'24px 32px 30px',chunky('Garantir minha apostila com 10% OFF',C.goldLight,C.navyDeep)),
    wave(C.navy,C.paper,true),
    row(C.paper,'8px 40px 6px',`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.navy};border-radius:10px"><tr><td align="center" style="padding:0 22px 22px"><div style="width:84px;height:14px;background:${C.gold};opacity:.9;margin:0 auto 16px"></div><div style="font-family:${BODY};font-size:18px;line-height:26px;color:#ffffff">O cupom <span style="color:${C.goldLight};font-weight:700">${escapeHtml(coupon.code)}</span> já abre aplicado no link — ou digite no campo <span style="color:${C.goldLight};font-weight:700">"Código de desconto"</span> no checkout.</div></td></tr></table>`),
    row(C.paper,'24px 32px 0',`<div style="font-family:${DISPLAY};font-weight:700;font-size:32px;line-height:38px;color:${C.navy}">Seu cupom está reservado</div>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:18px auto 0"><tr><td width="48" style="background:${C.gold};border-radius:16px 0 0 16px"></td><td width="18" style="background:${C.navy}"></td><td width="220" height="132" align="center" valign="middle" style="background:${C.navy};background-image:linear-gradient(155deg,${C.navy},${C.green});border-radius:0 16px 16px 0;font-family:${DISPLAY};font-weight:700;color:#ffffff"><div style="font-size:56px;line-height:58px;color:${C.goldLight}">${escapeHtml(String(coupon.percent))}%</div><div style="font-family:${MONO};font-size:20px;line-height:24px;letter-spacing:2px;color:#ffffff;padding-top:4px">${escapeHtml(coupon.code)}</div></td></tr></table>`),
    row(C.paper,'28px 32px 8px',chunky('Finalizar no Pix ou Cartão',C.green,'#ffffff')),
    row(C.paper,'14px 32px 32px',`<div style="font-family:${DISPLAY};font-weight:700;font-size:24px;line-height:30px;color:${C.navy}">Este desconto expira ${escapeHtml(coupon.expiresLabel)} (horário de Brasília).</div>`),
    row(C.navy,'30px 28px',`<div style="font-family:${DISPLAY};font-weight:700;font-size:28px;line-height:32px;color:#ffffff">Trilha Aprova</div><div style="font-family:${BODY};font-size:15px;line-height:22px;color:${C.soft};padding-top:6px">Materiais digitais para estudar com direção e clareza.</div>
      <div style="font-family:${BODY};font-size:12px;line-height:20px;color:${C.soft};padding-top:18px">© 2026 Trilha Aprova · Material independente, sem vínculo com bancas ou órgãos públicos.</div>
      <div style="font-family:${BODY};font-size:12px;line-height:20px;color:#ffffff;padding-top:8px">Precisa de ajuda? Responda este e-mail ou escreva para <a href="mailto:suporte@concursotrilhaaprova.online" style="color:${C.goldLight};font-weight:700;text-decoration:underline">suporte@concursotrilhaaprova.online</a></div>`)
  ].join('\n');

  return `<!doctype html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(String(coupon.percent))}% de desconto — ${escapeHtml(shortName)} | Trilha Aprova</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>body{margin:0;padding:0;width:100%!important;background:${C.paper}}img{-ms-interpolation-mode:bicubic}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}
@media (max-width:520px){.nm-wrap{width:100%!important}.nm-col{display:block!important;width:100%!important;box-sizing:border-box!important;border-left:0!important;padding:12px 18px!important}.nm-hero{font-size:44px!important;line-height:46px!important}}</style></head>
<body style="margin:0;padding:0;background:#ece6da">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">Cupom ${escapeHtml(coupon.code)}: ${escapeHtml(String(coupon.percent))}% de desconto na apostila ${escapeHtml(shortName)} até hoje (07/12) às 23h. Pix ou cartão.&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ece6da"><tr><td align="center" style="padding:24px 12px">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="nm-wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:${C.paper};border-radius:12px;overflow:hidden">
${rows}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}

async function sendCouponRecoveryEmail({to,name,product,coupon,finalCents,origin,ctaUrl,idempotencyKey}) {
  const shortName=product.shortName||product.name;
  return deliver({
    to,
    replyTo:'suporte@concursotrilhaaprova.online',
    subject:`${coupon.percent}% de desconto na apostila ${shortName} (só até hoje às 23h)`,
    html:couponRecoveryEmailHtml({name,product,coupon,finalCents,origin,ctaUrl}),
    idempotencyKey,
    tags:[{name:'type',value:'coupon_recovery'},{name:'coupon',value:coupon.code}]
  },{followUp:false});
}

module.exports={sendRecoveryEmail,sendCouponRecoveryEmail,couponRecoveryEmailHtml,sendMemberEmail,sendContactEmail,sendAccessEmail,sendCadernoKeyEmail,sendAbandonedCheckoutEmail,sendPaymentFailedEmail,sendMarketingEmail,unsubscribeToken,unsubscribeUrl};
