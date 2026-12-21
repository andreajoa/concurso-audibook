const { brandEmail } = require('./brand-email.cjs');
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
  if (tags?.some(t=>t.name==='type' && ['purchase','subscription'].includes(t.value))) {
    html=html.replace('>Suporte</a>', '>Suporte</a> · <a href="https://novaemail.online/?ref=badge" style="color:#ffffff;text-decoration:underline">Powered by NovaMail</a>');
    if(text) text+='\n\nPowered by NovaMail — https://novaemail.online/?ref=badge';
  }
  const response=await fetch(`${NOVAMAIL_URL()}/emails`,{method:'POST',headers,body:JSON.stringify({from:novamailFrom(),to:[to],subject,html,text:text||undefined,reply_to:replyTo?[replyTo]:undefined,scheduled_at:scheduledAt||undefined,tags:Array.isArray(tags)?tags:undefined})});
  const data=await response.json().catch(()=>({}));
  if (!response.ok||!data.id) throw new Error(`NovaMail failed: ${data.message||response.status}`);
  return data;
}

async function sendWithSmtp({ to, subject, html, text, replyTo }) {
  const user=process.env.SMTP_USER,pass=process.env.SMTP_APP_PASSWORD;
  if (!user || !pass) return null;
  const nodemailer=require('nodemailer');
  const transporter=nodemailer.createTransport({service:'gmail',auth:{user,pass}});
  return transporter.sendMail({from:fromAddress(),to,subject,html,text,replyTo});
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
  return brandEmail({ title, label: eyebrow, body, url: ctaUrl, cta: ctaLabel || 'Continuar', footer });
}

const SUPPORT_EMAIL = 'suporte@concursotrilhaaprova.online';
const supportLink = `<a href="mailto:${SUPPORT_EMAIL}" style="color:#08284F;text-decoration:underline;overflow-wrap:anywhere">${SUPPORT_EMAIL}</a>`;

function accessEmailHtml({ productName, accessUrl, total }) {
  const body=`<p>Seu pagamento de <strong>${escapeHtml(productName)}</strong> foi confirmado e sua trilha de estudo já está liberada.</p>${total ? `<p><strong>Recibo de pagamento · Trilha Aprova</strong><br>Total pago: ${escapeHtml(total)}</p>` : ''}<p>Precisa de ajuda? Responda a este e-mail ou escreva para ${supportLink}.</p><p>Você pode ler o PDF na plataforma, baixar a apostila e ouvir ou baixar o audiobook por capítulos quando esses formatos estiverem incluídos no produto.</p><div style="padding:17px;border-radius:15px;background:#fbf8f1;border-left:4px solid #caa65a"><strong style="color:#08284f">Guarde este e-mail.</strong><p style="margin:6px 0 0;color:#697586">Ele contém seu caminho de volta ao material. Se perder o acesso, use o mesmo e-mail da compra na recuperação da Trilha Aprova.</p></div>`;
  return shell({eyebrow:'COMPRA APROVADA',title:'Sua trilha está liberada.',body,ctaLabel:'Abrir meu material',ctaUrl:accessUrl,footer:'<p style="margin:10px 0 0;color:#DFE6F0">Estude com direção, revise com constância e use o material para identificar onde ainda precisa reforçar.<br><strong style="color:#ffffff">Trilha Aprova</strong></p>'});
}

async function sendAccessEmail({to,productName,accessUrl,idempotencyKey,amountPaid,currency}) {
  const total=Number.isSafeInteger(amountPaid) && amountPaid>=0 && currency?.toLowerCase()==='brl'
    ? (amountPaid/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}) : '';
  const subject=total ? `Trilha Aprova — recibo e acesso a ${productName}` : `Trilha Aprova — seu acesso a ${productName}`;
  const text=[subject, total && `Total pago: ${total}`, `Abrir meu material: ${accessUrl}`,
    `Precisa de ajuda? Responda a este e-mail ou escreva para ${SUPPORT_EMAIL}.`].filter(Boolean).join('\n\n');
  return deliver({to,replyTo:SUPPORT_EMAIL,subject,html:accessEmailHtml({productName,accessUrl,total}),text,tags:[{name:'type',value:'purchase'}],idempotencyKey});
}

/* A chave do caderno é a identidade da pessoa, e este e-mail é o único lugar
   onde ela existe: o site não tem senha e o banco guarda só o valor. Por isso
   o texto pede para guardar antes de pedir qualquer outra coisa. */
