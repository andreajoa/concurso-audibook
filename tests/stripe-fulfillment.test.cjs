const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {Readable}=require('node:stream');

test('signed paid events use the same email key as return-page fulfillment; unpaid and foreign events cannot deliver',async()=>{
  const secret='test-only-webhook-secret';
  const oldSecret=process.env.STRIPE_WEBHOOK_SECRET;
  const paths=['../lib/stripe','../lib/email','../lib/crm-rpc'];
  const originals=paths.map(path=>{require(path);return require.cache[require.resolve(path)].exports;});
  const sent=[];
  let stripeReads=0;
  const session={id:'cs_test_fulfillment',payment_status:'paid',amount_total:2499,currency:'brl',
    metadata:{site_id:'concurso_audiobook',project_id:'concurso_audiobook',product_slug:'sme-sp-peif-pre-edital-2026'}};
  require.cache[require.resolve(paths[0])].exports={
    baseUrl:()=> 'https://test.invalid',retrieveCheckoutSession:async()=>{stripeReads++;return session;},
    updateSessionMetadata:async()=>{},isPaidAndNotRefunded:s=>s.payment_status==='paid',
    sessionEmail:()=> 'fixture@example.invalid',sessionProduct:s=>s.metadata.product_slug,request:async()=>({})
  };
  require.cache[require.resolve(paths[1])].exports={sendAccessEmail:async message=>sent.push(message)};
  require.cache[require.resolve(paths[2])].exports={rpc:async()=>null};
  const handlerPath=require.resolve('../api/stripe-webhook');
  delete require.cache[handlerPath];
  const handler=require(handlerPath);
  process.env.STRIPE_WEBHOOK_SECRET=secret;
  async function dispatch(type,metadata=session.metadata,tamper=false){
    const payload=Buffer.from(JSON.stringify({id:'evt_test',type,data:{object:{id:session.id,metadata}}}));
    const timestamp=Math.floor(Date.now()/1000);
    const signature=crypto.createHmac('sha256',secret).update(`${timestamp}.${payload}`).digest('hex');
    const req=Readable.from([payload]);req.method='POST';req.headers={'stripe-signature':`t=${timestamp},v1=${tamper?'0'.repeat(64):signature}`};
    const res={code:0,status(n){this.code=n;return this;},json(body){this.body=body;return this;},end(body){this.body=body;return this;}};
    await handler(req,res);return res;
  }
  try{
    assert.equal((await dispatch('checkout.session.completed')).code,200);
    assert.equal((await dispatch('checkout.session.async_payment_succeeded')).code,200);
    assert.ok(sent.every(m=>m.amountPaid===2499 && m.currency==='brl'));
    assert.deepEqual(sent.map(m=>m.idempotencyKey),['purchase-access-cs_test_fulfillment','purchase-access-cs_test_fulfillment']);
    // Com segredo no ambiente (build de produção) o link leva o token da trava (lib/acesso-email).
    assert.ok(sent.every(m=>/^https:\/\/test\.invalid\/acesso\?session_id=cs_test_fulfillment(&t=[A-Za-z0-9_-]{32})?$/.test(m.accessUrl)));
    session.payment_status='unpaid';await dispatch('checkout.session.completed');
    assert.equal(sent.length,2);
    const reads=stripeReads;
    await dispatch('checkout.session.completed',{site_id:'another_store',project_id:'another_store'});
    assert.equal(stripeReads,reads);
    assert.equal((await dispatch('checkout.session.completed',session.metadata,true)).code,400);
    assert.equal(sent.length,2);
  }finally{
    paths.forEach((path,i)=>{require.cache[require.resolve(path)].exports=originals[i];});
    delete require.cache[handlerPath];
    if(oldSecret===undefined)delete process.env.STRIPE_WEBHOOK_SECRET;else process.env.STRIPE_WEBHOOK_SECRET=oldSecret;
  }
});

test('payment_intent.requires_action sends Pix email only for Trilha Aprova and ignores foreign projects',async()=>{
  const secret='test-only-webhook-secret';
  const oldSecret=process.env.STRIPE_WEBHOOK_SECRET;
  const paths=['../lib/stripe','../lib/email','../lib/crm-rpc'];
  const originals=paths.map(path=>{require(path);return require.cache[require.resolve(path)].exports;});
  const sent=[];
  require.cache[require.resolve(paths[0])].exports={
    baseUrl:()=> 'https://www.concursotrilhaaprova.online',retrieveCheckoutSession:async()=>({}),
    updateSessionMetadata:async()=>{},isPaidAndNotRefunded:()=>false,
    sessionEmail:s=>s?.customer_email||null,sessionProduct:s=>s?.metadata?.product_slug||null,
    request:async()=>({data:[{id:'cs_pix_1',customer_email:'pix@valid.test'}]})
  };
  require.cache[require.resolve(paths[1])].exports={sendRecoveryEmail:async m=>sent.push(m)};
  require.cache[require.resolve(paths[2])].exports={rpc:async()=>null};
  const handlerPath=require.resolve('../api/stripe-webhook');
  delete require.cache[handlerPath];
  const handler=require(handlerPath);
  process.env.STRIPE_WEBHOOK_SECRET=secret;
  async function dispatchPi(metadata){
    const payload=Buffer.from(JSON.stringify({id:'evt_pix',type:'payment_intent.requires_action',data:{object:{id:'pi_pix_1',receipt_email:'pix@valid.test',metadata,next_action:{pix_display_qr_code:{data:'000201PIX',hosted_instructions_url:'https://payments.stripe.com/qr',expires_at:1800000000}}}}}));
    const timestamp=Math.floor(Date.now()/1000);
    const signature=crypto.createHmac('sha256',secret).update(`${timestamp}.${payload}`).digest('hex');
    const req=Readable.from([payload]);req.method='POST';req.headers={'stripe-signature':`t=${timestamp},v1=${signature}`};
    const res={code:0,status(n){this.code=n;return this;},json(body){this.body=body;return this;},end(body){this.body=body;return this;}};
    await handler(req,res);return res;
  }
  try{
    const foreign=await dispatchPi({site_id:'vastara',project_id:'vastara',product_slug:'other'});
    assert.equal(foreign.code,200);assert.equal(foreign.body.ignored,true);assert.equal(sent.length,0);
    const own=await dispatchPi({site_id:'concurso_audiobook',project_id:'concurso_audiobook',product_slug:'redacao-nivel-fundamental-2026'});
    assert.equal(own.code,200);assert.equal(own.body.pixPending,true);assert.equal(sent.length,1);
    assert.equal(sent[0].step,'pix');assert.equal(sent[0].idempotencyKey,'pix-pending-cs_pix_1');
  }finally{
    paths.forEach((path,i)=>{require.cache[require.resolve(path)].exports=originals[i];});
    delete require.cache[handlerPath];
    if(oldSecret===undefined)delete process.env.STRIPE_WEBHOOK_SECRET;else process.env.STRIPE_WEBHOOK_SECRET=oldSecret;
  }
});
