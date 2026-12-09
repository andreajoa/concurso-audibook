const { createCheckout } = require('../lib/checkout-hosted');
const { getSellableProduct } = require('../lib/catalog');
const { rpc } = require('../lib/crm-rpc');
const { PLANO, SLUGS, criarAssinatura, bancoPronto } = require('../lib/assinatura');
const { validateCoupon, applyDiscount } = require('../lib/coupons');

let bundledPublicKey='';
try { bundledPublicKey = String(require('../lib/payment-public-key') || '').trim(); } catch {}

async function getJsonBody(req){
  if(req.body&&typeof req.body==='object')return req.body;
  let raw='';for await(const chunk of req)raw+=chunk;
  if(!raw)return{};
  try{return JSON.parse(raw)}catch{return{}};
}
const clean=(value,max)=>String(value||'').trim().slice(0,max);
const publishableKey=()=>String(process.env.STRIPE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY||bundledPublicKey||'').trim();

module.exports=async(req,res)=>{
  // Upsell/downsell pós-compra (lib/upsell-handler) dividem esta função: o plano antigo tinha limite de 12 funções.
  if((req.query||{}).op==='upsell')return require('../lib/upsell-handler')(req,res);
  if((req.query||{}).op==='membro'){ // situação do membro neste navegador (para o checkout mostrar o desconto)
    res.setHeader('Cache-Control','private, no-store');
    const m=require('../lib/member');const email=m.cookieEmail(req);
    if(!email)return res.status(200).json({member:false});
    const d=await m.discountFor(req,email).catch(()=>null);
    return res.status(200).json({member:true,email,percent:d?d.percent:15,first:d?d.first:true});
  }
  if((req.query||{}).op==='cupom'){ // valida código de desconto com relógio do servidor
    res.setHeader('Cache-Control','private, no-store');
    const q=req.query||{};
    const check=validateCoupon(q.code);
    if(!check.valid)return res.status(200).json(check);
    const product=q.slug?getSellableProduct(clean(q.slug,120)):null;
    const originalCents=product?product.priceCents:null;
    const finalCents=product?applyDiscount(product.priceCents,check):null;
    return res.status(200).json({valid:true,code:check.code,percent:check.percent,expiresAt:check.expiresAt,expiresLabel:check.expiresLabel,originalCents,finalCents});
  }
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  const pk=publishableKey();
  if(req.method==='GET'){
    return res.status(200).json({
      embedded:Boolean(/^pk_(live|test)_/.test(pk)),
      publishableKey:pk,
      readiness:{
        paymentSecret:Boolean(process.env.STRIPE_SECRET_KEY),
        webhook:Boolean(process.env.STRIPE_WEBHOOK_SECRET),
        email:Boolean(process.env.RESEND_API_KEY||(process.env.SMTP_USER&&process.env.SMTP_APP_PASSWORD)),
        delivery:Boolean(process.env.R2_ACCESS_KEY_ID&&process.env.R2_SECRET_ACCESS_KEY)
      }
    });
  }
  if(req.method!=='POST'){
    res.setHeader('Allow','GET, POST');
    return res.status(405).json({error:'Método não permitido.'});
  }
  try{
    const body=await getJsonBody(req);
    const useEmbedded=body.fallback!==true;
    if(useEmbedded&&!/^pk_(live|test)_/.test(pk)) return res.status(503).json({error:'O ambiente de pagamento está temporariamente indisponível.'});
    const slug=clean(body.slug||'autores-ibam-2026',120);

    /* A assinatura do caderno não passa pelo catálogo de apostilas: não tem
       PDF, não tem audiobook e não tem data de prova que a faça sair de venda.
       Ela também não pede WhatsApp — o acesso chega por e-mail e nada mais é
       necessário para entregar. */
    if(SLUGS.has(slug)){
      const email=clean(body.email,240).toLowerCase();
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({error:'Confira o e-mail: é para ele que vai a chave do seu caderno.'});
      /* A única coisa pior que não vender é vender e não entregar. Se o banco
         que guarda os cadernos não responde, a cobrança passaria e a chave não
         existiria — então o pagamento nem abre. */
      if(!await bancoPronto()) return res.status(503).json({error:'A assinatura está indisponível neste momento. Seu caderno continua funcionando normalmente neste aparelho.'});
      const analytics=body.analytics&&typeof body.analytics==='object'?body.analytics:{};
      const assinatura=await criarAssinatura(req,{email,analytics});
      if(!assinatura.client_secret)throw new Error('Subscription session did not return a client secret.');
      return res.status(200).json({mode:'embedded',clientSecret:assinatura.client_secret,sessionId:assinatura.id});
    }

    const product=getSellableProduct(slug);
    if(!product)return res.status(400).json({error:'Produto indisponível.'});
    const name=clean(body.name,180);
    const email=clean(body.email,240).toLowerCase();
    const whatsapp=String(body.whatsapp||'').replace(/\D/g,'').slice(0,15);
    const analytics=body.analytics&&typeof body.analytics==='object'?body.analytics:{};
    const marketingConsent=body.marketingConsent===true;
    if(name.length<3||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||whatsapp.length<10){
      return res.status(400).json({error:'Confira nome, e-mail e telefone.'});
    }
    const couponCode=clean(body.coupon,32);
    let cupom=null;
    if(couponCode){
      const check=validateCoupon(couponCode);
      if(!check.valid)return res.status(400).json({error:check.error});
      cupom=check;
    }
    await rpc('crm_upsert_lead',{payload:{email,name,whatsapp,product_slug:slug,marketing_consent:marketingConsent,visitor_id:clean(analytics.visitorId,120),session_id:clean(analytics.sessionId,120)}}).catch(error=>console.error('crm_upsert_lead',error));
    const desconto=await require('../lib/member').discountFor(req,email).catch(()=>null);
    const opts=useEmbedded
      ? {name,email,analytics,marketingConsent,embedded:true,bump:body.bump===true}
      : {name,email,analytics,marketingConsent,embedded:false,bump:body.bump===true};
    if(desconto&&(!cupom||desconto.off>=cupom.off)){
      opts.priceCents=Math.round(product.priceCents*(1-desconto.off));
      opts.offer=`membro${desconto.percent}`;
    }else if(cupom){
      opts.priceCents=applyDiscount(product.priceCents,cupom);
      opts.offer=`cupom_${cupom.code}`;
      opts.expiresAtMs=cupom.expiresMs;
    }
    const session=await createCheckout(req,slug,opts);
    await rpc('crm_mark_checkout',{payload:{email,name,whatsapp,product_slug:slug,marketing_consent:marketingConsent,visitor_id:clean(analytics.visitorId,120),session_id:clean(analytics.sessionId,120),source:clean(analytics.source,120),medium:clean(analytics.medium,80),campaign:clean(analytics.campaign,240),stripe_session_id:session.id,amount_total_cents:opts.priceCents||product.priceCents,currency:product.currency}}).catch(error=>console.error('crm_mark_checkout',error));
    if(!useEmbedded){
      if(!session.url)throw new Error('Direct payment session did not return a URL.');
      return res.status(200).json({mode:'redirect',url:session.url,sessionId:session.id});
    }
    if(!session.client_secret)throw new Error('Embedded payment session did not return a client secret.');
    return res.status(200).json({mode:'embedded',clientSecret:session.client_secret,sessionId:session.id});
  }catch(error){
    console.error('checkout',error);
    return res.status(500).json({error:'Não foi possível iniciar o pagamento agora. Tente novamente.'});
  }
};
