const {test}=require('node:test');const assert=require('node:assert/strict');
const {commercialData}=require('../lib/dashboard-data');
const row=(id,fields={})=>({id,created:1789250400,livemode:true,currency:'brl',amount_total:2499,payment_status:'paid',status:'complete',customer_email:'buyer@valid.test',metadata:{site_id:'concurso_audiobook',project_id:'concurso_audiobook',product_slug:'redacao-nivel-fundamental-2026'},...fields});
test('revenue uses paid BRL only, excludes QA and other sites, and reports incomplete history',()=>{
 const data=commercialData([row('1'),row('2',{payment_status:'unpaid',status:'open'}),row('3',{currency:'usd'}),row('4',{customer_email:'qa@example.com'}),row('5',{metadata:{site_id:'other'}}),row('6',{livemode:false})],[],true);
 assert.equal(data.revenue_cents,2499);assert.equal(data.paid_orders,2);assert.equal(data.checkout_count,3);assert.equal(data.pending,1);assert.equal(data.other_currency_orders,1);assert.equal(data.truncated,true);assert.equal(data.rows[0].access_count,null);
});
test('dashboard mostra a cidade da compra, as cidades de acesso e os aparelhos',()=>{
 const meta={site_id:'concurso_audiobook',project_id:'concurso_audiobook',product_slug:'redacao-nivel-fundamental-2026',compra_local:'Goiânia/GO',acesso_locais:'Goiânia/GO; Anápolis/GO',acesso_aparelhos:'aparelhoUm1,aparelhoDo2'};
 const r=commercialData([row('g',{metadata:meta})],[],false).rows[0];
 assert.equal(r.local_compra,'Goiânia/GO');assert.equal(r.locais_acesso,'Goiânia/GO; Anápolis/GO');assert.equal(r.aparelhos,2);
});
test('dashboard detalha motivo de não pagamento e usa buyer_name quando Stripe não traz nome',()=>{
 const baseMeta={site_id:'concurso_audiobook',project_id:'concurso_audiobook',product_slug:'redacao-nivel-fundamental-2026',buyer_name:'Andrea Lahas'};
 const declined=row('d1',{payment_status:'unpaid',status:'open',metadata:baseMeta,payment_intent:{status:'requires_payment_method',last_payment_error:{decline_code:'do_not_honor'}}});
 const pixOpen=row('d2',{payment_status:'unpaid',status:'open',metadata:baseMeta,payment_intent:{status:'requires_action',next_action:{type:'pix_display_qr_code'}}});
 const abandoned=row('d3',{payment_status:'unpaid',status:'open',metadata:baseMeta,payment_intent:null});
 const paid=row('d4',{payment_status:'paid',status:'complete',metadata:baseMeta});
 const rows=commercialData([declined,pixOpen,abandoned,paid],[],false).rows;
 assert.equal(rows[0].name,'Andrea Lahas');
 assert.equal(rows[0].payment_detail,'Recusado: Recusado pelo banco');
 assert.equal(rows[1].payment_detail,'Pix gerado (aguardando pagamento)');
 assert.equal(rows[2].payment_detail,'Abriu o checkout sem enviar pagamento');
 assert.equal(rows[3].payment_detail,'');
});
test('cidade vem dos cabeçalhos da borda, sem IP, e a lista não repete',()=>{
 const {localDoPedido,somarLocal}=require('../lib/geo');
 assert.equal(localDoPedido({headers:{'x-vercel-ip-city':'Goi%C3%A2nia','x-vercel-ip-country-region':'GO','x-vercel-ip-country':'BR'}}),'Goiânia/GO');
 assert.equal(localDoPedido({headers:{'cf-ipcity':'Lisboa','cf-region-code':'11','cf-ipcountry':'PT'}}),'Lisboa/11 (PT)');
 assert.equal(localDoPedido({headers:{}}),'');
 assert.equal(somarLocal('Goiânia/GO','Goiânia/GO'),null);
 assert.equal(somarLocal('Goiânia/GO','Anápolis/GO'),'Goiânia/GO; Anápolis/GO');
});

test('checkout de teste da auditoria pré-live não aparece no painel',()=>{
 const data=commercialData([row('1'),row('9',{payment_status:'unpaid',status:'expired',customer_email:'auditoria@concursotrilhaaprova.online'}),row('10',{payment_status:'unpaid',status:'expired',customer_email:null,customer_details:{email:'Auditoria@ConcursoTrilhaAprova.online'}})],[],false);
 assert.equal(data.checkout_count,1); assert.equal(data.expired,0); assert.equal(data.rows.length,1);
});
