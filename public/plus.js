/* Trilha Plus — situação da assinatura e cancelamento neste aparelho (04/12/2026).
   A chave é a mesma do caderno de erros: chega pelo link do e-mail e fica guardada no navegador. */
(function () {
  'use strict';
  var K = 'trilha:ferramentas:v1:chave-caderno';
  var chave = '';
  try {
    var u = (new URLSearchParams(location.search).get('chave') || '').trim().toLowerCase();
    if (/^[a-f0-9]{48}$/.test(u)) { localStorage.setItem(K, JSON.stringify(u)); history.replaceState(null, '', location.pathname); chave = u; }
    else chave = JSON.parse(localStorage.getItem(K) || '""') || '';
  } catch (e) { chave = ''; }
  var box = document.getElementById('minha-assinatura');
  if (!box || !/^[a-f0-9]{48}$/.test(chave)) return;
  var sit = box.querySelector('.plus-situacao'), btn = box.querySelector('.plus-cancelar'), msg = box.querySelector('.plus-msg');
  var data = function (iso) { try { return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
  function chamar(op) {
    return fetch('/api/forms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'plus', op: op, chave: chave }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Não foi possível consultar.'); return j; }); });
  }
  function mostrar(j) {
    box.hidden = false;
    sit.textContent = j.situacao + (j.vale_ate ? ' · válido até ' + data(j.vale_ate) : '') + '.';
    btn.hidden = !j.pode_cancelar;
    var oferta = document.getElementById('assinar');
    if (oferta && j.ativo) oferta.hidden = true;
  }
  chamar('status').then(mostrar).catch(function () { /* chave antiga ou sem rede: a oferta continua visível */ });
  btn.onclick = function () {
    btn.disabled = true; msg.textContent = 'Cancelando…';
    chamar('cancelar').then(function (j) { mostrar(j); msg.textContent = 'Renovação cancelada. Nada mais será cobrado.'; })
      .catch(function (e) { msg.textContent = e.message; }).then(function () { btn.disabled = false; });
  };
})();
