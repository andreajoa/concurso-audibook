/*
 * "Explique a questão que errei", logo abaixo do caderno de erros (04/12/2026).
 * Nada sai do aparelho até a pessoa clicar em Explicar: só então o texto colado vai para o
 * servidor, que pede a explicação ao Google. Grátis 3 por mês; Trilha Plus 60 por mês.
 */
(function () {
  'use strict';
  var raiz = document.querySelector('[data-tool="caderno"]');
  if (!raiz || document.getElementById('explicacao')) return;

  function chave() { try { var c = JSON.parse(localStorage.getItem('trilha:ferramentas:v1:chave-caderno') || '""'); return /^[a-f0-9]{48}$/.test(c) ? c : ''; } catch (e) { return ''; } }
  function visitante() { try { return localStorage.getItem('concurso_visitor_v1') || ''; } catch (e) { return ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var sec = document.createElement('section');
  sec.id = 'explicacao';
  sec.className = 'tool ia-explica';
  sec.setAttribute('aria-labelledby', 'explicacao-titulo');
  sec.innerHTML =
    '<h2 id="explicacao-titulo">Por que errei esta questão?</h2>' +
    '<p class="tool-note">Cole a questão inteira (enunciado e alternativas, ou o item de certo ou errado). Veja a resposta comentada, entenda o erro e descubra qual assunto revisar. <b>Grátis: 3 por mês. <a href="/plus">Trilha Plus</a>: 60 por mês.</b></p>' +
    '<form class="ia-form" novalidate>' +
    '<label>Questão<textarea name="questao" rows="7" maxlength="6000" required placeholder="Cole aqui o enunciado e as alternativas"></textarea></label>' +
    '<div class="ia-linha"><label>O que você marcou<input name="marcada" maxlength="300" placeholder="Ex.: C"></label>' +
    '<label>Gabarito oficial (se souber)<input name="gabarito" maxlength="300" placeholder="Ex.: B"></label>' +
    '<label>Matéria<input name="materia" maxlength="80" placeholder="Ex.: Direito Administrativo"></label></div>' +
    '<button type="submit" class="tool-button">Ver explicação</button>' +
    '<p class="ia-msg" role="status"></p>' +
    '<p class="tool-note">O texto que você colar é enviado ao nosso servidor e ao serviço do Google para preparar a explicação. A resposta pode conter erros. Confira o gabarito oficial da banca.</p>' +
    '</form><div class="ia-saida" hidden></div>';
  raiz.parentNode.insertBefore(sec, raiz.nextSibling);

  var css = document.createElement('style');
  css.textContent = '.ia-explica{margin-top:28px}.ia-form label{display:block;font-weight:600;margin:10px 0 4px}.ia-form textarea,.ia-form input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cfd6df;border-radius:8px;font:inherit;margin-top:4px}' +
    '.ia-linha{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}.ia-msg{min-height:1.4em;color:#33506a}.ia-msg.err{color:#9a3d3d}.ia-msg a{font-weight:700}' +
    '.ia-saida{margin-top:16px;border:1px solid #e6dcc3;background:#fbf8f1;border-radius:12px;padding:18px}.ia-saida h3{margin:14px 0 4px;font-size:16px;color:#08284f}.ia-saida h3:first-child{margin-top:0}.ia-saida p,.ia-saida ul{margin:0 0 6px;line-height:1.6}.ia-resp{font-size:18px;font-weight:800;color:#15756e}';
  document.head.appendChild(css);
  if (location.hash === '#explicacao' || location.hash === '#ia-explica') sec.scrollIntoView();

  var form = sec.querySelector('form'), msg = sec.querySelector('.ia-msg'), saida = sec.querySelector('.ia-saida'), botao = form.querySelector('button');
  form.onsubmit = function (ev) {
    ev.preventDefault();
    var fd = new FormData(form), q = String(fd.get('questao') || '').trim();
    if (q.split(/\s+/).length < 8) { msg.className = 'ia-msg err'; msg.textContent = 'Cole o enunciado e as alternativas da questão.'; return; }
    botao.disabled = true; msg.className = 'ia-msg'; msg.textContent = 'Preparando a explicação… (até 30 segundos)';
    fetch('/api/forms', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'ia', questao: q, marcada: fd.get('marcada'), gabarito: fd.get('gabarito'), materia: fd.get('materia'), chave: chave(), visitor_id: visitante() }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        botao.disabled = false;
        if (!x.ok) {
          msg.className = 'ia-msg err'; msg.textContent = x.j.error || 'Não foi possível explicar agora.';
          if (x.j.plus) msg.insertAdjacentHTML('beforeend', ' <a href="/plus">Conhecer o Trilha Plus →</a>');
          return;
        }
        (window.__tmq = window.__tmq || []).push(['tool_use', 'ia-explica', 'explicou']);
        var r = x.j.resultado || {};
        if (r.entendeu === false) { msg.className = 'ia-msg err'; msg.textContent = r.aviso || 'Não reconheci uma questão no texto colado.'; return; }
        msg.className = 'ia-msg';
        msg.textContent = 'Explicações restantes neste mês: ' + x.j.restantes + (x.j.plano === 'plus' ? ' (Trilha Plus).' : ' (grátis).');
        saida.hidden = false;
        saida.innerHTML =
          '<h3>Resposta</h3><p class="ia-resp">' + esc(r.resposta) + '</p><p><small>Grau de confiança na resposta: ' + esc(r.confianca) + '</small></p>' +
          '<h3>Explicação</h3><p>' + esc(r.explicacao) + '</p>' +
          (r.por_que_errou ? '<h3>Por que a sua alternativa está errada</h3><p>' + esc(r.por_que_errou) + '</p>' : '') +
          '<h3>O que decide a questão</h3><p>' + esc(r.conceito_chave) + '</p>' +
          (r.pegadinha ? '<h3>A pegadinha</h3><p>' + esc(r.pegadinha) + '</p>' : '') +
          ((r.como_revisar || []).length ? '<h3>Como revisar</h3><ul>' + r.como_revisar.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
          '<p><small>Anote este erro no caderno acima para ele voltar na revisão.</small></p>';
        saida.scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .catch(function () { botao.disabled = false; msg.className = 'ia-msg err'; msg.textContent = 'Falha de conexão. Tente de novo.'; });
  };
})();
