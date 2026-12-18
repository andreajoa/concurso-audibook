'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { orientacoes, indicePublico } = require('../lib/consulta-apostilas.cjs');
const catalog = require('../products/catalog.json');

test('As orientações continuam apontando para os capítulos corretos', () => {
  const assuntos = {
    'portugues-completo-concursos': {1:/interpretação/i,6:/pontuação e concordância/i,7:/regência, crase/i},
    'informatica-para-concursos': {5:/planilhas e apresentações/i},
    'pm-sp-aluno-soldado-2027': {1:/leitura de textos/i,2:/português/i,6:/informática/i,8:/redação da vunesp/i}
  };
  assert.deepEqual(Object.keys(orientacoes).sort(), Object.keys(assuntos).sort());
  for (const [slug, refs] of Object.entries(assuntos)) {
    for (const [n, assunto] of Object.entries(refs)) {
      assert.match(catalog[slug].assets.chapters[n-1].title, assunto);
    }
  }
});

test('Índice usa apenas metadados públicos e amostras disponíveis', () => {
  const p = catalog['informatica-para-concursos'];
  const [row] = indicePublico([p], 'https://example.org', path => path.endsWith('.pdf'));
  assert.equal(row.markdown, 'https://example.org/apostilas/' + p.slug + '.md');
  assert.deepEqual(row.amostras, ['https://example.org/amostras/' + p.slug + '.pdf']);
  assert.equal(row.capitulos.length, p.assets.chapters.length);
  for (const c of row.capitulos) assert.deepEqual(Object.keys(c), ['numero','titulo']);
  assert.deepEqual(Object.keys(row).sort(), ['nome','url','markdown','concurso','edicao','preEdital','banca','publico','formatos','capitulos','amostras','perguntas'].sort());
});
