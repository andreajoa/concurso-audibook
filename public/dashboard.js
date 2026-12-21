(()=>{
  const $=s=>document.querySelector(s),gate=$('#gate'),dash=$('#dashboard'),input=$('#access');
  let commerce=null,busy=false,leaving=false;
  const headers={'Content-Type':'application/json','x-dashboard-session':'1'};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number=v=>v==null?'—':new Intl.NumberFormat('pt-BR').format(Number(v));
  const money=(v,c='BRL')=>v==null?'—':new Intl.NumberFormat('pt-BR',{style:'currency',currency:c.toUpperCase()}).format(Number(v)/100);
  const date=v=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(v));
  const empty=text=>`<p class="empty">${esc(text)}</p>`;
  $('#today').textContent=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',weekday:'long',day:'numeric',month:'long'}).format(new Date());
  function kpi(label,value,detail,symbol,featured=false){return `<article class="kpi${featured?' featured':''}"><div class="kpi-label">${esc(label)}<span class="kpi-symbol" aria-hidden="true">${symbol}</span></div><strong>${esc(value)}</strong><small>${esc(detail)}</small></article>`;}
  function metric(label,value,max){return `<div class="metric"><b>${esc(label)}</b><strong>${number(value)}</strong></div><div class="progress"><i style="width:${max?Math.min(100,100*(value||0)/max):0}%"></i></div>`;}
  function exams(list){
    const rows=Array.isArray(list)?list:[];
    $('#exam-list').innerHTML=rows.length?rows.map(e=>{
      const counter=e.daysLeft==null?'—':e.daysLeft<0?`${number(Math.abs(e.daysLeft))}d atrás`:e.daysLeft===0?'hoje':`${number(e.daysLeft)}d`;
      const source=e.source?`<small class="exam-source">${e.sourceUrl?`<a href="${esc(e.sourceUrl)}" target="_blank" rel="noopener">${esc(e.source)} ↗</a>`:esc(e.source)}</small>`:'';
      return `<div class="exam-row ${esc(e.severity)}"><span class="exam-count" aria-hidden="true">${esc(counter)}</span><div><b>${esc(e.name)}</b><span class="exam-headline">${esc(e.headline)}</span><small>${esc(e.action)}</small>${source}</div><span class="badge ${e.active?(e.severity==='critico'?'pending':''):'expired'}">${e.active?'Em venda':'Fora de venda'}</span></div>`;
    }).join(''):empty('Nenhuma apostila cadastrada.');
    const urgent=rows.filter(e=>e.severity==='critico');
    $('#exam-alert').hidden=!urgent.length;
    $('#exam-alert').textContent=urgent.length?`${urgent.length===1?'Uma apostila precisa':`${urgent.length} apostilas precisam`} de decisão hoje: ${urgent.map(e=>`${e.name} — ${e.headline}`).join(' · ')}.`:'';
  }
  const couponUntilMs=Date.parse('2026-12-07T23:00:00-03:00');
  const sentCoupons=new Set();
  function buyers(){const query=$('#buyer-search').value.trim().toLowerCase();const canSendCoupon=Date.now()<couponUntilMs;const rows=(commerce?.rows||[]).filter(r=>`${r.name} ${r.email} ${r.product} ${r.payment_detail||''} ${r.local_compra||''} ${r.locais_acesso||''}`.toLowerCase().includes(query));$('#buyers').innerHTML=rows.map(r=>{const paid=r.payment_status==='paid',expired=r.status==='expired',ck=`${r.email}|${r.product_slug}`,alreadySent=sentCoupons.has(ck);const sendBtn=!paid&&canSendCoupon&&r.email&&r.product_slug?`<button type="button" class="send-coupon-btn${alreadySent?' is-sent':''}" data-send-coupon data-email="${esc(r.email)}" data-slug="${esc(r.product_slug)}" data-name="${esc(r.name||'')}" ${alreadySent?'disabled':''}>${alreadySent?'✓ 10% OFF enviado':'✉ Enviar 10% OFF (até 23h)'}</button>`:'';return `<tr><td><b>${esc(r.name||'Nome não informado')}</b><small>${esc(r.email||'E-mail não informado')}</small><div class="product-caption">${esc(r.product)}</div></td><td>${date(r.created_at)}</td><td><span class="badge ${paid?'':expired?'expired':'pending'}">${paid?'Pago':expired?'Expirado':'Não pago'}</span>${!paid&&r.payment_detail?`<small>${esc(r.payment_detail)}</small>`:''}${sendBtn}</td><td class="money">${money(r.amount_total,r.currency||'brl')}</td><td><b>${esc(r.local_compra||'—')}</b><small>${r.locais_acesso?'Abriu em: '+esc(r.locais_acesso):(paid?'Ainda sem acesso registrado':'')}${r.aparelhos?' · '+number(r.aparelhos)+' aparelho'+(r.aparelhos>1?'s':''):''}</small></td><td><b>${number(r.access_count)} acessos</b><small>${number(r.pdf_downloads)} PDFs · ${number(r.audio_plays)} reproduções</small></td></tr>`}).join('')||`<tr><td colspan="6">${empty(commerce?(query?'Nenhum resultado para esta busca.':'Nenhum checkout neste período.'):'Dados de pagamento indisponíveis no momento.')}</td></tr>`;}
  $('#buyers').addEventListener('click',async e=>{
    const btn=e.target.closest('[data-send-coupon]');if(!btn||btn.disabled)return;
    const email=btn.dataset.email,slug=btn.dataset.slug,name=btn.dataset.name;
    btn.disabled=true;btn.textContent='Enviando…';
    try{
      const r=await fetch('/api/dashboard',{method:'POST',headers,body:JSON.stringify({action:'send_coupon_email',email,slug,name,coupon:'TRILHA10'})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok||!d.ok)throw new Error(d.error||'Falha ao enviar.');
      sentCoupons.add(`${email}|${slug}`);
      btn.classList.add('is-sent');btn.textContent='✓ 10% OFF enviado';
    }catch(err){
      btn.disabled=false;btn.textContent='Erro — tentar de novo';
      alert(err.message||'Não foi possível enviar o e-mail.');
    }
  });
  function tools(f){
    const box=['#tools-kpis','#tools-table','#tools-return','#tools-sources','#tools-locations','#tools-daily','#ads-table'];
    if(!f){box.forEach(id=>$(id).innerHTML='');$('#tools-kpis').innerHTML=empty('Sem dados de ferramentas ainda. A contagem começa quando visitantes que aceitaram os cookies de análise usam as ferramentas.');return;}
    const r=f.resumo||{},pct=v=>v==null?'—':`${String(v).replace('.',',')}%`;
    $('#tools-kpis').innerHTML=[kpi('Pessoas que usaram',number(r.pessoas),`${number(r.abriram)} abriram alguma ferramenta`,'⚙',true),kpi('Usos no período',number(r.usos),'Gerou, registrou, revisou, imprimiu ou corrigiu','✓'),kpi('Usaram hoje',number(r.usaram_hoje),`${number(r.voltaram_hoje)} já tinham usado antes`,'↺'),kpi('Viraram clientes',number((r.clube||0)+(r.compra||0)),`${number(r.clube)} no Clube · ${number(r.compra)} compraram`,'★')].join('');
    const fs=f.ferramentas||[];
    $('#tools-table').innerHTML=fs.length?fs.map(t=>`<tr><td><b>${esc(t.nome)}</b>${t.exemplos?`<small class="tag">${number(t.exemplos)} só no exemplo</small>`:''}</td><td class="num">${number(t.abriram)}</td><td class="num">${number(t.usaram)}</td><td class="num">${number(t.usos)}</td><td class="num">${number(t.voltaram)}</td><td>${esc(t.origem||'—')}</td></tr>`).join(''):`<tr><td colspan="6">${empty('Nenhuma ferramenta aberta neste período.')}</td></tr>`;
    $('#tools-return').innerHTML=(f.retorno||[]).map(x=>`<div class="metric"><b>Em até ${x.dias} ${x.dias===1?'dia':'dias'}</b><strong>${pct(x.taxa)} <small>(${number(x.voltaram)} de ${number(x.elegiveis)})</small></strong></div><div class="progress"><i style="width:${x.taxa||0}%"></i></div>`).join('')||empty('Ainda sem retorno para medir.');
    const rk=(rows,label,empt)=>rows&&rows.length?rows.map(x=>`<div class="rank"><b>${esc(label(x))}</b><span>${number(x.pessoas)} pessoa(s)</span></div>`).join(''):empty(empt);
    $('#tools-sources').innerHTML=rk(f.origens,x=>x.origem,'Nenhuma origem registrada.');
    $('#tools-locations').innerHTML=rk(f.locais,x=>x.local,'Nenhuma localização registrada.');
    const d=f.diario||[],mx=Math.max(1,...d.map(x=>x.pessoas));
    $('#tools-daily').innerHTML=d.map((x,i)=>`<div class="day-bar" tabindex="0" title="${esc(x.dia.split('-').reverse().join('/'))}: ${number(x.pessoas)} pessoas · ${number(x.usos)} usos"><span class="bar-fill" style="height:${x.pessoas?Math.max(2,x.pessoas/mx*100):0}%"></span>${(i===0||i===d.length-1||d.length<=7||i%Math.ceil(d.length/5)===0)?`<span class="day-label">${x.dia.slice(8)}/${x.dia.slice(5,7)}</span>`:''}</div>`).join('');
    const ads=f.anuncios||[];
    $('#ads-table').innerHTML=ads.length?ads.map(a=>`<tr><td><b>${esc(a.id)}</b></td><td class="num">${number(a.viram)}</td><td class="num">${number(a.cliques)}</td><td class="num">${pct(a.taxa)}</td></tr>`).join(''):`<tr><td colspan="4">${empty('Os anúncios do portal aparecerão aqui assim que forem publicados.')}</td></tr>`;
  }
  function render(payload){const a=payload.activity,s=a.summary,c=payload.commerce;commerce=c;exams(payload.exams);tools(payload.ferramentas);
    $('#kpis').innerHTML=[kpi('Receita bruta',money(c?.revenue_cents),'Pagamentos em reais · antes de taxas','↗',true),kpi('Pedidos pagos',number(c?.paid_orders),'Checkouts criados no período','✓'),kpi('Visitas registradas',number(s.sessions),`${number(s.visitors)} visitantes por navegador`,'◎'),kpi('Novas inscrições',number(s.newsletter_new),'Novidades por e-mail · no período','✉')].join('');
    const warnings=[payload.warning,c?.truncated?'A consulta atingiu o limite de 2.000 checkouts da conta. Os dados de vendas são parciais; selecione um período menor.':'',c?.other_currency_orders?`${c.other_currency_orders} pagamento(s) em outra moeda não entram na receita em reais.`:''].filter(Boolean);$('#data-warning').textContent=warnings.join(' ');$('#data-warning').hidden=!warnings.length;
    const daily=a.daily||[],max=Math.max(1,...daily.map(d=>d.sessions));$('#daily-chart').innerHTML=daily.map((d,i)=>`<div class="day-bar" tabindex="0" aria-label="${esc(d.day)}: ${number(d.sessions)} sessões" title="${esc(d.day.split('-').reverse().join('/'))}: ${number(d.sessions)} sessões"><span class="bar-fill" style="height:${d.sessions?Math.max(2,d.sessions/max*100):0}%"></span>${(i===0||i===daily.length-1||(daily.length<=7)||i%Math.ceil(daily.length/5)===0)?`<span class="day-label">${d.day.slice(8)}/${d.day.slice(5,7)}</span>`:''}</div>`).join('');
    $('#funnel').innerHTML=c?[metric('Checkouts iniciados',c.checkout_count,c.checkout_count),metric('Pagamentos confirmados',c.paid_orders,c.checkout_count),metric('Ainda em aberto',c.pending,c.checkout_count),metric('Expirados sem pagamento',c.expired,c.checkout_count)].join(''):empty('Não foi possível consultar os pagamentos.');
    $('#products').innerHTML=c?.products?.length?c.products.map((p,i)=>`<div class="product-row"><span class="product-number">${String(i+1).padStart(2,'0')}</span><div><b>${esc(p.name)}</b><small>${number(p.paid)} pedido(s) pago(s)</small></div><span class="product-value">${money(p.revenue_cents)}</span></div>`).join(''):empty(c?'As vendas por apostila aparecerão aqui.':'Dados de vendas indisponíveis.');
    $('#content').innerHTML=[['Acessos à área',s.access_opens],['Downloads do PDF',s.pdf_downloads],['Reproduções de áudio',s.audio_plays],['Downloads de áudio',s.audio_downloads]].map(([label,value])=>`<div class="usage-item"><strong>${number(value)}</strong><span>${esc(label)}</span></div>`).join('');
    $('#orders-note').textContent=c?`${number(Math.min(100,c.rows.length))} checkouts mais recentes de ${number(c.checkout_count)} no período. Uso por compra acumulado desde o início.`:'A consulta de pagamentos será repetida na próxima atualização.';buyers();
    $('#sources').innerHTML=a.sources.length?a.sources.map(r=>`<div class="rank"><b>${esc(r.source==='direct'?'Direto / sem origem identificada':r.source)}</b><span>${number(r.sessions)} sessões</span></div>`).join(''):empty('Nenhuma origem registrada neste período.');
    $('#locations').innerHTML=a.locations.length?a.locations.map(r=>`<div class="rank"><b>${esc([r.city,r.region].filter(Boolean).join(' · '))}</b><span>${esc(r.country||'')} · ${number(r.sessions)}</span></div>`).join(''):empty('Nenhuma localização registrada neste período.');
    $('#subscriber-count').textContent=`${number(s.newsletter_total)} inscrições ativas no total · ${number(s.newsletter_new)} novas no período. Exibindo as 50 mais recentes.`;
    $('#subscriber-rows').innerHTML=a.subscribers.length?a.subscribers.map(r=>`<tr><td><b>${esc(r.email)}</b></td><td>${date(r.created_at)}</td><td>${r.source==='storefront'?'Loja Trilha Aprova':esc(r.source)}</td></tr>`).join(''):`<tr><td colspan="3">${empty('As inscrições autorizadas aparecerão aqui.')}</td></tr>`;
    $('#updated').textContent=`Atualizado em ${date(a.generated_at)}`;
  }
  function showLogin(){
    commerce=null;
    input.value='';
    dash.hidden=true;
    gate.hidden=false;
    $('#logout').hidden=true;
    $('#checking').hidden=true;
    for(const id of ['buyers','subscriber-rows','kpis','exam-list'])$('#'+id).replaceChildren();
    $('#exam-alert').hidden=true;
  }
  async function logout(){
    if(leaving)return;
    leaving=true;
    $('#logout').disabled=true;
    try{
      const r=await fetch('/api/dashboard',{method:'POST',headers,body:JSON.stringify({action:'logout'}),signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw new Error();
      location.reload();
    }catch{
      leaving=false;
      $('#logout').disabled=false;
      $('#data-warning').hidden=false;
      $('#data-warning').textContent='Não foi possível encerrar a sessão. Confira sua conexão e clique em Sair novamente.';
    }
  }
  async function load(key=''){
    if(busy||leaving)return;
    busy=true;
    $('#refresh').disabled=true;
    $('#login-button').disabled=true;
    $('#gate-error').textContent='';
    dash.setAttribute('aria-busy','true');
    try{
      const r=await fetch('/api/dashboard',{
        method:'POST',headers:key?{...headers,'x-dashboard-key':key}:headers,
        body:JSON.stringify({days:Number($('#period').value),remember:$('#remember').checked}),
        signal:AbortSignal.timeout(65000)
      });
      const data=await r.json();
      if(leaving)return;
      if(r.status===401){
        showLogin();
        if(key)$('#gate-error').textContent=data.error||'Confira a senha e tente novamente.';
        return;
      }
      if(!r.ok)throw new Error(data.error||'Não foi possível atualizar.');
      render(data);
      $('#checking').hidden=true;
      gate.hidden=true;
      dash.hidden=false;
      $('#logout').hidden=false;
      input.value='';
    }catch(error){
      const message=error.name==='TimeoutError'?'A consulta demorou mais que o esperado. Tente atualizar novamente.':error.message;
      if(dash.hidden){showLogin();$('#gate-error').textContent=message;}
      else{$('#data-warning').hidden=false;$('#data-warning').textContent=message+' Os dados exibidos são da última atualização concluída.';}
    }finally{
      busy=false;
      $('#refresh').disabled=false;
      $('#login-button').disabled=false;
      dash.removeAttribute('aria-busy');
    }
  }
  $('#gate-form').onsubmit=e=>{e.preventDefault();load(input.value.trim());};
  $('#logout').onclick=logout;
  $('#refresh').onclick=()=>load();
  $('#period').onchange=()=>load();
  $('#buyer-search').oninput=buyers;
  $('#toggle-password').onclick=()=>{const show=input.type==='password';input.type=show?'text':'password';$('#toggle-password').textContent=show?'Ocultar':'Mostrar';$('#toggle-password').setAttribute('aria-label',show?'Ocultar senha':'Mostrar senha');};
  document.querySelectorAll('.sidebar nav a').forEach(a=>a.onclick=()=>{document.querySelectorAll('.sidebar nav a').forEach(n=>n.classList.toggle('selected',n===a));});
  setInterval(()=>{if(!dash.hidden&&!document.hidden)load();},300000);
  // Migra uma aba já autenticada uma única vez.
  let previous='';
  try{
    previous=sessionStorage.getItem('concurso_dashboard_key')||'';
    sessionStorage.removeItem('concurso_dashboard_key');
  }catch{}
  load(previous);
  previous='';
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
})();
