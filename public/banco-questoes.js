/*
 * Banco de questões reais (04/12/2026): provas oficiais publicadas pela banca, com o gabarito
 * definitivo. Treino (questão a questão) ou simulado (bloco cronometrado). Grátis 10 respostas
 * por dia; Trilha Plus sem limite. Errou? A IA explica (usa o limite de explicações).
 */
(function () {
  'use strict';
  var raiz = document.querySelector('[data-banco-questoes]');
  if (!raiz) return;

  function chave() { try { var c = JSON.parse(localStorage.getItem('trilha:ferramentas:v1:chave-caderno') || '""'); return /^[a-f0-9]{48}$/.test(c) ? c : ''; } catch (e) { return ''; } }
  function visitante() { try { return localStorage.getItem('concurso_visitor_v1') || ''; } catch (e) { return ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function br(s) { return esc(s).replace(/\n/g, '<br>'); }
  function api(corpo) {
    corpo.chave = chave(); corpo.visitor_id = visitante();
    return fetch('/api/forms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); });
  }
  function metr(acao) { (window.__tmq = window.__tmq || []).push(['tool_use', 'banco-questoes', acao]); }

  var estado = { idx: [], lote: [], pos: 0, acertos: 0, respondidas: 0, porMateria: {}, vistas: [], c: null, materia: '', modo: 'treino', inicio: 0, timer: null };
  try { estado.vistas = JSON.parse(localStorage.getItem('trilha:banco:vistas') || '[]').slice(-400); } catch (e) {}

  raiz.innerHTML =
    '<div class="bq-filtros">' +
    '<label>Concurso<select data-f="concurso"><option value="">Carregando provas…</option></select></label>' +
    '<label>Cargo<select data-f="cargo" disabled></select></label>' +
    '<label>Matéria<select data-f="materia" disabled><option value="">Todas</option></select></label>' +
    '<label>Modo<select data-f="modo"><option value="treino">Treino: 10 questões, correção na hora</option><option value="simulado">Simulado: 20 questões com cronômetro</option></select></label>' +
    '<button type="button" class="tool-button" data-acao="comecar" disabled>Começar</button>' +
    '</div><p class="bq-msg" role="status"></p><div class="bq-area"></div>';
  var sel = function (n) { return raiz.querySelector('[data-f="' + n + '"]'); };
  var msg = raiz.querySelector('.bq-msg'), area = raiz.querySelector('.bq-area'), botao = raiz.querySelector('[data-acao="comecar"]');
  function aviso(t, erro, plus) { msg.className = 'bq-msg' + (erro ? ' err' : ''); msg.innerHTML = esc(t) + (plus ? ' <a href="/plus">Conhecer o Trilha Plus →</a>' : ''); }

  api({ kind: 'questoes', op: 'indice' }).then(function (x) {
    if (!x.ok) { aviso(x.j.error || 'O banco não carregou.', true); return; }
    estado.idx = x.j.cadernos || [];
    var total = document.querySelector('[data-bq-total]');
    if (total) total.textContent = Number(x.j.total || 0).toLocaleString('pt-BR');
    var concursos = {};
    estado.idx.forEach(function (c) { var k = c.banca + ' · ' + c.concurso + (c.ano ? ' (' + c.ano + ')' : ''); (concursos[k] = concursos[k] || []).push(c); });
    sel('concurso').innerHTML = '<option value="">Escolha a prova</option>' + Object.keys(concursos).map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('');
    sel('concurso').onchange = function () {
      var lista = concursos[this.value] || [];
      sel('cargo').disabled = !lista.length;
      sel('cargo').innerHTML = lista.map(function (c) { return '<option value="' + c.c + '">' + esc(c.cargo) + ' — ' + c.total + ' questões</option>'; }).join('');
      sel('cargo').onchange();
    };
    sel('cargo').onchange = function () {
      var c = estado.idx[Number(this.value)];
      sel('materia').disabled = !c; botao.disabled = !c;
      sel('materia').innerHTML = '<option value="">Todas</option>' + (c ? Object.keys(c.materias || {}).map(function (m) { return '<option value="' + esc(m) + '">' + esc(m) + ' (' + c.materias[m] + ')</option>'; }).join('') : '');
    };
    var pre = raiz.getAttribute('data-bq-concurso');
    if (pre) {
      var alvo = estado.idx.find(function (c) { return c.slug === pre; });
      if (alvo) {
        var k = alvo.banca + ' · ' + alvo.concurso + (alvo.ano ? ' (' + alvo.ano + ')' : '');
        sel('concurso').value = k; sel('concurso').onchange();
      }
    }
    aviso('');
  }).catch(function () { aviso('Falha de conexão ao carregar o banco.', true); });

  botao.onclick = function () {
    estado.c = Number(sel('cargo').value); estado.materia = sel('materia').value; estado.modo = sel('modo').value;
    var n = estado.modo === 'simulado' ? 20 : 10;
    botao.disabled = true; aviso('Separando as questões…');
    api({ kind: 'questoes', op: 'lote', c: estado.c, materia: estado.materia, n: n, sem: estado.vistas }).then(function (x) {
      botao.disabled = false;
      if (!x.ok) { aviso(x.j.error || 'Não foi possível montar o bloco.', true); return; }
      if (!x.j.questoes.length) { aviso('Você já viu todas as questões deste filtro. Escolha outra matéria ou cargo.'); return; }
      estado.lote = x.j.questoes; estado.pos = 0; estado.acertos = 0; estado.respondidas = 0; estado.porMateria = {};
      estado.inicio = Date.now(); aviso(''); metr(estado.modo === 'simulado' ? 'simulado' : 'treino');
      if (estado.timer) clearInterval(estado.timer);
      if (estado.modo === 'simulado') estado.timer = setInterval(relogio, 1000);
      mostra();
    });
  };
  function relogio() {
    var el = area.querySelector('.bq-relogio'); if (!el) return;
    var s = Math.floor((Date.now() - estado.inicio) / 1000);
    el.textContent = '⏱ ' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function mostra() {
    var q = estado.lote[estado.pos];
    if (!q) return fim();
    area.innerHTML =
      '<article class="bq-q">' +
      '<div class="bq-topo"><span>Questão ' + (estado.pos + 1) + ' de ' + estado.lote.length + '</span>' + (estado.modo === 'simulado' ? '<span class="bq-relogio">⏱ 00:00</span>' : '') + '</div>' +
      '<p class="bq-meta">' + esc(q.banca) + ' · ' + esc(q.concurso) + (q.ano ? ' · ' + q.ano : '') + ' · ' + esc(q.cargo) + ' · ' + esc(q.materia) + ' · questão ' + q.num + ' da prova</p>' +
      (q.apoio ? '<details class="bq-apoio" open><summary>Texto de apoio da prova</summary><div>' + br(q.apoio) + '</div></details>' : '') +
      '<div class="bq-enun">' + br(q.enunciado) + '</div>' +
      '<ol class="bq-alts">' + ['A', 'B', 'C', 'D', 'E'].filter(function (l) { return q.alternativas[l]; }).map(function (l) {
        return '<li><button type="button" data-l="' + l + '"><b>' + l + '</b><span>' + esc(q.alternativas[l]) + '</span></button></li>'; }).join('') + '</ol>' +
      '<div class="bq-retorno" role="status"></div>' +
      '<p class="bq-fonte">Fonte: <a href="' + esc(q.fonte.prova) + '" target="_blank" rel="noopener nofollow">caderno de prova oficial (PDF)</a> · <a href="' + esc(q.fonte.pagina) + '" target="_blank" rel="noopener nofollow">página oficial do concurso</a></p>' +
      '</article>';
    relogio();
    area.querySelectorAll('.bq-alts button').forEach(function (b) { b.onclick = function () { responde(q, b.getAttribute('data-l')); }; });
    area.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function responde(q, l) {
    var botoes = area.querySelectorAll('.bq-alts button');
    botoes.forEach(function (b) { b.disabled = true; });
    var ret = area.querySelector('.bq-retorno'); ret.textContent = 'Conferindo no gabarito oficial…';
    api({ kind: 'questoes', op: 'responder', c: estado.c, id: q.id, resposta: l }).then(function (x) {
      if (!x.ok) {
        botoes.forEach(function (b) { b.disabled = false; });
        ret.innerHTML = '<span class="bq-err">' + esc(x.j.error || 'Não foi possível conferir.') + '</span>' + (x.j.plus ? ' <a href="/plus">Conhecer o Trilha Plus →</a>' : '');
        return;
      }
      metr('responder');
      var r = x.j;
      estado.respondidas++; if (r.certa) estado.acertos++;
      var pm = estado.porMateria[q.materia] = estado.porMateria[q.materia] || [0, 0]; pm[1]++; if (r.certa) pm[0]++;
      estado.vistas.push(q.id); try { localStorage.setItem('trilha:banco:vistas', JSON.stringify(estado.vistas.slice(-400))); } catch (e) {}
      botoes.forEach(function (b) { var bl = b.getAttribute('data-l'); if (bl === r.gabarito) b.classList.add('ok'); else if (bl === l) b.classList.add('no'); });
      ret.innerHTML = (r.certa ? '<b class="bq-ok">Certo!</b>' : '<b class="bq-no">Errado.</b> Gabarito oficial: <b>' + r.gabarito + '</b>.') +
        (r.restantes != null ? ' <small>Respostas grátis restantes hoje: ' + r.restantes + '.</small>' : '') +
        '<div class="bq-acoes">' +
        (!r.certa ? '<button type="button" class="tool-button bq-sec" data-acao="ia">Por que errei? Explicar com IA</button>' : '') +
        '<button type="button" class="tool-button" data-acao="prox">' + (estado.pos + 1 < estado.lote.length ? 'Próxima questão →' : 'Ver resultado') + '</button></div><div class="bq-ia"></div>';
      ret.querySelector('[data-acao="prox"]').onclick = function () { estado.pos++; mostra(); };
      var bia = ret.querySelector('[data-acao="ia"]');
      if (bia) bia.onclick = function () { explica(q, l, r.gabarito, bia); };
    }).catch(function () { botoes.forEach(function (b) { b.disabled = false; }); ret.textContent = 'Falha de conexão. Tente de novo.'; });
  }

  function explica(q, marcada, gabarito, bia) {
    var caixa = area.querySelector('.bq-ia'); bia.disabled = true; caixa.textContent = 'A IA está lendo a questão… (até 30 segundos)';
    var texto = (q.apoio ? 'Texto de apoio:\n' + q.apoio + '\n\n' : '') + q.enunciado + '\n' + ['A', 'B', 'C', 'D', 'E'].filter(function (k) { return q.alternativas[k]; }).map(function (k) { return '(' + k + ') ' + q.alternativas[k]; }).join('\n');
    api({ kind: 'ia', questao: texto, marcada: marcada, gabarito: gabarito, materia: q.materia }).then(function (x) {
      if (!x.ok) { bia.disabled = false; caixa.innerHTML = '<span class="bq-err">' + esc(x.j.error || 'Não foi possível explicar agora.') + '</span>' + (x.j.plus ? ' <a href="/plus">Conhecer o Trilha Plus →</a>' : ''); return; }
      var r = x.j.resultado || {};
      caixa.innerHTML = '<div class="ia-saida"><h3>Explicação</h3><p>' + esc(r.explicacao) + '</p>' +
        (r.por_que_errou ? '<h3>Por que a sua alternativa está errada</h3><p>' + esc(r.por_que_errou) + '</p>' : '') +
        '<h3>O que decide a questão</h3><p>' + esc(r.conceito_chave) + '</p>' + (r.pegadinha ? '<h3>A pegadinha</h3><p>' + esc(r.pegadinha) + '</p>' : '') +
        '<p><small>Explicação gerada por IA a partir do gabarito oficial; pode conter imprecisões. Explicações restantes neste mês: ' + x.j.restantes + '.</small></p></div>';
    }).catch(function () { bia.disabled = false; caixa.textContent = 'Falha de conexão.'; });
  }

  function fim() {
    if (estado.timer) { clearInterval(estado.timer); estado.timer = null; }
    var s = Math.floor((Date.now() - estado.inicio) / 1000);
    var pct = estado.respondidas ? Math.round(100 * estado.acertos / estado.respondidas) : 0;
    area.innerHTML = '<article class="bq-q bq-fim"><h3>Resultado: ' + estado.acertos + ' de ' + estado.respondidas + ' (' + pct + '%)</h3>' +
      '<p>Tempo: ' + Math.floor(s / 60) + ' min ' + (s % 60) + ' s.</p><ul>' +
      Object.keys(estado.porMateria).map(function (m) { var v = estado.porMateria[m]; return '<li>' + esc(m) + ': ' + v[0] + ' de ' + v[1] + '</li>'; }).join('') + '</ul>' +
      '<p>Anote os erros no <a href="/ferramentas/caderno-de-erros">caderno de erros</a> para revisar na hora certa.</p>' +
      '<button type="button" class="tool-button" data-acao="denovo">Outro bloco</button></article>';
    area.querySelector('[data-acao="denovo"]').onclick = function () { botao.onclick(); };
  }
})();
