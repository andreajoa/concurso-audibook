/*
 * Uso das ferramentas gratuitas e dos anúncios do portal (04/12/2026).
 *
 * Carregado pelo cabeçalho compartilhado (site-header.js), então vale para
 * toda página do portal sem mexer em cada uma. Só envia com o consentimento
 * de cookies de análise — a mesma regra do rastreio que já existe — e usa o
 * mesmo identificador anônimo do navegador. Nada de nome, e-mail ou IP.
 *
 * O que registra:
 *  - tool_open: a página de uma ferramenta abriu;
 *  - tool_use:  a pessoa usou de verdade (gerou, registrou, revisou, imprimiu,
 *               ou testou com o exemplo — guardado à parte como "exemplo");
 *  - ad_view / ad_click: anúncio do portal visto (metade na tela) e clicado;
 *  - clube / compra: cadastro no Clube e pagamento confirmado, para saber se
 *               quem usou as ferramentas virou cliente.
 */
(function () {
  'use strict';
  if (window.__trilhaMetric) return;
  window.__trilhaMetric = true;

  var VISITOR_KEY = 'concurso_visitor_v1', SESSION_KEY = 'concurso_session_v1';
  var fila = [], liberado = false, enviados = {};

  function permitido() { try { return localStorage.getItem('trilha_cookie_consent') === 'analytics'; } catch (e) { return false; } }
  function uuid() { try { return crypto.randomUUID(); } catch (e) { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2); } }
  function visitante() {
    try { var id = localStorage.getItem(VISITOR_KEY); if (!id) { id = uuid(); localStorage.setItem(VISITOR_KEY, id); } return id; } catch (e) { return ''; }
  }
  function sessao() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') || {}; } catch (e) { return {}; }
  }
  function aparelho() {
    var ua = navigator.userAgent || '';
    if (/iPad|Tablet/i.test(ua) || (innerWidth >= 600 && innerWidth < 1024 && navigator.maxTouchPoints > 1)) return 'tablet';
    if (/Mobi|Android|iPhone|iPod/i.test(ua) || innerWidth < 600) return 'mobile';
    return 'desktop';
  }
  function origem() {
    var s = sessao(), q = new URLSearchParams(String(s.landingQuery || location.search).replace(/^\?/, ''));
    var fonte = q.get('utm_source') || '', meio = q.get('utm_medium') || '';
    if (!fonte && /Instagram/i.test(navigator.userAgent || '')) { fonte = 'instagram'; meio = 'social'; }
    return { source: fonte, medium: meio, referrer: s.referrer || document.referrer || '' };
  }

  function enviar(kind, id, action) {
    if (!kind || !id) return;
    var chave = kind + '|' + id + '|' + (action || '');
    var agora = Date.now();
    if (enviados[chave] && agora - enviados[chave] < (kind === 'ad_view' || kind === 'tool_open' ? 30 * 60 * 1000 : 8000)) return;
    enviados[chave] = agora;
    var o = origem(), s = sessao();
    var corpo = JSON.stringify({ kind: kind, id: id, action: action || '', visitor_id: visitante(), session_id: s.id || '',
      source: o.source, medium: o.medium, referrer: o.referrer, device: aparelho(), path: location.pathname });
    try {
      if (navigator.sendBeacon && (kind === 'ad_click' || kind === 'compra')) navigator.sendBeacon('/api/metric', new Blob([corpo], { type: 'application/json' }));
      else fetch('/api/metric', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: true }).catch(function () {});
    } catch (e) { /* métrica nunca pode quebrar a página */ }
  }
  function registrar(kind, id, action) { if (liberado) enviar(kind, id, action); else fila.push([kind, id, action]); }
  function liberar() { if (liberado) return; liberado = true; fila.splice(0).forEach(function (x) { enviar(x[0], x[1], x[2]); }); }

  // Ferramentas: abriu a página / usou de verdade.
  var USO = { gerar: 1, registrar: 1, revisar: 1, imprimir: 1, exemplo: 1 };
  function ferramentas() {
    document.querySelectorAll('[data-tool]').forEach(function (raiz) { registrar('tool_open', raiz.dataset.tool); });
    if (/^\/corretor(\.html)?$/.test(location.pathname)) registrar('tool_open', 'corretor');
    document.addEventListener('click', function (ev) {
      var botao = ev.target.closest && ev.target.closest('[data-action]');
      if (!botao) return;
      var raiz = botao.closest('[data-tool]');
      if (!raiz || !USO[botao.dataset.action]) return;
      registrar('tool_use', raiz.dataset.tool, botao.dataset.action);
    }, true);
  }

  // Anúncios do portal: <a data-ad="id-do-anuncio" href="...">…</a>
  function anuncios() {
    var vistos = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (itens) {
      itens.forEach(function (it) {
        if (it.isIntersecting && it.intersectionRatio >= 0.5) { registrar('ad_view', it.target.dataset.ad); vistos.unobserve(it.target); }
      });
    }, { threshold: [0.5] }) : null;
    function observar(raiz) { (raiz || document).querySelectorAll('[data-ad]').forEach(function (el) { if (vistos && !el.__adObs) { el.__adObs = 1; vistos.observe(el); } }); }
    observar();
    if (window.MutationObserver) new MutationObserver(function () { observar(); }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', function (ev) {
      var el = ev.target.closest && ev.target.closest('[data-ad]');
      if (el) registrar('ad_click', el.dataset.ad);
    }, true);
  }

  // Fila global: outras partes do site fazem (window.__tmq = window.__tmq || []).push([kind, id, action]),
  // antes ou depois deste arquivo carregar.
  var q = window.__tmq = window.__tmq || [];
  q.splice(0).forEach(function (x) { registrar(String(x[0] || ''), String(x[1] || ''), String(x[2] || '')); });
  q.push = function () { Array.prototype.forEach.call(arguments, function (x) { registrar(String(x[0] || ''), String(x[1] || ''), String(x[2] || '')); }); return 0; };

  function iniciar() { ferramentas(); anuncios(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  if (permitido()) liberar();
  addEventListener('trilha:consent', function (ev) { if (ev.detail === 'analytics') liberar(); });
})();