async function sendCadernoKeyEmail({to,chave,accessUrl}) {
  const body=`<p>Seu <strong>Trilha Plus</strong> está ativo: 20 correções de redação com IA por mês e o caderno de erros sincronizado — o que você anota no celular aparece no computador, e a fila de revisão continua de onde parou.</p><p>Corretor de redação: <a href="${escapeHtml(String(accessUrl).replace(/\/ferramentas\/caderno-de-erros/,'/corretor'))}">abrir com a sua chave</a> · Minha assinatura e cancelamento: <a href="${escapeHtml(String(accessUrl).replace(/\/ferramentas\/caderno-de-erros/,'/plus'))}">página do Plus</a>.</p><p>Abra o link abaixo uma vez em cada aparelho que você usa para estudar. Ele guarda a chave ali e não pergunta mais nada — não há senha para esquecer.</p><div style="padding:17px;border-radius:15px;background:#fbf8f1;border-left:4px solid #caa65a"><strong style="color:#08284f">Guarde este e-mail.</strong><p style="margin:6px 0 0;color:#697586">Esta chave é o seu acesso e não pode ser recuperada em nenhuma outra tela. Se apagar o e-mail, escreva a chave em outro lugar: <code style="font-family:monospace;word-break:break-all">${escapeHtml(chave)}</code></p></div>`;
  return deliver({to,replyTo:SUPPORT_EMAIL,subject:'Trilha Aprova — a chave do seu Trilha Plus',text:`Trilha Plus ativo. Guarde sua chave: ${chave}\nAbrir meu caderno: ${accessUrl}\nAtendimento: ${SUPPORT_EMAIL}`,html:shell({eyebrow:'ASSINATURA ATIVA',title:'Seu Trilha Plus está ativo.',body:body+`<p>Atendimento: ${supportLink}</p>`,ctaLabel:'Abrir meu caderno',ctaUrl:accessUrl}),tags:[{name:'type',value:'subscription'}]});
}

async function sendAbandonedCheckoutEmail({to,productName,returnUrl}) {
  const body=`<p>Você chegou até a etapa de pagamento de <strong>${escapeHtml(productName)}</strong>, mas a compra não foi concluída.</p><p>Se foi apenas uma interrupção, você pode retomar com calma. Se decidiu não comprar, não precisa fazer nada.</p>`;
  return deliver({to,subject:'Trilha Aprova — quer retomar sua compra?',html:shell({eyebrow:'CHECKOUT EM ABERTO',title:'Sua trilha ficou pelo caminho.',body,ctaLabel:'Retomar compra',ctaUrl:returnUrl}),tags:[{name:'type',value:'checkout_recovery'}]},{followUp:true});
}

async function sendPaymentFailedEmail({to,productName,returnUrl,reason=''}) {
  const is3ds=/authentication/i.test(String(reason||''));
  const hint=is3ds
    ? '<p>O banco pediu uma confirmação de segurança (3DS) que não chegou a ser concluída. Pelo botão abaixo você abre a página direta de pagamento em tela cheia e pode concluir com <strong>Pix (qualquer banco, liberação na hora)</strong> ou confirmar no cartão Visa/Mastercard.</p>'
    : '<p>Isso pode acontecer por confirmação do banco, limite, bandeira do cartão ou interrupção temporária. Pelo botão abaixo você abre a página direta de pagamento e pode concluir na hora por <strong>Pix (qualquer banco)</strong> ou com outro cartão Visa/Mastercard.</p>';
  const body=`<p>A tentativa de pagamento de <strong>${escapeHtml(productName)}</strong> não foi concluída e <strong>nenhuma cobrança foi feita</strong>.</p>${hint}`;
  return deliver({to,replyTo:'suporte@concursotrilhaaprova.online',subject:'Trilha Aprova — pagamento não concluído (conclua por Pix ou cartão)',html:shell({eyebrow:'PAGAMENTO NÃO CONFIRMADO',title:'Sua compra ainda não foi concluída.',body,ctaLabel:'Concluir por Pix ou cartão',ctaUrl:returnUrl}),tags:[{name:'type',value:'payment_failed'}]});
}

/** Sequência de recuperação por apostila (lib/recovery.js). 'pix' é transacional; os demais levam descadastro. */
async function sendRecoveryEmail({to,step,product,ctaUrl,origin,now=new Date(),pix,idempotencyKey}) {
  const {recoveryContent}=require('./recovery');
  const c=recoveryContent(step,product,{origin,now,ctaUrl,pix});
  if(!c) return null;
  const unsub=step==='pix'?'':unsubscribeUrl(to,origin);
  const footer=unsub?`<p style="margin:12px 0 0;color:#DFE6F0;font-size:11px">Você recebeu esta mensagem porque iniciou a compra e autorizou novidades da Trilha Aprova. <a href="${escapeHtml(unsub)}" style="color:#ffffff;font-weight:700;text-decoration:underline">Não quero mais receber estes lembretes</a>.</p>`:'';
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
  const footer=unsub?`<p style="margin:12px 0 0;color:#DFE6F0;font-size:11px">Você recebeu esta mensagem porque autorizou novidades da Trilha Aprova. <a href="${escapeHtml(unsub)}" style="color:#ffffff;font-weight:700;text-decoration:underline">Cancelar e-mails promocionais</a>.</p>`:'';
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
  const discount=escapeHtml(String(coupon.percent));
  const title=escapeHtml(shortName);
  const body=`<img src="${escapeHtml(origin)}/assets/trilha-aprova-logo.webp" width="146" alt="Trilha Aprova"><p>Olá${name ? ', '+escapeHtml(name) : ''}! Seu cupom <strong>${escapeHtml(coupon.code)}</strong> dá ${discount}% de desconto na apostila ${title}.</p>
    ${cover ? `<img src="${escapeHtml(cover)}" width="130" alt="${title}">` : ''}
    <p>De <s>${brl(product.priceCents)}</s> por <strong>${brl(finalCents)}</strong>. Pague com Pix ou cartão até ${escapeHtml(coupon.expiresLabel)} (horário de Brasília).</p>`;
  return brandEmail({title:shortName,label:"Cupom de desconto",body,url:ctaUrl,cta:`Usar meu cupom de ${coupon.percent}%`,footer:"Precisa de ajuda? Responda a este e-mail."});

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
