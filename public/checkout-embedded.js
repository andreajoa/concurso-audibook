(()=>{
const form=document.getElementById('checkout-form');if(!form)return;
const lead=document.getElementById('lead-stage'),stage=document.getElementById('embedded-stage'),target=document.getElementById('embedded-checkout'),loading=document.getElementById('embedded-loading'),err=document.getElementById('checkout-error'),edit=document.getElementById('edit-buyer');
const qs=new URLSearchParams(location.search);
const slug=qs.get('produto')||'autores-ibam-2026';
/* O texto visível vem do catálogo publicado na própria página. O pagamento já
   seguia o slug certo, mas a descrição era fixa: quem clicava em "Comprar" na
   apostila de Inspetor lia a apostila de Autores na hora de pagar. O HTML
   escrito à mão continua sendo o que aparece quando o JS não roda. */
const produto=(()=>{try{return JSON.parse(document.getElementById('produtos-json')?.textContent||'{}')[slug]||null}catch{return null}})();
const basePrice=produto?.centavos||2499;
let price=basePrice;
const brl=c=>'R$ '+(Number(c||0)/100).toFixed(2).replace('.',',');
const setPriceText=v=>document.querySelectorAll('[data-produto="preco"]').forEach(el=>{el.textContent=v});
if(produto){
  const set=(k,v)=>document.querySelectorAll('[data-produto="'+k+'"]').forEach(el=>{el.textContent=v});
  set('badge',produto.badge);set('nome',produto.nome);set('descricao',produto.descricao);set('publico',produto.publico);set('preco',produto.preco);
  document.querySelectorAll('[data-produto="de"]').forEach(el=>{el.style.display=produto.de?'':'none';el.textContent=produto.de||''});
  const capa=document.querySelector('[data-produto="capa"]');
  if(capa&&produto.capa){capa.src=produto.capa;capa.alt=produto.alt||'';}
  const lista=document.querySelector('[data-produto="beneficios"]');
  if(lista&&produto.beneficios?.length)lista.replaceChildren(...produto.beneficios.map(b=>{
    const row=document.createElement('div'),mark=document.createElement('i'),text=document.createElement('span');
    mark.textContent='✓';
    if(b.strong){const forte=document.createElement('b');forte.textContent=b.strong;text.append(forte,' '+b.rest)}else text.textContent=b.rest;
    row.append(mark,text);return row}));
  document.title='Comprar '+produto.nome+' | Trilha Aprova';
}
if(qs.get('email')&&form.elements.email&&!form.elements.email.value){form.elements.email.value=qs.get('email').trim().toLowerCase();}
/* E-mail digitado errado: sugere a correção antes do pagamento (public/email-typo.js). */
const emailInput=form.elements.email,emailAviso=document.getElementById('email-aviso');let emailConfirmado='';
function conferirEmail(){
  if(!emailAviso||!window.TrilhaEmail)return false;
  const digitado=emailInput.value.trim().toLowerCase(),certo=digitado===emailConfirmado?null:window.TrilhaEmail.sugerirEmail(digitado);
  if(!certo){emailAviso.hidden=true;emailAviso.replaceChildren();return false}
  const texto=document.createElement('p'),forte=document.createElement('b'),sim=document.createElement('button'),nao=document.createElement('button');
  forte.textContent=certo;texto.append('Você quis dizer ',forte,'?');
  sim.type=nao.type='button';sim.textContent='Sim, corrigir';nao.textContent='Não, está certo';nao.className='email-aviso-nao';
  sim.addEventListener('click',()=>{emailInput.value=certo;emailAviso.hidden=true;err.textContent=''});
  nao.addEventListener('click',()=>{emailConfirmado=digitado;emailAviso.hidden=true;err.textContent=''});
  emailAviso.replaceChildren(texto,sim,nao);emailAviso.hidden=false;return true;
}
emailInput?.addEventListener('change',()=>setTimeout(conferirEmail,250)); // espera o toque no botão terminar
let activeCoupon=null,couponTimer=null;
const couponWrap=document.createElement('div');couponWrap.className='coupon-box';
couponWrap.innerHTML='<label for="buyer-coupon">Código de desconto (se tiver)</label><div class="coupon-row"><input id="buyer-coupon" name="coupon" autocomplete="off" maxlength="32" placeholder="Ex.: TRILHA10"><button type="button" id="apply-coupon">Aplicar</button></div><p id="coupon-status" class="coupon-status" role="status"></p>';
const submitBtn=form.querySelector('button[type="submit"]');
form.insertBefore(couponWrap,submitBtn);
const couponInput=couponWrap.querySelector('#buyer-coupon'),applyCouponBtn=couponWrap.querySelector('#apply-coupon'),couponStatus=couponWrap.querySelector('#coupon-status');
function clearCoupon(msg,isErr=false){
  activeCoupon=null;if(couponTimer){clearInterval(couponTimer);couponTimer=null;}
  price=basePrice;if(produto)setPriceText(produto.preco);
  couponStatus.textContent=msg||'';couponStatus.className='coupon-status'+(isErr?' is-error':'');
}
function fmtLeft(ms){
  const s=Math.max(0,Math.floor(ms/1000));
  const h=String(Math.floor(s/3600)).padStart(2,'0'),m=String(Math.floor((s%3600)/60)).padStart(2,'0'),sec=String(s%60).padStart(2,'0');
  return `${h}h ${m}m ${sec}s`;
}
async function applyCoupon(raw){
  const code=String(raw??couponInput.value).trim().toUpperCase();
  couponInput.value=code;
  if(!code){clearCoupon('');return;}
  applyCouponBtn.disabled=true;applyCouponBtn.textContent='Validando…';
  try{
    const r=await fetch('/api/checkout?op=cupom&code='+encodeURIComponent(code)+'&slug='+encodeURIComponent(slug),{cache:'no-store'});
    const d=await r.json().catch(()=>({}));
    if(!r.ok||!d.valid){clearCoupon(d.error||'Código de desconto inválido.',true);return;}
    activeCoupon=d;
    const finalCents=d.finalCents||Math.round(basePrice*(1-d.percent/100));
    price=finalCents;setPriceText(brl(finalCents));
    const expMs=Date.parse(d.expiresAt);
    const updateMsg=()=>{
      const left=expMs-Date.now();
      if(Number.isFinite(expMs)&&left<=0){clearCoupon(`O cupom ${d.code} expirou.`,true);return;}
      couponStatus.className='coupon-status is-ok';
      couponStatus.textContent=`✓ Cupom ${d.code} aplicado: ${d.percent}% OFF (${brl(basePrice)} → ${brl(finalCents)}) · válido até ${d.expiresLabel}`+(Number.isFinite(expMs)?` · expira em ${fmtLeft(left)}`:'');
    };
    if(couponTimer)clearInterval(couponTimer);
    updateMsg();
    if(Number.isFinite(expMs))couponTimer=setInterval(updateMsg,1000);
  }catch{clearCoupon('Não foi possível validar o cupom agora.',true);}
  finally{applyCouponBtn.disabled=false;applyCouponBtn.textContent='Aplicar';}
}
applyCouponBtn.addEventListener('click',()=>applyCoupon());
couponInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();applyCoupon();}});
couponInput.addEventListener('input',()=>{if(!couponInput.value.trim()&&activeCoupon)clearCoupon('');});
const urlCoupon=qs.get('cupom')||qs.get('desconto')||qs.get('coupon');
if(urlCoupon)applyCoupon(urlCoupon);
const steps=[...document.querySelectorAll('[data-step]')];let checkout=null,cfgPromise=null,lastPayload=null,mountTimer=null;
const identity=()=>window.concursoCRM?.identity?.()||{};
const preferDirectMode=()=>{
  if(qs.get('direto')==='1')return true;
  const ua=String(navigator.userAgent||'');
  if(/ChatGPT|Instagram|FBAN|FBAV|TikTok|BytedanceWebview|musical_ly|Line\/|Snapchat|;\s*wv\)/i.test(ua))return true;
  const ref=String(document.referrer||'');
  if(/chatgpt\.com|chat\.openai\.com|l\.instagram\.com|l\.facebook\.com|lm\.facebook\.com/i.test(ref))return true;
  const id=identity();
  const src=String(id.source||qs.get('utm_source')||'').toLowerCase();
  if(src==='chatgpt.com'||src==='chat.openai.com'||src==='chatgpt')return true;
  return false;
};
const setStep=n=>steps.forEach(x=>x.classList.toggle('is-active',Number(x.dataset.step)<=n));
const getConfig=()=>cfgPromise||(cfgPromise=fetch('/api/checkout',{cache:'no-store'}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Pagamento indisponível');return d}));
function loadLibrary(){if(window.Stripe)return Promise.resolve();return new Promise((resolve,reject)=>{const old=document.querySelector('script[data-payment-library]');if(old){old.addEventListener('load',resolve,{once:true});old.addEventListener('error',reject,{once:true});return}const s=document.createElement('script');s.src='https://js.stripe.com/v3/';s.async=true;s.dataset.paymentLibrary='1';s.onload=resolve;s.onerror=()=>reject(new Error('Biblioteca de pagamento indisponível'));document.head.appendChild(s)})}
async function openDirectFallback(btn){
  if(!lastPayload)return false;
  if(mountTimer){clearTimeout(mountTimer);mountTimer=null;}
  if(btn){btn.disabled=true;btn.textContent='Abrindo página direta…';}
  try{
    const r=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...lastPayload,embedded:false,fallback:true})});
    const d=await r.json().catch(()=>({}));
    if(r.ok&&d.mode==='redirect'&&d.url){location.assign(d.url);return true;}
  }catch{}
  if(btn){btn.disabled=false;btn.textContent='Abrir página direta →';}
  return false;
}
const fallbackBar=document.createElement('div');
fallbackBar.className='embedded-fallback';
fallbackBar.innerHTML='<span><b>Pix (qualquer banco, na hora)</b> ou cartão Visa/Mastercard. A tela travou ou o banco pediu confirmação?</span><button type="button" id="open-direct-payment">Abrir página direta →</button>';
const fallbackBtn=fallbackBar.querySelector('#open-direct-payment');
fallbackBtn.addEventListener('click',()=>openDirectFallback(fallbackBtn));
if(loading&&loading.parentNode)loading.parentNode.insertBefore(fallbackBar,loading);
async function reset(){if(mountTimer){clearTimeout(mountTimer);mountTimer=null;}if(checkout){try{checkout.destroy()}catch{}checkout=null}target.innerHTML='';loading.hidden=false;stage.hidden=true;lead.hidden=false;setStep(1);err.textContent='';const b=form.querySelector('button[type="submit"]');b.disabled=false;b.textContent='Continuar para o pagamento seguro'}
form.addEventListener('submit',async e=>{e.preventDefault();const b=form.querySelector('button[type="submit"]'),name=form.elements.name.value.trim(),email=form.elements.email.value.trim().toLowerCase(),whatsapp=form.elements.whatsapp.value.replace(/\D/g,''),marketing=form.elements.marketing.checked;if(name.length<3||!/^\S+@\S+\.\S+$/.test(email)||whatsapp.length<10){err.textContent='Confira nome, e-mail e telefone antes de continuar.';return}if(conferirEmail()){emailConfirmado=email;err.textContent='Confira seu e-mail: é nele que o acesso chega. Se estiver certo, toque de novo para continuar.';emailInput.focus();return}b.disabled=true;b.textContent='Preparando pagamento seguro…';err.textContent='';const typedCoupon=couponInput.value.trim().toUpperCase();const couponToSend=activeCoupon?activeCoupon.code:typedCoupon;lastPayload={slug,name,email,whatsapp,marketingConsent:marketing,analytics:identity(),embedded:true,bump:!!(form.elements.bump&&form.elements.bump.checked),coupon:couponToSend||undefined};let canFallback=false;try{window.concursoCRM?.track('lead_submitted',{product_slug:slug,value_cents:price});window.concursoCRM?.track('checkout_started',{product_slug:slug,value_cents:price});if(preferDirectMode()){const ok=await openDirectFallback();if(ok)return;throw new Error('Não foi possível abrir o pagamento agora. Tente novamente.');}const cfg=await getConfig();if(!cfg.embedded||!String(cfg.publishableKey||'').startsWith('pk_')){if(await openDirectFallback())return;throw new Error('O pagamento seguro está temporariamente indisponível.');}const r=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(lastPayload)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Não foi possível iniciar o pagamento.');canFallback=true;if(d.mode!=='embedded'||!d.clientSecret)throw new Error('O pagamento dentro da página não pôde ser iniciado.');await loadLibrary();lead.hidden=true;stage.hidden=false;setStep(2);stage.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});checkout=await window.Stripe(cfg.publishableKey).initEmbeddedCheckout({clientSecret:d.clientSecret});loading.hidden=true;checkout.mount('#embedded-checkout');if(mountTimer)clearTimeout(mountTimer);mountTimer=setTimeout(()=>{const f=target.querySelector('iframe');if(!f||f.getBoundingClientRect().height<120){openDirectFallback(fallbackBtn);}},8000)}catch(error){console.error(error);if(canFallback&&await openDirectFallback())return;err.textContent=error.message&&error.message.length<180?error.message:'Não foi possível abrir o pagamento agora. Tente novamente.';b.disabled=false;b.textContent='Continuar para o pagamento seguro';lead.hidden=false;stage.hidden=true;setStep(1)}});
edit?.addEventListener('click',reset);getConfig().catch(()=>null);
})();

/* Order bump (13/11/2026): oferta da apostila de Redação no próprio checkout. O preço é do servidor. */
(function(){try{
  const form=document.getElementById('checkout-form');if(!form)return;
  const slug=new URLSearchParams(location.search).get('produto');
  const data=JSON.parse(document.getElementById('produtos-json')?.textContent||'{}');
  const b=data[slug]&&data[slug].bump;if(!b)return;
  const box=document.createElement('label');box.className='order-bump';
  box.innerHTML='<input type="checkbox" name="bump"><img alt="" width="54" height="68" src="'+b.capa+'"><span><b>Sim! Adicionar a apostila de Redação por '+b.preco+'</b><small>Preço especial só aqui no checkout ('+b.cheio+' na loja). A redação cai em quase todo concurso. Mesmo pagamento, mesma área de acesso.</small></span>';
  const btn=form.querySelector('button[type="submit"]');form.insertBefore(box,btn);
  const st=document.createElement('style');st.textContent='.order-bump{display:flex;gap:12px;align-items:center;border:2px dashed #caa65a;background:#fffaf0;border-radius:12px;padding:12px;margin:10px 0 14px;cursor:pointer}.order-bump input{width:22px;height:22px;flex:none;accent-color:#08284f}.order-bump img{flex:none;object-fit:contain}.order-bump b{display:block;color:#08284f;font-size:15px}.order-bump small{display:block;color:#5c4419;font-size:12.5px;line-height:1.4;margin-top:3px}';document.head.appendChild(st);
}catch(e){}})();
/* Clube: se este navegador é de um membro confirmado, mostra o desconto (o valor é aplicado no servidor). */
(function(){try{
  const form=document.getElementById('checkout-form');if(!form)return;
  fetch('/api/checkout?op=membro',{cache:'no-store'}).then(r=>r.json()).then(d=>{
    const box=document.createElement('p');box.className='member-note';
    if(d.member){box.innerHTML='<b>Clube Trilha Aprova:</b> '+d.percent+'% de desconto aplicado no pagamento para '+d.email+'.';
      const em=form.elements.email;if(em&&!em.value)em.value=d.email;}
    else{box.innerHTML='Membros do clube têm <b>15% de desconto</b> na 1ª compra. <a href="/membros" target="_blank" rel="noopener">Cadastre-se grátis</a>.';}
    form.insertBefore(box,form.firstChild);
    const st=document.createElement('style');st.textContent='.member-note{background:#08284f;color:#fff;border-radius:10px;padding:10px 12px;font-size:13.5px;margin:0 0 12px}.member-note a{color:#f1d79c}';document.head.appendChild(st);
  }).catch(()=>{});
}catch(e){}})();
