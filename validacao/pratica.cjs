const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base='https://www.concursotrilhaaprova.online';
const slugs=['portugues-completo-concursos','informatica-para-concursos'];
(async()=>{
 const browser=await chromium.launch();
 try {
 for(const width of [320,390,1366]){
 for(const js of [true,false]){
 for (const slug of slugs){
  const pag=await browser.newPage({userAgent:'Mozilla/5.0 TrilhaAprovaQA/1.0 (auditoria interna do site)',viewport:{width,height:900},javaScriptEnabled:js});
  const errors=[];
  pag.on('pageerror',e=>errors.push(e.message));
  await pag.route('**/*',route=>route.request().url().startsWith(base+'/') && route.request().method()==='GET' && !route.request().url().includes('/api/')?route.continue():route.abort());
  const resp=await pag.goto(base+'/apostilas/'+slug,{waitUntil:'load'});
  assert.equal(resp.status(),200);
  await pag.evaluate(async()=>{await document.fonts.ready;});
   const section=pag.locator('.combo-pratica');
  await section.waitFor({state:'visible'});
  if(js){
    const necessary=pag.getByRole("button",{name:"Somente necessários"});
    if(await necessary.count()) await necessary.first().click();
   }
   if(slug.startsWith("informatica")){
    const box=await section.locator("caption").boundingBox();
    assert.ok(box.width>130 && box.height<75, JSON.stringify(box));
   }
   const list=section.locator('details');
  assert.equal(await list.count(),3);
  assert.ok(await pag.locator('a[href^="/comprar?produto='+slug+'"]').count()>0);
  const sample=pag.locator('.combo-sample-pdf');
  assert.ok(await sample.isVisible());
  assert.ok((await sample.getAttribute('href')).startsWith('/amostras/'+slug+'.pdf'));
  for(let i=0;i<3;i++){
   const answer=list.nth(i).locator('p');
   const trigger=list.nth(i).locator('summary');
   assert.ok(!(await answer.isVisible()));
   await trigger.focus();
   await pag.keyboard.press('Enter');
   assert.ok(await answer.isVisible());
   assert.ok((await answer.innerText()).length>45);
   const s=await pag.evaluate(()=>{const d=document.documentElement;return {full:d.scrollWidth,width:d.clientWidth,items:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>d.clientWidth+1).slice(0,12).map(e=>[e.tagName,e.className,e.getBoundingClientRect().right])}});
   if(s.full>s.width+1){console.log('OVERFLOW',width,slug,js,i,s);await pag.screenshot({path:'out/overflow-'+width+'-'+js+'-'+i+'.png'});process.exitCode=1;}
   await pag.keyboard.press('Space');
   assert.ok(!(await answer.isVisible()));
  }
  if(js){
   await section.locator('details').first().locator('summary').click();
   await section.screenshot({style:'.mobile-buybar,.combo-sticky,.combo-fixed,.combo-bar{visibility:hidden!important}',path:'out/'+slug+'-'+width+'.png',timeout:10000});
  }
  assert.deepEqual(errors,[]);
  console.log('OK',slug,width,js);
  await pag.close();
 }
 }
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
