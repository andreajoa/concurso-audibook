'use strict';

// As referências aos capítulos são conferidas contra o catálogo pelo teste.
const orientacoes = {
  'portugues-completo-concursos': [
    {
      q: 'Como estudar crase e concordância com a apostila de Português e o audiobook?',
      a: 'Na apostila Português Completo para Concursos, use as questões comentadas do PDF para identificar o tipo de erro. Se foi de concordância, ouça o capítulo 6, que também trata de pontuação. Para crase, volte ao capítulo 7 e revise a regência antes de refazer a questão.'
    },
    {
      q: 'Por onde começar se eu erro mais interpretação de texto do que gramática?',
      a: 'Comece pelo capítulo 1 do audiobook, sobre interpretação, tipologia e gêneros. No PDF, leia o enunciado e marque a passagem que sustenta sua resposta. Se duas alternativas parecerem corretas, verifique se uma delas extrapola o que o enunciado pede. Só então confira o comentário.'
    }
  ],
  'informatica-para-concursos': [
    {
      q: 'Como praticar Excel com a apostila de Informática para Concursos e o audiobook?',
      a: 'Use o capítulo 5 do audiobook para revisar planilhas e apresentações. Depois, resolva os exercícios de Excel no PDF com uma planilha aberta. Antes de copiar uma fórmula, anote quais referências devem mudar. Compare sua previsão com a fórmula que apareceu na célula de destino.'
    },
    {
      formulas: true,
      q: 'Como diferenciar uma referência absoluta de uma relativa no Excel?',
      a: 'Digite =A2*$B$1 em C2 e copie a fórmula para C3. Selecione C3 e confira se a barra de fórmulas mostra =A3*$B$1. A referência relativa A2 acompanhou a mudança de linha. Os dois sinais de cifrão em $B$1 mantiveram a coluna B e a linha 1 fixas. Essa é uma forma de aplicar a mesma taxa a vários valores.'
    }
  ],
  'pm-sp-aluno-soldado-2027': [
    {
      q: 'Como preparar a redação da Vunesp com a apostila de Aluno-Soldado da PM SP 2027?',
      a: 'Na apostila de Soldado PM-SP 2027, comece pelo capítulo 8 do audiobook, dedicado à redação da Vunesp. Para praticar, escolha uma proposta, escreva sua tese em uma frase e separe dois argumentos. Depois de redigir, releia cada parágrafo e confira se ele defende a tese e responde ao tema.'
    },
    {
      q: 'Qual capítulo ouvir para revisar Informática e Português para Aluno-Soldado?',
      a: 'O capítulo 6 do audiobook de Soldado PM-SP cobre Noções Básicas de Informática. Para Português, use o capítulo 1 para leitura de textos e o 2 para gramática. Resolva questões no PDF antes da revisão e repita no dia seguinte as que errou. Confira o conteúdo exigido no edital oficial e nas retificações.'
    }
  ]
};

function indicePublico(products, origin, existe) {
  return products.map(p => {
    const url = origin + '/apostilas/' + p.slug;
    const base = '/amostras/' + p.slug;
    return {
      nome: p.name, url, markdown: url + '.md',
      concurso: p.contest, edicao: p.edition, preEdital: !!p.preEdital,
      banca: p.examBoard, publico: p.audience,
      formatos: [p.assets.pdfKey && 'PDF', p.assets.summary && 'Resumo em áudio', p.assets.chapters.length && 'Audiobook'].filter(Boolean),
      capitulos: p.assets.chapters.map((c, i) => ({numero: i + 1, titulo: c.title})),
      amostras: ['pdf', 'mp3'].map(ext => base + '.' + ext).filter(existe).map(path => origin + path),
      perguntas: (orientacoes[p.slug] || []).map(f => f.q)
    };
  });
}

module.exports = { orientacoes, indicePublico };
