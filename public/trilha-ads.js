/*
 * Anúncios do próprio portal (04/12/2026) — vídeos HyperFrames sem som, em loop, com pessoas reais
 * (Mixkit Stock Video Free License). Mostram o que a Trilha Aprova oferece, grátis e pago, e levam
 * direto à página onde a pessoa usa, assina ou compra.
 *
 * Carregado pelo cabeçalho compartilhado. Entra só nas páginas de conteúdo (guias, concursos,
 * matérias, ferramentas e a home) — nunca nas páginas de venda, checkout, área do aluno ou legais.
 * No topo, na lateral (home: coluna da direita; páginas internas: à direita do título); no celular,
 * logo no começo do conteúdo; mais um no meio. Página de apostila: um só, de complemento.
 * Vídeo só carrega perto da tela; com "reduzir movimento" fica a imagem parada.
 * Medição: data-ad (trilha-metric.js registra visto e clicado).
 */
(function () {
  'use strict';
  if (window.__trilhaAds) return;
  window.__trilhaAds = true;

  var V = '20261204';
  var ADS = {
    'apostila-audiobook': { href: '/apostilas-para-concurso', title: 'Apostila completa + audiobook', text: 'PDF do seu concurso com audiobook incluso, a partir de R$ 15,90. Pagamento único.' },
    'correcao-redacao': { href: '/apostilas/curso-redacao-concursos-2026', title: 'Curso de Redação + correção com IA', text: 'Mande a foto da redação e receba nota por critério, erros corrigidos e versão reescrita.' },
    'caderno-de-erros': { href: '/ferramentas/caderno-de-erros', title: 'Caderno de erros grátis', text: 'O que você errou volta antes de você esquecer: revisão agendada para cada questão.' },
    'cronograma-edital': { href: '/ferramentas/cronograma-de-estudos', title: 'Cronograma pelo peso do edital', text: 'Grátis e sem cadastro: seu tempo dividido pelo que vale mais ponto.' },
    'trilha-do-dia': { href: '/ferramentas/trilha-do-dia', title: 'Trilha do dia', text: 'Diga quanto tempo você tem hoje e receba os blocos de estudo, começando pelo que você mais erra.' },
    'trilha-plus': { href: '/plus', title: 'Trilha Plus', text: 'R$ 24,90/mês: redação corrigida com IA, questões explicadas e caderno de erros em todos os aparelhos.' },
    'clube': { href: '/membros', title: 'Clube Trilha Aprova', text: 'Cadastro grátis: 15% de desconto na primeira apostila e 10% nas seguintes.' }
  };
  var FERRAMENTAS = ['apostila-audiobook', 'trilha-do-dia', 'caderno-de-erros', 'cronograma-edital', 'correcao-redacao', 'trilha-plus', 'clube'];
  var CONTEUDO = ['apostila-audiobook', 'clube', 'cronograma-edital', 'correcao-redacao', 'trilha-do-dia', 'trilha-plus', 'caderno-de-erros'];

  var path = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  var main = document.querySelector('main');
  if (!main) return;
  var home = path === '/';
  var produto = main.classList.contains('combo-page') || /^\/apostilas\//.test(path);
  if (/^\/(comprar|obrigado|acesso|recuperar|caderno-ativado|dashboard|meu-estudo|cookies|privacidade|termos|cancelamentos|contato)/.test(path)) return;

  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  // na página de apostila só entram complementos (nunca outra apostila disputando a compra)
  var COMPLEMENTOS = ['trilha-plus', 'correcao-redacao', 'caderno-de-erros', 'clube'];
  var lista = (produto ? COMPLEMENTOS : /^\/ferramentas/.test(path) ? FERRAMENTAS : CONTEUDO).filter(function (id) { return ADS[id].href !== path; });
  var dia = Math.floor(Date.now() / 864e5);
  var base = hash(path) + dia;
  function escolher(n) { return lista[(base + n) % lista.length]; }

  var reduzir = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var css = '' +
    '.ta-ad{margin:34px auto;max-width:880px;clear:both}' +
    '.ta-ad__rot{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:0 0 8px;font:700 10px/1.2 system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#6b7a8c}' +
    '.ta-ad__rot span:last-child{letter-spacing:.04em;text-transform:none;font-weight:600}' +
    '.ta-ad a{display:block;text-decoration:none;color:inherit;border-radius:14px;overflow:hidden;background:#041A35;box-shadow:0 10px 30px rgba(4,26,53,.14);transition:transform .25s ease,box-shadow .25s ease}' +
    '.ta-ad a:hover{transform:translateY(-2px);box-shadow:0 16px 40px rgba(4,26,53,.2)}' +
    '.ta-ad a:focus-visible{outline:3px solid #E1BD61;outline-offset:3px}' +
    '.ta-ad__media{position:relative;display:block;width:100%;aspect-ratio:16/9;background:#041A35}' +
    '.ta-ad__media img,.ta-ad__media video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}' +
    '.ta-ad__txt{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:13px 18px;background:#08284F;color:#fff}' +
    '.ta-ad__txt b{display:block;font:800 15px/1.25 system-ui,sans-serif;color:#F3D887}' +
    '.ta-ad__txt small{display:block;font:400 13px/1.45 system-ui,sans-serif;color:rgba(255,255,255,.86);margin-top:2px}' +
    '.ta-ad__cta{flex-shrink:0;font:800 13px/1 system-ui,sans-serif;background:#E1BD61;color:#0B1626;padding:10px 14px;border-radius:999px;white-space:nowrap}' +
    '@media(max-width:560px){.ta-ad{margin:26px auto}.ta-ad__txt{flex-direction:column;align-items:flex-start;padding:12px 14px}.ta-ad__txt small{font-size:12px}}' +
    '.ta-ad--rail{position:fixed;right:20px;top:110px;width:210px;margin:0;z-index:30;display:none}' +
    '.ta-ad--rail .ta-ad__media{aspect-ratio:9/16}' +
    '.ta-ad--rail .ta-ad__txt{flex-direction:column;align-items:flex-start}' +
    '.ta-ad__x{position:absolute;top:-10px;right:-10px;width:26px;height:26px;border-radius:50%;border:0;background:#0B1626;color:#fff;font:700 14px/26px system-ui;cursor:pointer;z-index:2}' +
    '.ta-ad--rail{display:block}' +
    '.ta-ad--topo{position:absolute;right:0;top:50%;transform:translateY(-50%);margin:0;z-index:3}' +
    '.ta-ad--lado{margin:0 0 16px}' +
    '@media print{.ta-ad{display:none!important}}';
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  function bloco(id, formato) {
    var ad = ADS[id];
    var vert = formato === 'vertical';
    var el = document.createElement('aside');
    el.className = 'ta-ad' + (vert ? ' ta-ad--rail' : '');
    el.setAttribute('aria-label', 'Anúncio da Trilha Aprova');
    var src = '/ads/' + id + '-' + formato;
    el.innerHTML =
      '<p class="ta-ad__rot"><span>Da Trilha Aprova</span>' + (vert ? '' : '<span>Anúncio</span>') + '</p>' +
      '<a data-ad="' + id + '" href="' + ad.href + '">' +
      '<span class="ta-ad__media"><img src="' + src + '.jpg?v=' + V + '" alt="" loading="lazy" decoding="async" width="' + (vert ? 720 : 1280) + '" height="' + (vert ? 1280 : 720) + '"></span>' +
      '<span class="ta-ad__txt"><span><b>' + ad.title + '</b><small>' + ad.text + '</small></span><span class="ta-ad__cta">Saiba mais →</span></span>' +
      '</a>' + (vert ? '<button type="button" class="ta-ad__x" aria-label="Fechar anúncio">×</button>' : '');
    var x = el.querySelector('.ta-ad__x');
    if (x) x.onclick = function () { el.remove(); try { sessionStorage.setItem('ta_ad_rail_off', '1'); } catch (e) {} };
    if (!reduzir) {
      var media = el.querySelector('.ta-ad__media');
      var ligar = function () {
        if (media.querySelector('video')) return;
        var v = document.createElement('video');
        v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
        v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
        v.preload = 'auto'; v.poster = src + '.jpg?v=' + V; v.src = src + '.mp4?v=' + V;
        media.appendChild(v);
        var p = v.play(); if (p && p.catch) p.catch(function () {});
      };
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { ligar(); io.disconnect(); } }); }, { rootMargin: '300px 0px' });
        io.observe(el);
      } else ligar();
    }
    return el;
  }

  function filhosTopo(tag) { return Array.prototype.filter.call(main.children, function (c) { return c.tagName === tag; }); }

  function montar() {
    var usados = 0;
    function proximo() { return escolher(usados++); }
    var noTopo = false;

    // 1) NA LATERAL, NO TOPO — o que todo visitante vê sem rolar
    if (home) {
      var lado = document.querySelector('.portal-side-stack');
      if (lado) { var bl = bloco(proximo(), 'wide'); bl.classList.add('ta-ad--lado'); lado.insertBefore(bl, lado.firstElementChild); noTopo = true; }
    } else {
      var faixa = document.querySelector('.portal-inner-hero .portal-wide');
      var copia = faixa && faixa.querySelector('.portal-inner-copy');
      if (faixa && copia) {
        var fr = faixa.getBoundingClientRect(), cr = copia.getBoundingClientRect();
        var livre = fr.right - cr.right - 48;
        if (livre >= 330 && fr.height >= 300) {
          var bt = bloco(proximo(), 'wide');
          bt.classList.add('ta-ad--topo');
          bt.style.width = Math.min(livre, 540) + 'px';
          if (getComputedStyle(faixa).position === 'static') faixa.style.position = 'relative';
          faixa.appendChild(bt); noTopo = true;
        }
      }
    }

    // 2) NO CONTEÚDO — no começo (quando não coube no topo) e no meio
    var postos = [];
    function poe(el) { if (el && postos.indexOf(el) < 0) postos.push(el); }
    if (home) {
      var secoes = Array.prototype.filter.call(main.children, function (c) { return /^(SECTION|DIV)$/.test(c.tagName) && c.offsetHeight > 200; });
      if (!noTopo && secoes.length >= 2) poe(secoes[1]);
      if (secoes.length >= 5) poe(secoes[Math.round(secoes.length * 0.4)]);
    } else {
      var h2 = filhosTopo('H2');
      if (!h2.length) {
        var todos = main.querySelectorAll('h2');
        h2 = Array.prototype.map.call(todos, function (h) { while (h && h.parentElement !== main) h = h.parentElement; return h; }).filter(Boolean);
      }
      if (!noTopo && !produto && h2.length >= 1) poe(h2[Math.min(1, h2.length - 1)]);
      if (h2.length >= 4) poe(h2[Math.ceil(h2.length / 2)]);
      if (!postos.length && !noTopo) postos.push(null);
    }
    postos.forEach(function (ref) {
      var b = bloco(proximo(), 'wide');
      if (ref) main.insertBefore(b, ref); else main.appendChild(b);
    });

    // 3) TRILHO VERTICAL FIXO em telas bem largas (sobra espaço fora do conteúdo)
    var off = false; try { off = sessionStorage.getItem('ta_ad_rail_off') === '1'; } catch (e) {}
    var sobra = window.innerWidth - main.getBoundingClientRect().right;
    if (!produto && !off && sobra >= 250) document.body.appendChild(bloco(proximo(), 'vertical'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
