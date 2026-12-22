/* Lista nacional: esconde o que venceu e abre a lista completa em janela na home. */
(() => {
  const d = new Date(), z = n => String(n).padStart(2, '0');
  const hoje = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  document.querySelectorAll('[data-radar] tr[data-fim]').forEach(tr => { if (tr.dataset.fim < hoje) tr.hidden = true; });
  const abrir = document.querySelector('[data-radar-open]');
  if (!abrir || typeof HTMLDialogElement === 'undefined') return;
  const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const limpo = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const br = s => s.split('-').reverse().join('/');
  let dlg, dados;
  const pinta = () => {
    const q = limpo(dlg.querySelector('[name=q]').value), uf = dlg.querySelector('[name=uf]').value, nv = dlg.querySelector('[name=nv]').value;
    const r = dados.filter(i => (!q || limpo(i.orgao + ' ' + i.cargos).includes(q)) && (!uf || i.uf === uf) && (!nv || i.nivel.includes(nv)));
    dlg.querySelector('.radar-n').textContent = r.length + (r.length === 1 ? ' concurso' : ' concursos');
    dlg.querySelector('tbody').innerHTML = r.map(i => `<tr><td data-l="UF">${i.uf === 'BR' ? 'Nacional' : `<a href="/concursos/${e(i.uf.toLowerCase())}">${e(i.uf)}</a>`}</td><td data-l="Concurso"><strong>${e(i.orgao)}</strong>${i.cargos ? `<small>${e(i.cargos)}</small>` : ''}${i.apostila ? `<a class="radar-mat" href="/apostilas/${e(i.apostila)}">Ver apostila</a>` : ''}</td><td data-l="Nível">${e(i.nivel.join(', '))}</td><td data-l="Vagas">${i.vagas ? i.vagas.toLocaleString('pt-BR') : 'ver edital'}</td><td data-l="Salário">${e(i.salario || 'ver edital')}</td><td data-l="Taxa">${e(i.taxa || 'ver edital')}</td><td data-l="Inscrição">${i.inicio ? 'de ' + br(i.inicio) + ' a ' : 'até '}${br(i.fim)}</td><td data-l="Prova">${i.prova ? br(i.prova) : 'ver edital'}</td></tr>`).join('');
  };
  abrir.addEventListener('click', async ev => {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    ev.preventDefault();
    try {
      if (!dados) {
        const r = await fetch('/radar-concursos.json');
        if (!r.ok) throw new Error(r.status);
        dados = (await r.json()).itens.filter(i => i.fim >= hoje);
        dlg = document.createElement('dialog');
        dlg.className = 'radar-dlg';
        dlg.setAttribute('aria-labelledby', 'radar-dt');
        dlg.innerHTML = '<div class="radar-in"><div class="radar-top"><h2 id="radar-dt">Concursos com inscrição em janeiro e fevereiro de 2027</h2><button type="button" class="radar-x" aria-label="Fechar">×</button><div class="radar-f"><label>Cidade, órgão ou cargo<input name="q" type="search"></label><label>Estado<select name="uf"><option value="">Todos</option>' + [...new Set(dados.map(i => i.uf))].sort().map(u => `<option value="${e(u)}">${u === 'BR' ? 'Nacional' : e(u)}</option>`).join('') + '</select></label><label>Nível<select name="nv"><option value="">Todos</option><option>Fundamental</option><option>Médio</option><option>Técnico</option><option>Superior</option></select></label></div><p class="radar-n" role="status"></p></div><div class="radar-res"><table class="radar-tab"><thead><tr><th>UF</th><th>Concurso</th><th>Nível</th><th>Vagas</th><th>Salário</th><th>Taxa</th><th>Inscrição</th><th>Prova</th></tr></thead><tbody></tbody></table><p class="radar-nota">Confirme datas, taxas e salários no edital antes de pagar a inscrição.</p></div></div>';
        document.body.append(dlg);
        dlg.addEventListener('input', pinta);
        dlg.addEventListener('click', x => { if (x.target === dlg || x.target.closest('.radar-x')) dlg.close(); });
        pinta();
      }
      dlg.showModal();
    } catch { location.href = abrir.href; }
  });
})();
