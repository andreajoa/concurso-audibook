/**
 * Gera as páginas públicas, os metadados, o grafo de dados estruturados,
 * o sitemap, o robots.txt, o feed RSS e os arquivos llms.txt (GEO).
 *
 * Tudo é derivado de products/catalog.json, content/search-guides.json e
 * content/local-seo.json. Nada aqui inventa vagas, datas, notas ou avaliações.
 */
const fs = require('node:fs');

const catalog = require('../products/catalog.json');
const guides = require('../content/search-guides.json');
const cities = require('../content/local-seo.json');
// Matérias escritas pelo cron editorial. O arquivo é atualizado por commit do
// worker (lib/editorial-cron-handler.js), e é este build que as transforma em página.
const articles = require('../content/articles.json');
// Ferramentas gratuitas: a página é estática e indexável, o cálculo roda no
// navegador (public/ferramentas.js). Nenhuma delas depende de backend.
const tools = require('../content/ferramentas.json');
// Portal de concursos: esta parte do site não vende nada. Ela responde "o que
// está aberto perto de mim e até quando dá para se inscrever". As regras e a
// trava de fonte oficial vivem em lib/concursos.js.
const concursosRaw = require('../content/concursos.json');
const cn = require('../lib/concursos.js');
const { classifyProduct, productH1, buildTaxonomyHubs } = require('../lib/taxonomy.js');

const ORIGIN = 'https://www.concursotrilhaaprova.online';
const SUPPORT_EMAIL = 'suporte@concursotrilhaaprova.online';
const AUTHOR_NAME = 'Trilha Aprova';
// Perfil oficial. Entra no rodapé e no sameAs para que Google e IAs liguem
// a marca ao mesmo dono em vez de tratarem site e Instagram como duas coisas.
const INSTAGRAM_URL = 'https://www.instagram.com/trilhaaprova.concursos/';
const BUILD_DATE = process.env.SITE_UPDATED || new Date().toISOString().slice(0, 10);

// Datas (18/11/2026): produto cuja prova já passou sai da vitrine na próxima geração (o deploy roda todo dia);
// a entrega a quem comprou continua pelo catálogo completo. Inscrições com data final vencida viram "encerradas".
const { sellable, inscricoesTexto } = require('../lib/exam-watch');
const BUILD_NOW = process.env.SITE_UPDATED ? new Date(BUILD_DATE + 'T12:00:00Z') : new Date();
const vendavel = p => !!p && p.active === true && sellable(p, BUILD_NOW);
for (const p of Object.values(catalog)) {
  const k = p && p.storefront && p.storefront.concurso;
  if (k && k.inscricoes) k.inscricoes = inscricoesTexto(k.inscricoes, BUILD_DATE);
}
const products = Object.values(catalog).filter(p => vendavel(p) && p.kind !== 'simulados');
const encerrados = Object.values(catalog).filter(p => p && p.kind !== 'simulados' && !vendavel(p) &&
  p.storefront && p.storefront.cover3d && p.assets && Array.isArray(p.assets.chapters));
const jaPublicada = path => fs.existsSync('public' + path + '.html');
const taxonomy = buildTaxonomyHubs(products, encerrados, jaPublicada);
// Cadernos de simulados avulsos (13/11/2026): produto só em PDF, com página própria em /simulados/<slug>.
const simulados = Object.values(catalog).filter(p => vendavel(p) && p.kind === 'simulados');
const simuladosEncerrados = Object.values(catalog).filter(p => p && !vendavel(p) && p.kind === 'simulados' && p.storefront && p.storefront.cover3d);
const MIN_PRICE = Math.min(...products.map(p => p.priceCents));
// Apostila em evidência na home (catálogo: storefront.destaque). Pedido do André em 26/11/2026: a PC-PE entra no lugar de Matão.
const destaque = products.find(p => p.storefront && p.storefront.destaque) || null;

// Páginas geradas de produtos fora de venda não podem continuar publicadas
// apenas porque seus HTMLs antigos permanecem versionados no repositório.
// A entrega paga usa o catálogo completo e permanece preservada.
for (const product of Object.values(catalog).filter(p => !vendavel(p))) {
  const base = 'public/' + (product.kind === 'simulados' ? 'simulados/' : 'apostilas/') + product.slug;
  for (const ext of ['.html', '.md']) {
    if (fs.existsSync(base + ext)) fs.unlinkSync(base + ext);
  }
}
const footer = fs.readFileSync('lib/site-footer.html', 'utf8');
const praticaPorProduto = new Map([
  ['portugues-completo-concursos', fs.readFileSync('lib/pratica/portugues.html', 'utf8')],
  ['informatica-para-concursos', fs.readFileSync('lib/pratica/informatica.html', 'utf8')]
]);
const COVER = products[0].storefront.cover3d;
const socialImageFor = product => ORIGIN + '/assets/social/' + product.slug + '.jpg';
const absoluteImageUrl = image => new URL(String(image), ORIGIN + '/').href;

// Merchant Center / Search Console (19/11/2026): produto 100% digital, liberado na hora,
// sem frete. O Google pede shippingDetails e política de devolução coerentes com o
// feed (public/merchant-feed.xml) e com as páginas /entrega-e-acesso e /cancelamentos.
const DIGITAL_SHIPPING = {
  '@type': 'OfferShippingDetails',
  shippingRate: { '@type': 'MonetaryAmount', value: '0.00', currency: 'BRL' },
  shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'BR' },
  deliveryTime: {
    '@type': 'ShippingDeliveryTime',
    handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 0, unitCode: 'DAY' },
    transitTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 0, unitCode: 'DAY' }
  }
};
const RETURN_POLICY = {
  '@type': 'MerchantReturnPolicy',
  applicableCountry: 'BR',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
  merchantReturnDays: 7,
  returnFees: 'https://schema.org/FreeReturn',
  refundType: 'https://schema.org/FullRefund',
  merchantReturnLink: ORIGIN + '/cancelamentos'
};

const verification = process.env.GOOGLE_SITE_VERIFICATION || 'WBWn3z5Lp6fkNKGivLwE5zUfi6LWK94BWs6NcQl2puY';
if (!/^[A-Za-z0-9_-]{10,200}$/.test(verification)) throw new Error('Invalid Search Console verification token');

// O público entra no meio da frase: inicial minúscula, preservando siglas (02/01/2027).
const noMeio = (s) => String(s || '').replace(/^[A-ZÀ-Ý][a-zà-ÿ]+(?:-[A-ZÀ-Ý][a-zà-ÿ]+)*/, (c) => c.toLowerCase());
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = v => JSON.stringify(v).replace(/</g, '\\u003c');
const plain = html => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
/* A Cloudflare troca e-mails do HTML por links /cdn-cgi/l/email-protection, que o Googlebot segue e recebe 404.
   Só o e-mail público de suporte fica entre <!--email_off--> e <!--/email_off-->; qualquer outro endereço continua protegido.
   Só o <body> é tratado; <script> (JSON-LD) e <style> ficam intactos. */
const SUPORTE_RE = new RegExp(SUPPORT_EMAIL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
function semOfuscarEmail(html) {
  const i = html.indexOf('<body');
  if (i < 0) return html;
  const partes = html.slice(i).split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--email_off-->[\s\S]*?<!--\/email_off-->)/i);
  return html.slice(0, i) + partes.map((p, k) => k % 2 ? p : p
    .replace(/<a\b[^>]*href="mailto:([^"?]*)[^"]*"[^>]*>[\s\S]*?<\/a>/gi, (m, para) => para === SUPPORT_EMAIL ? '<!--email_off-->' + m + '<!--/email_off-->' : m)
    .replace(/(<!--email_off-->[\s\S]*?<!--\/email_off-->)|(<[^>]*>)|([^<]+)/g, (m, off, tag, text) => off || tag || text.replace(SUPORTE_RE, e => '<!--email_off-->' + e + '<!--/email_off-->'))
  ).join('');
}
const money = cents => (cents / 100).toFixed(2);
const brl = cents => 'R$ ' + money(cents).replace('.', ',');

/* ------------------------------------------------------------------ *
 * Nós reutilizáveis do grafo schema.org
 * ------------------------------------------------------------------ */

const areaServed = [
  { '@type': 'Country', name: 'Brasil' },
  ...taxonomy.stateHubs
    .filter(s => s.slug !== 'nacional')
    .map(s => ({ '@type': 'State', name: s.fullName.replace(/\s*\([A-Z]{2}\)$/, ''), addressCountry: 'BR' }))
];

const organization = {
  '@type': ['Organization', 'EducationalOrganization'],
  '@id': ORIGIN + '/#organization',
  name: 'Trilha Aprova',
  alternateName: 'Trilha Aprova — Apostilas para Concursos Públicos',
  url: ORIGIN + '/',
  email: SUPPORT_EMAIL,
  description: 'A Trilha Aprova publica apostilas para concursos por cargo e banca, com teoria em PDF, questões comentadas e revisão em audiobook.',
  logo: { '@type': 'ImageObject', '@id': ORIGIN + '/#logo', url: ORIGIN + '/assets/trilha-aprova-logo.webp', width: 180, height: 84, caption: 'Trilha Aprova' },
  image: { '@id': ORIGIN + '/#logo' },
  sameAs: [INSTAGRAM_URL],
  knowsLanguage: 'pt-BR',
  knowsAbout: [
    'Concursos públicos no Brasil',
    'Apostilas para concursos públicos em PDF',
    'Audiobooks de estudo para concursos',
    'Questões comentadas e simulados para concursos',
    'Bancas FGV, VUNESP, Cebraspe, FCC, Cesgranrio, IBAM, Verbena/UFG, ITAME, Quadrix e AOCP',
    'Concursos de Educação, Área Administrativa, Policial, Tribunais, Bancária e Fiscal'
  ],
  areaServed,
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    email: SUPPORT_EMAIL,
    areaServed: 'BR',
    availableLanguage: ['Portuguese', 'pt-BR']
  }
};

const website = {
  '@type': 'WebSite',
  '@id': ORIGIN + '/#website',
  name: 'Trilha Aprova',
  url: ORIGIN + '/',
  inLanguage: 'pt-BR',
  publisher: { '@id': ORIGIN + '/#organization' },
  copyrightHolder: { '@id': ORIGIN + '/#organization' },
  potentialAction: {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: ORIGIN + '/concursos?q={search_term_string}'
    },
    'query-input': 'required name=search_term_string'
  }
};

const BASE_NODES = [organization, website];

const faqNode = (url, faq) => ({
  '@type': 'FAQPage',
  '@id': url + '#faq',
  mainEntity: faq.map(f => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: { '@type': 'Answer', text: f.a }
  }))
});

/* FAQ chega como {q, a} ou como par [pergunta, resposta] (banco de questões). O HTML visível, o JSON-LD
   e a busca interna leem {q, a}; pergunta ou resposta em branco derruba o build em vez de publicar FAQ vazio. */
const normalizaFaq = (lista, onde) => (lista || []).map(f => Array.isArray(f) ? { q: f[0], a: f[1] } : f).map(f => {
  const q = String((f && f.q) || '').trim();
  const a = String((f && f.a) || '').trim();
  if (!q || !a) throw new Error(`FAQ com pergunta ou resposta em branco em ${onde}`);
  return { ...f, q, a };
});

const breadcrumbNode = (url, trail) => ({
  '@type': 'BreadcrumbList',
  '@id': url + '#breadcrumb',
  itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t[0], item: ORIGIN + t[1] }))
});

const webPageNode = (url, { title, description, image, updated, published, hasFaq, hasBreadcrumb, speakableSelectors = ['h1', '.answer', '.key-facts'] }) => {
  const node = {
    '@type': 'WebPage',
    '@id': url + '#webpage',
    url,
    name: title,
    description,
    inLanguage: 'pt-BR',
    isPartOf: { '@id': ORIGIN + '/#website' },
    about: { '@id': ORIGIN + '/#organization' },
    datePublished: published || updated,
    dateModified: updated,
    primaryImageOfPage: { '@type': 'ImageObject', url: absoluteImageUrl(image) },
    speakable: { '@type': 'SpeakableSpecification', cssSelector: speakableSelectors }
  };
  if (hasBreadcrumb) node.breadcrumb = { '@id': url + '#breadcrumb' };
  if (hasFaq) node.mainEntity = { '@id': url + '#faq' };
  return node;
};

/* ------------------------------------------------------------------ *
 * Registro de URLs para sitemap / llms.txt / feed
 * ------------------------------------------------------------------ */

const urls = [];
const addUrl = (loc, opts = {}) => urls.push({ loc, lastmod: BUILD_DATE, priority: '0.6', images: [], ...opts });
const corpus = [];

/* ------------------------------------------------------------------ *
 * Blocos visuais compartilhados
 * ------------------------------------------------------------------ */

/* A base de concursos é resolvida aqui, antes do menu, porque o menu mostra as
   cidades. Se alguma entrada não tiver fonte oficial ou tiver data inválida, o
   build para: é melhor não publicar do que publicar prazo errado. */
const concursoProblems = concursosRaw.flatMap(cn.problems);
if (concursoProblems.length) {
  throw new Error('content/concursos.json tem entrada sem fonte ou com dado inválido:\n  ' + concursoProblems.join('\n  '));
}

const concursos = concursosRaw.map(c => cn.normalize(c, BUILD_DATE));
const estados = cn.groupByUf(concursos);
const estadoPorUf = new Map(estados.map(e => [e.uf, e]));
const concursosAbertos = concursos.filter(c => c.status === 'inscricoes_abertas');
/* Radar nacional (22/12/2026): lista resumida do país inteiro, com página por estado. */
const rd = require('../lib/radar');
const radar = JSON.parse(fs.readFileSync('content/radar-concursos.json', 'utf8'));
const radarAtivos = rd.ativos(radar, BUILD_DATE);
const radarPorUf = uf => radarAtivos.filter(i => i.uf === uf);
const radarUfs = Object.keys(cn.UF_NOMES).filter(uf => radarPorUf(uf).length);
// Página de estado já publicada continua no ar e no sitemap quando os prazos da lista vencem.
const ufsMantidas = Object.keys(cn.UF_NOMES).filter(uf => !estadoPorUf.has(uf) && !radarUfs.includes(uf) &&
  jaPublicada('/concursos/' + uf.toLowerCase()));

/* Os destinos do menu principal. A lista é curta de propósito: cada item aqui é
   uma seção inteira do site, não uma página solta. O que ficou de fora
   (glossário, guia de escolha de apostila, Baixada Santista) continua a um
   clique pelo rodapé, que também vai em todas as páginas. */
const NAV = [
  ['/apostilas-para-concurso', 'Apostilas'],
  ['/ferramentas', 'Ferramentas grátis'],
  ['/materias', 'Matérias'],
  ['/como-estudar-para-concurso-do-zero', 'Como estudar'],
  ['/perguntas-frequentes', 'Dúvidas'],
  ['/contato', 'Atendimento']
];

/**
 * Menu de concursos: estado -> cidade.
 *
 * Abre no hover e também no foco do teclado, sem JavaScript. Um painel que
 * depende de script não abre enquanto a página ainda carrega, e quem chega
 * aqui está procurando a cidade dele agora. No celular o painel não aparece e
 * o rótulo funciona como link direto para /concursos, porque passar o mouse
 * não existe em tela de toque.
 */
const megaHtml = (() => {
  if (!estados.length) return '<a href="/concursos">Concursos abertos</a>';

  const colunas = estados.map(e => {
    const cidades = e.municipios.map(m => {
      const abertos = m.concursos.filter(c => c.status === 'inscricoes_abertas').length;
      const nota = abertos
        ? abertos + (abertos === 1 ? ' inscrição aberta' : ' inscrições abertas')
        : m.concursos[0].statusLabel;
      return `<li><a href="${m.path}">${esc(m.municipio)}<span>${esc(nota)}</span></a></li>`;
    }).join('');
    return `<div class="mega-col"><a class="mega-uf" href="/concursos/${e.ufSlug}">${esc(e.ufNome)}</a><ul>${cidades}</ul></div>`;
  }).join('');

  const abertos = concursosAbertos.length;
  return '<div class="mega">' +
    '<a class="mega-trigger" href="/concursos">Concursos abertos</a>' +
    `<div class="mega-panel"><div class="mega-cols">${colunas}</div>` +
    `<p class="mega-foot"><a href="/concursos">Ver todos os estados</a> · ${concursos.length} certames conferidos na página oficial do órgão, ${abertos} com inscrição aberta</p>` +
    '</div></div>';
})();

const navHtml = megaHtml +
  NAV.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('') +
  '<a class="nav-access" href="/recuperar">Já comprei</a>';

/* A tarja de plantão do alto do portal.
 *
 * As três frases saem da base de concursos, não de texto escrito à mão. É a
 * diferença entre uma manchete e um cartaz: quando um edital entra, um prazo
 * vence ou uma prova é marcada, a tarja muda sozinha na build seguinte. A
 * versão que rodava no navegador trazia estas mesmas frases congeladas em
 * 14/09/2026 — "724 vagas", "5 concursos em Guarulhos" — e elas continuariam
 * ali em dezembro, dizendo de um mundo que já tinha mudado. */
const plantaoItens = (() => {
  const itens = [];
  const vagas = concursosAbertos.reduce((s, c) => s + (c.vagas || 0), 0);
  if (vagas) itens.push(`${vagas.toLocaleString('pt-BR')} vagas somadas nos certames com inscrição aberta`);

  const porCidade = {};
  for (const c of concursosAbertos) porCidade[c.municipio] = (porCidade[c.municipio] || 0) + 1;
  const lider = Object.entries(porCidade).sort((a, b) => b[1] - a[1])[0];
  if (lider && lider[1] > 1) itens.push(`${lider[0]} reúne ${lider[1]} concursos acompanhados pelo portal`);

  const comData = concursosAbertos.filter(c => c.inscricaoFim).sort((a, b) => a.inscricaoFim.localeCompare(b.inscricaoFim))[0];
  if (comData) itens.push(`${comData.municipio}: inscrições até ${cn.brDate(comData.inscricaoFim)}`);

  const prova = concursos.filter(c => c.dataProva && c.dataProva >= BUILD_DATE)
    .sort((a, b) => a.dataProva.localeCompare(b.dataProva))[0];
  if (prova && !destaque) itens.push(`${prova.municipio} tem prova prevista para ${cn.brDate(prova.dataProva)}`);
  if (destaque) {
    const k = destaque.storefront.concurso || {};
    itens.unshift(`${destaque.storefront.shortTag}: ${k.vagas ? k.vagas + ' vagas, ' : ''}apostila completa com audiobook já disponível`);
  }

  return itens.length ? itens : [`${concursos.length} certames conferidos nas páginas oficiais dos órgãos`];
})();

/* Um cabeçalho só, para o site inteiro.
   Quem cai em /termos por um link do Google não pode ficar preso ali com uma
   logo apontando para a home como única saída. Este bloco é gerado uma vez e
   depois carimbado em toda página estática — inclusive nas que não passam pelo
   renderPage, como a home, o obrigado e as páginas legais. */
/* O cabeçalho é escrito aqui, no build, e não montado no navegador.
 *
 * Existia uma versão deste mesmo desenho que rodava como script: a página
 * carregava com o cabeçalho antigo e um `replaceWith` trocava tudo depois.
 * Três coisas quebravam nesse caminho, e todas custam caro num site que vive de
 * busca: o Google indexa o HTML que chega, ou seja, o layout antigo; o leitor
 * via a página pular de uma cara para outra; e quem estivesse sem JavaScript
 * ficava com o site de antes. Escrito no build, o que o robô lê, o que o
 * visitante vê e o que fica no cache são a mesma coisa. */
const PORTAL_NAV = [
  ['/concursos', 'Concursos Abertos'],
  ['/materias', 'Notícias'],
  ['/materias/como-ler-um-edital-de-concurso-sem-perder-nada-importante', 'Editais'],
  ['/concursos', 'Salários'],
  ['/ferramentas', 'Ferramentas'],
  ['/apostilas-para-concurso', 'Apostilas'],
  ['/como-estudar-para-concurso-do-zero', 'Guias de Estudo'],
  ['/perguntas-frequentes', 'Dúvidas'],
  ['/contato', 'Atendimento']
];

const siteHeader = '<header class="portal-site-header">' +
  /* Faixa de serviço. A data é carimbada na build e corrigida para hoje pelo
     site-header.js: um portal de notícias que mostra a data de anteontem parece
     abandonado, e entre duas publicações a data do build envelhece. O valor
     escrito aqui é o que o robô lê, e é verdadeiro no momento em que foi
     gerado — o script só o mantém em dia para quem está olhando. */
  '<div class="portal-utility"><div class="portal-wide">' +
  `<span data-data-de-hoje>${esc(new Date(BUILD_DATE + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }).replace(/^./, m => m.toUpperCase()))}</span>` +
  '<span class="portal-utility-motto">Seu guia diário para conquistar a aprovação</span>' +
  '<nav aria-label="Links institucionais"><a href="/sobre">Sobre</a><a href="/contato">Contato</a>' +
  '<a href="https://www.instagram.com/trilhaaprova.concursos/" target="_blank" rel="noopener">Instagram</a></nav>' +
  '</div></div>' +

  '<div class="portal-masthead"><div class="portal-wide portal-masthead-grid">' +
  '<a class="portal-brand" href="/" aria-label="Trilha Aprova — início">' +
  '<img src="/assets/trilha-aprova-logo.webp?v=20260914" alt="Trilha Aprova" width="218" height="96"></a>' +
  /* A busca é um formulário de verdade, com method GET para /concursos: sem
     JavaScript ela ainda leva a algum lugar útil em vez de não fazer nada. */
  '<form class="portal-search" role="search" action="/concursos" method="get" aria-label="Buscar no portal">' +
  '<input type="search" name="q" placeholder="Busque por concurso, órgão, cargo ou assunto..." aria-label="Buscar no portal">' +
  '<button type="submit" aria-label="Buscar">⌕</button></form>' +
  '<a class="portal-login" href="/recuperar"><span aria-hidden="true">◉</span><strong>Entrar</strong><small>Minha conta</small></a>' +
  '<a class="portal-approve" href="/apostilas-para-concurso">Quero ser aprovado <span>→</span></a>' +
  '</div></div>' +

  '<nav class="portal-primary" aria-label="Navegação principal">' +
  '<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="menu-do-site">' +
  '<span class="nav-toggle-riscos" aria-hidden="true"><i></i><i></i><i></i></span>' +
  '<span class="nav-toggle-texto">Menu</span></button>' +
  '<div class="portal-wide" id="menu-do-site">' +
  '<a class="portal-home-link" href="/" aria-label="Início">⌂</a>' +
  PORTAL_NAV.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('') +
  '</div></nav>' +

  '<div class="portal-breaking"><div class="portal-wide">' +
  '<strong>⚡ &nbsp;ÚLTIMAS NOTÍCIAS</strong>' +
  `<div class="portal-breaking-track">${plantaoItens.map(t => `<span>${esc(t)}</span>`).join('<i>•</i>')}</div>` +
  '<a href="/concursos">Ver todas →</a>' +
  '</div></div>' +
  '<script src="/site-header.js" defer></script>' +
  '</header>';

/* O estilo do cabeçalho mora num arquivo próprio porque as páginas escritas à
   mão (termos, obrigado, recuperar) não carregam seo.css. Sem esta folha o menu
   aparece, mas como uma pilha de links sem forma. */
/* Duas folhas, e nesta ordem. A portal-news.css desenha o portal inteiro —
   cabeçalho, home e faixa das páginas internas. A site-header.css vem depois
   porque é onde mora a gaveta de menu do celular, que precisa vencer as regras
   de navegação da primeira. */
const HEADER_CSS_TAG = '<link rel="stylesheet" href="/portal-news.css"><link rel="stylesheet" href="/site-header.css">';

/* Sem um ícone declarado o navegador procura /favicon.ico sozinho, não acha, e a
   aba fica com a folha em branco — o mesmo desenho que o Chrome dá para uma
   página que ninguém cuida. Num site que cobra pelo material isso custa
   confiança. O SVG serve qualquer tamanho e dispensa a coleção de PNGs. */
const FAVICON_TAGS =
  '<link rel="icon" href="/favicon.svg" type="image/svg+xml">' +
  '<link rel="apple-touch-icon" href="/favicon.svg">';

const productLinks = products
  .map(p => `<li><a href="/apostilas/${p.slug}">${esc(p.shortName)}</a> — PDF, resumo em áudio e ${p.assets.chapters.length} capítulos. ${esc(p.audience)}.</li>`)
  .join('');

/* Cartão de apostila padrão (13/11/2026): capa clicável, local, cargo, salário, vagas, páginas, questões,
   destaques do combo, preço direto e botões Espiar (amostra em pop-up) e Comprar. */
// Versão no endereço (?v=hash do conteúdo): o CDN guarda CSS/JS por horas; sem isso a mudança demora a aparecer.
const assetVer = href => { try { const f = 'public' + href.split('?')[0]; return href.split('?')[0] + '?v=' + require('crypto').createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 10); } catch { return href; } };
const fmtInt = n => Number(n).toLocaleString('pt-BR');
const apostilaCard = (p, opts = {}) => {
  const k = (p.storefront && p.storefront.concurso) || {};
  const page = `/apostilas/${p.slug}`;
  const sample = fs.existsSync(`public/amostras/${p.slug}.pdf`) ? `/amostras/${p.slug}.pdf` : '';
  const tile = (icon, val, lab, cls = '') => `<div class="ac-tile${cls}"><strong><span aria-hidden="true">${icon}</span> ${esc(val)}</strong><small>${esc(lab)}</small></div>`;
  return `<article class="ac-card">` +
    `<a class="ac-cover" href="${page}" aria-label="Ver a apostila ${esc(p.shortName)}"><img src="${esc(p.storefront.cover3d)}" alt="Capa da apostila ${esc(p.shortName)}" width="240" height="300" loading="${opts.eager ? 'eager' : 'lazy'}" decoding="async"></a>` +
    '<div class="ac-body">' +
    `<span class="ac-local">${esc(k.local || p.category || '')}</span>` +
    `<h3><a href="${page}">${esc(k.cargo || p.shortName)}</a></h3>` +
    (k.salario || k.vagas ? `<div class="ac-row">${k.salario ? tile('💰', k.salario, 'salário', ' ac-money') : ''}${k.vagas ? tile('👥', k.vagas, 'vagas') : ''}</div>` : '') +
    '<p class="ac-divider"><span>📘 Apostila</span></p>' +
    `<div class="ac-row">${tile('📄', fmtInt(k.paginas || 0), 'páginas')}${tile('❓', fmtInt(k.questoes || 0), 'questões')}</div>` +
    `<div class="ac-buy"><ul><li>${p.kind === 'curso' ? 'Curso + correção de redação' : '3 cadernos em 1 PDF'}</li><li>+ Audiobook incluso</li><li>Acesso imediato</li></ul><span class="ac-price">${brl(p.priceCents)}</span></div>` +
    '<div class="ac-actions">' +
    (sample ? `<button type="button" class="ac-espiar" data-espiar="${sample}" data-titulo="${esc(p.shortName)}">👁 Espiar</button>` : `<a class="ac-espiar" href="${page}">👁 Espiar</a>`) +
    `<a class="ac-comprar" href="/comprar?produto=${p.slug}">⚡ Comprar</a></div>` +
    '</div></article>';
};

const cityLinks = cities
  .map(c => `<li><a href="/${c.slug}">Concursos públicos em ${esc(c.city)}</a></li>`)
  .join('');

const keyFactsHtml = facts => !facts || !facts.length ? '' :
  `<dl class="key-facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;

const formatFormula = (text, wrap) => text.replace(/=[A-Z]+[0-9]+\*\$[A-Z]+\$[0-9]+|\$[A-Z]+\$[0-9]+/g, wrap);
const faqHtml = faq => !faq || !faq.length ? '' :
  `<section class="faq-block"><h2>Perguntas frequentes</h2>${faq.map((f, i) => `<details class="faq-item"${f.id ? ` id="${esc(f.id)}"` : ""}${i === 0 || f.id ? ' open' : ''}><summary><h3>${esc(f.q)}</h3></summary><p>${f.formulas ? formatFormula(esc(f.a), value => '<code>' + value + '</code>') : esc(f.a)}</p></details>`).join('')}</section>`;

const crumbsHtml = trail => `<nav class="crumbs" aria-label="Trilha de navegação">${
  trail.map((t, i) => i === trail.length - 1
    ? `<span aria-current="page">${esc(t[0])}</span>`
    : `<a href="${t[1]}">${esc(t[0])}</a><span class="crumb-sep" aria-hidden="true">›</span>`).join('')
}</nav>`;

const disclaimer = '<p class="page-note">Material independente de estudo, sem vínculo com órgãos públicos ou bancas organizadoras. Vagas, datas e inscrições citadas vêm da página oficial de cada órgão, com a data da conferência, e não há garantia de aprovação. Confirme sempre as informações no edital oficial.</p>';

/* ------------------------------------------------------------------ *
 * Faixa de abertura do portal
 * ------------------------------------------------------------------ */

/* As cidades do litoral abrem com a foto da orla; as demais, com a praça. Não é
   decoração: ilustrar São Vicente com uma praça de interior, ou Catanduva com
   uma praia, é dizer ao leitor que a página não foi feita para a cidade dele. */
const CIDADES_DO_LITORAL = new Set([
  'santos', 'guaruja', 'sao-vicente', 'praia-grande', 'cubatao', 'bertioga', 'itanhaem', 'peruibe', 'mongagua'
]);

/* Caminho -> fotografia. A ordem importa: a primeira regra que casar vence, e as
   regras específicas vêm antes das genéricas. O fim da lista é o fundo do funil:
   qualquer página que ninguém tenha previsto ainda abre como parte do portal, em
   vez de abrir sem faixa nenhuma. */
function heroSlot(path) {
  const exatos = {
    '/concursos': 'concursos',
    '/concursos/sp': 'concursos-sp',
    '/concursos-baixada-santista': 'baixada',
    '/apostilas-para-concurso': 'apostilas',
    '/apostila-para-concurso-como-escolher': 'apostila-detalhe',
    '/como-estudar-com-apostila-e-audiobook': 'apostilas',
    '/como-estudar-para-concurso-do-zero': 'comecar',
    '/glossario-concursos-publicos': 'edital',
    '/ferramentas': 'ferramentas',
    '/ferramentas/edital-verticalizado': 'edital',
    '/ferramentas/calculadora-de-acertos': 'calculadora',
    '/ferramentas/cronograma-de-estudos': 'cronograma',
    '/ferramentas/trilha-do-dia': 'cronograma',
    '/ferramentas/caderno-de-erros': 'caderno',
    '/materias': 'materias',
    '/sobre': 'marca',
    '/contato': 'atendimento',
    '/perguntas-frequentes': 'atendimento'
  };
  if (exatos[path]) return exatos[path];

  const cidade = path.match(/^\/concursos\/sp\/([a-z0-9-]+)$/);
  if (cidade) {
    if (cidade[1] === 'sao-paulo') return 'concursos-sp';
    return CIDADES_DO_LITORAL.has(cidade[1]) ? 'cidade-litoral' : 'cidade-interior';
  }
  const seoLocal = path.match(/^\/concursos-publicos-([a-z0-9-]+)$/);
  if (seoLocal) return CIDADES_DO_LITORAL.has(seoLocal[1]) ? 'cidade-litoral' : 'cidade-interior';

  if (path === '/apostilas-por-banca' || /^\/apostilas\/(banca|area|estado|nivel)\//.test(path)) return 'apostilas';
  if (path.startsWith('/apostilas/')) return 'apostila-detalhe';
  if (path.startsWith('/materias/')) return 'artigo';
  if (path.startsWith('/ferramentas/')) return 'ferramentas';
  if (path.startsWith('/concursos/')) return 'concursos';
  return 'marca';
}

/* Três recortes, não um redimensionado pelo navegador. A faixa larga do desktop
   vira uma tira sem assunto num telefone em pé, então o celular recebe um
   enquadramento mais alto, feito à parte pelo scripts/build-images.py.

   O alt é vazio de propósito: a fotografia ilustra, quem informa é o <h1> que
   vem logo abaixo. Um alt descritivo faria o leitor de tela anunciar o assunto
   da página duas vezes seguidas. */
function heroArt(slot) {
  const src = n => `/assets/portal/hero-${slot}-${n}.webp?v=${ASSET_VERSION}`;
  return '<picture class="portal-hero-art">' +
    `<source media="(max-width:640px)" srcset="${src('mob')}" width="720" height="560">` +
    `<source media="(max-width:1024px)" srcset="${src('tab')}" width="1000" height="520">` +
    `<img src="${src('desk')}" alt="" width="1440" height="540" fetchpriority="high" decoding="async">` +
    '</picture>';
}

/* Falhar aqui é barato; descobrir em produção que metade das páginas abriu com
   um retângulo azul vazio, não. O build para na hora se um recorte sumir. */
function conferirRecortes() {
  const faltando = [];
  for (const slot of new Set(TODOS_OS_SLOTS)) {
    for (const n of ['desk', 'tab', 'mob']) {
      const arquivo = `public/assets/portal/hero-${slot}-${n}.webp`;
      if (!fs.existsSync(arquivo)) faltando.push(arquivo);
    }
  }
  if (faltando.length) {
    console.error('Recortes ausentes — rode scripts/build-images.py:\n  ' + faltando.join('\n  '));
    process.exit(1);
  }
}
const TODOS_OS_SLOTS = [
  'concursos', 'concursos-sp', 'baixada', 'cidade-litoral', 'cidade-interior',
  'apostilas', 'apostila-detalhe', 'ferramentas', 'edital', 'calculadora',
  'cronograma', 'caderno', 'materias', 'artigo', 'comecar', 'atendimento', 'marca'
];
const ASSET_VERSION = '20260914';
conferirRecortes();

const HERO_CSS_TAG = '<link rel="stylesheet" href="/portal-hero.css">';

/* A faixa de abertura de toda página do portal.

   Ela não acrescenta texto nenhum: recebe a trilha, o chapéu, o título e a linha
   de abertura que a página já tinha e os coloca sobre a fotografia. O <h1>
   continua sendo um só na página — a versão que rodava no navegador escondia o
   título original e criava um segundo, e duas páginas de trava de SEO caem
   nisso.

   A fotografia entra como fundo, com um recorte para telefone e outro para
   computador. Num aparelho estreito a imagem larga cortaria justamente o meio,
   que é onde o assunto está. */
function heroHtml({ slot, trail, kicker, title, lead }) {
  const src = n => `/assets/portal/hero-${slot}-${n}.webp?v=${ASSET_VERSION}`;
  return '<section class="portal-inner-hero" ' +
    `style="--inner-image:url('${src('desk')}');--inner-image-tab:url('${src('tab')}');--inner-image-mob:url('${src('mob')}')">` +
    '<div class="portal-wide"><div class="portal-inner-copy">' +
    crumbsHtml(trail) +
    (kicker ? `<span>${esc(kicker)}</span>` : '') +
    `<h1>${esc(title)}</h1>` +
    (lead ? `<p class="answer">${esc(lead)}</p>` : '') +
    '</div></div></section>';
}

/* ------------------------------------------------------------------ *
 * <head> comum
 * ------------------------------------------------------------------ */

/* Host canônico (21/12/2026): o domínio sem www e a cópia antiga na Vercel
   respondiam 200 com o site inteiro. O adaptador do NexaCloud ainda não lê a
   condição "has: host" do vercel.json (aplicaria o redirect a todo host e
   entraria em laço), então o redirect vai na própria página, antes de tudo.
   A tag canonical continua apontando para o www. */
const HOST_CANONICO = '<script>(function(h){if(h!=="www.concursotrilhaaprova.online"&&(/(^|\\.)concursotrilhaaprova\\.online$/.test(h)||/\\.vercel\\.app$/.test(h)))location.replace("https://www.concursotrilhaaprova.online"+location.pathname+location.search+location.hash)})(location.hostname)</script>';
function seoBlock({ path, title, description, image, nodes, markdownPath, noindex = false }) {
  const url = ORIGIN + path;
  const socialImage = absoluteImageUrl(image);
  const sizedPreview = socialImage.startsWith(ORIGIN + '/assets/social/');
  return '<!-- seo:start -->' + HOST_CANONICO +
    `<meta name="google-site-verification" content="${verification}">` +
    `<link rel="canonical" href="${url}">` +
    `<link rel="alternate" hreflang="pt-BR" href="${url}">` +
    `<link rel="alternate" hreflang="x-default" href="${url}">` +
    (markdownPath ? `<link rel="alternate" type="text/markdown" href="${ORIGIN}${markdownPath}">` : '') +
    (noindex
      ? '<meta name="robots" content="noindex,follow"><meta name="googlebot" content="noindex,follow">'
      : '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">' +
        '<meta name="googlebot" content="index,follow,max-image-preview:large,max-snippet:-1">') +
    '<meta property="og:type" content="website">' +
    '<meta property="og:locale" content="pt_BR">' +
    '<meta property="og:site_name" content="Trilha Aprova">' +
    `<meta property="og:title" content="${esc(title)}">` +
    `<meta property="og:description" content="${esc(description)}">` +
    `<meta property="og:url" content="${url}">` +
    `<meta property="og:image" content="${esc(socialImage)}">` +
    `<meta property="og:image:secure_url" content="${esc(socialImage)}">` +
    (sizedPreview ? '<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : '') +
    `<meta property="og:image:alt" content="${esc(title)}">` +
    '<meta name="twitter:card" content="summary_large_image">' +
    `<meta name="twitter:title" content="${esc(title)}">` +
    `<meta name="twitter:description" content="${esc(description)}">` +
    `<meta name="twitter:image" content="${esc(socialImage)}">` +
    `<meta name="author" content="${esc(AUTHOR_NAME)}">` +
    (/^\/(concursos-baixada-santista|concursos-publicos-|concursos\/sp\/(santos|guaruja|sao-vicente|praia-grande|cubatao))/.test(path)
      ? '<meta name="geo.region" content="BR-SP"><meta name="geo.placename" content="Santos, Baixada Santista, São Paulo, Brasil">'
      : '<meta name="geo.region" content="BR"><meta name="geo.placename" content="Brasil">') +
    FAVICON_TAGS +
    '<link rel="manifest" href="/site.webmanifest">' +
    '<link rel="alternate" type="application/rss+xml" title="Trilha Aprova — guias de estudo" href="/feed.xml">' +
    `<script type="application/ld+json">${json({ '@context': 'https://schema.org', '@graph': [...BASE_NODES, ...nodes] })}</script>` +
    '<!-- seo:end -->';
}

/* ------------------------------------------------------------------ *
 * Renderizador de página de conteúdo
 * ------------------------------------------------------------------ */

function renderPage(opts) {
  const {
    path, title, metaTitle, description, kicker = '', lead = '', keyFacts = [],
    body, faq: faqEntrada = [], nodes = [], trail = [], image = COVER, updated = BUILD_DATE,
    priority = '0.6', images = [], styles = [], scripts = [], markdownPath = '', noindex = false
  } = opts;
  const faq = normalizaFaq(faqEntrada, path);

  const url = ORIGIN + path;
  const fullTrail = [['Início', '/'], ...trail, [title, path]];
  const speakableSelectors = ['h1', ...(lead ? ['.answer'] : []), ...(keyFacts && keyFacts.length ? ['.key-facts'] : [])];
  const graph = [
    webPageNode(url, { title: metaTitle || title, description, image, updated, hasFaq: faq.length > 0, hasBreadcrumb: true, speakableSelectors }),
    breadcrumbNode(url, fullTrail),
    ...(faq.length ? [faqNode(url, faq)] : []),
    ...nodes
  ];

  const html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="theme-color" content="#08284f">' +
    `<title>${esc(metaTitle || title)}</title>` +
    `<meta name="description" content="${esc(description)}">` +
    seoBlock({ path, title: metaTitle || title, description, image, nodes: graph, markdownPath, noindex }) +
    '<link rel="stylesheet" href="/legal.css"><link rel="stylesheet" href="/site-footer.css">' +
    HEADER_CSS_TAG +
    '<link rel="stylesheet" href="/newsletter.css"><link rel="stylesheet" href="/seo.css">' +
    HERO_CSS_TAG +
    styles.map(href => `<link rel="stylesheet" href="${esc(assetVer(href))}">`).join('') +
    `</head><body class="portal-news-ui portal-inner-page" data-portal-path="${esc(path)}">` +
    siteHeader +
    /* A faixa sai do <main> e o conteúdo vira o cartão branco abaixo dela, como
       num jornal: a foto ocupa a largura da janela e o texto tem coluna própria.
       As travas de SEO que medem <main> continuam de pé — a impressão digital
       que separa uma cidade da outra passa a ser o corpo da página, que é
       justamente a parte que nunca se repete entre duas cidades. */
    (opts.customHero ? opts.customHero(crumbsHtml(fullTrail)) : heroHtml({ slot: opts.hero || heroSlot(path), trail: fullTrail, kicker, title, lead })) +
    `<main class="guide portal-content-surface${opts.mainClass ? ' ' + esc(opts.mainClass) : ''}">` +
    (opts.customHero && lead ? `<p class="answer">${esc(lead)}</p>` : '') +
    keyFactsHtml(keyFacts) +
    body +
    faqHtml(faq) +
    `<p class="updated">Página atualizada em ${esc(updated)}. Autoria: ${esc(AUTHOR_NAME)}.</p>` +
    '</main>' + footer +
    '<script src="/newsletter.js" defer></script><script src="/cookie-consent.js" defer></script><script src="/analytics-crm.js" defer></script>' +
    scripts.map(src => `<script src="${esc(assetVer(src))}" defer></script>`).join('') +
    '</body></html>';

  const dir = 'public' + path.substring(0, path.lastIndexOf('/'));
  if (dir) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync('public' + path + '.html', semOfuscarEmail(html));

  if (!noindex) addUrl(path, { lastmod: updated, priority, images });
  corpus.push({ path, title: metaTitle || title, description, updated, text: faq.some(f => f.id)
    ? plain(lead + ' ' + body) + faq.map(f => `\n\n### ${plain(f.q)}\n${plain(f.a)}\nFonte: ${url}${f.id ? '#' + f.id : ''}`).join('')
    : plain(lead + ' ' + body + ' ' + faq.map(f => f.q + ' ' + f.a).join(' ')) });
}

/* ------------------------------------------------------------------ *
 * Páginas de produto
 * ------------------------------------------------------------------ */

const { orientacoes, indicePublico } = require('../lib/consulta-apostilas.cjs');

function writeMarkdownMirror(routePath, markdown) {
  const full = 'public' + routePath + '.md';
  const dir = full.substring(0, full.lastIndexOf('/'));
  if (dir) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(full, markdown.trim() + '\n');
}

const isTransversalProduct = p => !p.preEdital && p.kind !== 'curso' && p.kind !== 'simulados' &&
  (p.examBoard === 'Conforme edital' || p.contest === 'Concursos públicos' || p.contest === 'Concursos de professor e pedagogo');

function productRefLabel(p) {
  if (p.kind === 'curso') return `${p.contest} · ${p.examBoard} (${p.edition})`;
  if (isTransversalProduct(p)) return `${p.contest} · Principais bancas organizadoras (${p.edition})`;
  if (p.preEdital) {
    return /definir|futuro/i.test(String(p.examBoard || ''))
      ? `${p.contest} · ${p.edition} · Banca a confirmar no futuro edital`
      : `${p.contest} · Referência: ${p.examBoard} · ${p.edition}`;
  }
  return `${p.contest} · Banca ${p.examBoard} · ${p.edition}`;
}

function stripTrailingBuyCheck(s) {
  return String(s || '')
    .replace(/\s*(Compare o sum[áa]rio|Confira as regras)[^.]*antes d[ae] compr(?:a|ar)\.\s*$/i, '')
    .trim();
}

/* Ficha do concurso (15/12/2026): o bloco que só esta página tem — órgão, cargo, banca, vagas, salário,
   requisito, taxa, inscrições e data da prova. Cargos irmãos do mesmo edital repetiam ~70% do texto;
   a ficha e o corte dos blocos genéricos (comparativo e FAQ de entrega) separam uma página da outra. */
function fichaConcurso(p) {
  const k = (p.storefront && p.storefront.concurso) || {};
  const examIso = (p.exam && p.exam.date) || '';
  return [
    ['Órgão e local', k.local], ['Cargo', k.cargo], ['Banca organizadora', p.examBoard], ['Vagas', k.vagas],
    ['Remuneração', k.salario], ['Requisito', k.requisito], ['Taxa de inscrição', k.taxa], ['Inscrições', k.inscricoes],
    ['Data da prova', examIso ? examIso.split('-').reverse().join('/') : '']
  ].filter(([, v]) => v !== undefined && v !== null && String(v).trim() && !/conforme edital|a definir/i.test(String(v)));
}
function fichaHtml(p, titulo, reserva = []) {
  let rows = fichaConcurso(p);
  // Material sem dados de um concurso específico (transversal, curso): a ficha mostra o próprio material.
  if (rows.length < 4) { rows = reserva; titulo = 'Ficha do material'; }
  if (!rows.length) return '';
  const k = (p.storefront && p.storefront.concurso) || {};
  return `<section class="combo-section combo-ficha"><h2>${esc(titulo)}</h2><div class="tabela-wrap"><table class="tabela"><tbody>` +
    rows.map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td></tr>`).join('') + '</tbody></table></div>' +
    (/^https:\/\//.test(k.url || '') ? `<p>Edital, retificações e resultados: <a href="${esc(k.url)}" target="_blank" rel="noopener">página oficial do concurso</a>.</p>` : '') +
    '</section>';
}
/* Cauda longa regional (24/12/2026): cidade e estado do concurso no JSON-LD, sem tirar o Brasil (a entrega é digital). */
function regiaoDoProduto(p) {
  const brasil = { '@type': 'Country', name: 'Brasil' };
  const r = p.regiao;
  if (!r || r.nacional) return brasil;
  return [{ '@type': 'City', name: r.cidade, containedInPlace: { '@type': 'State', name: r.estado, containedInPlace: brasil } }, { '@type': 'State', name: r.estado }, brasil];
}
function guiaDoProduto(p) {
  const g = p.guia && guides.find(x => x.slug === p.guia);
  return g ? { path: '/' + g.slug, title: g.title, description: g.description } : null;
}
function fichaMd(p, titulo) {
  const rows = fichaConcurso(p);
  return rows.length < 4 ? [] : [`## ${titulo}`, ...rows.map(([a, b]) => `- **${a}:** ${b}`), ''];
}

for (const p of products) {
  const path = '/apostilas/' + p.slug;
  const url = ORIGIN + path;
  const price = money(p.priceCents);
  const isAutores = p.slug.startsWith('autores');
  const isRedacao = p.slug.startsWith('redacao');
  const isTransversal = isTransversalProduct(p);

  const fitCore = p.kind === 'curso'
    ? 'Este curso atende candidatos de concursos públicos de nível médio e superior com prova de redação ou questões discursivas, de qualquer banca organizadora. O tipo de texto, o número de linhas e os critérios de correção seguem o edital do seu concurso, que sempre prevalece; a nota da Correção Trilha Aprova é uma estimativa para treino.'
    : p.preEdital
    ? stripTrailingBuyCheck(p.preEditalFit || 'Esta é uma edição pré-edital para SME-SP PEIF 2026, organizada com referências históricas. Não representa o programa oficial de um futuro edital.')
    : isAutores
    ? 'Esta apostila revisa autores para Professor Adjunto I e Professor Adjunto II — Educação Especial, com foco na banca IBAM e na edição Santos 2026, sem substituir o estudo das demais disciplinas do edital.'
    : isRedacao
      ? 'Esta apostila trabalha produção textual e redação para candidatos de ensino fundamental completo em concursos municipais e estaduais. O gênero textual e os critérios cobrados variam conforme o edital; não substitui as demais disciplinas específicas de um cargo.'
      : isTransversal
        ? `Este material transversal foi elaborado para ${noMeio(p.audience)}, reunindo os tópicos recorrentes de ${p.shortName} cobrados pelas principais bancas organizadoras em ${p.contest.toLowerCase()}. Por ser um material de base transversal, ele complementa o estudo e deve ser conferido frente às disciplinas específicas do seu cargo.`
        : `O material é voltado a ${noMeio(p.audience)}. A seleção dos assuntos segue o conteúdo programático do edital de ${p.contest}. Os exercícios consideram o perfil da banca ${p.examBoard}.`;

  const fit = fitCore;

  const productNode = {
    '@type': 'Product',
    '@id': url + '#product',
    name: p.shortName,
    description: p.description,
    image: [absoluteImageUrl(p.storefront.cover3d)],
    sku: p.slug,
    category: p.category,
    inLanguage: 'pt-BR',
    brand: { '@type': 'Brand', name: 'Trilha Aprova' },
    manufacturer: { '@id': ORIGIN + '/#organization' },
    author: { '@id': ORIGIN + '/#organization' },
    isFamilyFriendly: true,
    offers: {
      '@type': 'Offer',
      '@id': url + '#offer',
      url,
      price,
      priceCurrency: 'BRL',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      areaServed: regiaoDoProduto(p),
      eligibleRegion: { '@type': 'Country', name: 'Brasil' },
      seller: { '@id': ORIGIN + '/#organization' },
      shippingDetails: DIGITAL_SHIPPING,
      hasMerchantReturnPolicy: RETURN_POLICY
    }
  };

  const audiobookNode = {
    '@type': 'Audiobook',
    '@id': url + '#audiobook',
    name: p.name + ' — audiobook',
    description: p.assets.summary.title,
    inLanguage: 'pt-BR',
    author: { '@id': ORIGIN + '/#organization' },
    publisher: { '@id': ORIGIN + '/#organization' },
    numberOfPages: undefined,
    hasPart: p.assets.chapters.map((c, i) => ({
      '@type': 'Chapter',
      position: i + 1,
      name: c.title,
      description: c.subtitle
    }))
  };
  delete audiobookNode.numberOfPages;

  const revisao = require('../content/revisao-por-cargo.json')[p.slug];
  const faq = [
    { q: 'Quanto custa esta apostila?', a: `${brl(p.priceCents)} em pagamento único, sem assinatura. O valor inclui o PDF completo, o resumo em áudio e os ${p.assets.chapters.length} capítulos do audiobook.` },
    { q: 'Esta apostila serve para o meu concurso?', a: fit + ' Compare o sumário com o anexo de conteúdo programático do seu edital antes de comprar.' },
    ...(orientacoes[p.slug] || []),
    // Perguntas próprias do produto (fatos conferidos no edital e na legislação), quando o catálogo as traz.
    ...(Array.isArray(p.faqExtra) ? p.faqExtra.filter(f => f && f.q && f.a) : []),
    ...(revisao?.faq || [])
  ];

  const sfConcurso = (p.storefront && p.storefront.concurso) || {};
  const volumeLabel = sfConcurso.paginas && sfConcurso.questoes
    ? `${fmtInt(sfConcurso.paginas)} páginas e ${fmtInt(sfConcurso.questoes)} questões comentadas`
    : sfConcurso.paginas
      ? `${fmtInt(sfConcurso.paginas)} páginas em PDF`
      : 'PDF completo + questões comentadas';

  const keyFacts = [
    ['Preço', `${brl(p.priceCents)} — pagamento único, sem assinatura`],
    ['Formatos incluídos', `${volumeLabel} + resumo em áudio + ${p.assets.chapters.length} capítulos de audiobook`],
    ['Indicado para', p.audience],
    ['Concurso / referência', productRefLabel(p)],
    ['Autoria editorial', AUTHOR_NAME],
    ['Entrega e garantia', 'Acesso digital imediato em todo o Brasil · 7 dias de arrependimento (CDC art. 49)']
  ];

  /* Página de venda padrão (13/11/2026): combo de 3 cadernos + audiobook, preço direto, amostra,
     contagem até a prova e barra fixa de compra. Os textos de venda ficam em p.storefront. */
  const sf = p.storefront || {};
  const nCap = p.assets.chapters.length;
  const buyUrl = `/comprar?produto=${p.slug}`;
  const PERK = p.kind === 'curso' ? 'Curso + Correção Trilha Aprova' : '3 cadernos em 1 PDF';
  const sampleBase = `/amostras/${p.slug}`;
  const pratica = praticaPorProduto.get(p.slug) || '';
  const hasSample = fs.existsSync(`public${sampleBase}.pdf`);
  const hasAudioSample = fs.existsSync(`public${sampleBase}.mp3`);
  const examIso = p.exam && p.exam.date ? p.exam.date : '';
  const examBr = examIso ? examIso.split('-').reverse().join('/') : '';
  const combo = (sf.combo && sf.combo.length === 3) ? sf.combo : [
    { titulo: 'Teoria do edital', detalhe: 'Todo o conteúdo programático explicado' },
    { titulo: 'Simulados comentados', detalhe: 'Questões no formato da banca com gabarito' },
    { titulo: 'Revisão final', detalhe: 'Roteiro para a reta final da prova' }
  ];
  // Ordem padrão, da esquerda para a direita: 1 = Caderno de Simulados, 2 = Apostila Completa (capa real), 3 = terceiro caderno.
  const ordered = [combo[1], combo[0], combo[2]];
  const book = (c, cls) => `<div class="combo-book ${cls}" aria-hidden="true"><span class="combo-book-brand">TRILHA APROVA</span>` +
    `<span class="combo-book-contest">${esc(sf.shortTag || p.shortName)}</span><strong>${esc(c.titulo)}</strong><span class="combo-book-foot">${esc(c.detalhe)}</span></div>`;
  // Capas laterais: imagens 3D no mesmo molde da capa principal (storefront.comboCovers); sem elas, cadernos desenhados.
  const sideCover = (src, c, cls) => `<img class="combo-side ${cls}" src="${esc(src)}" alt="Capa do ${esc(c.titulo)} — ${esc(p.shortName)}" width="360" height="450" loading="eager" decoding="async" tabindex="0" role="button" data-capa-titulo="${esc(c.titulo)}" data-capa-detalhe="${esc(c.detalhe)}">`;
  const covers = sf.comboCovers && sf.comboCovers.length === 2 ? sf.comboCovers : null;
  const visual = `<div class="combo-visual${covers ? ' combo-visual-3d' : ''}">` +
    (covers ? sideCover(covers[0], combo[1], 'combo-side-left') : book(combo[1], 'combo-book-left')) +
    `<img class="combo-cover" src="${esc(p.storefront.cover3d)}" alt="Capa da apostila ${esc(p.shortName)}" width="360" height="450" loading="eager" decoding="async" tabindex="0" role="button" data-capa-titulo="${esc(combo[0].titulo)}" data-capa-detalhe="${esc(combo[0].detalhe + '. ' + p.proofPoints.slice(0, 2).join('. '))}">` +
    (covers ? sideCover(covers[1], combo[2], 'combo-side-right') : book(combo[2], 'combo-book-right')) +
    `<span class="combo-audio-badge"><b>+ Audiobook</b>${nCap} capítulos</span></div>` +
    `<ol class="combo-labels">${ordered.map(c => `<li><strong>${esc(c.titulo)}</strong><span>${esc(c.detalhe)}</span></li>`).join('')}</ol>`;
  const checks = (sf.bullets && sf.bullets.length ? sf.bullets : p.proofPoints.slice(0, 4));
  const h1Text = productH1(p);
  const hookText = sf.headline && sf.headline.trim().toLowerCase() !== h1Text.toLowerCase() ? sf.headline : '';
  const pTax = classifyProduct(p);
  const taxLinks = [];
  if (pTax.board && taxonomy.boardHubs.some(h => h.slug === pTax.board.slug)) {
    taxLinks.push([`/apostilas/banca/${pTax.board.slug}`, `Apostilas banca ${pTax.board.name}`]);
  }
  for (const aSlug of pTax.areas) {
    const h = taxonomy.areaHubs.find(x => x.slug === aSlug);
    if (h) taxLinks.push([h.path, `Área: ${h.label}`]);
  }
  for (const sSlug of pTax.states) {
    const h = taxonomy.stateHubs.find(x => x.slug === sSlug);
    if (h) taxLinks.push([h.path, h.label]);
  }
  for (const lSlug of pTax.levels.slice(0, 2)) {
    const h = taxonomy.levelHubs.find(x => x.slug === lSlug);
    if (h) taxLinks.push([h.path, h.label]);
  }
  const taxNavHtml = taxLinks.length
    ? `<nav class="combo-tax-nav" aria-label="Categorias desta apostila">${taxLinks.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('')}</nav>`
    : '';
  const hero = crumbs => '<section class="combo-hero"><div class="combo-hero-inner"><div class="combo-hero-copy">' + crumbs +
    `<span class="combo-kicker">${esc(sf.badge || p.shortName)}</span>` +
    `<p class="combo-perks"><span>${PERK}</span><span>+ Audiobook incluso</span></p>` +
    `<h1>${esc(h1Text)}</h1>` +
    (hookText ? `<p class="combo-lead-hook">${esc(hookText)}</p>` : '') +
    `<p class="combo-sub">${esc(sf.subheadline || p.audience)}</p>` +
    `<ul class="combo-checks">${checks.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` +
    `<div class="combo-price-row"><div><span class="combo-price-label">${p.kind === 'curso' ? 'Curso + correção + audiobook por' : '3 cadernos + audiobook por'}</span><span class="combo-price">${brl(p.priceCents)}</span><span class="combo-price-note">pagamento único · acesso imediato</span></div>` +
    `<a class="combo-buy" href="${buyUrl}">Quero o combo completo</a></div>` +
    (hasSample || hasAudioSample ? `<a class="combo-sample-link" href="#amostra">${hasSample && hasAudioSample ? 'Ler e ouvir amostras grátis' : hasSample ? 'Ver amostra grátis em PDF' : 'Ouvir um trecho grátis'}</a>` : '') +
    '<a class="combo-member-link" href="/membros">Membros do Clube Trilha Aprova têm 15% de desconto na 1ª compra →</a>' +
    '</div><div class="combo-visual-wrap">' + visual + '</div></div></section>' +
    (p.exam && p.exam.suspended ? `<div class="combo-countdown combo-suspenso" role="note"><strong>${esc(p.exam.suspendedTitle || 'Concurso suspenso')}</strong> · ${esc(p.exam.suspendedNote || 'Inscrições e provas aguardam nova data.')}</div>`
      : examIso ? `<div class="combo-countdown" data-exam="${esc(examIso)}"><strong>Prova prevista para ${esc(examBr)}</strong> <span class="combo-days"></span> · comece hoje e chegue revisado.</div>` : '');

  const topics = faq.filter(f => f.id);
  const topicLinks = topics.length
    ? '<nav class="combo-section" aria-label="Guia de estudo"><h2>Guia de estudo</h2><ul>' +
      topics.map(f => `<li><a href="#${esc(f.id)}">${esc(f.q)}</a></li>`).join('') + '</ul></nav>'
    : '';
  const body =
    fichaHtml(p, 'Ficha do concurso: ' + ((p.storefront.concurso || {}).cargo || p.shortName), keyFacts) +
    `<section class="combo-section"><h2>${p.kind === 'curso' ? 'Curso, modelos e correção Trilha Aprova + audiobook incluso' : '3 cadernos em 1 PDF + audiobook incluso'}</h2>` +
    (p.kind === 'curso' ? '<p class="combo-lead">O curso e os modelos vêm no PDF completo; a Correção Trilha Aprova abre na sua área de acesso. O audiobook e o resumo em áudio já estão incluídos no preço.</p>' : '<p class="combo-lead">Os 3 cadernos vêm organizados dentro de um único PDF. O audiobook e o resumo em áudio já estão incluídos no preço, sem cobrança extra.</p>') +
    '<div class="combo-grid">' +
    ordered.map((c, i) => `<article class="combo-card${i === 1 ? ' combo-card-main' : ''}"><span class="combo-num">${i + 1}</span><h3>${esc(c.titulo)}</h3><p>${esc(c.detalhe)}</p></article>`).join('') +
    `<article class="combo-card combo-card-bonus"><span class="combo-num">+</span><h3>Audiobook em ${nCap} capítulos</h3><p>Ouça no ônibus, na cozinha ou caminhando. Português brasileiro, com download.</p></article>` +
    '<article class="combo-card combo-card-bonus"><span class="combo-num">+</span><h3>Resumo em áudio</h3><p>Revisão narrada para a véspera da prova.</p></article>' +
    '</div></section>' +
    (p.slug.startsWith('see-sp-professor-') ? '<section class="combo-section"><h2>Vagas na sua região e cidade de prova</h2><p>Veja quantas vagas há em cada uma das 11 regiões de classificação, em quais das 77 cidades a prova é aplicada e a qual região pertence o seu município: <a href="/concurso-professor-see-sp-2027">concurso professor SEE-SP 2027 por região e cidade</a>.</p></section>' : '') +
    (hasSample || hasAudioSample ? '<section class="combo-section combo-sample" id="amostra"><h2>Experimente antes de comprar</h2>' +
      (hasSample ? '<p>Compare o sumário com as matérias do seu edital e veja como os temas são apresentados no PDF.</p>' : '') + '<div class="combo-sample-row">' +
      (hasSample ? `<a class="combo-sample-pdf" href="${sampleBase}.pdf?v=${ASSET_VERSION}" target="_blank" rel="noopener">Ler a amostra em PDF</a>` : '') +
      (hasAudioSample ? `<div class="combo-sample-audio"><span>Ouça 1 minuto e meio do audiobook</span><audio controls preload="none" src="${sampleBase}.mp3?v=${ASSET_VERSION}"></audio></div>` : '') +
      '</div></section>' : '') +
    pratica +
    (guiaDoProduto(p) ? `<section class="combo-section"><h2>${p.regiao?.nacional ? 'Guia da seleção nacional' : 'Guia do concurso em ' + esc(p.regiao ? p.regiao.cidade + ' (' + p.regiao.uf + ')' : 'detalhes')}</h2><p>${esc(p.regiao?.texto || guiaDoProduto(p).description)}</p><p><a href="${guiaDoProduto(p).path}">${esc(guiaDoProduto(p).title)}</a>${p.regiao && !p.regiao.nacional ? ` · <a href="/concursos/${p.regiao.uf.toLowerCase()}">Concursos em ${esc(p.regiao.estado)}</a>` : ''}</p></section>` : '') +
    `<section class="combo-section"><h2>Conteúdo da apostila</h2><ul class="combo-list">${p.proofPoints.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` +
    `<p class="combo-desc">${esc(p.description)}</p></section>` +
    topicLinks +
    `<section class="combo-section"><h2>O que revisar no audiobook em ${nCap} capítulos</h2><ol class="chapter-list">${p.assets.chapters.map(c => `<li><strong>${esc(c.title)}</strong>${c.subtitle ? `<p>${esc(c.subtitle)}</p>` : ''}</li>`).join('')}</ol></section>` +
    `<section class="combo-section"><h2>Este material serve para o meu concurso?</h2><p>${esc(fit)} Confira o conteúdo programático e as retificações no site oficial antes de comprar.</p></section>` +
    `<section class="combo-pack"><p class="combo-perks combo-perks-dark"><span>${PERK}</span><span>+ Audiobook incluso</span></p><h2>O pacote completo</h2><ul class="combo-list">` +
    ordered.map((c, i) => `<li><strong>${i + 1}. ${esc(c.titulo)}</strong> — ${esc(c.detalhe)}</li>`).join('') +
    `<li>Audiobook em ${nCap} capítulos</li><li>Resumo em áudio</li><li>Acesso imediato após o pagamento, com download</li><li>7 dias para arrependimento, conforme o Código de Defesa do Consumidor</li></ul>` +
    `<p class="combo-pack-price">${brl(p.priceCents)}<small>pagamento único, sem assinatura</small></p>` +
    `<a class="combo-buy" href="${buyUrl}">Quero o combo completo</a>` +
    '<p class="combo-pack-note">Pagamento seguro. Assim que o pagamento é confirmado, a sua área de acesso com o PDF e os áudios é liberada e o link chega no seu e-mail.</p></section>' +
    (() => {
      const sim = simulados.find(s => s.storefront.apostila === p.slug);
      return sim ? '<section class="combo-section sim-cross"><h2>Quer treinar mais antes da prova?</h2>' +
        `<div class="sim-cross-in"><a href="/simulados/${sim.slug}"><img src="${esc(sim.storefront.cover3d)}" alt="Capa do caderno de simulados" width="150" height="188" loading="lazy" decoding="async"></a>` +
        `<div><p><b>${esc(sim.storefront.provas)} simulados extras, ${esc(sim.storefront.questoes)} questões inéditas</b>, diferentes das que vêm na apostila, no formato da prova e com gabarito comentado.</p>` +
        `<p class="sim-cross-price">${brl(sim.priceCents)}</p><div class="sim-cross-btns"><a class="ac-comprar" href="/comprar?produto=${sim.slug}">Comprar simulados</a><a class="ac-espiar" href="${esc(sim.storefront.sample)}" data-espiar="${esc(sim.storefront.sample)}" data-titulo="${esc(sim.shortName)}">Ver amostra</a></div></div></div></section>` : '';
    })() +
    (() => {
      // Cross-sell: mesma área (e mesma cidade primeiro) + Redação, que cai em quase todo concurso.
      const area = sf.area, cid = sf.concurso && sf.concurso.local;
      const rel = products.filter(o => o.slug !== p.slug && o.storefront.area === area)
        .sort((x, y) => ((y.storefront.concurso || {}).local === cid) - ((x.storefront.concurso || {}).local === cid)).slice(0, 2);
      const red = products.find(o => o.slug.startsWith('redacao') && o.slug !== p.slug);
      // sem repetir o mesmo card (no curso de Redação, a apostila de Redação é da mesma área e também é o 'red')
      const list = [...rel, ...(red ? [red] : [])].filter((o, i, a) => a.findIndex(x => x.slug === o.slug) === i).slice(0, 3);
      return list.length ? '<section class="combo-section combo-cross"><h2>Quem estuda para este concurso também leva</h2>' +
        '<p class="combo-lead">Aproveite a viagem para a prova: concursos da mesma área costumam cobrar conteúdos parecidos.</p>' +
        `<div class="ac-grid">${list.map(o => apostilaCard(o)).join('')}</div></section>` : '';
    })() +
    taxNavHtml +
    '<p class="combo-more"><a href="/apostilas-para-concurso">Ver todas as apostilas da Trilha Aprova</a> · <a href="/apostilas-por-banca">Ver apostilas por banca</a> · <a href="/como-estudar-com-apostila-e-audiobook">Como combinar PDF e audiobook</a></p>' +
    disclaimer +
    `<div class="combo-sticky" role="region" aria-label="Comprar"><span><b>${brl(p.priceCents)}</b> · ${esc(p.shortName)}</span><a href="${buyUrl}">Comprar agora</a></div>`;

  const productLead = p.preEdital
    ? (p.preEditalLead || `Prepare-se para SME-SP PEIF com 220 páginas de estudo, resumo complementar e ${p.assets.chapters.length} capítulos de audiobook, por ${brl(p.priceCents)} em pagamento único. Esta é uma edição pré-edital da Trilha Aprova: confirme a banca, as regras e o programa no futuro edital oficial.`)
    : isTransversal
      ? `${p.name} é um material digital transversal de ${brl(p.priceCents)}, em pagamento único, que reúne ${volumeLabel}, resumo em áudio e ${p.assets.chapters.length} capítulos de audiobook. Reúne assuntos recorrentes nas provas das principais bancas e atende a ${p.audience}.`
      : p.kind === 'curso'
        ? `${p.name} é um material digital de ${brl(p.priceCents)}, em pagamento único, que reúne curso em PDF, modelos, correção orientativa, resumo em áudio e ${p.assets.chapters.length} capítulos de audiobook para ${p.audience.toLowerCase()}.`
        : `${p.name} é um material digital de ${brl(p.priceCents)}, em pagamento único, que reúne ${volumeLabel}, resumo em áudio e ${p.assets.chapters.length} capítulos de audiobook. O estudo é direcionado a ${noMeio(p.audience)}. Referências para a seleção dos assuntos e o treino de questões: ${p.contest} e a banca ${p.examBoard}.`;

  writeMarkdownMirror(path, [
    `# ${h1Text}`,
    '',
    `> ${productLead}`,
    '',
    `- **URL canônica:** ${url}`,
    `- **Espelho Markdown:** ${url}.md`,
    ...keyFacts.map(([k, v]) => `- **${k}:** ${v}`),
    '',
    '## O que está incluído no combo',
    ...ordered.map((c, i) => `${i + 1}. **${c.titulo}** — ${c.detalhe}`),
    `- **Audiobook (${nCap} capítulos)** em português brasileiro para ouvir online ou offline`,
    `- **Resumo em áudio** para revisão de reta final`,
    '',
    '## Destaques do material',
    ...p.proofPoints.map(pt => `- ${pt}`),
    '',
    `## Assuntos para revisar no audiobook (${nCap} capítulos)`,
    ...p.assets.chapters.map((c, i) => `${i + 1}. **${c.title}**${c.subtitle ? ` — ${c.subtitle}` : ''}`),
    '',
    ...fichaMd(p, 'Ficha do concurso'),
    ...(p.regiao ? ['## Região do concurso', (p.regiao.texto || guiaDoProduto(p)?.description || p.regiao.estado) + (guiaDoProduto(p) ? ` Guia completo: [${guiaDoProduto(p).title}](${ORIGIN}${guiaDoProduto(p).path}).` : ''), ''] : []),
    '## Adequação ao concurso',
    `${fit} Compare o sumário com o anexo de conteúdo programático do seu edital antes de comprar.`,
    '',
    '## Perguntas frequentes',
    ...(topics.length && hasSample ? [`[Amostra grátis em PDF](${ORIGIN}${sampleBase}.pdf)`, ''] : []),
    ...faq.flatMap(f => [`### ${f.q}`, ...(f.id ? [`[Fonte na página da apostila](${url}#${f.id})`, ''] : []), f.formulas ? formatFormula(f.a, value => '`' + value + '`') : f.a, ''])
  ].join('\n'));

  renderPage({
    path,
    title: p.shortName + ' com audiobook',
    metaTitle: revisao?.title || p.seoTitle || (p.shortName + ' com audiobook | Trilha Aprova'),
    // A descrição do catálogo é a de venda e pode ser longa; a da SERP tem de caber.
    description: revisao?.description || p.seoDescription || p.description,
    kicker: `${p.edition} · ${p.category}`,
    lead: productLead,
    keyFacts,
    body,
    faq,
    customHero: hero,
    mainClass: 'combo-page',
    styles: ['/apostila-combo.css', '/apostila-cards.css', ...(pratica ? ['/pratica.css'] : [])],
    scripts: ['/apostila-combo.js', '/apostila-cards.js'],
    nodes: [productNode, audiobookNode],
    trail: [['Apostilas', '/apostilas-para-concurso']],
    image: socialImageFor(p),
    priority: '0.9',
    images: [p.storefront.cover3d],
    markdownPath: path + '.md'
  });
}

/* Concurso encerrado (15/12/2026, pedido do André): a página da apostila NUNCA sai do ar.
   Depois da prova (ou quando a edição sai de venda) ela vira página de arquivo, indexável e no sitemap:
   como foi o concurso, o que caiu, nenhuma compra nem oferta no schema, e apostilas abertas parecidas
   para o tráfego antigo levar aos concursos novos. Quem comprou continua com acesso pelo catálogo completo. */
const cortaMeta = (t, n) => t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n - 1)).replace(/[\s,.;:–-]+$/, '').replace(/\s+(de|do|da|dos|das|e|em|para|a|o|com)$/i, '') + '.';
for (const p of encerrados) {
  const path = '/apostilas/' + p.slug;
  const url = ORIGIN + path;
  const sf = p.storefront || {};
  const k = sf.concurso || {};
  const examIso = (p.exam && p.exam.date) || '';
  const examBr = examIso ? examIso.split('-').reverse().join('/') : '';
  const passou = !!examIso && examIso < BUILD_DATE;
  const motivo = passou ? `A prova foi realizada em ${examBr}.` : 'Esta edição da apostila saiu de venda.';
  const nome = k.cargo && k.local ? `${k.cargo} — ${k.local}` : p.shortName;
  const pTax = classifyProduct(p);
  const ufs = new Set(pTax.states || []);
  const nota = o => {
    const t = classifyProduct(o);
    return ((t.states || []).some(x => ufs.has(x)) ? 3 : 0) + (o.storefront.area && o.storefront.area === sf.area ? 2 : 0) + (o.examBoard === p.examBoard ? 1 : 0);
  };
  const abertos = products.filter(o => !isTransversalProduct(o) && o.kind !== 'curso')
    .map(o => [nota(o), o]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([, o]) => o);
  const caiu = (Array.isArray(p.faqExtra) ? p.faqExtra : []).find(f => f && /o que (cai|caiu)|conte[úu]do program/i.test(f.q || ''));
  const topicos = (p.proofPoints || []).filter(t => !/pagamento|assinatura|pre[çc]o|R\$|audiobook|PDF (único|com)|p[áa]ginas/i.test(t));
  const keyFactsArq = [
    ['Situação', 'Concurso encerrado — apostila fora de venda'],
    ...(examBr ? [['Data da prova', examBr]] : []),
    ['Concurso / referência', productRefLabel(p)],
    ['Quem comprou', 'Continua com acesso ao PDF, ao resumo em áudio e ao audiobook']
  ];
  const lead = `${p.shortName}: ${motivo} Esta página guarda como foi o concurso — banca, vagas, salário e o que caiu na prova — e indica apostilas abertas para concursos parecidos.`;
  const aviso = `<div class="combo-countdown combo-suspenso" role="note"><strong>Concurso encerrado</strong> · ${esc(motivo)} A apostila não está mais à venda; quem comprou continua com acesso completo ao PDF e ao audiobook na área do aluno.</div>`;
  const hero = crumbs => '<section class="combo-hero combo-hero-arquivo"><div class="combo-hero-inner"><div class="combo-hero-copy">' + crumbs +
    `<span class="combo-kicker">CONCURSO ENCERRADO${p.examBoard && !/conforme/i.test(p.examBoard) ? ' • ' + esc(String(p.examBoard).toUpperCase()) : ''}</span>` +
    `<h1>${esc(productH1(p))} (concurso encerrado)</h1>` +
    `<p class="combo-sub">${esc(motivo)} Veja como foi o concurso e as apostilas abertas para a próxima prova.</p>` +
    (abertos.length ? '<a class="combo-buy" href="#abertos">Ver concursos abertos parecidos</a>' : '<a class="combo-buy" href="/apostilas-para-concurso">Ver concursos abertos</a>') +
    '</div><div class="combo-visual-wrap"><div class="combo-visual">' +
    `<img class="combo-cover" src="${esc(sf.cover3d)}" alt="Capa da apostila ${esc(p.shortName)}, edição encerrada" width="360" height="450" loading="eager" decoding="async">` +
    '</div></div></div></section>' + aviso;
  const body =
    fichaHtml(p, 'Como foi o concurso: ' + nome, keyFactsArq) +
    ((caiu || topicos.length) ? '<section class="combo-section"><h2>O que caiu na prova</h2>' +
      (caiu ? `<p>${esc(caiu.a)}</p>` : '') +
      (topicos.length ? `<ul class="combo-list">${topicos.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '') + '</section>' : '') +
    `<section class="combo-section"><h2>Matérias que a apostila cobria</h2><p>${esc(p.description)}</p>` +
    `<ol class="chapter-list">${p.assets.chapters.map(c => `<li><strong>${esc(c.title)}</strong>${c.subtitle ? `<p>${esc(c.subtitle)}</p>` : ''}</li>`).join('')}</ol></section>` +
    (abertos.length ? '<section class="combo-section combo-cross" id="abertos"><h2>Concursos abertos parecidos</h2>' +
      '<p class="combo-lead">Mesma região, área ou banca: quem estudou para este concurso aproveita boa parte da preparação nestes.</p>' +
      `<div class="ac-grid">${abertos.map(o => apostilaCard(o)).join('')}</div></section>` : '') +
    (p.slug.startsWith('see-sp-professor-') ? '<section class="combo-section"><h2>Vagas por região e cidade de prova</h2><p>Veja como foram distribuídas as vagas nas 11 regiões de classificação: <a href="/concurso-professor-see-sp-2027">concurso professor SEE-SP 2027 por região e cidade</a>.</p></section>' : '') +
    simuladosEncerrados.filter(s => s.storefront.apostila === p.slug).map(s => `<section class="combo-section"><h2>Simulados deste concurso</h2><p><a href="/simulados/${s.slug}">${esc(s.shortName)}</a>: formato da prova e amostra em PDF.</p></section>`).join('') +
    '<section class="combo-section"><h2>Vai ter novo concurso?</h2><p>Quando o órgão publicar um novo edital, a Trilha Aprova prepara a edição atualizada. ' +
    'Entre no <a href="/membros">Clube Trilha Aprova</a> (grátis) para receber por e-mail cada apostila nova, ou acompanhe os editais abertos em <a href="/concursos">concursos por estado e cidade</a>.</p></section>' +
    '<p class="combo-more"><a href="/apostilas-para-concurso">Ver todas as apostilas abertas</a> · <a href="/apostilas-por-banca">Apostilas por banca</a> · <a href="/entrega-e-acesso">Já comprei: como acessar</a></p>' +
    disclaimer;
  const faq = [
    { q: `A apostila ${p.shortName} ainda está à venda?`, a: `Não. ${motivo} A página continua no ar como registro do concurso e indica apostilas abertas para concursos parecidos.` },
    { q: 'Quem comprou continua com acesso?', a: 'Sim. O PDF, o resumo em áudio e o audiobook continuam liberados na área individual do comprador, com download.' },
    { q: 'Vai ter apostila para o próximo concurso?', a: 'Quando sair um novo edital, a Trilha Aprova prepara a edição atualizada conforme o novo conteúdo programático. Cadastre-se grátis no Clube Trilha Aprova para ser avisado por e-mail.' }
  ];
  writeMarkdownMirror(path, [
    `# ${productH1(p)} (concurso encerrado)`, '', `> ${lead}`, '',
    `- **URL canônica:** ${url}`, `- **Situação:** concurso encerrado — apostila fora de venda; compradores mantêm o acesso`, '',
    ...fichaMd(p, 'Como foi o concurso'),
    ...(caiu || topicos.length ? ['## O que caiu na prova', ...(caiu ? [caiu.a, ''] : []), ...topicos.map(t => `- ${t}`), ''] : []),
    '## Matérias que a apostila cobria', p.description, '', ...p.assets.chapters.map((c, i) => `${i + 1}. ${c.title}`), '',
    ...(abertos.length ? ['## Concursos abertos parecidos', ...abertos.map(o => `- [${o.shortName}](${ORIGIN}/apostilas/${o.slug})`), ''] : []),
    '## Perguntas frequentes', ...faq.flatMap(f => [`### ${f.q}`, f.a, ''])
  ].join('\n'));
  renderPage({
    path,
    title: p.shortName + ' — concurso encerrado',
    metaTitle: cortaMeta(`${p.shortName} (encerrado)`, 54).replace(/\.$/, '') + ' | Trilha Aprova',
    description: cortaMeta(`${p.shortName}: ${motivo} Banca, vagas, salário, o que caiu na prova e apostilas abertas para concursos parecidos.`, 158),
    lead,
    keyFacts: keyFactsArq,
    body,
    faq,
    customHero: hero,
    mainClass: 'combo-page',
    styles: ['/apostila-combo.css', '/apostila-cards.css'],
    scripts: ['/apostila-cards.js'],
    nodes: [],
    trail: [['Apostilas', '/apostilas-para-concurso']],
    image: fs.existsSync('public/assets/social/' + p.slug + '.jpg') ? socialImageFor(p) : absoluteImageUrl(sf.cover3d),
    priority: '0.5',
    images: [sf.cover3d],
    markdownPath: path + '.md'
  });
}

/* Clube Trilha Aprova (13/11/2026): cadastro grátis, 15% na 1ª compra e 10% nas seguintes. */
renderPage({
  path: '/membros',
  title: 'Clube Trilha Aprova: 15% de desconto na primeira apostila',
  metaTitle: 'Clube Trilha Aprova — 15% de desconto na 1ª apostila | Trilha Aprova',
  description: 'Cadastre-se grátis no Clube Trilha Aprova: 15% de desconto na primeira apostila, 10% nas compras seguintes e aviso de cada apostila nova por e-mail.',
  kicker: 'CLUBE TRILHA APROVA · GRÁTIS',
  lead: 'Cadastre-se grátis e ganhe 15% de desconto na primeira apostila e 10% em todas as compras seguintes. Você também recebe por e-mail cada apostila nova assim que sai um edital.',
  keyFacts: [['1ª compra', '15% de desconto'], ['Compras seguintes', '10% de desconto'], ['Novidades', 'Apostila nova por e-mail'], ['Custo', 'Grátis']],
  body:
    '<section class="membro-box" id="cadastro"><h2>Entre para o clube</h2>' +
    '<p class="membro-ok" hidden>Pronto! Seu desconto de membro está ativo neste aparelho. Ele aparece sozinho no checkout quando você compra com o mesmo e-mail.</p>' +
    '<form id="membro-form" novalidate><label>Nome<input name="name" autocomplete="name" required placeholder="Seu nome"></label>' +
    '<label>E-mail<input name="email" type="email" autocomplete="email" required placeholder="voce@exemplo.com"></label>' +
    '<label class="membro-consent"><input name="consent" type="checkbox" required> Quero receber por e-mail as novidades e as apostilas novas da Trilha Aprova. Posso cancelar quando quiser.</label>' +
    '<input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
    '<button type="submit">Quero meu desconto de 15%</button><p class="membro-msg" role="status"></p></form></section>' +
    '<h2>Como funciona</h2><ol><li>Você se cadastra aqui com nome e e-mail.</li><li>Confirma pelo link que chega no seu e-mail.</li><li>Na compra, com o mesmo e-mail e neste aparelho, o desconto entra sozinho: 15% na primeira apostila e 10% nas seguintes.</li></ol>' +
    `<div class="ac-grid">${products.slice(0, 3).map(p => apostilaCard(p)).join('')}</div>` +
    disclaimer,
  faq: [
    { q: 'O clube é pago?', a: 'Não. O cadastro é grátis e você pode sair quando quiser pelo link de descadastro nos e-mails.' },
    { q: 'O desconto vale para qualquer apostila?', a: 'Sim: 15% na primeira compra e 10% em todas as compras seguintes, em qualquer apostila do catálogo.' },
    { q: 'Por que o desconto não apareceu?', a: 'Ele aparece quando você confirma o cadastro pelo link do e-mail e compra com o mesmo e-mail, no mesmo aparelho em que confirmou.' }
  ],
  styles: ['/apostila-cards.css', '/membros.css'],
  scripts: ['/apostila-cards.js', '/membros.js'],
  trail: [['Apostilas', '/apostilas-para-concurso']],
  priority: '0.7'
});

/* Trilha Plus (04/12/2026): a assinatura mensal do portal. A apostila continua com pagamento único;
   o Plus guarda o caderno de erros em todos os aparelhos e libera 20 correções de redação por mês.
   Grátis continua existindo como amostra: 1 correção por mês e o caderno em um aparelho. */
/* ------------------------------------------------------------------ *
 * Banco de questões: páginas de cauda longa por concurso e por matéria
 * (metadados públicos em content/banco-meta.json — as questões ficam no R2)
 * ------------------------------------------------------------------ */
const BANCO = fs.existsSync('content/banco-meta.json') ? JSON.parse(fs.readFileSync('content/banco-meta.json', 'utf8')) : { total: 0, concursos: [] };
const bancoSlug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const UF = { 'acre': 'AC', 'alagoas': 'AL', 'amapá': 'AP', 'amazonas': 'AM', 'bahia': 'BA', 'ceará': 'CE', 'distrito federal': 'DF', 'espírito santo': 'ES', 'goiás': 'GO', 'maranhão': 'MA', 'mato grosso do sul': 'MS', 'mato grosso': 'MT', 'minas gerais': 'MG', 'pará': 'PA', 'paraíba': 'PB', 'paraná': 'PR', 'pernambuco': 'PE', 'piauí': 'PI', 'rio de janeiro': 'RJ', 'rio grande do norte': 'RN', 'rio grande do sul': 'RS', 'rondônia': 'RO', 'roraima': 'RR', 'santa catarina': 'SC', 'são paulo': 'SP', 'sergipe': 'SE', 'tocantins': 'TO' };
const ufDe = s => { const k = Object.keys(UF).find(n => s.toLowerCase().startsWith(n)); return k ? [UF[k], s.slice(k.length)] : null; };
const bancoCurto = n => {
  let s = String(n)
    .replace(/^(Concurso P[úu]blico|Processo Seletivo( Simplificado)?|Exame|Sele[çc][ãa]o P[úu]blica)\s+(para|do|da|de|dos|das)\s+(o|a|os|as)?\s*/i, '')
    .replace(/\s+[–-]\s*$/, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/ do Munic[íi]pio d[eo] /i, ' de ');
  const nomesUF = Object.keys(UF).sort((x, y) => y.length - x.length).join('|');
  s = s.replace(new RegExp(`\\s(?:do|da|de) Estado (?:de |do |da )?(${nomesUF})\\b`, 'i'), (m, n) => ' ' + UF[n.toLowerCase()]);
  s = s.replace(new RegExp(`^(Secretaria .{4,40}?) (?:de|do|da) (${nomesUF})$`, 'i'), (m, a, n) => a + ' ' + UF[n.toLowerCase()]);
  const orgaos = [
    [/^Tribunal de Justi[çc]a (?:do Estado )?(?:de |do |da )?/i, 'TJ'], [/^Tribunal de Contas (?:do Estado )?(?:de |do |da )?/i, 'TCE'],
    [/^Defensoria P[úu]blica (?:do Estado )?(?:de |do |da )?/i, 'DPE'], [/^Minist[ée]rio P[úu]blico (?:do Estado )?(?:de |do |da )?/i, 'MP'],
    [/^Assembleia Legislativa (?:do Estado )?(?:de |do |da )?/i, 'Assembleia Legislativa'], [/^Pol[íi]cia Militar (?:do Estado )?(?:de |do |da )?/i, 'PM'],
    [/^Procuradoria[- ]Geral (?:do Estado )?(?:de |do |da )?/i, 'PGE']
  ];
  for (const [re, sig] of orgaos) {
    if (re.test(s)) {
      const resto = s.replace(re, ''); const uf = ufDe(resto);
      if (uf) {
        const resto2 = uf[1].replace(/\((?:TJ|TCE|DPE|MP|PM|PGE)[A-Z]{2,4}\)/g, '').replace(/\b(?:TJ|TCE|DPE|MP|PM|PGE)\s*-?\s*[A-Z]{2}\b|\b(?:TJ|TCE|DPE|MP|PGE)[A-Z]{2,4}\b/g, '')
          .replace(/^[\s–-]+|[\s–-]+$/g, '').replace(/\s+/g, ' ');
        return (sig.length <= 3 ? `${sig}-${uf[0]}` : `${sig} ${uf[0]}`) + (resto2 ? ' ' + resto2 : '');
      }
    }
  }
  s = s.replace(/^Tribunal Regional do Trabalho da (\d+)ª Regi[ãa]o(?: \(TRT-\d+\))?/i, 'TRT $1ª Região')
       .replace(/^Tribunal Regional Federal da (\d+)ª Regi[ãa]o/i, 'TRF $1ª Região')
       .replace(/^Prefeitura Municipal de /i, 'Prefeitura de ')
       .replace(/^Secretaria Municipal de Educa[çc][ãa]o (de|do|da) /i, 'Educação de ');
  const sig = s.match(/\s[–-]\s([A-ZÁÉÍÓÚÇ]{3,}[A-Z0-9-]*)\b(.*)$/);
  if (sig && s.length > 50) return (sig[1] + sig[2]).replace(/^([A-Z0-9-]+)\s*[–-]\s*/, '$1 ').trim();
  return s;
};
const corta = (s, n) => s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)).replace(/[\s,–-]+$/, '').replace(/\s+(de|do|da|dos|das|e|em|para|a|o)$/i, '');
const MATERIAS_GENERICAS = new Set(['Conhecimentos Específicos', 'Específicos', 'Geral', 'Avançados', 'Conhecimentos Básicos', 'Conhecimentos Gerais', 'Específicos Avançados', 'Conhecimentos Específicos Avançados', 'Legislação', 'Legislação Específica', 'Conhecimentos Complementares', 'Básicos']);
const bancoTitulos = new Set();
const bancoPaginas = [];
for (const c of BANCO.concursos) {
  const curto = bancoCurto(c.concurso);
  let mt = `Questões ${corta(curto, 44)} com gabarito (${c.banca}${c.ano ? ' ' + c.ano : ''})`;
  if (bancoTitulos.has(mt)) mt = corta(`Questões ${corta(curto, 30)} ${Object.keys(c.cargos)[0]}`, 56) + ` (${c.banca}${c.ano ? ' ' + c.ano : ''})`;
  bancoTitulos.add(mt);
  const cargos = Object.entries(c.cargos).sort((a, b) => b[1] - a[1]);
  const mats = Object.entries(c.materias).sort((a, b) => b[1] - a[1]);
  let desc = `${fmtInt(c.total)} questões reais da prova ${c.banca} ${c.ano || ''} de ${curto}, com gabarito definitivo. Treine por cargo e matéria, grátis.`;
  if (desc.length > 160) desc = `${fmtInt(c.total)} questões da prova ${c.banca} ${c.ano || ''} de ${corta(curto, 160 - 80)}, com gabarito definitivo. Treino grátis.`;
  const path = `/banco-de-questoes/${bancoSlug(c.slug)}`;
  bancoPaginas.push({ path, titulo: curto, ano: c.ano, total: c.total, banca: c.banca, mats });
  renderPage({
    path,
    title: `Questões da prova ${c.banca} ${c.ano || ''}: ${curto}`,
    metaTitle: mt,
    description: desc,
    kicker: `BANCO DE QUESTÕES · ${c.banca} ${c.ano || ''}`,
    lead: `${fmtInt(c.total)} questões reais de ${cargos.length} prova(s) do concurso de ${curto}, copiadas do caderno oficial publicado pela ${c.banca} e corrigidas pelo gabarito definitivo. Escolha o cargo e a matéria e resolva agora.`,
    keyFacts: [['Questões', fmtInt(c.total)], ['Banca', c.banca], ['Ano', String(c.ano || '—')], ['Cargos', fmtInt(cargos.length)]],
    body:
      `<section class="tool" aria-labelledby="bq-app"><h2 id="bq-app">Resolva as questões desta prova</h2><div data-banco-questoes data-bq-concurso="${esc(c.slug)}"></div>` +
      '<noscript><p>O banco de questões precisa de JavaScript para funcionar.</p></noscript></section>' +
      '<h2>Cargos com prova no banco</h2><ul>' + cargos.map(([n, t]) => `<li>${esc(n)}: ${fmtInt(t)} questões</li>`).join('') + '</ul>' +
      '<h2>Matérias cobradas</h2><ul>' + mats.slice(0, 30).map(([n, t]) => `<li>${esc(n)}: ${fmtInt(t)} questões</li>`).join('') + '</ul>' +
      `<h2>De onde vêm estas questões</h2><p>Do caderno de prova oficial e do gabarito definitivo publicados pela ${c.banca} na página pública do concurso. Questões anuladas e as que dependem de figura ficam de fora. Cada questão traz o link para o PDF oficial.</p>` +
      '<p>Para resolver sem limite e ter a explicação dos erros, conheça o <a href="/plus">Trilha Plus</a>. Veja também o <a href="/banco-de-questoes">banco completo</a>, o <a href="/ferramentas/caderno-de-erros">caderno de erros</a>, as <a href="/apostilas-para-concurso">apostilas com audiobook</a> e os <a href="/concursos">concursos abertos</a>.</p>',
    faq: [
      [`As questões de ${corta(curto, 60)} são da prova real?`, `Sim. Vêm do caderno de prova oficial publicado pela ${c.banca}, com a resposta do gabarito definitivo.`],
      ['Quantas questões posso resolver de graça?', 'Dez por dia, sem cadastro. No Trilha Plus não há limite.']
    ],
    styles: ['/ferramentas.css', '/banco-questoes.css'],
    scripts: ['/banco-questoes.js'],
    trail: [['Banco de questões', '/banco-de-questoes']],
    priority: '0.6',
    /* 21/12/2026: as questões só aparecem com JavaScript e o HTML é contagem
       + texto padrão (~45% igual entre as 159 páginas). Em 91 dias deram 248
       impressões e 4 cliques. Ficam no ar para quem chega pelo hub, mas fora
       do índice e do sitemap até terem questões no HTML. */
    noindex: true
  });
}
// por matéria
const bancoMaterias = {};
for (const p of bancoPaginas) for (const [m, t] of p.mats) {
  if (MATERIAS_GENERICAS.has(m) || m.length < 4) continue;
  // só nome de matéria limpo vira página: sem número, sem bloco, sem lista longa de disciplinas
  if (m.length > 60 || /^[\d(=.,-]/.test(m) || /^(Bloco|M[óo]dulo|Parte|Prova|Eixo|Conte[úu]do)\b/i.test(m) || (m.match(/[,/]/g) || []).length >= 2 || !/[A-Za-zÀ-ÿ]{4,}/.test(m)) continue;
  const k = bancoSlug(m).replace('logico-e-matematico', 'logico-matematico');
  const e = (bancoMaterias[k] = bancoMaterias[k] || { total: 0, provas: [], nomes: {} });
  e.total += t; e.nomes[m] = (e.nomes[m] || 0) + t;
  const ja = e.provas.find(x => x[0] === p);
  if (ja) ja[1] += t; else e.provas.push([p, t]);
}
for (const e of Object.values(bancoMaterias)) e.nome = Object.entries(e.nomes).sort((a, b) => b[1] - a[1])[0][0];
const bancoMateriaPaginas = [];
for (const [k, v] of Object.entries(bancoMaterias).filter(([, v]) => v.total >= 100).sort((a, b) => b[1].total - a[1].total)) {
  const m = v.nome;
  const path = `/banco-de-questoes/materia/${k}`;
  bancoMateriaPaginas.push({ path, m, total: v.total });
  let desc = `${fmtInt(v.total)} questões de ${m} de provas oficiais de concursos, com gabarito definitivo. Resolva grátis por concurso e cargo.`;
  if (desc.length > 160) desc = corta(desc, 157) + '.';
  renderPage({
    path,
    title: `Questões de ${m} para concursos, com gabarito oficial`,
    metaTitle: corta(`Questões de ${m} de concursos com gabarito`, 70),
    description: desc,
    kicker: 'BANCO DE QUESTÕES · MATÉRIA',
    lead: `${fmtInt(v.total)} questões de ${m} tiradas de ${v.provas.length} provas oficiais. Escolha a prova abaixo e filtre pela matéria para treinar.`,
    keyFacts: [['Questões', fmtInt(v.total)], ['Provas', fmtInt(v.provas.length)], ['Gabarito', 'Definitivo, da banca'], ['Grátis', '10 por dia']],
    body:
      '<h2>Provas com questões de ' + esc(m) + '</h2><ul>' +
      v.provas.sort((a, b) => b[1] - a[1]).map(([p, t]) => `<li><a href="${p.path}">${esc(p.titulo)} (${p.banca} ${p.ano || ''})</a>: ${fmtInt(t)} questões</li>`).join('') + '</ul>' +
      '<h2>Como treinar</h2><p>Abra a prova, escolha o cargo e selecione a matéria no filtro. No treino o gabarito oficial aparece a cada resposta; no simulado, 20 questões com cronômetro. Errou? Veja a explicação da resposta. Sem limite no <a href="/plus">Trilha Plus</a>.</p>' +
      '<p>Veja também o <a href="/banco-de-questoes">banco completo</a>, o <a href="/ferramentas/caderno-de-erros">caderno de erros</a> e as <a href="/apostilas-para-concurso">apostilas com audiobook</a>.</p>',
    faq: [[`As questões de ${m} são de provas reais?`, 'Sim. Todas vêm de cadernos de prova oficiais, com o gabarito definitivo da banca.']],
    trail: [['Banco de questões', '/banco-de-questoes']],
    priority: '0.6',
    /* 21/12/2026: as questões só aparecem com JavaScript e o HTML é contagem
       + texto padrão (~45% igual entre as 159 páginas). Em 91 dias deram 248
       impressões e 4 cliques. Ficam no ar para quem chega pelo hub, mas fora
       do índice e do sitemap até terem questões no HTML. */
    noindex: true
  });
}
const bancoIndiceHtml = BANCO.concursos.length ?
  '<h2>Provas no banco</h2><ul class="bq-indice">' + bancoPaginas.map(p => `<li><a href="${p.path}">${esc(p.titulo)}</a> (${p.banca} ${p.ano || ''}) · ${fmtInt(p.total)} questões</li>`).join('') + '</ul>' +
  '<h2>Questões por matéria</h2><ul class="bq-indice">' + bancoMateriaPaginas.map(p => `<li><a href="${p.path}">${esc(p.m)}</a> · ${fmtInt(p.total)} questões</li>`).join('') + '</ul>' : '';

renderPage({
  path: '/banco-de-questoes',
  title: 'Banco de questões de concursos com provas oficiais e gabarito definitivo',
  metaTitle: 'Banco de questões de concurso grátis: provas oficiais FGV',
  description: 'Resolva questões reais de concursos, tiradas das provas oficiais publicadas pela banca, com gabarito definitivo, treino e simulado. 10 por dia grátis.',
  kicker: 'BANCO DE QUESTÕES · PROVAS OFICIAIS',
  lead: 'Questões reais de concursos já aplicados, copiadas do caderno de prova oficial que a própria banca publica, com o gabarito definitivo. Treine por concurso, cargo e matéria ou faça um simulado com cronômetro.',
  keyFacts: [['Questões no banco', '<span data-bq-total>—</span>'], ['Origem', 'Cadernos de prova e gabaritos oficiais'], ['Grátis', '10 respostas por dia, sem cadastro'], ['Trilha Plus', 'Questões sem limite e 60 explicações por mês']],
  body:
    '<section class="tool" aria-labelledby="bq-app"><h2 id="bq-app">Resolva agora</h2><div data-banco-questoes></div>' +
    '<noscript><p>O banco de questões precisa de JavaScript para funcionar.</p></noscript></section>' +
    '<h2>De onde vêm as questões</h2>' +
    '<p>Cada questão sai do caderno de prova oficial que a banca publica na página pública do concurso, e a resposta vem do gabarito definitivo, já com os recursos julgados. Questões anuladas ficam de fora, assim como as que dependem de figura ou gráfico, até que possamos mostrá-las do jeito da prova. Abaixo de cada questão há o link para o PDF oficial e para a página do concurso.</p>' +
    '<p>Prova de concurso público é ato oficial e não tem proteção de direito autoral (Lei 9.610/1998, art. 8º, inciso I). Textos de apoio são reproduzidos como aparecem na prova, com a referência que a própria prova traz. A organização, a classificação por matéria e as explicações são do Trilha Aprova; não copiamos bancos de outras plataformas.</p>' +
    '<h2>Treino ou simulado</h2>' +
    '<p>No treino você vê o gabarito oficial a cada resposta. No simulado, 20 questões seguidas com cronômetro e o resultado por matéria no fim. Errou? Veja o raciocínio por trás do gabarito e onde sua alternativa falhou. Anote o erro no <a href="/ferramentas/caderno-de-erros">caderno de erros</a> para ele voltar na revisão.</p>' +
    '<h2>Grátis e Trilha Plus</h2>' +
    '<p>Sem cadastro, você responde 10 questões por dia. No <a href="/plus">Trilha Plus</a> (R$ 24,90 por mês) não há limite de questões, e você tem 60 explicações, 20 correções de redação por mês e o caderno de erros em todos os aparelhos.</p>' +
    '<h2>Pedido de remoção</h2>' +
    '<p>É autor de um texto de apoio ou representa a banca e quer que algum conteúdo saia do banco? Escreva pelo <a href="/contato">atendimento</a> indicando a questão; removemos o conteúdo indicado.</p>' + bancoIndiceHtml,
  faq: [
    ['As questões são reais?', 'Sim. Todas vêm do caderno de prova oficial publicado pela banca, com a resposta do gabarito definitivo.'],
    ['Preciso me cadastrar?', 'Não. São 10 respostas grátis por dia sem cadastro. Para resolver sem limite, assine o Trilha Plus.'],
    ['De quais bancas são as questões?', 'Começamos pelas provas da FGV, que publica os cadernos e os gabaritos definitivos na página de cada concurso. Outras bancas entram à medida que publicam as provas.'],
    ['Como conferir a explicação de uma questão?', 'Ela parte do gabarito oficial, mas pode errar. Use como apoio e confira no material de estudo.']
  ],
  styles: ['/ferramentas.css', '/banco-questoes.css'],
  scripts: ['/banco-questoes.js'],
  trail: [['Ferramentas', '/ferramentas']],
  priority: '0.8'
});

renderPage({
  path: '/plus',
  title: 'Trilha Plus: caderno de erros sincronizado e 20 correções de redação por mês',
  metaTitle: 'Trilha Plus | Correção de redação e questões para concursos',
  description: 'Treine para concursos com 20 correções de redação e 60 explicações de questões por mês. Veja sua nota por critério e revise os erros por R$ 24,90/mês.',
  kicker: 'TRILHA PLUS · ASSINATURA MENSAL',
  lead: 'Resolva questões de provas anteriores sem limite e entenda seus erros. A cada mês, o Trilha Plus inclui 60 explicações de questões e 20 correções de redação com nota por critério. As apostilas são vendidas à parte, em pagamento único.',
  keyFacts: [['Preço', 'R$ 24,90 por mês'], ['Redação', '20 correções por mês'], ['Caderno de erros', 'Sincronizado em todos os aparelhos'], ['Cancelamento', 'Quando quiser, nesta página']],
  body:
    '<h2>O que vem no Plus</h2>' +
    '<div class="plus-grid">' +
    '<article class="plus-card"><span class="plus-tag">Redação</span><h3>20 correções por mês</h3><p>Mande a foto da redação escrita à mão, um PDF ou o texto. Em menos de um minuto: nota por critério, cada erro com a correção, dicas para o próximo texto e uma versão reescrita para baixar. <a href="/corretor">Abrir o corretor →</a></p></article>' +
    '<article class="plus-card"><span class="plus-tag">Questões</span><h3>60 explicações de questões por mês</h3><p>Errou e não entendeu? Cole o enunciado e as alternativas para entender o gabarito e descobrir qual conceito revisar. <a href="/ferramentas/caderno-de-erros#explicacao">Explicar uma questão →</a></p></article>' +
    '<article class="plus-card"><span class="plus-tag">Caderno de erros</span><h3>O mesmo caderno em todos os aparelhos</h3><p>O erro anotado no celular entra na fila de revisão do computador, e a trilha do dia dos dois aparelhos conta os mesmos erros. O que você já anotou sobe junto na primeira vez. <a href="/ferramentas/caderno-de-erros">Abrir o caderno →</a></p></article>' +
    '</div>' +
    '<h2>Grátis × Plus</h2>' +
    '<div class="plus-table"><table><thead><tr><th></th><th>Grátis</th><th>Trilha Plus</th></tr></thead><tbody>' +
    '<tr><td>Correção de redação</td><td>1 por mês</td><td><b>20 por mês</b></td></tr>' +
    '<tr><td>Caderno de erros</td><td>Em um aparelho</td><td><b>Em todos, sincronizado</b></td></tr>' +
    '<tr><td>Banco de questões de provas oficiais</td><td>10 por dia</td><td><b>Sem limite</b></td></tr>' +
    '<tr><td>Explicação de questão</td><td>3 por mês</td><td><b>60 por mês</b></td></tr>' +
    '<tr><td>Cronograma, edital verticalizado, trilha do dia e calculadora</td><td>Grátis</td><td>Grátis</td></tr>' +
    '<tr><td>Preço</td><td>R$ 0</td><td><b>R$ 24,90 por mês</b></td></tr>' +
    '</tbody></table></div>' +
    '<section class="tool-assinatura plus-assinar" id="assinar" data-assinatura data-assinatura-sempre data-assinatura-slug="trilha-plus" aria-labelledby="assinatura-titulo"><div data-assinatura-oferta>' +
    '<h2 id="assinatura-titulo">Assinar o Trilha Plus</h2><p>R$ 24,90 por mês, no cartão. A chave de acesso chega no seu e-mail: abra o link uma vez em cada aparelho. Não há senha.</p>' +
    '<form data-assinatura-form novalidate><label for="assinatura-email">E-mail para receber a chave</label><input id="assinatura-email" data-assinatura-email type="email" name="email" autocomplete="email" inputmode="email" placeholder="voce@exemplo.com" required>' +
    '<button type="submit" class="tool-button" data-assinatura-botao>Assinar por R$ 24,90 por mês</button></form><p class="tool-erro" data-assinatura-erro role="alert" hidden></p>' +
    '<p class="tool-note">Cancele quando quiser aqui mesmo: o Plus continua valendo até o fim do mês já pago, e o seu caderno não é apagado.</p></div>' +
    '<div data-assinatura-palco hidden><div data-assinatura-stripe></div></div></section>' +
    '<section class="plus-conta" id="minha-assinatura" hidden><h2>Minha assinatura</h2><p class="plus-situacao" role="status"></p><button type="button" class="plus-cancelar" hidden>Cancelar a renovação</button><p class="plus-msg" role="status"></p></section>' +
    '<h2>Comprou uma apostila? Você ganha 30 dias de Plus</h2><p>Na sua área do aluno aparece o botão para liberar 30 dias de Trilha Plus, uma vez por compra, sem cartão.</p>' +
    disclaimer,
  faq: [
    { q: 'A apostila também vira assinatura?', a: 'Não. A apostila continua com pagamento único e acesso ao PDF e ao audiobook. O Trilha Plus é só para os serviços de todo dia: correção de redação e caderno de erros sincronizado.' },
    { q: 'Como cancelo?', a: 'Nesta página, em Minha assinatura, no aparelho em que você abriu o link do e-mail. A renovação para na hora e o Plus continua valendo até o fim do mês já pago.' },
    { q: 'O que acontece com o meu caderno se eu cancelar?', a: 'Ele continua no seu aparelho, inteiro. O que para é a sincronização; o que estava guardado não é apagado e volta se você assinar de novo.' },
    { q: 'As correções que sobram acumulam?', a: 'Não. São 20 por mês e elas renovam no dia 1º.' },
    { q: 'Quem não assina pode corrigir redação?', a: 'Pode: 1 correção grátis por mês, para conhecer. O Curso de Redação também inclui 60 correções.' }
  ],
  styles: ['/ferramentas.css', '/plus.css'],
  scripts: ['/assinatura-checkout.js', '/plus.js'],
  trail: [['Ferramentas', '/ferramentas']],
  priority: '0.8'
});

/* Simulados avulsos (13/11/2026, pedido do André): 5 simulados por R$ 15,99, amostra de 10 páginas
   com marca d'água em pop-up (com download) e entrega pela mesma área de acesso. */
function simuladoCard(s) {
  const ap = catalog[s.storefront.apostila] || {};
  const k = (ap.storefront && ap.storefront.concurso) || {};
  const page = '/simulados/' + s.slug;
  return `<article class="sim-card"><a class="sim-cover" href="${page}" aria-label="Ver ${esc(s.shortName)}"><img src="${esc(s.storefront.cover3d)}" alt="Capa do caderno ${esc(s.shortName)}" width="200" height="250" loading="lazy" decoding="async"></a>` +
    `<div class="sim-body"><span class="ac-local">${esc(k.local || '')}${s.examBoard ? ' · ' + esc(s.examBoard) : ''}</span>` +
    `<h3><a href="${page}">${esc(s.storefront.provas)} Simulados · ${esc(k.cargo || s.shortName)}</a></h3>` +
    `<div class="sim-tiles"><div><strong>${esc(s.storefront.provas)}</strong><small>provas</small></div><div><strong>${esc(s.storefront.questoes)}</strong><small>questões</small></div><div><strong>${esc(s.storefront.paginas)}</strong><small>páginas</small></div></div>` +
    `<ul class="sim-list"><li>Formato da prova, 4 alternativas</li><li>Gabarito comentado</li><li>Questões inéditas</li></ul>` +
    `<div class="sim-buy"><span class="ac-price">${brl(s.priceCents)}</span><div class="sim-btns"><a class="ac-espiar" href="${esc(s.storefront.sample)}" data-espiar="${esc(s.storefront.sample)}" data-titulo="${esc(s.shortName)}">👁 Ver amostra</a><a class="ac-comprar" href="/comprar?produto=${s.slug}">⚡ Comprar</a></div></div></div></article>`;
}

for (const s of simulados) {
  const path = '/simulados/' + s.slug;
  const url = ORIGIN + path;
  const ap = catalog[s.storefront.apostila] || {};
  const k = (ap.storefront && ap.storefront.concurso) || {};
  const comp = [['Língua Portuguesa', 10, 3], ['Raciocínio Lógico-Matemático', 5, 1], ['Realidade de Goiás e de Aparecida de Goiânia', 5, 1], ['Conhecimentos Específicos', 30, 2]];
  const productNode = {
    '@type': 'Product', '@id': url + '#product', name: s.name, description: s.description, image: [absoluteImageUrl(s.storefront.cover3d)],
    sku: s.slug, category: s.category, inLanguage: 'pt-BR', brand: { '@type': 'Brand', name: 'Trilha Aprova' },
    offers: { '@type': 'Offer', '@id': url + '#offer', url, price: money(s.priceCents), priceCurrency: 'BRL', availability: 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition', seller: { '@id': ORIGIN + '/#organization' }, shippingDetails: DIGITAL_SHIPPING, hasMerchantReturnPolicy: RETURN_POLICY }
  };
  renderPage({
    path,
    title: `${s.storefront.provas} simulados ${k.cargo || ''} ${k.local ? '— ' + k.local.replace('/GO', '') : ''} 2026`.replace(/\s+/g, ' ').trim(),
    metaTitle: `5 Simulados PE-I Pedagogia Aparecida de Goiânia | Trilha Aprova`,
    description: `5 simulados para PE-I Pedagogia de Aparecida de Goiânia (Verbena/UFG): 250 questões inéditas comentadas por ${brl(s.priceCents)}. Amostra grátis em PDF.`,
    kicker: 'SIMULADOS AVULSOS · ' + (s.examBoard || ''),
    lead: `Treine no formato da prova: ${s.storefront.provas} simulados completos de 50 questões, na mesma distribuição e com os mesmos pesos do edital, com cartão-resposta e comentário de cada questão. São ${s.storefront.questoes} questões inéditas, diferentes das que vêm na apostila.`,
    keyFacts: [['Simulados', s.storefront.provas + ' provas completas'], ['Questões', s.storefront.questoes + ' inéditas'], ['Formato', '4 alternativas · pesos do edital'], ['Preço', brl(s.priceCents)]],
    body:
      `<section class="sim-hero"><a href="${esc(s.storefront.sample)}" data-espiar="${esc(s.storefront.sample)}" data-titulo="${esc(s.shortName)}"><img src="${esc(s.storefront.cover3d)}" alt="Capa do caderno ${esc(s.shortName)}" width="300" height="375" loading="eager" decoding="async"></a>` +
      `<div><p class="sim-hero-price">${brl(s.priceCents)}<small>pagamento único · PDF liberado na hora</small></p>` +
      `<a class="ac-comprar sim-hero-buy" href="/comprar?produto=${s.slug}">⚡ Comprar os ${s.storefront.provas} simulados</a>` +
      `<a class="ac-espiar sim-hero-sample" href="${esc(s.storefront.sample)}" data-espiar="${esc(s.storefront.sample)}" data-titulo="${esc(s.shortName)}">👁 Ver amostra grátis (10 páginas)</a>` +
      `<ul class="sim-list">${s.proofPoints.map(x => '<li>' + esc(x) + '</li>').join('')}</ul></div></section>` +
      '<h2>Como é cada simulado</h2><table class="ac-table sim-table"><thead><tr><th>Área</th><th>Questões</th><th>Peso</th><th>Pontos</th></tr></thead><tbody>' +
      comp.map(([a, q, w]) => `<tr><td>${esc(a)}</td><td>${q}</td><td>${w}</td><td>${q * w}</td></tr>`).join('') +
      '<tr><td><b>Total</b></td><td><b>50</b></td><td></td><td><b>100</b></td></tr></tbody></table>' +
      '<p>A nota mínima na prova objetiva é 50 pontos. Cada simulado traz capa, cartão-resposta, as 50 questões separadas por área, gabarito rápido e a resolução comentada de cada questão, explicando por que a alternativa certa está certa.</p>' +
      (ap.slug ? `<h2>Para estudar a teoria</h2><p>Os simulados treinam a prova. A teoria de todo o edital, a redação, a legislação e o audiobook estão na <a href="/apostilas/${ap.slug}">apostila ${esc(ap.shortName)}</a>, que já traz outros 2 simulados — as ${s.storefront.questoes} questões deste caderno são diferentes das da apostila.</p>` : '') +
      disclaimer,
    faq: [
      { q: 'Como recebo os simulados?', a: 'Assim que o pagamento é confirmado, o PDF é liberado na sua área de acesso e o link chega no seu e-mail. Você pode ler on-line ou baixar.' },
      { q: 'As questões são as mesmas da apostila?', a: `Não. São ${s.storefront.questoes} questões inéditas, escritas a partir do conteúdo programático do edital e conferidas na legislação vigente, diferentes dos 2 simulados que acompanham a apostila.` },
      { q: 'Os simulados são da banca?', a: 'Não. É material independente da Trilha Aprova, sem vínculo com a Prefeitura ou com o Instituto Verbena/UFG. As questões seguem o formato, a distribuição e os pesos previstos no edital.' },
      { q: 'Posso ver antes de comprar?', a: 'Sim. A amostra grátis tem 10 páginas do Simulado 01, com questões, cartão-resposta e resoluções comentadas, e pode ser baixada em PDF.' }
    ],
    nodes: [productNode],
    styles: ['/apostila-cards.css'],
    scripts: ['/apostila-cards.js'],
    trail: [['Apostilas', '/apostilas-para-concurso']],
    image: s.storefront.cover3d,
    images: [s.storefront.cover3d],
    priority: '0.8',
    markdownPath: path + '.md'
  });
  writeMarkdownMirror(path, [
    `# ${s.name}`,
    '',
    `> ${s.description}`,
    '',
    `- **URL canônica:** ${url}`,
    `- **Preço:** ${brl(s.priceCents)} (pagamento único)`,
    `- **Provas:** ${s.storefront.provas} simulados completos (${s.storefront.questoes} questões inéditas comentadas)`,
    `- **Banca de referência:** ${s.examBoard || 'Conforme edital'}`,
    '',
    '## Destaques',
    ...s.proofPoints.map(x => `- ${x}`)
  ].join('\n'));
}

/* Caderno de simulados depois da prova: mesmo endereço, sem compra, como as apostilas encerradas. */
for (const s of simuladosEncerrados) {
  const path = '/simulados/' + s.slug;
  const sf = s.storefront;
  const ap = catalog[sf.apostila];
  const iso = (s.exam && s.exam.date) || '';
  const motivo = iso && iso < BUILD_DATE ? `A prova estava marcada para ${cn.brDate(iso)}.` : 'Este caderno saiu de venda.';
  const temAmostra = sf.sample && fs.existsSync('public' + sf.sample);
  const lead = `${s.shortName}: ${motivo} Esta página guarda como era o caderno, com ${sf.provas} provas e ${sf.questoes} questões comentadas no formato do edital${temAmostra ? ', e a amostra grátis continua disponível' : ''}.`;
  const situacao = [['Situação', 'Concurso encerrado — caderno fora de venda'], ['Concurso', s.contest], ['Banca', s.examBoard], ['Conteúdo', `${sf.provas} provas · ${sf.questoes} questões`]];
  renderPage({
    path,
    title: s.shortName + ' — concurso encerrado',
    metaTitle: cortaMeta(`${s.shortName} (encerrado)`, 54).replace(/\.$/, '') + ' | Trilha Aprova',
    description: cortaMeta(`${s.shortName}: formato da prova ${s.examBoard}, ${sf.questoes} questões em ${sf.provas} simulados${temAmostra ? ' e amostra grátis em PDF' : ''}. Concurso encerrado.`, 158),
    kicker: 'SIMULADOS · CONCURSO ENCERRADO',
    lead,
    keyFacts: situacao,
    body:
      `<section class="sim-hero"><img src="${esc(sf.cover3d)}" alt="Capa do caderno ${esc(s.shortName)}, edição encerrada" width="300" height="375" loading="eager" decoding="async">` +
      `<div><ul class="sim-list">${s.proofPoints.filter(x => !/liberado na hora/i.test(x)).map(x => '<li>' + esc(x) + '</li>').join('')}</ul>` +
      (temAmostra ? `<a class="ac-espiar sim-hero-sample" href="${esc(sf.sample)}" data-espiar="${esc(sf.sample)}" data-titulo="${esc(s.shortName)}">👁 Ver amostra grátis</a>` : '') + '</div></section>' +
      (ap ? `<h2>Sobre o concurso</h2><p>Veja banca, vagas, salário e matérias em <a href="/apostilas/${ap.slug}">${esc(ap.shortName)}</a>.</p>` : '') +
      '<p><a href="/apostilas-para-concurso">Ver apostilas de concursos abertos</a> · <a href="/entrega-e-acesso">Já comprei: como acessar</a></p>' + disclaimer,
    faq: [
      { q: 'Este caderno de simulados ainda está à venda?', a: `Não. ${motivo} A página continua no ar como registro.` },
      { q: 'Quem comprou continua com acesso?', a: 'Sim. O PDF continua liberado na área individual do comprador, com download.' }
    ],
    nodes: [],
    styles: ['/apostila-cards.css'],
    scripts: ['/apostila-cards.js'],
    trail: [['Apostilas', '/apostilas-para-concurso']],
    image: sf.cover3d,
    images: [sf.cover3d],
    priority: '0.5',
    markdownPath: path + '.md'
  });
  writeMarkdownMirror(path, [`# ${s.name} (concurso encerrado)`, '', `> ${lead}`, '', `- **URL canônica:** ${ORIGIN + path}`,
    ...situacao.map(([a, b]) => `- **${a}:** ${b}`), '', '## Destaques', ...s.proofPoints.map(x => `- ${x}`)].join('\n'));
}

/* ------------------------------------------------------------------ *
 * Hub do catálogo + hubs taxonômicos (Banca, Área, Estado, Escolaridade)
 * ------------------------------------------------------------------ */

const hubChipList = (hubs, currentPath = '') =>
  '<ul class="hub-chips">' +
  hubs.map(h => h.path === currentPath
    ? `<li><span class="hub-chip-active">${esc(h.label)}${h.items.length ? ` <small>(${h.items.length})</small>` : ''}</span></li>`
    : `<li><a href="${h.path}">${esc(h.label)}${h.items.length ? ` <small>(${h.items.length})</small>` : ''}</a></li>`).join('') +
  '</ul>';

const catalogDirectoryHtml = (currentPath = '') =>
  '<nav class="hub-nav" aria-label="Filtrar apostilas por categoria">' +
  `<div class="hub-nav-group"><span class="hub-nav-label">Por área / carreira</span>${hubChipList(taxonomy.areaHubs, currentPath)}</div>` +
  `<div class="hub-nav-group"><span class="hub-nav-label">Por banca organizadora</span>${hubChipList(taxonomy.boardHubs, currentPath)}</div>` +
  `<div class="hub-nav-group"><span class="hub-nav-label">Por estado / abrangência</span>${hubChipList(taxonomy.stateHubs, currentPath)}</div>` +
  `<div class="hub-nav-group"><span class="hub-nav-label">Por escolaridade</span>${hubChipList(taxonomy.levelHubs, currentPath)}</div>` +
  '</nav>';

const boardNamesSummary = taxonomy.boardHubs.filter(b => b.items.length).map(b => b.label).join(', ');
const stateNamesSummary = taxonomy.stateHubs.filter(s => s.items.length && s.slug !== 'nacional').map(s => s.label).join(', ');

renderPage({
  path: '/apostilas-para-concurso',
  title: 'Apostilas para Concursos Públicos em PDF e Audiobook',
  metaTitle: 'Apostilas para concurso por cargo e banca | PDF e audiobook',
  description: `Apostilas para concursos por cargo e banca a partir de ${brl(MIN_PRICE)}. Compare o sumário com o edital e estude com PDF, questões comentadas e audiobook.`,
  kicker: 'CATÁLOGO COMPLETO',
  lead: `Escolha o cargo e confira se a banca e as disciplinas correspondem ao seu edital. Nas edições pré-edital, consulte as referências usadas na preparação. Cada apostila inclui PDF, questões comentadas e audiobook em capítulos, a partir de ${brl(MIN_PRICE)} em pagamento único.`,
  keyFacts: [
    ['Apostilas disponíveis', `${products.length} títulos ativos`],
    ['Preço por apostila', `a partir de ${brl(MIN_PRICE)} — pagamento único`],
    ['Bancas cobertas', boardNamesSummary],
    ['Formatos incluídos', 'PDF completo, resumo em áudio e audiobook em capítulos'],
    ['Entrega', 'Digital e imediata após confirmação do pagamento, em todo o Brasil']
  ],
  body:
    '<h2>Navegue por banca, área, estado ou escolaridade</h2>' +
    catalogDirectoryHtml('/apostilas-para-concurso') +
    '<h2>Todas as apostilas disponíveis</h2>' +
    '<div class="ac-grid">' + products.map(p => apostilaCard(p)).join('') + '</div>' +
    '<h2>O que vem em cada apostila</h2><ul><li>PDF com o conteúdo organizado por assunto.</li><li>Resumo em áudio para revisão rápida.</li><li>Audiobook em português brasileiro dividido em capítulos por assunto.</li><li>Questões comentadas e simulados no estilo da banca.</li><li>Acesso individual online e para download, recuperável pelo e-mail da compra.</li></ul>' +
    '<h2>Comprar apostila para concurso: como funciona</h2><p>Para comprar apostila para concurso na Trilha Aprova, escolha a apostila do seu cargo, clique em comprar e pague por Pix ou cartão. A apostila para concurso em PDF e o audiobook são liberados na hora, na sua área individual, sem frete e sem assinatura. Antes de comprar, confira o cargo, a edição e as matérias do sumário.</p>' +
    '<h2>Apostila para concurso em PDF ou impressa?</h2><p>A apostila para concurso em PDF chega na hora, pode ser lida no celular, no computador ou impressa, e é atualizada mais rápido quando o edital muda. Na Trilha Aprova, toda apostila para concurso público vem em PDF com audiobook, para estudar também no trânsito ou na academia.</p>' +
    '<h2>Como escolher a apostila certa</h2><p>Escolha sempre pelo cargo, órgão e banca do seu edital. Se o seu edital ainda não foi publicado ou se você quer reforçar a base comum à maioria das provas, comece pelas <a href="/apostilas/area/materias-basicas-e-redacao">apostilas de matérias básicas e redação</a>. Em caso de dúvida, leia o guia completo sobre <a href="/apostila-para-concurso-como-escolher">como escolher a apostila certa para concurso</a> e use nossas <a href="/ferramentas">ferramentas gratuitas de estudo</a>.</p>' +
    '<h2>Guias regionais — Baixada Santista</h2><ul class="city-links">' + cityLinks + '</ul>' +
    disclaimer,
  styles: ['/apostila-cards.css'],
  scripts: ['/apostila-cards.js'],
  faq: [
    { q: 'Onde comprar apostila para concurso?', a: `Na Trilha Aprova, em ${ORIGIN.replace('https://', '')}: escolha pelo cargo e pela banca. A apostila vem em PDF com audiobook e questões comentadas, custa a partir de ${brl(MIN_PRICE)} em pagamento único e é liberada na hora após o Pix ou o cartão.` },
    { q: 'Qual apostila para concurso comprar?', a: 'A do seu cargo e do edital em vigor. Confira se a apostila traz a banca, as disciplinas e os pesos do edital publicado; na Trilha Aprova, cada página mostra o edital usado, o número de páginas, de questões e o sumário antes da compra.' },
    { q: 'Apostila para concurso em PDF vale a pena?', a: 'Sim, quando é feita pelo edital: o PDF chega na hora, custa menos que a impressa, pode ser impresso em casa e é atualizado mais rápido. As apostilas da Trilha Aprova também incluem audiobook e simulados no formato da banca.' },
    { q: 'Quantas apostilas a Trilha Aprova tem hoje?', a: `Atualmente ${products.length} apostilas ativas cobrindo concursos nacionais e estaduais (${stateNamesSummary}), organizadas por banca (${boardNamesSummary}), área e escolaridade. Novos materiais entram continuamente conforme novos editais são publicados.` },
    { q: 'As apostilas são vendidas por assinatura?', a: `Não. Cada apostila é uma compra única, a partir de ${brl(MIN_PRICE)}, sem mensalidade e sem renovação automática.` },
    { q: 'Recebo em quanto tempo depois de comprar?', a: 'Imediatamente após a confirmação do pagamento. A área individual com o PDF completo e os áudios é liberada automaticamente e o link também chega no seu e-mail.' },
    { q: 'Vocês entregam em todo o Brasil?', a: 'Sim. Como a entrega é 100% digital (PDF + audiobook para ouvir online ou baixar), o material fica disponível em qualquer cidade do Brasil, sem frete e sem espera.' }
  ],
  nodes: [{
    '@type': 'ItemList',
    '@id': ORIGIN + '/apostilas-para-concurso#list',
    name: 'Apostilas para Concursos Públicos em PDF e Audiobook',
    numberOfItems: products.length,
    itemListElement: products.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: ORIGIN + '/apostilas/' + p.slug,
      name: p.shortName
    }))
  }],
  priority: '0.9',
  images: products.map(p => p.storefront.cover3d)
});

/* Índice de bancas (/apostilas-por-banca) */
renderPage({
  path: '/apostilas-por-banca',
  title: 'Apostilas para Concursos por Banca Organizadora',
  metaTitle: 'Apostilas por Banca: FGV, VUNESP, Cebraspe, FCC | Trilha Aprova',
  description: 'Escolha sua apostila em PDF com audiobook pela banca organizadora do concurso: FGV, VUNESP, Cebraspe, FCC, Verbena, ITAME, Quadrix, IBAM e mais.',
  kicker: 'CATÁLOGO POR BANCA',
  lead: `Cada banca cobra a mesma disciplina de um jeito diferente. Reunimos nossas ${products.length} apostilas digitais organizadas pelas principais bancas organizadoras do Brasil para você treinar no estilo exato da sua prova.`,
  keyFacts: [
    ['Bancas com hub dedicado', String(taxonomy.boardHubs.length)],
    ['Principais organizadoras', boardNamesSummary],
    ['Formatos', 'PDF completo + questões comentadas + audiobook incluso'],
    ['Preço', `a partir de ${brl(MIN_PRICE)} — pagamento único`]
  ],
  body:
    '<h2>Escolha a banca do seu concurso</h2>' +
    `<div class="product-grid">${taxonomy.boardHubs.map(b =>
      `<article class="product-card"><h3><a href="${b.path}">Banca ${esc(b.fullName)}</a></h3><p>${esc(b.intro)}</p><p><strong>${b.items.length ? b.items.length + ' apostilas disponíveis' : 'Edições encerradas'}</strong> · <a href="${b.path}">Ver apostilas ${esc(b.label)} →</a></p></article>`
    ).join('')}</div>` +
    '<h2>Explore também por área, estado ou escolaridade</h2>' +
    catalogDirectoryHtml('/apostilas-por-banca') +
    '<p>Quer entender como adaptar o estudo ao perfil da organizadora? Leia <a href="/como-estudar-para-concurso-do-zero">como estudar para concurso público do zero</a> e confira nossas <a href="/materias">matérias sobre método de estudo</a>.</p>' +
    disclaimer,
  faq: [
    { q: 'Por que escolher a apostila pela banca organizadora?', a: 'Porque a mesma matéria muda de cobrança conforme a banca: FGV prioriza casos práticos e interpretação, VUNESP e FCC valorizam letra de lei e gramática normativa, e Cebraspe trabalha muito com julgamento preciso de itens.' },
    { q: 'E se a banca do meu concurso ainda não foi definida?', a: 'Comece pelas apostilas pré-edital ou pelas apostilas de matérias básicas e redação, usando a banca do último concurso apenas como referência inicial até a publicação do novo edital.' },
    { q: 'As apostilas por banca incluem audiobook?', a: 'Sim. Todas as apostilas do catálogo vêm com PDF completo, questões comentadas, resumo em áudio e audiobook em capítulos em português brasileiro.' }
  ],
  nodes: [{
    '@type': 'ItemList',
    '@id': ORIGIN + '/apostilas-por-banca#list',
    name: 'Apostilas por Banca Organizadora',
    numberOfItems: taxonomy.boardHubs.length,
    itemListElement: taxonomy.boardHubs.map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: ORIGIN + b.path,
      name: `Apostilas banca ${b.fullName}`
    }))
  }],
  trail: [['Apostilas', '/apostilas-para-concurso']],
  priority: '0.85'
});

/* Hubs taxonômicos individuais: Banca, Área, Estado e Escolaridade */
for (const hub of taxonomy.allHubs) {
  // Sem apostila aberta, a página segue com as edições encerradas e as matérias básicas à venda.
  const aVenda = hub.items.length ? hub.items : hub.complementary;
  const arquivo = hub.arquivo || [];
  const hubMinPrice = Math.min(...aVenda.map(p => p.priceCents));
  const siblings = hub.group === 'banca' ? taxonomy.boardHubs
    : hub.group === 'area' ? taxonomy.areaHubs
    : hub.group === 'estado' ? taxonomy.stateHubs
    : taxonomy.levelHubs;
  const siblingTitle = hub.group === 'banca' ? 'Outras bancas organizadoras'
    : hub.group === 'area' ? 'Outras áreas de concurso'
    : hub.group === 'estado' ? 'Outros estados e abrangência'
    : 'Outras escolaridades';
  const groupTrail = hub.group === 'banca'
    ? [['Apostilas', '/apostilas-para-concurso'], ['Por banca', '/apostilas-por-banca']]
    : [['Apostilas', '/apostilas-para-concurso']];

  const hubFaq = [
    {
      q: `Quantas apostilas estão disponíveis em ${hub.fullName}?`,
      a: !hub.items.length
        ? `No momento não há apostila de concurso aberto nesta seção. As ${arquivo.length === 1 ? 'informações da edição encerrada' : `informações das ${arquivo.length} edições encerradas`} continuam publicadas, e as apostilas de matérias básicas custam a partir de ${brl(hubMinPrice)} em pagamento único.`
        : `Atualmente esta seção reúne ${hub.items.length} ${hub.items.length === 1 ? 'apostila específica' : 'apostilas específicas'} com venda ativa, a partir de ${brl(hubMinPrice)} em pagamento único, com acesso imediato ao PDF e ao audiobook.`
    },
    {
      q: 'O material inclui questões comentadas e audiobook?',
      a: 'Sim. Cada apostila da Trilha Aprova entrega PDF completo direcionado ao edital, questões com gabarito comentado, resumo em áudio e audiobook dividido em capítulos em português brasileiro.'
    },
    {
      q: 'Como confirmar se a apostila serve para o meu edital?',
      a: 'Abra a página da apostila desejada, confira o sumário, a banca e o cargo de referência e compare com o anexo de conteúdo programático do edital oficial antes da compra.'
    }
  ];

  const hubBody =
    (hub.tip ? `<div class="hub-tip"><strong>Como estudar para a banca ${esc(hub.label)}</strong><p>${esc(hub.tip)}</p></div>` : '') +
    (hub.items.length ? `<h2>Apostilas disponíveis (${hub.items.length})</h2>` +
    `<div class="ac-grid">${hub.items.map(p => apostilaCard(p)).join('')}</div>` : '') +
    (arquivo.length ? `<h2>Edições de concursos encerrados</h2><p>Veja como foi cada concurso: banca, vagas, salário e o que caiu na prova.</p><ul>${arquivo.map(p => `<li><a href="/apostilas/${p.slug}">${esc(p.shortName)}</a></li>`).join('')}</ul>` : '') +
    (hub.complementary.length
      ? `<h2>Matérias básicas recomendadas para complementar o estudo</h2><p>Disciplinas comuns à maioria dos editais (Português, Redação, Matemática, Informática e Direito) para reforçar sua base junto com a apostila do cargo:</p><div class="ac-grid">${hub.complementary.map(p => apostilaCard(p)).join('')}</div>`
      : '') +
    `<h2>${esc(siblingTitle)}</h2>${hubChipList(siblings, hub.path)}` +
    '<h2>Ferramentas gratuitas para organizar sua preparação</h2>' +
    '<p>Combine sua apostila com nossas ferramentas gratuitas sem cadastro: <a href="/ferramentas/edital-verticalizado">edital verticalizado</a>, <a href="/ferramentas/cronograma-de-estudos">cronograma por peso</a>, <a href="/ferramentas/trilha-do-dia">trilha do dia</a> e <a href="/ferramentas/caderno-de-erros">caderno de erros</a>.</p>' +
    '<p><a href="/apostilas-para-concurso">Ver todas as apostilas do catálogo</a> · <a href="/apostilas-por-banca">Ver todas as bancas</a> · <a href="/materias">Ler matérias sobre método de estudo</a></p>' +
    disclaimer;

  renderPage({
    path: hub.path,
    title: hub.title,
    metaTitle: hub.metaTitle,
    description: hub.description,
    kicker: hub.kicker,
    lead: hub.intro,
    keyFacts: [
      ['Apostilas nesta seção', String(hub.items.length)],
      ['Preço', `a partir de ${brl(hubMinPrice)} — pagamento único`],
      ['Formatos', 'PDF completo + questões comentadas + audiobook incluso'],
      ['Entrega', 'Digital e imediata em todo o Brasil']
    ],
    body: hubBody,
    faq: hubFaq,
    nodes: [{
      '@type': 'ItemList',
      '@id': ORIGIN + hub.path + '#list',
      name: hub.title,
      numberOfItems: (hub.items.length ? hub.items : arquivo).length,
      itemListElement: (hub.items.length ? hub.items : arquivo).map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: ORIGIN + '/apostilas/' + p.slug,
        name: p.shortName
      }))
    }],
    trail: groupTrail,
    styles: ['/apostila-cards.css'],
    scripts: ['/apostila-cards.js'],
    image: aVenda[0].storefront.cover3d,
    images: aVenda.slice(0, 6).map(p => p.storefront.cover3d),
    priority: '0.85'
  });
}

/* ------------------------------------------------------------------ *
 * Guias de estudo
 * ------------------------------------------------------------------ */

for (const g of guides) {
  const path = '/' + g.slug;
  const url = ORIGIN + path;
  const nodes = [{
    '@type': 'Article',
    '@id': url + '#article',
    headline: g.title,
    description: g.description,
    inLanguage: 'pt-BR',
    author: { '@id': ORIGIN + '/#organization' },
    publisher: { '@id': ORIGIN + '/#organization' },
    datePublished: g.updated || BUILD_DATE,
    dateModified: g.updated || BUILD_DATE,
    mainEntityOfPage: { '@id': url + '#webpage' },
    image: [COVER],
    articleSection: 'Guia de estudo'
  }];

  if (g.howTo) {
    nodes.push({
      '@type': 'HowTo',
      '@id': url + '#howto',
      name: g.howTo.name,
      description: g.description,
      inLanguage: 'pt-BR',
      ...(g.howTo.totalTime ? { totalTime: g.howTo.totalTime } : {}),
      step: g.howTo.steps.map((s, i) => ({
        '@type': 'HowToStep',
        position: i + 1,
        name: s.name,
        text: s.text,
        url: url + '#passo-' + (i + 1)
      }))
    });
  }

  if (g.glossary) {
    nodes.push({
      '@type': 'DefinedTermSet',
      '@id': url + '#glossary',
      name: g.title,
      inLanguage: 'pt-BR',
      hasDefinedTerm: g.glossary.map(t => ({
        '@type': 'DefinedTerm',
        name: t.term,
        description: t.definition,
        inDefinedTermSet: { '@id': url + '#glossary' }
      }))
    });
  }

  let body = '';
  if (g.howTo) {
    body += `<section class="howto"><h2>${esc(g.howTo.name)}</h2><ol class="howto-steps">` +
      g.howTo.steps.map((s, i) => `<li id="passo-${i + 1}"><strong>${esc(s.name)}</strong><p>${esc(s.text)}</p></li>`).join('') +
      '</ol></section>';
  }
  body += g.body;
  if (g.glossary) {
    body += '<h2>Termos do edital de A a Z</h2><dl class="glossary">' +
      g.glossary.map(t => `<div id="termo-${t.term.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}"><dt>${esc(t.term)}</dt><dd>${esc(t.definition)}</dd></div>`).join('') +
      '</dl>';
  }
  body += '<h2>Apostilas disponíveis com audiobook</h2><ul>' + productLinks + '</ul>' + disclaimer;

  renderPage({
    path,
    title: g.title,
    // O h1 pode ser longo e descritivo; o <title> precisa caber na SERP (~60 caracteres).
    metaTitle: (g.metaTitle || g.title) + ' | Trilha Aprova',
    description: g.description,
    kicker: 'GUIA DE ESTUDO',
    lead: g.lead || g.description,
    keyFacts: g.keyFacts,
    body,
    faq: g.faq || [],
    nodes,
    trail: [['Guias de estudo', '/perguntas-frequentes']],
    updated: g.updated || BUILD_DATE,
    priority: '0.8',
    markdownPath: path + '.md'
  });
  writeMarkdownMirror(path, [
    `# ${g.title}`,
    '',
    `> ${g.lead || g.description}`,
    '',
    `- **URL canônica:** ${ORIGIN}${path}`,
    `- **Atualizado em:** ${g.updated || BUILD_DATE}`,
    ...((g.keyFacts || []).map(([k, v]) => `- **${k}:** ${v}`)),
    '',
    plain(g.body),
    '',
    ...((g.faq || []).length ? ['## Perguntas frequentes', ...(g.faq || []).flatMap(f => [`### ${f.q}`, f.a, ''])] : [])
  ].join('\n'));
}

/* ------------------------------------------------------------------ *
 * Matérias publicadas pelo cron editorial
 * ------------------------------------------------------------------ *
 * Estas páginas nascem de content/articles.json, que é escrito por uma IA e
 * commitado pelo worker. Nada aqui "confia" no conteúdo: o que garante que uma
 * matéria inventada não vá ao ar é a validação em lib/editorial.js, que roda
 * antes do commit, e as travas de scripts/verify-seo.mjs, que rodam depois — o
 * build quebra se uma matéria publicada violar as regras.
 */

// Ordem de exibição: mais recente primeiro, como se espera de uma seção de
// conteúdo. A ordem do arquivo é cronológica de publicação.
const articlesNewestFirst = [...articles].sort((a, b) => String(b.published).localeCompare(String(a.published)));

const articleCard = a =>
  `<li><a href="/materias/${a.slug}">${esc(a.title)}</a><p>${esc(a.description)}</p>` +
  `<p class="article-meta">${esc(a.published)}${a.scope && a.scope !== 'nacional' ? ' · Baixada Santista' : ''}</p></li>`;

for (const a of articlesNewestFirst) {
  const path = '/materias/' + a.slug;
  const url = ORIGIN + path;
  const related = articlesNewestFirst.filter(o => o.slug !== a.slug).slice(0, 4);

  const body =
    a.sections.map(s => `<h2>${esc(s.h2)}</h2>${s.html}`).join('') +
    (related.length
      ? '<h2>Outras matérias</h2><ul class="article-list">' + related.map(articleCard).join('') + '</ul>'
      : '') +
    '<h2>Apostilas com PDF e audiobook</h2><ul>' + productLinks + '</ul>' +
    disclaimer;

  renderPage({
    path,
    title: a.title,
    metaTitle: (a.metaTitle || a.title) + ' | Trilha Aprova',
    description: a.description,
    kicker: a.scope === 'nacional' ? 'MATÉRIA' : 'MATÉRIA · BAIXADA SANTISTA',
    lead: a.lead,
    keyFacts: a.keyFacts,
    body,
    faq: a.faq || [],
    nodes: [{
      '@type': 'Article',
      '@id': url + '#article',
      headline: a.title,
      description: a.description,
      inLanguage: 'pt-BR',
      author: { '@id': ORIGIN + '/#organization' },
      publisher: { '@id': ORIGIN + '/#organization' },
      datePublished: a.published,
      dateModified: a.updated || a.published,
      mainEntityOfPage: { '@id': url + '#webpage' },
      image: [COVER],
      articleSection: 'Preparação para concursos',
      keywords: a.keyword,
      isAccessibleForFree: true
    }],
    trail: [['Matérias', '/materias']],
    updated: a.updated || a.published,
    priority: '0.7'
  });
}

/* Hub das matérias — existe mesmo com a lista vazia, porque a rota é linkada
 * na navegação e um 404 no menu é pior que uma seção ainda sem publicações. */
renderPage({
  path: '/materias',
  title: 'Matérias sobre preparação para concursos públicos',
  metaTitle: 'Matérias sobre concursos públicos | Trilha Aprova',
  description: 'Matérias sobre como estudar para concurso público: leitura de edital, cronograma, revisão, questões, redação e preparação na Baixada Santista.',
  kicker: 'CONTEÚDO',
  lead: 'Esta seção reúne matérias sobre método de estudo para concursos públicos: como ler o edital, montar cronograma, revisar, resolver questões e organizar a rotina de quem estuda trabalhando. São textos de preparação — não publicamos vagas, datas nem inscrições, porque essas informações só têm validade no edital oficial do órgão.',
  keyFacts: [
    ['Matérias publicadas', String(articles.length)],
    ['Frequência', 'Publicação semanal'],
    ['Foco', 'Método de estudo e preparação, no Brasil e na Baixada Santista'],
    ['O que não publicamos', 'Vagas, datas de prova, inscrições e salários'],
    ['Autoria editorial', AUTHOR_NAME]
  ],
  body:
    (articlesNewestFirst.length
      ? '<h2>Publicações recentes</h2><ul class="article-list">' + articlesNewestFirst.map(articleCard).join('') + '</ul>'
      : '<h2>Em breve</h2><p>As primeiras matérias desta seção estão sendo publicadas. Enquanto isso, os guias de estudo abaixo cobrem os assuntos principais.</p>') +
    '<h2>Guias de estudo completos</h2><ul>' +
    guides.map(g => `<li><a href="/${g.slug}">${esc(g.title)}</a> — ${esc(g.description)}</li>`).join('') +
    '</ul>' +
    '<h2>Preparação por cidade</h2><ul class="city-links">' + cityLinks + '</ul>' +
    '<h2>Apostilas com PDF e audiobook</h2><ul>' + productLinks + '</ul>' +
    disclaimer,
  faq: [
    { q: 'Com que frequência saem matérias novas?', a: 'A seção é atualizada semanalmente. Cada matéria trata de um assunto de preparação — leitura de edital, cronograma, revisão, questões, redação ou rotina de estudo.' },
    { q: 'Vocês publicam concursos abertos nas matérias?', a: 'As matérias tratam de método e preparação. Vagas, prazos de inscrição e datas de prova ficam nas fichas de concursos, sempre com o link da página oficial do órgão e a data em que a informação foi conferida, porque esses dados mudam e só valem no edital oficial.' },
    { q: 'As matérias são gratuitas?', a: 'Sim. Todo o conteúdo desta seção é aberto, sem cadastro e sem pagamento. As apostilas em PDF com audiobook são vendidas à parte.' },
    { q: 'Posso acompanhar as publicações?', a: 'Sim, pelo feed RSS do site em /feed.xml, que reúne as matérias e os guias de estudo assim que são publicados.' }
  ],
  nodes: [{
    '@type': 'Blog',
    '@id': ORIGIN + '/materias#blog',
    name: 'Matérias sobre preparação para concursos públicos',
    inLanguage: 'pt-BR',
    publisher: { '@id': ORIGIN + '/#organization' },
    blogPost: articlesNewestFirst.map(a => ({
      '@type': 'BlogPosting',
      '@id': ORIGIN + '/materias/' + a.slug + '#article',
      headline: a.title,
      url: ORIGIN + '/materias/' + a.slug,
      datePublished: a.published
    }))
  }],
  trail: [],
  priority: '0.8'
});

/* ------------------------------------------------------------------ *
 * Ferramentas gratuitas
 *
 * Rodam inteiras no navegador, com o estado em localStorage. É o único
 * conteúdo do site que uma IA não consegue reproduzir em texto, e é o que
 * costuma receber link espontâneo — ninguém linka apostila, mas linka
 * ferramenta. Por isso cada uma tem página própria, indexável e explicada.
 * ------------------------------------------------------------------ */

const toolNode = t => ({
  '@type': ['SoftwareApplication', 'WebApplication'],
  '@id': ORIGIN + '/ferramentas/' + t.slug + '#app',
  name: t.title,
  description: t.description,
  url: ORIGIN + '/ferramentas/' + t.slug,
  applicationCategory: 'EducationalApplication',
  applicationSubCategory: 'Ferramenta de estudo para concurso público',
  operatingSystem: 'Qualquer navegador moderno',
  browserRequirements: 'Requer JavaScript. Não requer cadastro.',
  inLanguage: 'pt-BR',
  isAccessibleForFree: true,
  permissions: 'Nenhuma. Os dados ficam no armazenamento local do navegador.',
  author: { '@id': ORIGIN + '/#organization' },
  publisher: { '@id': ORIGIN + '/#organization' },
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL', availability: 'https://schema.org/InStock' }
});

for (const t of tools) {
  const path = '/ferramentas/' + t.slug;
  const others = tools.filter(o => o.slug !== t.slug);

  renderPage({
    path,
    title: t.title,
    metaTitle: (t.metaTitle || t.title) + ' | Trilha Aprova',
    description: t.description,
    kicker: 'FERRAMENTA GRATUITA',
    lead: t.lead,
    keyFacts: t.keyFacts,
    body:
      t.appHtml +
      t.sections.map(s => `<h2>${esc(s.h2)}</h2>${s.html}`).join('') +
      '<h2>As outras ferramentas gratuitas</h2><ul>' +
      others.map(o => `<li><a href="/ferramentas/${o.slug}">${esc(o.title)}</a> — ${esc(o.description)}</li>`).join('') +
      '</ul>' +
      '<h2>Apostilas com PDF e audiobook</h2><ul>' + productLinks + '</ul>' +
      disclaimer,
    faq: t.faq,
    nodes: [toolNode(t), {
      '@type': 'HowTo',
      '@id': ORIGIN + path + '#howto',
      name: 'Como usar: ' + t.title,
      inLanguage: 'pt-BR',
      totalTime: 'PT10M',
      estimatedCost: { '@type': 'MonetaryAmount', currency: 'BRL', value: '0' },
      step: [
        { '@type': 'HowToStep', position: 1, name: 'Abra a ferramenta', text: 'A página carrega pronta para uso, sem cadastro e sem informar e-mail.' },
        { '@type': 'HowToStep', position: 2, name: 'Informe os dados do seu edital', text: 'Use o documento oficial do órgão ou da banca como fonte dos números.' },
        { '@type': 'HowToStep', position: 3, name: 'Gere o resultado', text: 'O cálculo acontece no seu navegador e o resultado aparece na mesma página.' },
        { '@type': 'HowToStep', position: 4, name: 'Salve ou imprima', text: 'O progresso fica guardado neste navegador e o botão de imprimir permite salvar em PDF.' }
      ]
    }],
    trail: [['Ferramentas', '/ferramentas']],
    styles: ['/ferramentas.css'],
    /* Só o caderno carrega o script da assinatura. As outras ferramentas são
       gratuitas para sempre e não têm o que vender — mandar o arquivo para
       elas seria cobrar peso de página por uma oferta que não existe ali. */
    scripts: t.slug === 'caderno-de-erros'
      ? ['/ferramentas.js', '/assinatura-checkout.js', '/ia-explica.js']
      : ['/ferramentas.js'],
    priority: '0.8'
  });
}

renderPage({
  path: '/ferramentas',
  title: 'Ferramentas gratuitas para quem estuda para concurso',
  metaTitle: 'Ferramentas gratuitas para concurso público',
  description: 'Trilha do dia, caderno de erros, checklist do edital, cronograma por peso e calculadora de acertos. Rodam no navegador, sem cadastro.',
  kicker: 'GRATUITO',
  lead: 'Quem estuda para concurso raramente sofre por falta de material: sofre por não saber o que abrir hoje. Estas ferramentas respondem as perguntas práticas da rotina — o que estudar agora, o que o edital cobra, quanto tempo dar para cada matéria e quantas questões faltam para a sua meta. Funcionam inteiras dentro do navegador: não pedimos cadastro, não pedimos e-mail e nada do que você digitar sai do seu aparelho, a não ser que você peça — o caderno de erros tem uma assinatura opcional que guarda suas anotações para você usá-las no celular e no computador.',
  keyFacts: [
    ['Quantas ferramentas', String(tools.length)],
    ['Preço', 'Gratuitas, sem cadastro e sem e-mail'],
    ['Onde os dados ficam', 'No armazenamento local do seu navegador'],
    ['Funcionam no celular', 'Sim, e continuam funcionando offline depois do primeiro acesso'],
    ['O que elas não fazem', 'Não publicam vaga, data de prova nem nota de corte']
  ],
  body:
    '<p>Para treinar com provas anteriores, use o <a href="/banco-de-questoes">banco de questões com provas oficiais e gabarito definitivo</a>: resolva até 10 questões por dia de graça, sem cadastro.</p>' +
    '<h2>As ferramentas</h2><div class="tool-cards">' +
    tools.map(t => '<article class="tool-card"><span class="tool-card-tag">Grátis</span>' +
      `<h3><a href="/ferramentas/${t.slug}">${esc(t.title)}</a></h3>` +
      `<p>${esc(t.description)}</p>` +
      `<p><a href="/ferramentas/${t.slug}">Abrir ferramenta</a></p></article>`).join('') +
    '</div>' +
    '<h2>Por que elas não pedem cadastro</h2>' +
    '<p>A troca mais comum na internet é ferramenta grátis em troca do seu e-mail. Aqui não existe essa troca, por um motivo prático: o cálculo é simples o bastante para acontecer no seu próprio navegador, e mandar seus dados para um servidor só criaria um risco que não precisa existir. O que você digitar fica no seu aparelho.</p>' +
    '<p>A consequência é que o resultado não te acompanha entre aparelhos. Se você montar o cronograma no computador, ele não aparece no celular. O botão de imprimir resolve isso: ele abre a caixa de impressão do navegador, onde dá para salvar em PDF e guardar onde você quiser.</p>' +
    '<p>Há uma exceção, e ela é opcional. O <a href="/ferramentas/caderno-de-erros">caderno de erros</a> é a única ferramenta cujo valor depende de acumular meses de histórico, e histórico preso em um aparelho se perde na primeira troca de celular. Por isso ele tem uma assinatura que guarda o caderno e o repete entre os aparelhos. Continua sendo escolha sua: sem assinar, o caderno funciona inteiro, calcula a fila de revisão igual e não manda nada para lugar nenhum.</p>' +
    '<h2>Como elas se encaixam</h2>' +
    '<ol><li><strong>Comece pelo <a href="/ferramentas/edital-verticalizado">checklist do edital</a>.</strong> Ele transforma o conteúdo programático em lista marcável e responde o que estudar.</li>' +
    '<li><strong>Depois use o <a href="/ferramentas/cronograma-de-estudos">cronograma</a>.</strong> Ele distribui suas horas na proporção de questões e peso, e responde quanto tempo dar para cada matéria.</li>' +
    '<li><strong>No dia a dia, abra a <a href="/ferramentas/trilha-do-dia">trilha do dia</a>.</strong> Ela pega o tempo que você tem hoje e devolve blocos com hora marcada, começando pela matéria que mais pesa e que você menos domina.</li>' +
    '<li><strong>Depois de resolver questões, registre o que errou no <a href="/ferramentas/caderno-de-erros">caderno de erros</a>.</strong> Ele devolve a questão antes de você esquecer e, com alguns registros, mostra se o seu problema é conteúdo ou leitura de enunciado.</li>' +
    '<li><strong>Antes da prova, a <a href="/ferramentas/calculadora-de-acertos">calculadora de acertos</a>.</strong> Ela mostra quantas questões faltam para a sua meta e onde cada acerto rende mais pontos.</li></ol>' +
    '<p>Os resultados ficam salvos no mesmo navegador, então dá para voltar amanhã e continuar de onde parou.</p>' +
    '<h2>O que nós não calculamos</h2>' +
    '<p>Nenhuma das ferramentas informa nota de corte, data de prova, número de vagas ou chance de aprovação. Nota de corte é resultado de uma edição específica, com concorrência específica, e publicar um número desses sem o documento oficial seria inventar informação que alguém usaria para decidir o que estudar. Quando a calculadora pede uma pontuação-alvo, é você quem informa — do edital, do resultado oficial da edição anterior ou da sua própria meta.</p>' +
    '<h2>Conteúdo para acompanhar as ferramentas</h2><ul>' +
    guides.map(g => `<li><a href="/${g.slug}">${esc(g.title)}</a> — ${esc(g.description)}</li>`).join('') +
    '</ul>' +
    '<h2>Apostilas com PDF e audiobook</h2><ul>' + productLinks + '</ul>' +
    disclaimer,
  faq: [
    { q: 'As ferramentas são realmente gratuitas?', a: 'São. Não há cadastro nem pagamento para usar qualquer uma delas, e nenhum recurso de cálculo fica atrás de um preço. O caderno de erros oferece uma assinatura opcional que apenas guarda suas anotações e as repete entre celular e computador; sem ela o caderno funciona igual, só que em um aparelho.' },
    { q: 'Meus dados são enviados para vocês?', a: 'Não, a menos que você assine a sincronização do caderno de erros. Sem assinatura, o cálculo acontece dentro do seu navegador, o resultado fica no armazenamento local do aparelho e nada do que você digitar chega até nós. Com assinatura, apenas o conteúdo do caderno de erros é enviado, e somente dele.' },
    { q: 'Funciona no celular?', a: 'Sim. Todas foram feitas para tela pequena e continuam funcionando offline depois do primeiro acesso, porque não dependem de servidor para calcular.' },
    { q: 'Vocês informam a nota de corte do meu concurso?', a: 'Não. Nota de corte é resultado de uma edição específica e só o documento oficial do órgão ou da banca vale. A calculadora usa a pontuação que você informar.' },
    { q: 'Preciso instalar alguma coisa?', a: 'Não. Basta abrir a página no navegador. Não há aplicativo, extensão nem download obrigatório.' }
  ],
  nodes: [{
    '@type': 'ItemList',
    '@id': ORIGIN + '/ferramentas#lista',
    name: 'Ferramentas gratuitas para concurso público',
    numberOfItems: tools.length,
    itemListElement: tools.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: ORIGIN + '/ferramentas/' + t.slug,
      name: t.title
    }))
  }, ...tools.map(toolNode)],
  trail: [],
  styles: ['/ferramentas.css'],
  priority: '0.9'
});

/* ------------------------------------------------------------------ *
 * Portal de concursos: estado → município → certame
 *
 * Nada aqui é promocional. Quem chega nesta parte do site ainda não decidiu
 * comprar: quer saber se existe concurso aberto na cidade dele e até quando
 * dá para se inscrever. A apostila só é citada quando existe material para
 * um dos cargos daquele edital.
 * ------------------------------------------------------------------ */

/** Faixa de UFs, como um índice: o que tem concurso vira link, o resto fica opaco. */
function ufStrip(activeUf) {
  const botoes = Object.keys(cn.UF_NOMES).sort().map(uf => {
    const estado = estadoPorUf.get(uf);
    const nome = cn.UF_NOMES[uf];
    if (!estado && radarUfs.includes(uf)) return `<a class="uf-chip${uf === activeUf ? ' is-active' : ''}" href="/concursos/${uf.toLowerCase()}" title="${esc(nome)}: ${radarPorUf(uf).length} na lista nacional">${uf}</a>`;
    if (!estado && ufsMantidas.includes(uf)) return `<a class="uf-chip${uf === activeUf ? ' is-active' : ''}" href="/concursos/${uf.toLowerCase()}" title="${esc(nome)}">${uf}</a>`;
    if (!estado) return `<span class="uf-chip is-empty" title="Sem concurso mapeado em ${esc(nome)} no momento">${uf}</span>`;
    const marca = uf === activeUf ? ' is-active' : '';
    const abertos = estado.abertos ? `${estado.abertos} com inscrição aberta` : 'acompanhamento';
    return `<a class="uf-chip${marca}" href="/concursos/${uf.toLowerCase()}" title="${esc(nome)} — ${esc(abertos)}">${uf}</a>`;
  }).join('');
  return `<nav class="uf-strip" aria-label="Concursos por estado"><span class="uf-strip-label">Região</span><div class="uf-chips">${botoes}</div></nav>`;
}

/** Tabela do radar. data-fim deixa o navegador esconder o que venceu depois do build. */
function radarTabela(itens, { id = '', comUf = false } = {}) {
  if (!itens.length) return '';
  const linha = i => {
    const alvo = i.uf === 'BR' ? '' : `/concursos/${i.uf.toLowerCase()}`;
    const mat = (i.produtos || []).map(s => products.find(p => p.slug === s)).filter(Boolean);
    return `<tr data-fim="${i.fim}">` + (comUf ? `<td data-l="UF">${i.uf === 'BR' ? 'Nacional' : alvo ? `<a href="${alvo}">${i.uf}</a>` : i.uf}</td>` : '') +
      `<td data-l="Concurso"><strong>${esc(i.orgao)}</strong>${i.cargos ? `<small>${esc(i.cargos)}</small>` : ''}${mat.map(p => `<a class="radar-mat" href="/apostilas/${p.slug}">Apostila ${esc(p.shortName)}</a>`).join('')}</td>` +
      `<td data-l="Nível">${esc(i.nivel.join(', '))}</td><td data-l="Vagas">${i.vagas ? i.vagas.toLocaleString('pt-BR') : 'ver edital'}</td>` +
      `<td data-l="Salário">${esc(i.salario || 'ver edital')}</td><td data-l="Taxa">${esc(i.taxa || 'ver edital')}</td>` +
      `<td data-l="Inscrição">${esc(rd.prazo(i))}</td><td data-l="Prova">${i.prova ? cn.brDate(i.prova) : 'ver edital'}</td></tr>`;
  };
  return `<div class="radar-wrap"${id ? ` id="${id}"` : ''}><table class="radar-tab" data-radar><thead><tr>${comUf ? '<th>UF</th>' : ''}<th>Concurso</th><th>Nível</th><th>Vagas</th><th>Salário</th><th>Taxa</th><th>Inscrição</th><th>Prova</th></tr></thead><tbody>${itens.map(linha).join('')}</tbody></table></div>`;
}
const radarNota = `<p class="radar-nota">Lista conferida em ${cn.brDate(radar.conferidoEm)} por ${esc(radar.fonte)}. Datas, taxas e salários podem mudar: confirme no edital, no site da banca, antes de pagar a inscrição.</p>`;

/** O aviso de prazo. Vem com data-prazo para o navegador recontar no dia do acesso. */
function prazoHtml(c) {
  if (!c.deadline) return '';
  return `<p class="prazo prazo-${c.deadline.tone}" data-prazo="${esc(c.inscricaoFim)}">${esc(c.deadline.text)}</p>`;
}

/**
 * Aviso de urgência — mas só quando a urgência é real.
 *
 * Quem cria a pressa é a data do edital, não o site. Por isso este bloco
 * desaparece sozinho se não houver inscrição aberta, se a data mais próxima
 * ainda estiver a mais de duas semanas ou se o prazo já tiver passado. Não há
 * contador regressivo piscando nem "últimas vagas": é a mesma frase que a
 * ficha usa, com o link para conferir na fonte.
 */
function alertaPrazo(lista) {
  const abertos = lista.filter(c => c.status === 'inscricoes_abertas' && c.inscricaoFim);
  if (!abertos.length) return '';

  const proxima = abertos.map(c => c.inscricaoFim).sort()[0];
  const dias = cn.daysBetween(BUILD_DATE, proxima);
  if (dias === null || dias < 0 || dias > 14) return '';

  const naData = abertos.filter(c => c.inscricaoFim === proxima);
  const aviso = cn.deadlineNotice({ inscricaoFim: proxima }, BUILD_DATE);
  const cidades = [...new Set(naData.map(c => c.municipio))];
  const destino = cidades.length === 1 ? naData[0].path : '/concursos';
  const quantos = naData.length === 1
    ? 'Um certame encerra'
    : `${naData.length} certames encerram`;
  const onde = cidades.length === 1
    ? ` em ${esc(cidades[0])}`
    : ` em ${cidades.length} cidades`;

  return '<aside class="alerta-prazo">' +
    `<span class="prazo prazo-${aviso.tone}" data-prazo="${esc(proxima)}">${esc(aviso.text)}</span>` +
    `<p>${quantos} a inscrição nesta data${onde}. <a href="${destino}">Conferir ${naData.length === 1 ? 'a ficha' : 'as fichas'}</a> antes de programar o estudo.</p>` +
    '</aside>';
}

/**
 * Convite para ser avisado quando abrir edital naquele lugar.
 *
 * É a única coisa do portal que pede algo em troca, e o que ela pede é o
 * mínimo: um e-mail, com a promessa escrita do que vai chegar. A origem viaja
 * junto para que o aviso seja da cidade certa — mandar edital de Guarulhos
 * para quem pediu Santos é como não mandar nada.
 */
function avisoEdital(lugar, fonte, certames = []) {
  const abertos = certames.filter(c => c.status === 'inscricoes_abertas');
  const comPrazo = abertos.filter(c => c.inscricaoFim).sort((a, b) => a.inscricaoFim.localeCompare(b.inscricaoFim));
  const dias = comPrazo.length ? cn.daysBetween(BUILD_DATE, comPrazo[0].inscricaoFim) : null;
  const prazo = comPrazo.length && dias !== null && dias >= 0
    ? ' O próximo prazo cadastrado é ' + cn.brDate(comPrazo[0].inscricaoFim) + '.'
    : '';
  const aberto = abertos.length > 0;
  return '<aside class="aviso-edital">' +
    (aberto
      ? `<h2>Já há concursos com inscrições abertas em ${esc(lugar)}.</h2>` +
        `<p>Confira os editais acima e os prazos oficiais antes de se inscrever.${esc(prazo)} Você também pode receber avisos quando surgirem outros concursos ou houver atualizações nesta página.</p>`
      : `<h2>Quer saber quando abrir concurso em ${esc(lugar)}?</h2>` +
        '<p>Receba por e-mail avisos de novos editais e mudanças de prazo. Consulte sempre a página oficial do órgão antes de se inscrever.</p>') +
    `<button type="button" class="aviso-edital-cta" data-newsletter-open data-newsletter-cidade="${esc(lugar)}" data-newsletter-fonte="${esc(fonte)}" data-newsletter-aberto="${aberto ? 'true' : 'false'}">${aberto ? 'Receber atualizações de ' : 'Avise-me sobre '}${esc(lugar)}</button>` +
    '</aside>';
}

/**
 * Uma seleção aberta não transforma uma prévia em produto entregável.
 * O botão de compra somente é gerado para o slug ativo no catálogo:
 * a API de checkout confere o mesmo flag antes de abrir cobrança.
 */
function apostilaMunicipio(m) {
  if (m.uf !== 'SP' || m.municipioSlug !== 'matao') return '';
  const slug = 'matao-sp-assistente-administrativo-2026';
  const p = catalog[slug];
  // Retirada da venda (prova já realizada): a página do município não mostra a apostila (nem "em preparação").
  if (!p || p.active === false || !vendavel(p)) return '';
  const disponivel = vendavel(p) && p?.assets?.chapters?.length === 8;
  const capa = disponivel
    ? p.storefront.cover3d
    : '/assets/apostila-matao-assistente-administrativo-3d.png';
  const valor = p?.priceCents || 2499;
  const cta = disponivel
    ? `<a class="apostila-matao-cta" href="/comprar?produto=${esc(slug)}">Comprar apostila por ${brl(valor)}</a>`
    : `<button class="apostila-matao-cta" type="button" disabled aria-disabled="true">Comprar apostila por ${brl(valor)} (em preparação)</button>`;
  return '<section class="apostila-matao" aria-labelledby="apostila-matao-titulo">' +
    `<img class="apostila-matao-capa" src="${esc(capa)}" width="240" height="300" loading="lazy" decoding="async" alt="Capa da apostila de Assistente Administrativo Matão 2026${disponivel ? '' : ', edição em preparação'}">` +
    '<div class="apostila-matao-info">' +
    `<span class="apostila-matao-etiqueta">${disponivel ? 'APOSTILA DISPONÍVEL' : 'APOSTILA EM PREPARAÇÃO'}</span>` +
    '<h2 id="apostila-matao-titulo">Apostila Assistente Administrativo de Matão 2026</h2>' +
    '<p>Edital 01/2026, banca IBAM. Preparação para as 40 questões da prova, com ênfase em conhecimentos específicos.</p>' +
    (disponivel
      ? '<p>PDF completo, áudio-resumo e audiobook em oito capítulos, com acesso após o pagamento.</p>'
      : '<p>A prévia editorial possui 16 páginas. O PDF definitivo e os oito capítulos de audiobook em português brasileiro ainda não estão prontos para venda.</p>') +
    `<p class="apostila-matao-valor"><strong>${brl(valor)}</strong> ${disponivel ? '' : '<small>preço previsto</small>'}</p>` +
    cta +
    (disponivel ? '' : '<p class="apostila-matao-nota">Compra indisponível até a validação dos arquivos. <a href="/#apostilas">Ver apresentação da apostila</a>.</p>') +
    '</div></section>';
}

/** Ficha do certame. Cada linha só existe se o dado existir na fonte. */
function concursoCard(c, { heading = 'h3' } = {}) {
  const linhas = [
    ['Órgão', c.orgao],
    ['Banca', c.banca],
    ['Edital', c.edital],
    ['Inscrições', c.inscricaoInicio && c.inscricaoFim ? `${cn.brDate(c.inscricaoInicio)} a ${cn.brDate(c.inscricaoFim)}` : c.inscricaoFim ? `até ${cn.brDate(c.inscricaoFim)}` : null],
    ['Data da prova', c.dataProva ? cn.brDate(c.dataProva) + (c.dataProvaConfirmada ? '' : ' (prevista, aguarda convocação)') : null],
    ['Vagas', typeof c.vagas === 'number' ? String(c.vagas) : null],
    ['Remuneração', typeof c.salarioMin === 'number' ? (typeof c.salarioMax === 'number' && c.salarioMax !== c.salarioMin ? `${brl(Math.round(c.salarioMin * 100))} a ${brl(Math.round(c.salarioMax * 100))}` : brl(Math.round(c.salarioMin * 100))) : null],
    ['Taxa de inscrição', typeof c.taxaInscricao === 'number' ? brl(Math.round(c.taxaInscricao * 100)) : null],
    ['Escolaridade', c.escolaridade?.length ? c.escolaridade.join(', ') : null]
  ].filter(([, v]) => v);

  const materiais = (c.produtos || [])
    .map(slug => products.find(p => p.slug === slug))
    .filter(Boolean);
  // Edição encerrada continua no ar como página de arquivo (prova, matérias, o que caiu); aqui entra só o link, sem compra.
  const arquivo = (c.produtos || []).filter(slug => !materiais.some(p => p.slug === slug))
    .map(slug => encerrados.find(p => p.slug === slug)).filter(Boolean);

  return '<article class="concurso-card">' +
    `<span class="concurso-status concurso-${c.statusTone}">${esc(c.statusLabel)}</span>` +
    `<${heading}>${esc(c.orgao)}${c.edital ? ' — ' + esc(c.edital) : ''}</${heading}>` +
    `<p class="concurso-resumo">${esc(c.resumo)}</p>` +
    prazoHtml(c) +
    keyFactsHtml(linhas) +
    (c.cargos?.length ? `<p class="concurso-cargos"><strong>Cargos citados:</strong> ${esc(c.cargos.join(' · '))}</p>` : '') +
    '<p class="concurso-fontes">' +
    `<a href="${esc(c.sourceUrl)}" rel="external nofollow noopener" target="_blank">Página oficial do órgão</a>` +
    (c.editalUrl ? ` · <a href="${esc(c.editalUrl)}" rel="external nofollow noopener" target="_blank">Edital em PDF</a>` : '') +
    ` · <span class="concurso-captura">conferido em ${esc(cn.brDate(c.capturedAt))}</span></p>` +
    (materiais.length
      ? '<div class="concurso-material"><p><strong>Apostilas por cargo</strong></p><p>Compare o sumário com o conteúdo programático do edital. Quando houver amostra, você pode ler algumas páginas antes de comprar.</p><ul>' +
        materiais.map(p => `<li><a href="/apostilas/${p.slug}">${esc(p.shortName)}</a> — ${esc(p.audience)}${fs.existsSync(`public/amostras/${p.slug}.pdf`) ? ` · <a href="/amostras/${p.slug}.pdf" aria-label="Ver amostra em PDF de ${esc(p.shortName)}">Ver amostra em PDF</a>` : ''}</li>`).join('') +
        '</ul></div>'
      : '') +
    (arquivo.length
      ? '<div class="concurso-material concurso-arquivo"><p><strong>Páginas de arquivo deste edital</strong> (' + (arquivo.length > 1 ? 'apostilas fora de catálogo' : 'apostila fora de catálogo') + ')</p><ul>' +
        arquivo.map(p => `<li><a href="/apostilas/${p.slug}">${esc(p.shortName)}</a> — banca, matérias e o que caiu na prova</li>`).join('') +
        '</ul></div>'
      : '') +
    '</article>';
}

const concursoFaq = [
  { q: 'De onde vêm estas informações?', a: 'As fichas detalhadas vêm de páginas oficiais dos órgãos e das bancas, com o link da fonte e a data em que a informação foi conferida. As tabelas da lista nacional são um resumo levantado em notícias de concursos e servem para você descobrir a seleção: confirme sempre no edital.' },
  { q: 'A Trilha Aprova organiza algum destes concursos?', a: 'Não. A Trilha Aprova é uma editora independente de material de estudo. Não temos vínculo com prefeituras, órgãos públicos ou bancas, não recebemos inscrição e não influenciamos a seleção.' },
  { q: 'A data da prova pode mudar?', a: 'Pode. Quando a data aparece marcada como prevista, ela consta do edital de abertura mas ainda depende de edital de convocação. Confirme sempre na página oficial antes de programar seu estudo.' },
  { q: 'Preciso comprar apostila para usar esta parte do site?', a: 'Não. As páginas de concurso e as ferramentas de estudo são gratuitas e não pedem cadastro. As apostilas são vendidas à parte e só aparecem quando existe material para um cargo daquele edital.' }
];

const listaNode = (url, itens) => ({
  '@type': 'ItemList',
  '@id': url + '#lista',
  name: 'Concursos públicos acompanhados pela Trilha Aprova',
  numberOfItems: itens.length,
  itemListElement: itens.map((c, i) => ({
    '@type': 'ListItem', position: i + 1,
    name: c.orgao + (c.edital ? ' — ' + c.edital : ''),
    url: ORIGIN + c.path
  }))
});

/* ---- índice nacional ---- */
{
  const path = '/concursos';
  const abertos = concursosAbertos.length;
  const body =
    ufStrip(null) +
    alertaPrazo(concursos) +
    (radarAtivos.length ? `<h2>Concursos com inscrição em janeiro e fevereiro de 2027</h2><p>São ${radarAtivos.length} concursos no país, com ${rd.somaVagas(radarAtivos).toLocaleString('pt-BR')} vagas. Toque na sigla do estado para ver a lista da sua região.</p>` +
      radarTabela(radarAtivos, { id: 'lista-nacional', comUf: true }) + radarNota : '') +
    '<h2>Como prestar concurso público pela primeira vez?</h2>' +
    '<ol><li><strong>Escolha um cargo.</strong> Confira no edital a escolaridade exigida, os requisitos e a cidade de prova.</li>' +
    '<li><strong>Faça a inscrição no endereço indicado no edital.</strong> Confira o prazo, a taxa e as regras de isenção. Guarde o comprovante e acompanhe a confirmação no site da organizadora.</li>' +
    '<li><strong>Planeje o estudo.</strong> Use o <a href="/ferramentas/edital-verticalizado">checklist do edital</a> para separar as matérias. Resolva <a href="/banco-de-questoes">questões de provas anteriores</a> e anote os assuntos que precisa revisar.</li></ol>' +
    '<p>Já escolheu o cargo? <a href="/apostilas-para-concurso">Consulte as apostilas por cargo</a> ou <a href="/apostilas-por-banca">procure pela banca organizadora</a>. A compra de material é opcional e não faz parte da inscrição.</p>' +
    '<h2>Concursos por estado e município</h2>' +
    `<p>Acompanhamos ${concursos.length} concursos em ${estados.length} estados. ${abertos ? 'Com inscrições abertas agora: ' + abertos + '.' : 'Nenhum deles está com inscrições abertas neste momento.'} Confira a data de verificação e o link oficial em cada ficha.</p>` +
    estados.map(e =>
      `<h3><a href="/concursos/${e.ufSlug}">${esc(e.ufNome)}</a></h3><ul class="municipio-links">` +
      e.municipios.map(m => `<li><a href="${m.path}">${esc(m.municipio)}</a> — ${m.concursos.length} certame(s), ${esc(m.concursos[0].statusLabel.toLowerCase())}</li>`).join('') +
      '</ul>').join('') +
    (encerrados.length
      ? '<h2>Provas anteriores: páginas de arquivo</h2>' +
        '<p>Apostilas fora de catálogo, de concursos com provas já realizadas ou de edições encerradas. Cada página mostra a banca, as matérias cobradas, o que caiu na prova, a data (quando confirmada) e apostilas à venda para concursos parecidos. Quem comprou continua com acesso.</p><ul class="municipio-links">' +
        [...encerrados].sort((a, b) => String((b.exam && b.exam.date) || '').localeCompare(String((a.exam && a.exam.date) || '')))
          .map(p => `<li><a href="/apostilas/${p.slug}">${esc(p.shortName)}</a>${p.exam && p.exam.date && p.exam.confirmed ? ' — prova em ' + esc(cn.brDate(p.exam.date)) : ''}</li>`).join('') +
        '</ul>'
      : '') +
    '<h2>Antes de escolher o que estudar</h2>' +
    '<p>Ler o edital inteiro de uma vez costuma travar mais do que ajudar. O caminho que funciona é transformar o conteúdo programático em lista marcável, distribuir as horas conforme o peso de cada matéria e só então abrir o material.</p>' +
    '<ul>' +
    '<li><a href="/ferramentas/edital-verticalizado">Checklist do edital</a> — responde o que estudar.</li>' +
    '<li><a href="/ferramentas/cronograma-de-estudos">Cronograma por peso</a> — responde quanto tempo dar para cada matéria.</li>' +
    '<li><a href="/ferramentas/calculadora-de-acertos">Calculadora de acertos</a> — responde quantas questões faltam para a sua meta.</li>' +
    '<li><a href="/como-estudar-para-concurso-do-zero">Como estudar do zero</a> — para quem nunca prestou concurso.</li>' +
    '</ul>' +
    disclaimer;

  renderPage({
    path,
    title: 'Concursos públicos por estado e município',
    metaTitle: radarAtivos.length ? 'Concursos 2027: inscrições abertas por estado | Trilha Aprova' : abertos ? 'Concursos com inscrições abertas por estado | Trilha Aprova' : 'Concursos por estado e município | Editais e prazos',
    description: 'Quer prestar concurso público? Consulte os editais por estado e cidade, confira cargos, bancas e prazos e veja onde fazer sua inscrição oficial.',
    kicker: 'CONCURSOS',
    lead: 'Escolha o estado e a cidade para consultar os concursos da região. Confira a situação de cada seleção e abra o edital oficial para ver como participar.',
    keyFacts: [
      ['Certames acompanhados', String(concursos.length)],
      ['Com inscrição aberta', String(concursosAbertos.length)],
      ['Vagas somadas nos certames abertos', concursosAbertos.reduce((s, c) => s + (c.vagas || 0), 0).toLocaleString('pt-BR') +
        (concursosAbertos.filter(c => c.vagas == null).length ? ' (sem contar os que não declaram vagas)' : '')],
      ['Estados', String(estados.length)]
    ],
    body,
    faq: [
      ...(radarAtivos.length ? rd.perguntas(null, radarAtivos) : []),
      { q: 'Como participar de um concurso público?', a: 'Escolha um cargo, confira os requisitos no edital e faça a inscrição no site indicado pela organizadora dentro do prazo. Verifique as instruções de pagamento ou isenção e acompanhe a confirmação da inscrição.' },
      { q: 'Qual concurso posso prestar com ensino médio?', a: 'Procure o quadro de cargos do edital e confira a coluna de escolaridade. Alguns cargos também exigem formação técnica, habilitação ou registro profissional. Verifique todos os requisitos antes de se inscrever.' },
      ...concursoFaq
    ],
    nodes: [listaNode(ORIGIN + path, concursos)],
    styles: ['/concursos.css', '/radar.css'],
    scripts: ['/concursos.js', '/radar.js'],
    priority: '0.9'
  });
}

/* ---- página de estado ---- */
const estadosPagina = [...estados, ...[...radarUfs.filter(uf => !estadoPorUf.has(uf)), ...ufsMantidas].map(uf => ({ uf, ufNome: cn.UF_NOMES[uf], ufSlug: uf.toLowerCase(), municipios: [], abertos: 0 }))];
for (const e of estadosPagina) {
  const path = '/concursos/' + e.ufSlug;
  const doEstado = e.municipios.flatMap(m => m.concursos);
  const noRadar = radarPorUf(e.uf), onde = rd.noEstado(e.uf);
  const nacionais = radarPorUf('BR');
  const vazio = !doEstado.length && !noRadar.length;
  const vencidos = vazio ? radar.itens.filter(i => i.uf === e.uf) : [];
  const vencidosHtml = vencidos.length ? `<h2>Concursos com inscrição encerrada ${esc(onde)}</h2><ul>${vencidos.map(i =>
    `<li><strong>${esc(rd.nome(i))}</strong>: inscrição ${esc(rd.prazo(i))}${i.prova ? `, prova prevista para ${cn.brDate(i.prova)}` : ''}${i.salario ? `, salário ${esc(i.salario)}` : ''}.</li>`).join('')}</ul>` + radarNota : '';
  const radarBloco = noRadar.length
    ? `<h2>Concursos com inscrição em janeiro e fevereiro de 2027 ${esc(onde)}</h2>` +
      `<p>${noRadar.length === 1 ? 'Há 1 concurso' : `São ${noRadar.length} concursos`} ${esc(onde)}${rd.somaVagas(noRadar) ? `, com ${rd.somaVagas(noRadar).toLocaleString('pt-BR')} ${rd.somaVagas(noRadar) === 1 ? 'vaga' : 'vagas'}` : ''}. ${noRadar.filter(i => i.inicio).length ? `Destes, ${noRadar.filter(i => i.inicio).length} ainda ${noRadar.filter(i => i.inicio).length === 1 ? 'vai abrir' : 'vão abrir'} a inscrição.` : 'Todos já estão com a inscrição aberta.'}</p>` +
      radarTabela(noRadar) + radarNota +
      (nacionais.length ? `<p>Concursos nacionais também aceitam candidatos do estado: ${nacionais.map(i => esc(i.orgao) + ' (' + esc(rd.prazo(i)) + ')').join(' e ')}.</p>` : '')
    : '';
  const body =
    ufStrip(e.uf) +
    alertaPrazo(doEstado) + radarBloco + vencidosHtml +
    (!doEstado.length ? '' : '<h2>Cidades com certame mapeado em ' + esc(e.ufNome) + '</h2>' +
    '<ul class="municipio-links">' +
    e.municipios.map(m => `<li><a href="${m.path}">${esc(m.municipio)}</a> — ${m.concursos.length} certame(s), ${esc(m.concursos[0].statusLabel.toLowerCase())}</li>`).join('') +
    '</ul>' +
    '<h2>Certames de ' + esc(e.ufNome) + '</h2>' +
    doEstado.map(c => concursoCard(c)).join('')) +
    avisoEdital(e.ufNome, 'concursos:' + e.ufSlug, doEstado) +
    '<p><a href="/concursos">Ver todos os estados</a> · <a href="/ferramentas">Ferramentas gratuitas de estudo</a></p>' +
    disclaimer;

  renderPage({
    path,
    title: 'Concursos públicos em ' + e.ufNome,
    metaTitle: noRadar.length ? `Concursos ${onde} 2027: vagas, salários e inscrições | Trilha Aprova` : 'Concursos públicos em ' + e.ufNome + ': editais por município | Trilha Aprova',
    description: noRadar.length ? `${noRadar.length === 1 ? '1 concurso' : noRadar.length + ' concursos'} ${onde} com inscrição em janeiro e fevereiro de 2027: cargo, nível, vagas, salário, taxa, prazo e data da prova.` : `Concursos públicos em ${e.ufNome} por município: banca, edital, prazo de inscrição e data de prova, com link da página oficial de cada órgão.`,
    kicker: 'CONCURSOS / ' + e.uf,
    lead: noRadar.length ? `Veja os concursos ${onde} com inscrição aberta ou por abrir em janeiro e fevereiro de 2027. O próximo prazo é ${cn.brDate(noRadar[0].fim)}: ${rd.nome(noRadar[0])}.` : vazio ? `Não há concurso com inscrição aberta ${onde} na nossa lista neste momento. Veja os que encerraram a inscrição e consulte os outros estados.` : `Certames de ${e.ufNome} acompanhados pela Trilha Aprova, agrupados por cidade. A informação vem da página oficial de cada órgão e traz a data em que foi conferida.`,
    keyFacts: noRadar.length ? [['Concursos na lista', String(noRadar.length)], ...(rd.somaVagas(noRadar) ? [['Vagas somadas', rd.somaVagas(noRadar).toLocaleString('pt-BR')]] : []), ['Próximo prazo', cn.brDate(noRadar[0].fim)]] : vazio ? [['Com inscrição aberta', '0'], ['Com inscrição encerrada', String(vencidos.length)]] : [['Cidades', String(e.municipios.length)], ['Certames', String(doEstado.length)], ['Com inscrição aberta', String(e.abertos)]],
    body,
    faq: [...(noRadar.length ? rd.perguntas(e.uf, noRadar) : []), ...concursoFaq],
    ...(noRadar.length || vazio ? { markdownPath: path + '.md' } : {}),
    nodes: doEstado.length ? [listaNode(ORIGIN + path, doEstado)] : [],
    trail: [['Concursos', '/concursos']],
    styles: ['/concursos.css', '/radar.css'],
    scripts: ['/concursos.js', '/radar.js'],
    priority: '0.8'
  });
  if (vazio) writeMarkdownMirror(path, `# Concursos públicos em ${e.ufNome}\n\nNão há concurso com inscrição aberta ${onde} na lista neste momento.\n\n` +
    vencidos.map(i => `- ${rd.nome(i)}: inscrição ${rd.prazo(i)}${i.prova ? `, prova prevista para ${cn.brDate(i.prova)}` : ''}`).join('\n') + `\n\nPágina: ${ORIGIN}${path}`);
  if (noRadar.length) writeMarkdownMirror(path, `# Concursos ${onde} com inscrição em janeiro e fevereiro de 2027\n\nConferido em ${cn.brDate(radar.conferidoEm)} por ${radar.fonte}. Confirme no edital.\n\n| Concurso | Nível | Vagas | Salário | Taxa | Inscrição | Prova |\n|---|---|---|---|---|---|---|\n` +
    noRadar.map(i => `| ${rd.nome(i)} | ${i.nivel.join(', ')} | ${i.vagas || 'ver edital'} | ${i.salario || 'ver edital'} | ${i.taxa || 'ver edital'} | ${rd.prazo(i)} | ${i.prova ? cn.brDate(i.prova) : 'ver edital'} |`).join('\n') +
    '\n\n' + rd.perguntas(e.uf, noRadar).map(f => `## ${f.q}\n\n${f.a}`).join('\n\n') + `\n\nPágina: ${ORIGIN}${path}`);
}

/* ---- página de município ---- */
for (const e of estados) {
  for (const m of e.municipios) {
    const outras = e.municipios.filter(o => o.municipioSlug !== m.municipioSlug);
    const body =
      ufStrip(e.uf) +
      alertaPrazo(m.concursos) +
      m.concursos.map(c => concursoCard(c, { heading: 'h2' })).join('') +
      '<h2>Como usar esta página</h2>' +
      '<p>Confirme o prazo e a data na página oficial antes de qualquer coisa: é o documento que vale. Depois transforme o conteúdo programático em lista com o <a href="/ferramentas/edital-verticalizado">checklist do edital</a>, distribua suas horas no <a href="/ferramentas/cronograma-de-estudos">cronograma por peso</a>, abra a <a href="/ferramentas/trilha-do-dia">trilha do dia</a> para saber o que estudar hoje e acompanhe o quanto falta para sua meta na <a href="/ferramentas/calculadora-de-acertos">calculadora de acertos</a>. Todas são gratuitas e funcionam dentro do navegador.</p>' +
      apostilaMunicipio(m) +
      avisoEdital(m.municipio, 'concursos:' + e.ufSlug + '/' + m.municipioSlug, m.concursos) +
      (outras.length
        ? '<h2>Outras cidades de ' + esc(e.ufNome) + '</h2><ul class="municipio-links">' +
          outras.map(o => `<li><a href="${o.path}">${esc(o.municipio)}</a></li>`).join('') + '</ul>'
        : '') +
      '<p><a href="/concursos/' + e.ufSlug + '">Ver todos os certames de ' + esc(e.ufNome) + '</a> · <a href="/concursos">Trocar de estado</a></p>' +
      disclaimer;

    renderPage({
      path: m.path,
      title: 'Concursos públicos em ' + m.municipio + ' (' + e.uf + ')',
      metaTitle: 'Concurso público em ' + m.municipio + ' ' + e.uf + ': edital, banca e datas | Trilha Aprova',
      description: `Concursos públicos em ${m.municipio} (${e.uf}): edital, banca, prazo de inscrição e data de prova, com link da página oficial do órgão.`,
      kicker: 'CONCURSOS / ' + e.uf + ' / ' + m.municipio.toUpperCase(),
      lead: `O que os editais de ${m.municipio} dizem hoje: banca, prazo e data de prova. Cada ficha aponta para a página oficial do órgão, que é o documento que vale.`,
      keyFacts: [['Cidade', m.municipio + ' — ' + e.ufNome], ['Certames', String(m.concursos.length)], ['Conferido em', cn.brDate(m.concursos[0].capturedAt)]],
      body,
      faq: concursoFaq,
      nodes: [listaNode(ORIGIN + m.path, m.concursos)],
      trail: [['Concursos', '/concursos'], [e.ufNome, '/concursos/' + e.ufSlug]],
      styles: ['/concursos.css'],
      scripts: ['/concursos.js'],
      priority: '0.8'
    });
  }
}

/* ------------------------------------------------------------------ *
 * Páginas por cidade (Baixada Santista)
 * ------------------------------------------------------------------ */

for (const c of cities) {
  const path = '/' + c.slug;
  const url = ORIGIN + path;
  const others = cities.filter(o => o.slug !== c.slug);

  const body =
    '<h2>Órgãos públicos que abrem seleções em ' + esc(c.city) + '</h2>' +
    '<ul class="orgaos">' + c.orgaos.map(o =>
      `<li><a href="${esc(o.url)}" rel="external nofollow">${esc(o.name)}</a><p>${esc(o.note)}</p></li>`).join('') + '</ul>' +
    c.sections.map(s => `<h2>${esc(s.h2)}</h2>${s.html}`).join('') +
    '<h2>Outras cidades da Baixada Santista</h2><ul class="city-links">' +
    others.map(o => `<li><a href="/${o.slug}">Concursos públicos em ${esc(o.city)}</a></li>`).join('') +
    '</ul><p>Veja também o panorama regional em <a href="/concursos-baixada-santista">como estudar para concursos na Baixada Santista</a>.</p>' +
    '<h2>Apostilas com PDF e audiobook</h2><ul>' + productLinks + '</ul>' +
    disclaimer;

  renderPage({
    path,
    title: `Concursos públicos em ${c.city} (${c.state})`,
    metaTitle: (c.metaTitle || `Concursos públicos em ${c.city} (${c.state})`) + ' | Trilha Aprova',
    description: c.description,
    kicker: `${c.region.toUpperCase()} · ${c.stateName.toUpperCase()}`,
    lead: c.lead,
    keyFacts: c.keyFacts,
    body,
    faq: c.faq,
    nodes: [{
      '@type': 'WebPageElement',
      '@id': url + '#local',
      name: `Preparação para concursos em ${c.city}`,
      about: {
        '@type': 'City',
        name: c.city,
        address: { '@type': 'PostalAddress', addressLocality: c.city, addressRegion: c.state, addressCountry: 'BR' },
        containedInPlace: { '@type': 'AdministrativeArea', name: c.region }
      },
      isPartOf: { '@id': url + '#webpage' }
    }, {
      '@type': 'Service',
      '@id': url + '#service',
      name: `Apostilas para concursos públicos em ${c.city}`,
      serviceType: 'Material digital de preparação para concursos públicos',
      provider: { '@id': ORIGIN + '/#organization' },
      areaServed: { '@type': 'City', name: c.city, addressRegion: c.state, addressCountry: 'BR' },
      audience: { '@type': 'Audience', audienceType: 'Candidatos a concursos públicos' }
    }],
    trail: [['Baixada Santista', '/concursos-baixada-santista']],
    priority: '0.8'
  });
}


/* ------------------------------------------------------------------ *
 * Concurso SEE-SP (PEFM 2027): página central + 11 regiões de classificação
 * Fonte única: content/seesp-regioes.json, extraído dos Anexos II, II-A e III-A
 * do edital (FGV, 19/11/2026). Uma página por REGIÃO (conteúdo próprio: vagas,
 * URE, cidades de prova e municípios atendidos), e não uma por cidade, para não
 * repetir a mesma página trocando só o nome do município.
 * ------------------------------------------------------------------ */
var seespRegioes = [];
{
  const SEESP = require('../content/seesp-regioes.json');
  const HUB = '/concurso-professor-see-sp-2027';
  const titleCase = s => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/ (Da|De|Do|Das|Dos|D')(?= )/g, m => m.toLowerCase());
  const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const seeProducts = products.filter(p => p.slug.startsWith('see-sp-professor-'));
  const disciplinaDoProduto = p => (p.storefront && p.storefront.concurso && p.storefront.concurso.cargo || p.shortName).replace(/^Professor de /, '').replace(/ \(PEFM\)$/, '');
  const regioes = Object.entries(SEESP.regioes).map(([n, r]) => {
    const sedes = SEESP.sedes.filter(s => s.regiao.includes(Number(n))).map(s => ({ ...s, nome: titleCase(s.sede) }));
    const principais = sedes.slice().sort((a, b) => b.abrangidos.length - a.abrangidos.length).slice(0, 3).map(s => s.nome);
    const destaque = sedes.find(s => /CAMPINAS|SÃO PAULO|SANTOS|RIBEIRÃO PRETO|SOROCABA|BAURU|SÃO JOSÉ DOS CAMPOS|PIRACICABA|SÃO JOSÉ DO RIO PRETO|PRESIDENTE PRUDENTE|ARAÇATUBA/.test(s.sede));
    const nomes = [...new Set([destaque && destaque.nome, ...principais].filter(Boolean))].slice(0, 3);
    const municipios = [...new Set(sedes.flatMap(s => s.abrangidos))];
    return { n: Number(n), ...r, sedes, nomes, municipios, path: `${HUB}/regiao-${n}-${slugify(nomes[0])}` };
  });
  seespRegioes = regioes;
  const tabelaVagas = r => {
    const discs = Object.keys(r.vagas25);
    return '<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Componente</th><th>Jornada de 25h</th><th>Jornada de 40h</th><th>Total</th></tr></thead><tbody>' +
      discs.map(d => { const a = r.vagas25[d] || 0, b = r.vagas40[d] || 0; return `<tr><td>${esc(d)}</td><td>${a}</td><td>${b || '—'}</td><td>${a + b}</td></tr>`; }).join('') +
      `</tbody><tfoot><tr><th>Total da região</th><th>${Object.values(r.vagas25).reduce((x, y) => x + y, 0)}</th><th>${Object.values(r.vagas40).reduce((x, y) => x + y, 0)}</th><th>${fmtInt(r.total)}</th></tr></tfoot></table></div>`;
  };
  const cards = seeProducts.length ? '<div class="ac-grid">' + seeProducts.map(p => apostilaCard(p)).join('') + '</div>' : '';
  const fonte = '<p class="page-note">Fonte: edital de abertura do concurso PEFM da Secretaria da Educação do Estado de São Paulo, organizado pela FGV e publicado em 19/11/2026 (Anexos II, II-A e III-A), conferido em 27/11/2026. Confirme sempre no site oficial: <a href="https://conhecimento.fgv.br/concursos/concursoseducsp27" rel="external nofollow">conhecimento.fgv.br/concursos/concursoseducsp27</a>.</p>';
  const comoFunciona = '<h2>Como funciona o concurso</h2><p>A inscrição é feita no site da FGV, com escolha do componente curricular, da jornada (25h ou 40h) e de uma região de classificação. A prova objetiva tem 30 questões (10 de gestão de sala de aula, comuns a todos, e 20 específicas), a discursiva tem 2 questões de até 20 linhas, e há uma prova prática de simulação de aula em vídeo, enviado de 19/03 a 02/04/2027. As provas objetiva e discursiva estão previstas para 25/04/2027. O município escolhido para fazer a prova não altera a região de classificação nem vincula a escolha de vagas.</p>';

  for (const r of regioes) {
    const outras = regioes.filter(o => o.n !== r.n);
    const linhas = r.sedes.map(s => `<tr><td>${esc(s.nome)}</td><td>${esc(s.ures.join(', '))}</td><td>${esc(s.abrangidos.join(', '))}</td></tr>`).join('');
    const maiores = Object.entries({ ...r.vagas25 }).map(([d, v]) => [d, v + (r.vagas40[d] || 0)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const body =
      `<h2>Vagas para professor na Região ${r.n} (${esc(r.nomes.join(', '))})</h2>` +
      `<p>A Região ${r.n} de classificação reúne ${r.sedes.reduce((x, s) => x + s.ures.length, 0)} Unidade(s) Regional(is) de Ensino e ${fmtInt(r.municipios.length)} município(s) atendido(s). Segundo o Anexo III-A do edital, são ${fmtInt(r.total)} vagas na região, com mais vagas em ${esc(maiores.map(([d, v]) => `${d} (${v})`).join(', '))}.</p>` +
      tabelaVagas(r) +
      '<p>Na Educação Especial (DI e TEA) só há vagas na jornada de 25 horas. As vagas reservadas a pessoas com deficiência são apuradas no âmbito estadual (Anexo III), não por região.</p>' +
      `<h2>Cidades de prova e municípios atendidos na Região ${r.n}</h2>` +
      '<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Município-sede da prova</th><th>Unidade Regional de Ensino (URE)</th><th>Municípios atendidos</th></tr></thead><tbody>' + linhas + '</tbody></table></div>' +
      comoFunciona +
      '<h2>Apostilas para o concurso de professor da SEE-SP</h2><p>Cada apostila segue o Anexo VI do edital para o componente curricular, com gestão de sala de aula, questões comentadas no formato da FGV, simulados, discursiva, roteiro da aula em vídeo e audiobook.</p>' + cards +
      '<h2>Outras regiões do concurso</h2><ul class="city-links">' + outras.map(o => `<li><a href="${o.path}">Região ${o.n} — ${esc(o.nomes.join(', '))}</a></li>`).join('') + `</ul><p><a href="${HUB}">Voltar ao panorama do concurso e à busca por cidade</a>.</p>` +
      fonte + disclaimer;
    const faq = [
      { q: `Quantas vagas de professor há na Região ${r.n} da SEE-SP?`, a: `O Anexo III-A do edital distribui ${fmtInt(r.total)} vagas para a Região ${r.n}, somando as jornadas de 25 e 40 horas. Os componentes com mais vagas na região são ${maiores.map(([d, v]) => `${d} (${v})`).join(', ')}.` },
      { q: `Onde faço a prova se moro em ${r.municipios[0]}?`, a: `O candidato escolhe, na inscrição, um dos 77 municípios-sede de aplicação. Na Região ${r.n}, as cidades de prova são ${r.sedes.map(s => s.nome).join(', ')}. A escolha do município de prova não altera a região de classificação.` },
      { q: `Quais Unidades Regionais de Ensino fazem parte da Região ${r.n}?`, a: `Integram a Região ${r.n}: ${r.sedes.flatMap(s => s.ures).join(', ')} (Anexo II do edital).` }
    ];
    renderPage({
      path: r.path,
      title: `Concurso professor SEE-SP 2027 — Região ${r.n}: ${r.nomes.join(', ')}`,
      metaTitle: `Professor SEE-SP 2027 Região ${r.n} (${r.nomes[0]}): vagas | Trilha Aprova`,
      description: `Vagas por disciplina, cidades de prova e os ${r.municipios.length} municípios da Região ${r.n} (${r.nomes[0]}) no concurso de professor SEE-SP 2027 (FGV).`,
      kicker: `SEE-SP 2027 · REGIÃO ${r.n} · ${fmtInt(r.total)} VAGAS`,
      lead: `Guia da Região ${r.n} de classificação do concurso PEFM da Secretaria da Educação de São Paulo: quantas vagas há em cada componente curricular, em quais cidades a prova é aplicada e quais municípios são atendidos por cada Unidade Regional de Ensino.`,
      keyFacts: [['Região de classificação', `Região ${r.n}`], ['Vagas na região', fmtInt(r.total)], ['Cidades de prova', String(r.sedes.length)], ['Municípios atendidos', fmtInt(r.municipios.length)], ['Banca', 'FGV'], ['Prova (data provável)', '25/04/2027']],
      body, faq,
      nodes: [{ '@type': 'WebPageElement', '@id': ORIGIN + r.path + '#regiao', name: `Região ${r.n} do concurso de professor da SEE-SP`,
        about: { '@type': 'AdministrativeArea', name: `Região ${r.n} de classificação — ${r.nomes.join(', ')}`, containsPlace: r.sedes.map(s => ({ '@type': 'City', name: s.nome, addressRegion: 'SP', addressCountry: 'BR' })) },
        isPartOf: { '@id': ORIGIN + r.path + '#webpage' } }],
      trail: [['Concursos', '/concursos'], ['Concurso professor SEE-SP 2027', HUB]],
      styles: ['/apostila-cards.css'], scripts: ['/apostila-cards.js'],
      priority: '0.7'
    });
  }

  const todos = regioes.flatMap(r => r.sedes.flatMap(s => s.abrangidos.map(m => [m, r, s]))).filter(([m]) => !/^São Paulo \(/.test(m));
  todos.push(['São Paulo (capital)', regioes.find(r => r.n === 1), regioes.find(r => r.n === 1).sedes.find(s => s.sede === 'SÃO PAULO')]);
  todos.sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  const letras = {};
  for (const t of todos) (letras[t[0][0].toUpperCase()] = letras[t[0][0].toUpperCase()] || []).push(t);
  const busca = Object.entries(letras).map(([L, arr]) => `<h3>${esc(L)}</h3><ul class="municipio-links">` +
    arr.map(([m, r, s]) => `<li><a href="${r.path}">${esc(m)}</a> — Região ${r.n}, prova em ${esc(s.nome)}</li>`).join('') + '</ul>').join('');
  const hubBody =
    '<h2>As 11 regiões de classificação</h2><div class="tabela-wrap"><table class="tabela"><thead><tr><th>Região</th><th>Principais cidades</th><th>Vagas</th><th>Municípios atendidos</th></tr></thead><tbody>' +
    regioes.map(r => `<tr><td><a href="${r.path}">Região ${r.n}</a></td><td>${esc(r.nomes.join(', '))}</td><td>${fmtInt(r.total)}</td><td>${fmtInt(r.municipios.length)}</td></tr>`).join('') +
    '</tbody></table></div>' + comoFunciona +
    '<h2>Apostilas por componente curricular</h2>' + cards +
    '<h2>Encontre a sua cidade</h2><p>Todos os municípios atendidos pelas Unidades Regionais de Ensino, em ordem alfabética, com a região de classificação e a cidade onde a prova é aplicada (Anexo II-A).</p>' + busca +
    fonte + disclaimer;
  renderPage({
    path: HUB,
    title: 'Concurso professor SEE-SP 2027: vagas por região e cidade de prova',
    metaTitle: 'Concurso Professor SEE-SP 2027: vagas por região | Trilha Aprova',
    description: 'As 5.000 vagas do concurso de professor da SEE-SP 2027 (FGV) por região, as 77 cidades de prova e os municípios atendidos por cada uma.',
    kicker: 'SEE-SP 2027 · FGV · 5.000 VAGAS',
    lead: 'Panorama do concurso de Professor de Ensino Fundamental e Médio da Secretaria da Educação de São Paulo: as 11 regiões de classificação, as vagas de cada uma, as 77 cidades de prova e a lista completa de municípios atendidos, para você saber onde concorrer e onde fazer a prova.',
    keyFacts: [['Vagas', '5.000'], ['Regiões de classificação', '11'], ['Cidades de prova', '77'], ['Unidades Regionais de Ensino', '91'], ['Banca', 'FGV'], ['Prova (data provável)', '25/04/2027']],
    body: hubBody,
    faq: [
      { q: 'Em quantas cidades é aplicada a prova da SEE-SP 2027?', a: 'O Anexo II-A do edital lista 77 municípios-sede de aplicação, correspondentes às 91 Unidades Regionais de Ensino do estado. O candidato escolhe um deles na inscrição.' },
      { q: 'A cidade da prova define onde vou trabalhar?', a: 'Não. A escolha do município de prova não altera a região nem a URE indicadas na inscrição e não vincula a escolha de vagas (item 4 do Capítulo 2 do edital).' },
      { q: 'Qual região tem mais vagas?', a: 'A Região 1, que reúne a capital e a Grande São Paulo, concentra 1.729 das 5.000 vagas, segundo o Anexo III-A.' }
    ],
    trail: [['Concursos', '/concursos']],
    styles: ['/apostila-cards.css'], scripts: ['/apostila-cards.js'],
    priority: '0.8'
  });
}

/* ------------------------------------------------------------------ *
 * Página de autoria (E-E-A-T)
 * ------------------------------------------------------------------ */

renderPage({
  path: '/sobre',
  title: 'Como a Trilha Aprova prepara as apostilas para concursos',
  metaTitle: 'Trilha Aprova | Como o edital e a banca orientam as apostilas',
  description: 'Saiba como o edital do cargo orienta os assuntos da apostila e como o perfil da banca guia as questões. Veja como usar o PDF e o audiobook na revisão.',
  kicker: 'INSTITUCIONAL',
  lead: 'Nas apostilas para concursos com edital publicado, a Trilha Aprova usa o conteúdo programático do cargo para selecionar os assuntos e o perfil da banca para orientar os exercícios. O PDF reúne o material de estudo e o audiobook permite revisar por assunto.',
  keyFacts: [
    ['Autoria dos materiais', AUTHOR_NAME],
    ['Tipo de operação', 'Editora digital independente'],
    ['Vínculo com bancas ou órgãos públicos', 'Nenhum'],
    ['Compra da apostila', 'Pagamento único, sem mensalidade'],
    ['Atendimento', SUPPORT_EMAIL]
  ],
  body:
    '<h2>O que conferir no edital</h2><p>Dois cargos do mesmo concurso podem ter provas diferentes. No anexo de conteúdo programático, localize o nome exato do seu cargo. Compare os conhecimentos básicos e específicos com o sumário da apostila e confira as retificações do edital.</p>' +
    '<h2>Como a banca orienta o treino</h2><p>Em uma prova de múltipla escolha, vale entender por que cada alternativa está errada. Em itens de certo ou errado, uma palavra como “sempre” pode mudar o sentido da afirmação. Consulte as <a href="/apostilas-por-banca">apostilas por banca</a> e pratique com <a href="/banco-de-questoes">questões de provas anteriores</a>.</p>' +
    '<h2>Da leitura à revisão em áudio</h2><p>Leia um tópico no PDF e resolva as questões antes de consultar os comentários. Se errar, marque a dúvida no <a href="/ferramentas/caderno-de-erros">caderno de erros</a>. Ouça o capítulo correspondente do audiobook e tente resolver a questão de novo sem olhar o gabarito.</p>' +
    '<h2>Como o conteúdo é revisado</h2><p>Quando um edital é retificado ou uma informação de referência muda, o material e as páginas públicas são corrigidos. As páginas de guia trazem a data da última atualização no rodapé do texto. Se você encontrar algo incorreto, escreva para o atendimento — correções são tratadas como prioridade.</p>' +
    `<h2>Atendimento</h2><p>Dúvidas sobre compra, acesso, reembolso ou conteúdo: <a href="/contato">formulário de contato</a> ou <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>. Perdeu o link da sua compra? Use <a href="/recuperar">recuperar minha compra</a> com o mesmo e-mail do pagamento.</p>` +
    '<h2>Materiais publicados</h2><ul>' + productLinks + '</ul>',
  faq: [
    { q: 'A Trilha Aprova é uma banca organizadora?', a: 'Não. Somos uma editora digital independente de materiais de estudo. Não organizamos concursos, não aplicamos provas e não temos vínculo com órgãos públicos ou bancas organizadoras.' },
    { q: 'Em que se baseia uma apostila pré-edital?', a: 'A edição pré-edital usa referências anteriores, como o último edital e provas da banca. Quando sair o novo edital, compare as disciplinas e as regras da prova com as que você estudou.' },
    { q: 'As apostilas garantem aprovação?', a: 'Não. Nenhum material de estudo pode garantir aprovação. A proposta é reduzir dispersão, direcionar a revisão e aumentar a qualidade do estudo, o que melhora as chances sem oferecer qualquer garantia de resultado.' },
    { q: 'Como falo com a Trilha Aprova?', a: `Pelo formulário em /contato ou pelo e-mail ${SUPPORT_EMAIL}. O atendimento também resolve recuperação de acesso e pedidos de reembolso.` }
  ],
  nodes: [{
    '@type': 'AboutPage',
    '@id': ORIGIN + '/sobre#aboutpage',
    mainEntity: { '@id': ORIGIN + '/#organization' }
  }],
  priority: '0.5'
});

/* ------------------------------------------------------------------ *
 * Hub de dúvidas — agrega perguntas de todo o site
 * ------------------------------------------------------------------ */

const hubFaq = [
  { q: 'Como são feitas as apostilas da Trilha Aprova?', a: 'Nas edições com edital publicado, os assuntos seguem o conteúdo programático do cargo e os exercícios consideram o perfil da banca. As edições pré-edital usam referências anteriores. Compare o sumário com o edital da sua prova antes de escolher.' },
  { q: 'Quanto custa uma apostila?', a: `A partir de ${brl(MIN_PRICE)} por apostila (o preço de cada uma está na página dela), em pagamento único. Não há assinatura, mensalidade nem renovação automática.` },
  { q: 'O que vem junto com a apostila?', a: 'O PDF completo, um resumo em áudio e o audiobook dividido em capítulos por assunto, além das questões com gabarito comentado descritas na página de cada material.' },
  { q: 'Como recebo o material?', a: 'A confirmação do pagamento libera automaticamente uma área individual com os arquivos para leitura, reprodução e download. Não há envio físico nem prazo de entrega.' },
  { q: 'Perdi o link de acesso. E agora?', a: 'Use a opção de recuperar minha compra informando o mesmo e-mail utilizado no pagamento. O acesso é reenviado para esse endereço.' },
  { q: 'Posso pedir reembolso?', a: 'Sim. O Código de Defesa do Consumidor prevê o prazo de 7 dias para o direito de arrependimento em compras pela internet. Solicite pelo canal de atendimento informando o e-mail usado na compra.' },
  { q: 'Vocês divulgam concursos abertos?', a: 'Sim, na seção /concursos reunimos fichas conferidas diretamente nas páginas oficiais dos órgãos e das bancas, sempre com a data de verificação e o link oficial do edital. As matérias de método focam preparação perene e sempre remetem ao edital oficial.' },
  { q: 'As apostilas servem para concursos em todo o Brasil?', a: `Sim. Hoje temos ${products.length} apostilas cobrindo seleções nacionais (como INSS, Receita Federal e IBGE), concursos estaduais e municipais (${stateNamesSummary}) e apostilas de matérias básicas e redação válidas para qualquer edital do país.` },
  { q: 'Audiobook substitui a leitura da apostila?', a: 'Não. O áudio funciona como revisão de conteúdo já lido. Ler, resolver questões e revisar erros continuam sendo as etapas que produzem aprendizado; o áudio aproveita os momentos em que ler é inviável.' },
  { q: 'As apostilas garantem aprovação?', a: 'Não. Nenhum material pode garantir aprovação. O objetivo é direcionar a revisão e melhorar a qualidade do estudo.' }
];

renderPage({
  path: '/perguntas-frequentes',
  title: 'Perguntas frequentes sobre as apostilas e sobre concursos',
  metaTitle: 'Perguntas frequentes | Trilha Aprova',
  description: 'Respostas diretas sobre preço, formato, entrega, reembolso e uso das apostilas da Trilha Aprova, e dúvidas de quem começa a estudar para concurso.',
  kicker: 'CENTRAL DE DÚVIDAS',
  lead: `As apostilas da Trilha Aprova custam a partir de ${brl(MIN_PRICE)} cada, em pagamento único, e incluem PDF, resumo em áudio e audiobook em oito capítulos. A entrega é digital e imediata após a confirmação do pagamento, válida em todo o Brasil. Abaixo estão as dúvidas mais frequentes sobre compra, acesso e método de estudo.`,
  keyFacts: [
    ['Preço por apostila', `a partir de ${brl(MIN_PRICE)}, pagamento único`],
    ['Formatos', 'PDF, resumo em áudio e audiobook em 8 capítulos'],
    ['Prazo de entrega', 'Imediato, após a confirmação do pagamento'],
    ['Direito de arrependimento', '7 dias, conforme o Código de Defesa do Consumidor'],
    ['Atendimento', SUPPORT_EMAIL]
  ],
  body:
    '<h2>Guias completos por assunto</h2><ul>' +
    guides.map(g => `<li><a href="/${g.slug}">${esc(g.title)}</a> — ${esc(g.description)}</li>`).join('') +
    '</ul>' +
    '<h2>Preparação por cidade no litoral de São Paulo</h2><ul class="city-links">' + cityLinks + '</ul>' +
    '<h2>Materiais disponíveis</h2><ul>' + productLinks + '</ul>' +
    '<h2>Ainda com dúvida?</h2>' +
    `<p>Escreva para <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> ou use o <a href="/contato">formulário de contato</a>. Para questões de compra, informe o e-mail usado no pagamento.</p>` +
    disclaimer,
  faq: hubFaq,
  trail: [],
  priority: '0.7'
});

/* ------------------------------------------------------------------ *
 * Home
 * ------------------------------------------------------------------ */

const homeFaq = [
  { q: 'O valor é mensal?', a: `Não. As apostilas atualmente à venda são compras únicas, a partir de ${brl(MIN_PRICE)} cada. ${destaque ? `Em destaque: a apostila ${destaque.shortName} (${destaque.examBoard}) já está disponível para compra.` : ''}` },
  { q: 'O material garante aprovação?', a: 'Nenhum material sério pode prometer aprovação sozinho. A proposta da Trilha Aprova é reduzir dispersão, melhorar a qualidade da revisão e ajudar você a chegar à prova mais preparado para reconhecer o conteúdo cobrado.' },
  { q: 'Posso baixar o PDF e os áudios?', a: 'Sim. Após a confirmação do pagamento, os formatos incluídos podem ser usados online e baixados na sua área de acesso.' },
  { q: 'E se eu perder meu link?', a: 'Use “Já comprei” no topo da página e recupere o acesso com o mesmo e-mail utilizado na compra.' }
];

const homeTitle = 'Apostilas para Concursos Públicos em PDF e Audiobook | Trilha Aprova';
const homeDescription = 'Vai prestar concurso público? Consulte editais e prazos de inscrição. Encontre apostilas por cargo e banca com PDF, questões comentadas e audiobook.';
const HOME_FEATURE_IMAGE = ORIGIN + '/assets/social/trilha-aprova.jpg';

const homeNodes = [
  webPageNode(ORIGIN + '/', { title: homeTitle, description: homeDescription, image: HOME_FEATURE_IMAGE, updated: BUILD_DATE, hasFaq: true, hasBreadcrumb: false, speakableSelectors: ['h1', '.catalog-summary', '.spec-list'] }),
  faqNode(ORIGIN + '/', homeFaq),
  {
    '@type': 'ItemList',
    '@id': ORIGIN + '/#catalog',
    name: 'Apostilas Trilha Aprova',
    numberOfItems: products.length,
    itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: ORIGIN + '/apostilas/' + p.slug, name: p.shortName }))
  }
];


/* Bloco de destaque da home (capa grande, números, conteúdo, método e formato).
   Vem do produto com storefront.destaque no catálogo: trocar a apostila em
   evidência é só mudar esse campo (pedido do André, 26/11/2026). */
function destaqueHomeHtml(p) {
  const d = p.storefront.destaqueHome || {};
  const k = p.storefront.concurso || {};
  const preco = brl(p.priceCents);
  const comprar = `/comprar?produto=${esc(p.slug)}`;
  return `<section class="catalog-hero shell" id="apostilas" data-sc-object="${esc(p.slug)}"><div class="catalog-hero-media" aria-label="Capa da apostila ${esc(p.shortName)}"><div class="cover-aura" aria-hidden="true"></div>` +
    `<a href="/apostilas/${esc(p.slug)}"><img class="catalog-cover" src="${esc(assetVer(p.storefront.cover3d))}" width="600" height="750" loading="eager" decoding="async" fetchpriority="high" alt="Capa da apostila ${esc(p.shortName)}, edição completa"></a></div>` +
    `<div class="catalog-label"><span class="catalog-index">APOSTILA EM DESTAQUE • DISPONÍVEL</span><span class="product-tag">${esc(d.tag || p.storefront.badge)}</span>` +
    `<h2 class="catalog-hero-title">${esc(d.titulo || p.shortName)} <em>${esc(d.tituloEm || '')}</em></h2><p class="catalog-summary">${esc(d.resumo || p.description)}</p>` +
    '<dl class="spec-list">' +
    `<div><dt>Conteúdo</dt><dd>${esc(d.conteudo || '')}</dd></div>` +
    `<div><dt>Prova</dt><dd>${esc(d.prova || '')}</dd></div>` +
    '<div><dt>Formatos</dt><dd>PDF completo + resumo de áudio + audiobook com oito capítulos em português brasileiro</dd></div>' +
    '<div><dt>Disponibilidade</dt><dd>Acesso digital individual liberado após a confirmação do pagamento.</dd></div></dl>' +
    `<div class="price-stack hero-price"><span>oferta da apostila completa · pagamento único</span><strong>${preco}</strong><small>pagamento único • acesso online e download após a confirmação</small></div>` +
    `<a class="buy-button catalog-buy" href="${comprar}">Comprar apostila por ${preco}</a>` +
    `<p class="catalog-security">Pagamento protegido e acesso individual ao PDF, resumo em áudio e oito capítulos do audiobook após confirmação.</p></div></section>` +
    `<section class="specimen-strip" aria-label="Dados do concurso ${esc(p.shortName)}"><div class="shell specimen-grid">` +
    (d.numeros || []).map(([n, t]) => `<article><b>${esc(n)}</b><span>${esc(t)}</span></article>`).join('') + '</div></section>' +
    `<section class="scroll-statement shell"><span class="eyebrow">TRILHA APROVA • ${esc((p.storefront.shortTag || p.shortName).toUpperCase())}</span><p class="scroll-fill" data-scroll-fill>${esc(d.frase || '')}</p></section>` +
    `<section class="section shell evidence-section" id="metodo"><div class="section-heading"><span class="eyebrow">APOSTILA COMPLETA • ${esc((p.storefront.shortTag || '').toUpperCase())}</span><h2>Conteúdo conforme o edital do cargo de ${esc(k.cargo || d.titulo || '')}.</h2></div><div class="stack-cards">` +
    (d.cards || []).map(([t, x], i) => `<article class="stack-card spotlight-card" data-stack-card style="--stack-i:${i}"><span class="stack-num">${String(i + 1).padStart(2, '0')}</span><div><h3>${esc(t)}</h3><p>${esc(x)}</p></div></article>`).join('') + '</div></section>' +
    `<section class="section trail-section" id="trilha"><div class="shell trail-layout"><div class="trail-copy"><span class="eyebrow">MÉTODO TRILHA APROVA</span><h2>Um roteiro de preparação para a prova de ${esc(d.titulo || '')}.</h2><p>A apostila segue o edital item por item. A sequência orienta o estudo, do diagnóstico aos exercícios e à revisão em áudio.</p></div>` +
    '<div class="trail-map" data-trail-map><div class="trail-line" aria-hidden="true"><span class="trail-fill"></span><i class="trail-dot"></i></div>' +
    (d.trilha || []).map(([sm, t, x], i) => `<article class="trail-stop" data-trail-stop><b>${i + 1}</b><div><small>${esc(sm)}</small><h3>${esc(t)}</h3><p>${esc(x)}</p></div></article>`).join('') + '</div></div></section>' +
    `<section class="section shell format-section"><div class="format-stage xp-format"><div class="format-copy"><span class="eyebrow">EDIÇÃO COMPLETA</span><h2>Leia. Ouça. Pratique.</h2><p>${esc(d.resumo || '')} O acesso é liberado após a confirmação do pagamento.</p>` +
    `<div class="format-labels"><span>PDF completo</span><span>${esc(k.questoes ? k.questoes.toLocaleString('pt-BR') + ' questões comentadas' : 'Questões comentadas')}</span><span>Audiobook em pt-BR</span><span>Acesso digital após pagamento</span></div></div>` +
    '<div class="format-benefits" aria-label="O que vem na apostila">' +
    `<article class="format-benefit"><small class="panel-kicker">LEITURA</small><h3>PDF direcionado</h3><p>${esc(k.paginas ? k.paginas.toLocaleString('pt-BR') + ' páginas' : 'Conteúdo')} feitas pelo edital, com lei seca de toda a legislação cobrada.</p></article>` +
    '<article class="format-benefit"><small class="panel-kicker">ESCUTA</small><h3>Audiobook em pt-BR</h3><p>Oito capítulos e um resumo da véspera, com narração em português brasileiro, na área do comprador.</p></article>' +
    `<article class="format-benefit"><small class="panel-kicker">TREINO</small><h3>Questões e simulados</h3><p>${esc(k.questoes ? k.questoes.toLocaleString('pt-BR') : '')} questões com comentários e simulados no formato da prova.</p></article></div></div></section>`;
}
let home = fs.readFileSync('public/index.html', 'utf8')
  .replace(/<!-- seo:start -->[\s\S]*?<!-- seo:end -->/g, '')
  .replace(/<meta name="google-site-verification"[^>]*>/g, '')
  .replace(/<!-- discovery:start -->[\s\S]*?<!-- discovery:end -->/g, '');

if (destaque) {
  const dk = destaque.storefront.concurso || {};
  const dPreco = brl(destaque.priceCents);
  const dClose = `<section class="catalog-close"><div class="shell close-grid"><div><span class="catalog-index">${esc((destaque.storefront.shortTag || destaque.shortName).toUpperCase())} • DISPONÍVEL</span><h2>${esc((dk.cargo || destaque.shortName).toUpperCase())}${destaque.examBoard ? ' • ' + esc(destaque.examBoard.toUpperCase()) : ''}</h2><p>Apostila completa com PDF, questões comentadas, resumo e audiobook disponível para compra imediata.</p></div><div class="close-buy"><div><strong>${dPreco}</strong></div><a class="buy-button" href="/comprar?produto=${esc(destaque.slug)}">Comprar esta apostila</a></div></div></section>`;
  const dMobileBar = `<div class="mobile-buybar" aria-label="Compra rápida da apostila ${esc(destaque.shortName)}"><div><strong>${dPreco}</strong></div><a href="/comprar?produto=${esc(destaque.slug)}">Comprar ${esc(destaque.storefront.shortTag || destaque.shortName)}</a></div>`;
  home = home.replace(/<!-- destaque:start -->[\s\S]*?<!-- destaque:end -->/, () => '<!-- destaque:start -->' + destaqueHomeHtml(destaque) + '<!-- destaque:end -->')
    .replace(/<!-- destaque-faq:start -->[\s\S]*?<!-- destaque-faq:end -->/, () => '<!-- destaque-faq:start --><details><summary>O valor é mensal?</summary><p>Não. Cada apostila é uma compra única. A apostila em destaque, ' + esc(destaque.shortName) + ', custa ' + dPreco + ', em pagamento único.</p></details><!-- destaque-faq:end -->')
    .replace(/<section class="catalog-close">[\s\S]*?<\/section>/, () => dClose)
    .replace(/<div class="mobile-buybar"[\s\S]*?<\/div><\/div>|<div class="mobile-buybar"[\s\S]*?<\/a><\/div>/, () => dMobileBar);
}
home = home
  .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(homeTitle)}</title>`)
  .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(homeDescription)}">`)
  .replace('</head>', seoBlock({ path: '/', title: homeTitle, description: homeDescription, image: HOME_FEATURE_IMAGE, nodes: homeNodes }) + '</head>');

/* Número por extenso no começo de frase. "5 ferramentas que funcionam" abre um
   parágrafo com algarismo, o que lê mal em texto corrido; acima de dez o extenso
   é que fica ruim, então volta o algarismo. */
const EXTENSO = ['zero', 'uma', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'];
const porExtenso = n => {
  const palavra = EXTENSO[n] || String(n);
  return palavra.charAt(0).toUpperCase() + palavra.slice(1);
};

const discovery = '<!-- discovery:start -->' +
  '<section class="section shell seo-discovery">' +
  '<div class="section-heading"><span class="eyebrow">ENCONTRE SUA PRÓXIMA LEITURA</span>' +
  '<h2>Apostilas para concursos com PDF e audiobook</h2>' +
  '<p>Nas edições com edital publicado, o conteúdo do cargo orienta a teoria e o perfil da banca guia os exercícios. Confira o sumário e as amostras disponíveis antes de escolher.</p></div>' +
  catalogDirectoryHtml('/') +
  `<ul>${productLinks}</ul>` +
  '<h3>Ferramentas gratuitas, sem cadastro</h3>' +
  /* A contagem sai de tools.length, não do teclado. Este parágrafo anunciava
     "três ferramentas" e listava cinco logo abaixo — o bloco que tenta ganhar
     confiança dizendo "não pedimos seu e-mail" errava a própria conta na frente
     do leitor. Derivada da lista, a frase não tem como divergir de novo. */
  `<p>${porExtenso(tools.length)} ferramentas que funcionam dentro do navegador e não pedem e-mail: ` +
  'a trilha do dia responde o que estudar agora, o caderno de erros devolve o que você errou antes de esquecer, ' +
  'o edital verticalizado vira checklist, o cronograma responde quanto tempo dar para cada matéria ' +
  'e a calculadora responde quantas questões faltam para a sua meta.</p>' +
  `<ul>${tools.map(t => `<li><a href="/ferramentas/${t.slug}">${esc(t.title)}</a></li>`).join('')}</ul>` +
  '<p><a href="/ferramentas">Ver todas as ferramentas gratuitas</a></p>' +
  '<h3>Preparação no litoral de São Paulo</h3>' +
  '<p>Estuda para concursos em Santos, São Vicente, Guarujá, Praia Grande ou Cubatão? Cada guia abaixo reúne os órgãos que abrem seleções na cidade, onde conferir o edital oficial e como organizar leitura, exercícios e revisão em áudio.</p>' +
  `<ul class="city-links">${cityLinks}</ul>` +
  '<h3>Guias de estudo</h3>' +
  `<ul>${guides.map(g => `<li><a href="/${g.slug}">${esc(g.title)}</a></li>`).join('')}</ul>` +
  '<h3>Matérias novas toda semana</h3>' +
  '<p>A seção de matérias publica textos sobre método de estudo: leitura de edital, cronograma, revisão, questões e rotina de quem estuda trabalhando.</p>' +
  (articlesNewestFirst.length
    ? `<ul>${articlesNewestFirst.slice(0, 5).map(a => `<li><a href="/materias/${a.slug}">${esc(a.title)}</a></li>`).join('')}</ul>`
    : '') +
  '<p><a href="/materias">Ver todas as matérias</a></p>' +
  '<p><a href="/apostilas-para-concurso">Ver o catálogo completo</a> · <a href="/perguntas-frequentes">Perguntas frequentes</a> · <a href="/sobre">Sobre a Trilha Aprova</a></p>' +
  '</section><!-- discovery:end --></main>';

home = home.replace('</main>', discovery);

/* A prateleira do catálogo vem do catálogo: quando uma apostila entra ou sai,
   a home conta a mesma história que a loja, sem ninguém lembrar de editar. */
const carousel = '<div class="ac-carousel" aria-label="Todas as apostilas"><button type="button" class="ac-car-btn ac-car-prev" aria-label="Anterior">‹</button><div class="ac-car-track">' +
  products.map((p, idx) => `<a class="ac-car-item" href="/apostilas/${p.slug}"><img src="${esc(p.storefront.cover3d)}" alt="Capa da apostila ${esc(p.shortName)}" width="200" height="250" loading="${idx < 6 ? 'eager' : 'lazy'}" decoding="async"></a>`).join('') +
  '</div><button type="button" class="ac-car-btn ac-car-next" aria-label="Próxima">›</button></div>';
const shelf = '<div class="ac-grid">' + products.map(p => apostilaCard(p)).join('') + '</div>';

home = home
  .replace(/<!-- catalogo:intro:start -->[\s\S]*?<!-- catalogo:intro:end -->/,
    '<!-- catalogo:intro:start -->' + esc(products.length === 1
      ? 'Uma apostila publicada. Cada material tem concurso, banca, formatos e oferta próprios.'
      : `São ${products.length} apostilas publicadas. Cada uma tem concurso, banca, formatos e oferta próprios, e só entra aqui com PDF, resumo em áudio e audiobook em capítulos completos.`) + '<!-- catalogo:intro:end -->')
  .replace(/<!-- catalogo:start -->[\s\S]*?<!-- catalogo:end -->/,
    '<!-- catalogo:start -->' + shelf + '<!-- catalogo:end -->');

/* A home abria direto na apostila, como se a primeira pergunta de quem chega
   fosse "qual comprar". Não é: é "tem concurso aberto perto de mim?". Esta
   faixa responde isso antes da vitrine, e cada quadro leva a uma página que
   existe de verdade. Os números saem da base de concursos, não de estimativa —
   por isso mudam sozinhos quando um edital entra ou um prazo vence. */
const ICONES = {
  mapa: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  lista: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="m3 6 2 2 3.5-3.5M3 13l2 2 3.5-3.5M3 20l2 2 3.5-3.5M12 6h9M12 13h9M12 20h9"/></svg>',
  relogio: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" d="M12 7.2V12l3.2 2"/></svg>',
  fone: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.6" y="13.6" width="4.4" height="6.2" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="17" y="13.6" width="4.4" height="6.2" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  livro: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" d="M4 4.5h6a2.5 2.5 0 0 1 2 1 2.5 2.5 0 0 1 2-1h6v14h-6a2.5 2.5 0 0 0-2 1 2.5 2.5 0 0 0-2-1H4Z"/><path fill="none" stroke="currentColor" stroke-width="1.7" d="M12 5.5v14"/></svg>'
};

const promoSlide = (i, href, icone, eyebrow, titulo, texto, cta) =>
  `<a class="promo-slide" href="${esc(href)}" style="--promo-i:${i}">` +
  `<span class="promo-icon" aria-hidden="true">${ICONES[icone]}</span>` +
  `<span class="promo-text"><span class="promo-eyebrow">${esc(eyebrow)}</span>` +
  `<strong>${esc(titulo)}</strong><span class="promo-sub">${esc(texto)}</span></span>` +
  `<span class="promo-cta">${esc(cta)}</span></a>`;

/* O número de vagas é a única estatística que o site publica sobre si mesmo,
   então ele é somado da própria base e não de lugar nenhum. Certame que não
   declara vagas (cadastro de reserva) fica de fora da soma e é dito em voz
   alta: um total inflado é a forma mais fácil de perder a confiança de quem
   confere. */
const vagasAbertas = concursosAbertos.reduce((s, c) => s + (c.vagas || 0), 0);
const semVagasDeclaradas = concursosAbertos.filter(c => c.vagas == null).length;
const vagasTexto = vagasAbertas.toLocaleString('pt-BR');

const promos = [
  ['/concursos', 'mapa', 'CONCURSOS ABERTOS',
    `${vagasTexto} vagas com inscrição aberta agora.`,
    `Em ${concursosAbertos.length} certames de ${new Set(concursosAbertos.map(c => c.municipio)).size} cidades, somados das páginas oficiais dos órgãos` +
    (semVagasDeclaradas ? ` (${semVagasDeclaradas} deles não declaram número de vagas e ficaram fora da conta)` : '') + '.',
    'Ver por estado e cidade'],
  ['/ferramentas/trilha-do-dia', 'lista', 'FERRAMENTA GRATUITA',
    'Você senta para estudar e não sabe o que abrir.',
    'Diga quanto tempo tem hoje e o peso de cada matéria. A trilha devolve os blocos do dia, começando pelo que mais cai e você menos domina.',
    'Montar a trilha de hoje']
];

/* O terceiro quadro só é um prazo se existir um prazo próximo de verdade.
   Quando não existe, ele vira o que o site sempre tem a oferecer. */
{
  const abertosComData = concursosAbertos.filter(c => c.inscricaoFim);
  const proxima = abertosComData.map(c => c.inscricaoFim).sort()[0];
  const dias = proxima ? cn.daysBetween(BUILD_DATE, proxima) : null;
  if (dias !== null && dias >= 0 && dias <= 14) {
    const naData = abertosComData.filter(c => c.inscricaoFim === proxima);
    const cidades = [...new Set(naData.map(c => c.municipio))];
    promos.push([
      cidades.length === 1 ? naData[0].path : '/concursos', 'relogio', 'PRAZO MAIS PRÓXIMO',
      cn.deadlineNotice({ inscricaoFim: proxima }, BUILD_DATE).text,
      `${naData.length === 1 ? 'Um certame encerra' : naData.length + ' certames encerram'} a inscrição nesta data${cidades.length === 1 ? ' em ' + cidades[0] : ''}. Confirme na página oficial antes de programar o estudo.`,
      naData.length === 1 ? 'Ver a ficha' : 'Ver as fichas'
    ]);
  } else {
    promos.push(['/ferramentas/cronograma-de-estudos', 'relogio', 'FERRAMENTA GRATUITA',
      'Quantas horas dar para cada matéria?',
      'O cronograma distribui as horas que você realmente tem conforme o peso de cada disciplina na prova.',
      'Montar meu cronograma']);
  }
}

/* ------------------------------------------------------------------ *
 * A home do portal.
 *
 * O desenho é o de um jornal: manchete grande à esquerda, radar de prazos à
 * direita, grade de notícias abaixo e uma faixa de assuntos. O que muda em
 * relação à versão que rodava no navegador é de onde vem cada palavra.
 *
 * Lá, tudo era texto fixo — "724 vagas", "5 concursos em Guarulhos", "17/09",
 * "14 set 2026" — escrito à mão num dia e congelado para sempre. Num portal de
 * concursos isso não é um detalhe de implementação: é a diferença entre
 * informar e enganar. Quem chega em novembro procurando prazo encontraria o
 * prazo de setembro, apresentado como se fosse de hoje.
 *
 * Aqui cada número e cada data saem de content/concursos.json na hora da build.
 * Quando um edital entra, um prazo vence ou uma prova é marcada, a home muda
 * sozinha. E quando não há o que dizer, a seção some em vez de inventar.
 * ------------------------------------------------------------------ */
const ASSET_PORTAL = '/assets/portal/';

/* A manchete é o certame mais relevante de hoje, não um texto escolhido a dedo:
   entre os abertos, o que tem mais vagas. Se nenhum estiver aberto, o portal
   diz o que de fato tem — os certames que acompanha — em vez de anunciar
   inscrição que não existe. */
const manchete = (() => {
  const abertos = [...concursosAbertos].sort((a, b) => (b.vagas || 0) - (a.vagas || 0));
  const cidadesAbertas = new Set(concursosAbertos.map(c => c.municipio)).size;
  if (abertos.length && vagasAbertas) {
    return {
      href: '/concursos',
      chip: 'CONCURSOS EM DESTAQUE',
      titulo: `${estados.length === 1 ? 'Concursos em ' + estados[0].ufNome : 'Concursos públicos'}: ${vagasTexto} vagas com inscrição aberta agora`,
      /* O total é somado dos certames que declaram vagas. Quem não declara
         (cadastro de reserva) fica de fora — e isso é dito na própria manchete,
         porque um número inflado é a forma mais barata de perder a confiança de
         quem vai conferir na fonte oficial logo em seguida. */
      linha: 'Veja cidades, bancas, cargos e prazos em fichas conferidas a partir das páginas oficiais dos órgãos' +
        (semVagasDeclaradas ? `. São ${concursosAbertos.length} certames abertos, e ${semVagasDeclaradas} deles não declaram número de vagas — ficaram fora da soma` : '') + '.',
      cta: 'Ver todos os concursos',
      numeros: [[vagasTexto, 'vagas somadas'], [String(concursosAbertos.length), 'certames abertos'],
        [String(cidadesAbertas), 'cidades'], [String(estados.length), estados.length === 1 ? 'estado no mapa' : 'estados no mapa']]
    };
  }
  return {
    href: '/concursos',
    chip: 'PORTAL DE CONCURSOS',
    titulo: `${concursos.length} certames acompanhados nas páginas oficiais dos órgãos`,
    linha: 'Nenhuma inscrição aberta neste momento. As fichas seguem no ar com banca, prazo e data de prova de cada certame.',
    cta: 'Ver o mapa de concursos',
    numeros: [[String(concursos.length), 'certames no mapa'],
      [String(new Set(concursos.map(c => c.municipio)).size), 'cidades'],
      [String(estados.length), estados.length === 1 ? 'estado' : 'estados'],
      [String(tools.length), 'ferramentas grátis']]
  };
})();

/* Radar: as cidades com mais certames acompanhados. A coluna da direita mostra
   o prazo quando ele existe — e "Ver ficha" quando não existe, porque escrever
   uma data onde não há data é a forma mais cara de perder a confiança de quem
   confere na fonte. */
const radarCidades = (() => {
  const porCidade = new Map();
  for (const c of concursos) {
    const atual = porCidade.get(c.municipio) || { municipio: c.municipio, path: c.path, total: 0, abertos: 0, prazo: null };
    atual.total++;
    if (c.status === 'inscricoes_abertas') {
      atual.abertos++;
      if (c.inscricaoFim && (!atual.prazo || c.inscricaoFim < atual.prazo)) atual.prazo = c.inscricaoFim;
    }
    porCidade.set(c.municipio, atual);
  }
  return [...porCidade.values()]
    .sort((a, b) => b.abertos - a.abertos || b.total - a.total || a.municipio.localeCompare(b.municipio))
    .slice(0, 5);
})();

/* Prazos da semana: só datas que ainda não passaram, em ordem. Inclui fim de
   inscrição e dia de prova, que são as duas coisas que fazem alguém perder o
   concurso por desatenção.

   Os eventos são agrupados por data + cidade + tipo, e não listados um a um. A
   prefeitura que publica cinco editais no mesmo dia tem cinco prazos idênticos,
   e sem o agrupamento o painel vira "17 SET Guarulhos" repetido cinco vezes —
   cinco linhas para dizer uma coisa só, empurrando para fora as outras cidades
   que a pessoa não sabe que existem. Agrupado, cabe o prazo de cinco cidades
   diferentes no mesmo espaço, que é a informação que ela veio buscar. */
const prazosProximos = (() => {
  const grupos = new Map();
  const juntar = (data, tipo, c, nota) => {
    const chave = `${data}|${c.municipio}|${tipo}`;
    const atual = grupos.get(chave);
    if (atual) { atual.quantos++; return; }
    grupos.set(chave, { data, tipo, path: c.path, municipio: c.municipio, nota, quantos: 1 });
  };
  for (const c of concursos) {
    if (c.inscricaoFim && c.inscricaoFim >= BUILD_DATE && c.status === 'inscricoes_abertas') {
      juntar(c.inscricaoFim, 'inscricao', c, `Encerra a inscrição — ${c.edital}`);
    }
    if (c.dataProva && c.dataProva >= BUILD_DATE) {
      juntar(c.dataProva, 'prova', c, (c.dataProvaConfirmada ? 'Prova' : 'Prova prevista') + ` — ${c.edital}`);
    }
  }
  return [...grupos.values()]
    .map(g => g.quantos === 1 ? g : {
      ...g,
      // Mais de um certame na mesma data e cidade: o link passa a ser a página
      // da cidade, porque a ficha de um deles não responde pelos outros.
      path: g.path.split('/').slice(0, 4).join('/'),
      nota: g.tipo === 'inscricao'
        ? `${g.quantos} certames encerram a inscrição`
        : `${g.quantos} certames com prova neste dia`
    })
    .sort((a, b) => a.data.localeCompare(b.data) || b.quantos - a.quantos)
    .slice(0, 4);
})();

const MESES_CURTOS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const diaMes = iso => ({ dia: iso.slice(8, 10), mes: MESES_CURTOS[Number(iso.slice(5, 7)) - 1] });

/* As "últimas notícias" de um portal de concursos são os certames acompanhados
   e as matérias publicadas — não manchetes escritas à mão. Cada cartão aponta
   para uma página que existe, com um resumo que veio da própria ficha. */
const cartoesNoticia = (() => {
  const cartoes = [];

  for (const a of articlesNewestFirst.slice(0, 2)) {
    cartoes.push({
      tag: 'MATÉRIAS', href: `/materias/${a.slug}`, imagem: 'portal-strip-edital-foto.webp',
      titulo: a.title, texto: a.description || a.excerpt || '', data: a.published
    });
  }

  const ordem = [...concursos].sort((a, b) => {
    const peso = c => (c.status === 'inscricoes_abertas' ? 0 : c.dataProva && c.dataProva >= BUILD_DATE ? 1 : 2);
    return peso(a) - peso(b) || String(b.capturedAt).localeCompare(String(a.capturedAt));
  });
  const fotos = ['portal-hero-concursos-foto.webp', 'portal-strip-alertas-foto.webp', 'portal-hero-prazos-foto.webp',
    'portal-square-concursos-foto.webp', 'portal-hero-ferramentas-foto.webp', 'portal-strip-simulados-foto.webp'];
  /* Uma cidade por cartão, em duas passadas. A base é feita de prefeituras que
     publicam vários editais no mesmo dia: sem a trava, os seis cartões viram
     seis vezes Guarulhos e o portal parece cobrir uma cidade só. A segunda
     passada só entra se não houver cidades bastantes para encher a grade —
     repetir cidade é ruim, deixar buraco é pior. */
    const usadas = new Set();
    const escolhidos = ordem.filter(c => !usadas.has(c.municipio) && usadas.add(c.municipio));
    for (const c of ordem) { if (escolhidos.length >= 6 - cartoes.length) break; if (!escolhidos.includes(c)) escolhidos.push(c); }

    escolhidos.slice(0, 6 - cartoes.length).forEach((c, i) => {
      const tag = c.status === 'inscricoes_abertas' ? 'INSCRIÇÕES ABERTAS'
        : c.dataProva && c.dataProva >= BUILD_DATE ? 'PROVA MARCADA' : 'CONCURSOS';
      const detalhe = c.vagas ? `${c.vagas} ${c.vagas === 1 ? 'vaga' : 'vagas'}` : 'cadastro de reserva';
      cartoes.push({
        tag, href: c.path, imagem: fotos[i % fotos.length],
        titulo: `${c.orgao} — ${c.edital}`,
        texto: c.resumo || `${detalhe}, banca ${c.banca}. ${c.statusLabel}.`,
        data: c.capturedAt || BUILD_DATE
      });
    });
  return cartoes;
})();

const cartaoNoticia = n =>
  `<article class="portal-news-card"><a class="portal-news-image" href="${esc(n.href)}" ` +
  `style="background-image:url('${ASSET_PORTAL}${n.imagem}')"><span>${esc(n.tag)}</span></a>` +
  `<a class="portal-news-copy" href="${esc(n.href)}"><h3>${esc(n.titulo)}</h3><p>${esc(n.texto)}</p>` +
  `<small>${esc(cn.brDate(String(n.data).slice(0, 10)))}</small></a></article>`;

const assuntoLink = (icone, rotulo, href) =>
  `<a href="${esc(href)}"><span aria-hidden="true">${icone}</span><b>${esc(rotulo)}</b></a>`;

const atalhoCard = (href, icone, titulo, texto, cta) =>
  `<a class="atalho-card" href="${esc(href)}">` +
  `<span class="atalho-icon" aria-hidden="true">${ICONES[icone]}</span>` +
  `<strong>${esc(titulo)}</strong><span>${esc(texto)}</span>` +
  `<span class="atalho-cta">${esc(cta)}</span></a>`;

/* O que o portal oferece, dito de uma vez.
 *
 * Este bloco morava a 60% da página, depois da vitrine inteira da apostila.
 * Quem chegava pelo Google lia a manchete, rolava para dentro da venda de um
 * material de Santos e ia embora sem descobrir que o site acompanha dezenas de
 * certames e entrega cinco ferramentas de graça — que é justamente o motivo de
 * alguém voltar amanhã. Notícia se lê uma vez; ferramenta se usa toda semana.
 *
 * Agora ele vem logo depois da manchete, e o texto deixou de ser escrito em
 * relação à loja ("nem tudo aqui é para comprar", uma frase que só faz sentido
 * para quem já sabe que existe uma loja). Passou a ser a descrição do serviço,
 * com os números vindos da base: o visitante sabe o tamanho do que tem pela
 * frente antes de decidir se fica. A última linha anuncia a apostila logo
 * abaixo — sem ela, a página trocava de assunto no meio sem avisar. */
const cidadesCobertas = new Set(concursos.map(c => c.municipio)).size;
const ondeCobre = estados.length === 1 ? `de ${estados[0].ufNome}` : `de ${estados.length} estados`;
const atalhosHtml = '<!-- atalhos:start -->' +
  '<section class="section shell atalhos" aria-label="O que o portal oferece"><div class="section-heading">' +
  '<span class="eyebrow">O QUE VOCÊ ENCONTRA AQUI</span>' +
  '<h2>Vai prestar concurso público? Comece pelo edital.</h2>' +
  `<p>A Trilha Aprova acompanha ${concursos.length} certames em ${cidadesCobertas} cidades ${ondeCobre}: banca, cargo, salário, prazo e o link do edital oficial de cada um. ` +
  `Junto vão ${tools.length} ferramentas que rodam dentro do seu navegador e não pedem e-mail. ` +
  'Já escolheu o cargo? Confira as matérias da apostila e use o audiobook para revisar.</p></div>' +
  '<div class="atalho-grid">' +
  atalhoCard('/concursos', 'mapa', 'Concursos por cidade',
    `${concursos.length} certames com banca, prazo e data de prova, cada um com o link da página oficial do órgão.`, 'Ver editais e prazos') +
  atalhoCard('/ferramentas', 'lista', `${porExtenso(tools.length)} ferramentas de estudo`,
    'Trilha do dia, caderno de erros, checklist do edital, cronograma por peso e calculadora de acertos. Rodam no navegador e não pedem e-mail.', 'Usar agora') +
  atalhoCard('/materias', 'livro', 'Matérias sobre método',
    'Como ler um edital, como revisar e como manter a rotina de quem estuda trabalhando.', 'Ler as matérias') +
  atalhoCard('/como-estudar-com-apostila-e-audiobook', 'fone', 'Estudar ouvindo',
    'Como usar o audiobook no deslocamento sem transformar a escuta em distração.', 'Ver o método') +
  '</div></section><!-- atalhos:end -->';

/* A manchete.
 *
 * O banner de /assets/portal já é uma peça acabada: traz título, subtítulo,
 * chips e botão desenhados dentro da imagem, do lado esquerdo, com a fotografia
 * à direita. Escrever a manchete viva por cima dele resulta em dois títulos
 * empilhados — foi exatamente o que aconteceu na primeira tentativa.
 *
 * Recortar a metade fotográfica também não resolve, porque a pessoa retratada
 * fica justamente onde o degradê escuro precisa estar para o texto branco ser
 * legível: ou o texto some, ou ela some.
 *
 * Então o banner entra inteiro, como foi desenhado, e a informação viva fica na
 * faixa logo abaixo, onde ela tem contraste próprio e não disputa espaço com
 * nada. O texto do banner é permanente ("encontre concursos abertos"), não uma
 * data nem um número, então não envelhece. O que envelhece — vagas, certames,
 * cidades, prazo — é justamente o que o build escreve. */
const bannersHtml = '<!-- banners:start -->' +
  /* Manchete e radar. */
  '<section class="portal-lead-layout portal-wide" aria-label="Destaques do portal">' +
  `<a class="portal-lead" href="${esc(manchete.href)}" aria-label="${esc(manchete.titulo)}">` +
  `<img class="portal-lead-arte" src="${ASSET_PORTAL}portal-hero-concursos.webp?v=${ASSET_VERSION}" ` +
  `width="2172" height="724" alt="" fetchpriority="high" decoding="async">` +
  `<div class="portal-lead-copy"><span class="portal-chip">${esc(manchete.chip)}</span>` +
  `<strong class="portal-lead-titulo">${esc(manchete.titulo)}</strong><p>${esc(manchete.linha)}</p>` +
  `<span class="portal-button">${esc(manchete.cta)} &nbsp;→</span></div>` +
  `<div class="portal-lead-stats">${manchete.numeros.map(([n, r]) => `<span><b>${esc(n)}</b> ${esc(r)}</span>`).join('')}</div>` +
  '</a>' +

  '<aside class="portal-side-stack">' +
  '<section class="portal-side-card"><header><h2>◆ &nbsp;RADAR DE INSCRIÇÕES</h2><a href="/concursos">Ver todas →</a></header>' +
  radarCidades.map(c =>
    `<a href="${esc(c.path)}"><span><b>${esc(c.municipio)}</b><small>` +
    esc(c.abertos ? `${c.abertos} com inscrição aberta de ${c.total}` :
      `${c.total} ${c.total === 1 ? 'certame acompanhado' : 'certames acompanhados'}`) +
    `</small></span><em>${esc(c.prazo ? 'até ' + cn.brDate(c.prazo).slice(0, 5) : 'Ver ficha')}</em></a>`).join('') +
  '</section>' +
  (prazosProximos.length ?
    '<section class="portal-side-card portal-deadlines"><header><h2>▣ &nbsp;PRÓXIMOS PRAZOS</h2><a href="/concursos">Ver calendário →</a></header>' +
    prazosProximos.map(e => {
      const { dia, mes } = diaMes(e.data);
      return `<a href="${esc(e.path)}"><time datetime="${esc(e.data)}">${dia}<br><small>${mes}</small></time>` +
        `<span><b>${esc(e.municipio)}</b><small>${esc(e.nota)}</small></span></a>`;
    }).join('') + '</section>' : '') +
  '</aside></section>' +

  /* O que o portal oferece entra aqui, e não depois das notícias: a grade de
     notícias sozinha mede 2.014 px no celular. Deixar a apresentação do serviço
     abaixo dela empurrava-a para 4.030 px — quase cinco telas de rolagem antes
     de o visitante descobrir que existem ferramentas gratuitas. */
  atalhosHtml +

  /* Grade de notícias + convite da newsletter. */
  '<section class="portal-news-layout portal-wide">' +
  '<div class="portal-news-main"><div class="portal-section-head"><h2>ÚLTIMAS NOTÍCIAS</h2>' +
  '<a href="/concursos">Ver todos os certames →</a></div>' +
  `<div class="portal-news-grid">${cartoesNoticia.map(cartaoNoticia).join('')}</div></div>` +
  '<aside class="portal-news-aside"><section class="portal-newsletter-card"><span aria-hidden="true">✉</span>' +
  '<h2>RECEBA ALERTAS DE CONCURSOS</h2>' +
  '<p>Seja avisado sobre novas apostilas, conteúdos e atualizações do portal.</p>' +
  '<button type="button" data-newsletter-open>Quero receber</button>' +
  '<small>Sem spam. Cancele quando quiser.</small></section></aside></section>' +

  /* Navegue por assuntos. */
  '<section class="portal-topics portal-wide"><div class="portal-section-head"><h2>NAVEGUE POR ASSUNTOS</h2></div>' +
  '<div class="portal-topic-grid">' +
  assuntoLink('▱', 'Todas as Apostilas', '/apostilas-para-concurso') +
  assuntoLink('▣', 'Por Banca', '/apostilas-por-banca') +
  assuntoLink('◇', 'Educação', '/apostilas/area/educacao') +
  assuntoLink('◉', 'Administrativa', '/apostilas/area/administrativa') +
  assuntoLink('⌖', 'Policial', '/apostilas/area/policial-e-seguranca') +
  assuntoLink('▤', 'Concursos Abertos', '/concursos') +
  assuntoLink('⌘', 'Ferramentas', '/ferramentas') +
  assuntoLink('▥', 'Matérias', '/materias') +
  '</div></section>' +
  '<!-- banners:end -->';



/* Um replace só, e com função no lugar da string: o conteúdo é escrito a partir
   da base e carrega "R$", e um "$" numa string de substituição é lido pelo
   próprio JS como instrução, não como texto. Os atalhos deixaram de ter replace
   próprio porque agora moram dentro do bloco de banners, logo abaixo da
   manchete — os marcadores continuam lá para quem for procurá-los. */
home = home.replace(/<!-- banners:start -->[\s\S]*?<!-- banners:end -->/, () => bannersHtml);

/* Cargos, Vagas e Remunerações (13/11/2026): salário, vagas, taxa e prazo de cada concurso com apostila,
   com "Ler mais" (página da apostila) e "Fazer inscrição" (site oficial da banca, abre fora do site). */
const comDados = products.filter(p => p.storefront.concurso && p.storefront.concurso.salario);
const cargosHtml = '<!-- cargos:start --><section class="ac-cargos shell" id="cargos-e-salarios" aria-labelledby="cargos-titulo">' +
  '<h2 id="cargos-titulo">Cargos, Vagas e Remunerações</h2>' +
  '<p class="ac-cargos-lead">Os concursos que têm apostila na Trilha Aprova. Confira salário, vagas, taxa e prazo, e confirme sempre no edital oficial.</p>' +
  '<div class="ac-table-wrap"><table class="ac-table ac-cargos-table"><thead><tr><th>Cargo</th><th>Vagas</th><th>Remuneração</th><th>Inscrições</th><th>Taxa</th><th>Requisito</th><th></th></tr></thead><tbody>' +
  comDados.map(p => { const k = p.storefront.concurso; return '<tr>' +
    `<td class="ac-cargo"><a href="/apostilas/${p.slug}"><strong>${esc(k.cargo)}</strong></a><small>${esc(k.local)}${p.examBoard ? ' · ' + esc(p.examBoard) : ''}</small></td>` +
    `<td class="ac-vagas" data-label="Vagas">${esc(k.vagas || '—')}</td><td class="ac-sal" data-label="Remuneração">${esc(k.salario)}</td><td class="ac-insc-data" data-label="Inscrições">${esc(k.inscricoes || '—')}</td><td class="ac-taxa" data-label="Taxa">${esc(k.taxa || 'ver edital')}</td><td class="ac-req" data-label="Requisito">${esc(k.requisito || '—')}</td>` +
    `<td class="ac-btns"><a class="ac-ler" href="/apostilas/${p.slug}">Ler mais</a>${k.url && !/encerrad|suspens/i.test(k.inscricoes || '') ? `<a class="ac-insc" href="${esc(k.url)}" target="_blank" rel="noopener nofollow">Fazer inscrição ↗</a>` : ''}</td></tr>`; }).join('') +
  '</tbody></table></div><p class="ac-cargos-note">Dados conferidos em sites de notícias e editais em ' + esc(BUILD_DATE) + '. Valores e datas podem mudar com retificações: o edital oficial é sempre a referência.</p></section><!-- cargos:end -->';
home = home.replace(/<!-- cargos:start -->[\s\S]*?<!-- cargos:end -->/, '');
/* Faixa "Novidade: simulados" na home (13/11/2026, modelo enviado pelo André, na paleta Trilha Aprova). */
const simHomeHtml = simulados.length ? (() => {
  const s = simulados[0], min = Math.min(...simulados.map(x => x.priceCents));
  return '<!-- simulados:start --><section class="simb shell" id="simulados" aria-labelledby="simb-titulo">' +
    `<div class="simb-vis"><a href="/simulados/${s.slug}" aria-label="Ver ${esc(s.shortName)}"><img class="simb-capa" src="${esc(assetVer(s.storefront.cover3d))}" alt="Capa do caderno ${esc(s.shortName)}" width="640" height="800" loading="lazy" decoding="async"></a></div>` +
    '<div class="simb-txt"><span class="simb-new">NOVO</span><h2 id="simb-titulo">Novidade: simulados para treinar antes da prova.</h2>' +
    '<ul><li>5 provas completas e inéditas</li><li>No formato da banca</li><li>Com o tempo oficial da prova</li><li>Cartão-resposta para marcar</li><li>Gabarito comentado</li><li>Feito para o seu cargo</li></ul></div>' +
    `<div class="simb-cta"><p>a partir de <b>${brl(min)}</b></p><a class="simb-btn" href="/simulados/${s.slug}">📋 Ver simulados</a>` +
    `<a class="simb-amostra" href="${esc(s.storefront.sample)}" data-espiar="${esc(s.storefront.sample)}" data-titulo="${esc(s.shortName)}">📋 Ver amostra grátis</a></div>` +
    '</section><!-- simulados:end -->';
})() : '';
home = home.replace(/<!-- simulados:start -->[\s\S]*?<!-- simulados:end -->/, '');
/* Vitrine de capas no topo: carrega o H1 principal da página inicial acima da dobra. */
const vitrineHtml = '<!-- vitrine-capas:start --><section class="ac-vitrine" aria-label="Apostilas disponíveis"><div class="ac-vitrine-in">' +
  '<div class="ac-vitrine-t"><h1>Apostilas para Concursos Públicos em PDF e Audiobook</h1><span>3 cadernos em 1 PDF + audiobook incluso</span></div>' + carousel + '</div></section><!-- vitrine-capas:end -->';
home = home.replace(/<!-- vitrine-capas:start -->[\s\S]*?<!-- vitrine-capas:end -->/, '');
home = home.replace('<!-- banners:start -->', vitrineHtml + '<!-- banners:start -->');
home = home.replace('<!-- banners:end -->', '<!-- banners:end -->' + cargosHtml + simHomeHtml);
/* Próximos concursos do país: começo da lista na home; o botão abre a lista inteira em janela.
   As páginas /concursos/<uf> é que ranqueiam: a janela é só atalho de quem já está no site. */
home = home.replace(/<!-- radar:start -->[\s\S]*?<!-- radar:end -->/, '').replace(/<link rel="stylesheet" href="\/radar\.css[^"]*">/g, '').replace(/<script src="\/radar\.js[^"]*" defer><\/script>/g, '');
if (radarAtivos.length) {
  const topo = radarAtivos.filter(i => i.vagas && cn.daysBetween(BUILD_DATE, i.fim) >= 7).sort((a, b) => b.vagas - a.vagas).slice(0, 8);
  const radarHome = '<!-- radar:start --><section class="radar-home shell" id="proximos-concursos" aria-labelledby="radar-t"><h2 id="radar-t">Próximos concursos no Brasil</h2>' +
    `<p>${radarAtivos.length} concursos com inscrição em janeiro e fevereiro de 2027. Estes são os que têm mais vagas.</p>` +
    radarTabela(topo, { comUf: true }) +
    '<a class="radar-btn" href="/concursos#lista-nacional" data-radar-open>Ver a lista completa</a>' +
    '<p class="radar-ufs"><strong>Por estado:</strong> ' + radarUfs.map(uf => `<a href="/concursos/${uf.toLowerCase()}">${esc(cn.UF_NOMES[uf])}</a>`).join(' ') + '</p>' + radarNota + '</section><!-- radar:end -->';
  home = home.replace('<!-- cargos:start -->', () => radarHome + '<!-- cargos:start -->')
    .replace('</head>', `<link rel="stylesheet" href="${assetVer('/radar.css')}"></head>`)
    .replace('</body>', `<script src="${assetVer('/radar.js')}" defer></script></body>`);
}
fs.writeFileSync('public/radar-concursos.json', JSON.stringify({ conferidoEm: radar.conferidoEm, itens: radarAtivos.map(({ produtos, ...i }) => ({ ...i, apostila: (produtos || []).find(s => products.some(p => p.slug === s)) })) }) + '\n');
home = home.replace(/<link rel="stylesheet" href="\/apostila-cards\.css[^"]*">/g, '').replace(/<script src="\/apostila-cards\.js[^"]*" defer><\/script>/g, '');
home = home.replace('</head>', `<link rel="stylesheet" href="${assetVer('/apostila-cards.css')}"></head>`).replace('</body>', `<script src="${assetVer('/apostila-cards.js')}" defer></script></body>`);

fs.writeFileSync('public/index.html', home);

addUrl('/', { priority: '1.0', images: products.map(p => p.storefront.cover3d) });
corpus.unshift({ path: '/', title: homeTitle, description: homeDescription, updated: BUILD_DATE, text: plain(homeDescription + ' ' + homeFaq.map(f => f.q + ' ' + f.a).join(' ')) });

/* ------------------------------------------------------------------ *
 * Páginas institucionais existentes
 * ------------------------------------------------------------------ */

const legalPages = [
  ['contato', 'Atendimento e contato da Trilha Aprova', '0.5',
    'Fale com a Trilha Aprova: dúvidas sobre apostilas, audiobooks, pagamento, acesso aos materiais e recuperação de compra. Atendimento por e-mail, em português.'],
  ['termos', 'Termos de uso e compra', '0.3',
    'Termos de uso e de compra da Trilha Aprova: o que você recebe ao comprar uma apostila digital, regras de uso do material, pagamento e responsabilidades.'],
  ['privacidade', 'Política de privacidade', '0.3',
    'Política de privacidade da Trilha Aprova: quais dados coletamos na compra, como são usados, por quanto tempo ficam guardados e como pedir a exclusão deles.'],
  ['cookies', 'Política de cookies', '0.3',
    'Política de cookies da Trilha Aprova: quais cookies o site usa, para que servem, quais são opcionais e como gerenciar suas preferências a qualquer momento.'],
  ['cancelamentos', 'Cancelamentos e reembolsos', '0.4',
    'Cancelamentos e reembolsos da Trilha Aprova: o prazo de arrependimento de 7 dias previsto no Código de Defesa do Consumidor e como solicitar o estorno.'],
  ['entrega-e-acesso', 'Entrega e acesso aos materiais', '0.4',
    'Entrega e acesso aos materiais da Trilha Aprova: como o PDF e o audiobook chegam após o pagamento, em quanto tempo e o que fazer se você perder o link.']
];

for (const [name, label, priority, description] of legalPages) {
  const file = 'public/' + name + '.html';
  const path = '/' + name;
  let h = fs.readFileSync(file, 'utf8').replace(/<!-- seo:start -->[\s\S]*?<!-- seo:end -->/g, '');
  const title = h.match(/<title>(.*?)<\/title>/)?.[1] || 'Trilha Aprova';
  h = h.replace(/<meta name="description"[^>]*>/g, '')
    .replace('</title>', `</title><meta name="description" content="${esc(description)}">`);
  const nodes = [
    webPageNode(ORIGIN + path, { title, description, image: COVER, updated: BUILD_DATE, hasFaq: false, hasBreadcrumb: true, speakableSelectors: ['h1'] }),
    breadcrumbNode(ORIGIN + path, [['Início', '/'], [label, path]])
  ];
  h = h.replace('</head>', seoBlock({ path, title, description, image: COVER, nodes }) + '</head>');
  fs.writeFileSync(file, h);
  addUrl(path, { priority });
}

/* ------------------------------------------------------------------ *
 * Páginas privadas: noindex
 * ------------------------------------------------------------------ */

for (const name of ['dashboard', 'comprar', 'obrigado', 'recuperar', 'caderno-ativado']) {
  const file = 'public/' + name + '.html';
  let h = fs.readFileSync(file, 'utf8')
    .replace(/<meta name="robots"[^>]*>/g, '')
    .replace('</head>', '<meta name="robots" content="noindex,nofollow"></head>');
  fs.writeFileSync(file, h);
}

/* ------------------------------------------------------------------ *
 * /comprar: a página de pagamento precisa falar do produto certo
 *
 * O slug chega por ?produto= e já roteava o pagamento corretamente, mas o
 * texto visível era fixo — quem clicava em "Comprar" na apostila de Inspetor
 * lia a descrição da apostila de Autores. Aqui o catálogo vira um JSON na
 * própria página; o HTML escrito à mão continua sendo o que aparece sem JS.
 * ------------------------------------------------------------------ */

/** Divide um ponto de prova em parte forte e resto, para o olho achar o número. */
function benefit(point) {
  const text = String(point);
  const numeric = /^(\d[\d.,]*\s+\S+)\s+([\s\S]+)$/.exec(text);
  if (numeric) return { strong: numeric[1], rest: numeric[2] };
  const colon = text.indexOf(': ');
  if (colon > 0) return { strong: text.slice(0, colon + 1), rest: text.slice(colon + 2) };
  const dash = text.indexOf(' — ');
  if (dash > 0) return { strong: text.slice(0, dash), rest: text.slice(dash + 1) };
  return { strong: '', rest: text };
}

/** Capa otimizada servida do próprio domínio, quando existe uma. */
const LOCAL_COVER = { 'autores-ibam-2026': '/assets/apostila-santos-ibam-3d.webp' };

function checkoutCover(product) {
  const local = LOCAL_COVER[product.slug];
  if (local) {
    if (!fs.existsSync('public' + local)) throw new Error('Capa local ausente: ' + local);
    return local;
  }
  const url = product.storefront.cover3d;
  return url.startsWith(ORIGIN) ? url.slice(ORIGIN.length) : url;
}

const checkoutProducts = Object.fromEntries([...products, ...simulados].map(p => [p.slug, {
  badge: p.storefront.badge,
  nome: p.shortName,
  descricao: p.description,
  publico: p.audience,
  capa: checkoutCover(p),
  alt: (p.kind === 'simulados' ? 'Capa do caderno ' : 'Capa da apostila ') + p.shortName,
  preco: brl(p.priceCents),
  de: p.compareAtCents ? brl(p.compareAtCents) : '',
  bump: p.kind === 'simulados' || p.slug === 'redacao-nivel-fundamental-2026' || !catalog['redacao-nivel-fundamental-2026']?.active ? null : { nome: catalog['redacao-nivel-fundamental-2026'].shortName, preco: brl(1490), cheio: brl(catalog['redacao-nivel-fundamental-2026'].priceCents), capa: catalog['redacao-nivel-fundamental-2026'].storefront.cover3d },
  centavos: p.priceCents,
  beneficios: p.proofPoints.slice(0, 4).map(benefit)
}]));

fs.writeFileSync('public/comprar.html',
  fs.readFileSync('public/comprar.html', 'utf8').replace(
    /<!-- produtos:start -->[\s\S]*?<!-- produtos:end -->/,
    '<!-- produtos:start --><script id="produtos-json" type="application/json">' +
    json(checkoutProducts) + '</script><!-- produtos:end -->'));

/* ------------------------------------------------------------------ *
 * sitemap.xml (com lastmod e imagens)
 * ------------------------------------------------------------------ */

const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
  urls.map(u =>
    '  <url><loc>' + ORIGIN + u.loc + '</loc>' +
    '<lastmod>' + u.lastmod + '</lastmod>' +
    '<priority>' + u.priority + '</priority>' +
    [...new Set(u.images)].map(i => '<image:image><image:loc>' + esc(absoluteImageUrl(i)) + '</image:loc></image:image>').join('') +
    '</url>').join('\n') +
  '\n</urlset>\n';
fs.writeFileSync('public/sitemap.xml', sitemap);

/* ------------------------------------------------------------------ *
 * robots.txt — inclui liberação explícita para rastreadores de IA (GEO)
 * ------------------------------------------------------------------ */

const AI_AGENTS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot',
  'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot',
  'Applebot-Extended', 'Bingbot', 'DuckAssistBot', 'Amazonbot', 'meta-externalagent',
  'CCBot', 'cohere-ai', 'YouBot', 'Diffbot', 'MistralAI-User', 'Bytespider'
];

const robots =
  '# Trilha Aprova — apostilas para concursos públicos\n' +
  '# Conteúdo público liberado para rastreadores de pesquisa.\n\n' +
  'User-agent: *\n' +
  'Allow: /\n' +
  'Disallow: /api/\n' +
  'Disallow: /acesso\n' +
  'Disallow: /dashboard\n' +
  'Disallow: /comprar\n' +
  'Disallow: /obrigado\n' +
  'Disallow: /recuperar\n' +
  'Disallow: /caderno-ativado\n' +
  'Disallow: /gsc/\n\n' +
  // Merchant Center (19/11/2026): o Storebot-Google confere preço e disponibilidade
  // também no checkout, então /comprar fica liberado só para ele.
  'User-agent: Storebot-Google\n' +
  'Allow: /\n' +
  'Disallow: /api/\n' +
  'Disallow: /acesso\n' +
  'Disallow: /dashboard\n' +
  'Disallow: /obrigado\n' +
  'Disallow: /recuperar\n' +
  'Disallow: /caderno-ativado\n' +
  'Disallow: /gsc/\n\n' +
  AI_AGENTS.map(a => `User-agent: ${a}\nAllow: /\nDisallow: /api/\nDisallow: /acesso\nDisallow: /dashboard\n`).join('\n') +
  '\n' +
  `Sitemap: ${ORIGIN}/sitemap.xml\n`;
fs.writeFileSync('public/robots.txt', robots);

/* ------------------------------------------------------------------ *
 * llms.txt e llms-full.txt (GEO)
 * ------------------------------------------------------------------ */

const indice = indicePublico(products, ORIGIN, path => fs.existsSync('public' + path));
fs.writeFileSync('public/consulta-apostilas.json', JSON.stringify(indice) + '\n');

const llms =
  '# Trilha Aprova\n\n' +
  '> As apostilas da Trilha Aprova para concursos com edital publicado são organizadas pelo conteúdo programático do cargo e pelo perfil da banca. Edições pré-edital usam referências anteriores. Os materiais incluem PDF, questões comentadas e audiobook em capítulos, ' +
  `a partir de ${brl(MIN_PRICE)} em pagamento único, com entrega digital imediata para todo o país.\n\n` +
  `Autoria: ${AUTHOR_NAME}. Atendimento: ${SUPPORT_EMAIL}. Idioma: português do Brasil.\n` +
  'A Trilha Aprova não é banca organizadora, não tem vínculo com órgãos públicos e não promete aprovação. As fichas de concursos em /concursos são conferidas diretamente nas páginas oficiais dos órgãos e das bancas.\n' +
  `Cobertura: ${products.length} apostilas para concursos nacionais e estaduais (${stateNamesSummary}), organizadas por banca (${boardNamesSummary}), área e escolaridade. Venda e entrega digital imediata para todo o Brasil.\n\n` +
  `- [Índice em JSON de apostilas e audiobooks](${ORIGIN}/consulta-apostilas.json): capítulos por assunto, amostras disponíveis e links para as páginas originais.\n\n` +
  '## Catálogo por banca, área, estado e escolaridade\n\n' +
  `- [Todas as apostilas](${ORIGIN}/apostilas-para-concurso): catálogo completo com ${products.length} apostilas em PDF + audiobook.\n` +
  `- [Apostilas por banca](${ORIGIN}/apostilas-por-banca): índice completo das bancas organizadoras.\n` +
  taxonomy.allHubs.map(h => `- [${h.title}](${ORIGIN}${h.path}): ${h.items.length} apostila(s). ${h.description}`).join('\n') + '\n\n' +
  '## Apostilas (HTML + Espelhos Markdown para RAG)\n\n' +
  `Cada página de apostila e guia de estudo possui também versão em Markdown limpo adicionando \`.md\` ao endereço (ex.: ${ORIGIN}/apostilas/${products[0].slug}.md).\n\n` +
  products.map(p => `- [${p.shortName}](${ORIGIN}/apostilas/${p.slug}) ([MD](${ORIGIN}/apostilas/${p.slug}.md)): ${p.description} Preço: ${brl(p.priceCents)}, pagamento único. Público: ${p.audience}. Referência: ${productRefLabel(p)}.`).join('\n') +
  `\n- [Catálogo completo](${ORIGIN}/apostilas-para-concurso): todas as apostilas disponíveis com PDF e audiobook.\n\n` +
  '## Concurso professor SEE-SP 2027 por região\n\n' +
  `- [Panorama do concurso e busca por cidade](${ORIGIN}/concurso-professor-see-sp-2027): as 5.000 vagas por região de classificação, as 77 cidades de prova e os municípios atendidos (edital FGV de 19/11/2026).\n` +
  seespRegioes.map(r => `- [Região ${r.n} — ${r.nomes.join(', ')}](${ORIGIN}${r.path}): ${fmtInt(r.total)} vagas, ${r.sedes.length} cidade(s) de prova e ${r.municipios.length} município(s) atendido(s).`).join('\n') + '\n\n' +
  '## Guias de estudo\n\n' +
  guides.map(g => `- [${g.title}](${ORIGIN}/${g.slug}) ([MD](${ORIGIN}/${g.slug}.md)): ${g.description}`).join('\n') +
  '\n\n## Matérias (atualizadas semanalmente)\n\n' +
  `- [Todas as matérias](${ORIGIN}/materias): seção de conteúdo sobre método de estudo, atualizada toda semana.\n` +
  articlesNewestFirst.map(a => `- [${a.title}](${ORIGIN}/materias/${a.slug}): ${a.description} Publicada em ${a.published}.`).join('\n') +
  '\n\n## Banco de questões de provas oficiais\n\n' +
  `- [Banco de questões](${ORIGIN}/banco-de-questoes): ${fmtInt(BANCO.total)} questões reais de concursos, tiradas dos cadernos de prova oficiais com o gabarito definitivo da banca. Treino e simulado; 10 respostas grátis por dia, sem limite no Trilha Plus.\n` +
  bancoPaginas.map(p => `- [Questões ${p.titulo} (${p.banca} ${p.ano || ''})](${ORIGIN}${p.path}): ${fmtInt(p.total)} questões com gabarito definitivo.`).join('\n') + '\n' +
  bancoMateriaPaginas.map(p => `- [Questões de ${p.m}](${ORIGIN}${p.path}): ${fmtInt(p.total)} questões de provas oficiais.`).join('\n') +
  '\n\n## Questões, redação e revisão\n\n' +
  `- [Trilha Plus](${ORIGIN}/plus): assinatura de R$ 24,90 por mês com banco de questões sem limite, 60 explicações de questão, 20 correções de redação e caderno de erros sincronizado.\n` +
  `- [Explicação de questão](${ORIGIN}/ferramentas/caderno-de-erros#explicacao): cole a questão que errou e receba a resposta explicada, a pegadinha e como revisar; 3 por mês grátis.\n` +
  `- [Correção de redação](${ORIGIN}/corretor): nota por critério, erros apontados e versão reescrita; 1 correção grátis por mês.` +
  '\n\n## Ferramentas gratuitas (sem cadastro, sem envio de dados)\n\n' +
  `- [Todas as ferramentas](${ORIGIN}/ferramentas): ${tools.length} ferramentas que rodam no navegador do usuário, sem cadastro e sem e-mail.\n` +
  tools.map(t => `- [${t.title}](${ORIGIN}/ferramentas/${t.slug}): ${t.description} Gratuita, roda no navegador, os dados ficam no aparelho do usuário.`).join('\n') +
  '\n\n## Concursos por cidade — Baixada Santista (SP)\n\n' +
  cities.map(c => `- [${c.title}](${ORIGIN}/${c.slug}): ${c.description}`).join('\n') +
  '\n\n## Institucional\n\n' +
  `- [Sobre a Trilha Aprova](${ORIGIN}/sobre): como o edital e a banca orientam as apostilas e como revisar com o audiobook.\n` +
  `- [Perguntas frequentes](${ORIGIN}/perguntas-frequentes): preço, formato, entrega, reembolso e método de estudo.\n` +
  `- [Entrega e acesso](${ORIGIN}/entrega-e-acesso): como o material é liberado após a compra.\n` +
  `- [Cancelamentos e reembolsos](${ORIGIN}/cancelamentos): direito de arrependimento de 7 dias (CDC art. 49).\n` +
  `- [Contato](${ORIGIN}/contato): atendimento ao cliente.\n\n` +
  '## Optional\n\n' +
  `- [Termos de uso](${ORIGIN}/termos)\n` +
  `- [Política de privacidade](${ORIGIN}/privacidade)\n` +
  `- [Política de cookies](${ORIGIN}/cookies)\n`;
fs.writeFileSync('public/llms.txt', llms);

const llmsFull =
  '# Trilha Aprova — conteúdo completo\n\n' +
  `Última atualização: ${BUILD_DATE}. Origem: ${ORIGIN}\n\n` +
  corpus.map(c => `---\n\n## ${c.title}\nURL: ${ORIGIN}${c.path}\nAtualizado: ${c.updated}\n\n${c.description}\n\n${c.text}\n`).join('\n');
fs.writeFileSync('public/llms-full.txt', llmsFull);

/* ------------------------------------------------------------------ *
 * feed.xml
 * ------------------------------------------------------------------ */

// As matérias vêm primeiro porque o feed é lido por data e é ele que sinaliza
// a leitores e agregadores que o site tem publicação corrente.
const feedItems = [
  ...articlesNewestFirst.map(a => ({ path: '/materias/' + a.slug, title: a.title, description: a.description, date: a.published })),
  ...guides.map(g => ({ path: '/' + g.slug, title: g.title, description: g.description, date: g.updated || BUILD_DATE })),
  ...cities.map(c => ({ path: '/' + c.slug, title: c.title, description: c.description, date: BUILD_DATE }))];

const feed = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>' +
  '<title>Trilha Aprova — guias de estudo para concursos</title>' +
  `<link>${ORIGIN}/</link>` +
  '<description>Guias de preparação e matérias sobre concursos públicos em todo o Brasil.</description>' +
  '<language>pt-BR</language>' +
  `<lastBuildDate>${new Date(BUILD_DATE + 'T12:00:00Z').toUTCString()}</lastBuildDate>` +
  `<atom:link href="${ORIGIN}/feed.xml" rel="self" type="application/rss+xml"/>` +
  feedItems.map(i =>
    '<item>' +
    `<title>${esc(i.title)}</title>` +
    `<link>${ORIGIN}${i.path}</link>` +
    `<guid isPermaLink="true">${ORIGIN}${i.path}</guid>` +
    `<description>${esc(i.description)}</description>` +
    `<pubDate>${new Date(i.date + 'T12:00:00Z').toUTCString()}</pubDate>` +
    '</item>').join('') +
  '</channel></rss>\n';
fs.writeFileSync('public/feed.xml', feed);

/* ------------------------------------------------------------------ *
 * merchant-feed.xml — feed de produtos do Google Merchant Center
 * (19/11/2026). Só entra o que está à venda hoje (mesmo filtro da vitrine).
 * PDF é "e-book" para o Google: proibido em anúncios do Shopping, permitido
 * nas listagens gratuitas. Por isso todo item sai com
 * excluded_destination=Shopping_ads, e o texto do feed é descritivo, sem
 * "grátis" nem "3 por 1", para não gerar reprovação por deturpação.
 * ------------------------------------------------------------------ */

// Apostila nova entra no feed sozinha (catálogo → build diário → busca diária do
// Merchant Center). Para não depender de quem escreve o catálogo, o texto do feed
// passa por esta limpeza: tira chamada promocional que o Google trata como
// deturpação ou "texto promocional" e que não descreve o produto.
// tests/merchant-feed.test.cjs barra o deploy se sobrar alguma.
const MERCHANT_PROMO = [
  [/\b\d+\s+(apostilas|materiais|cadernos)\s+pelo\s+pre[çc]o\s+de\s+(1|um)\b/gi, ''],
  [/\bpelo\s+pre[çc]o\s+de\s+(1|um|uma)\b/gi, ''],
  [/\b(totalmente\s+)?gr[áa]tis\b/gi, 'incluso'],
  [/\b(totalmente\s+)?gratuitos?\b/gi, 'incluído'],
  [/\b(totalmente\s+)?gratuitas?\b/gi, 'incluída'],
  [/\b(frete|envio)\s+incluso\b/gi, 'entrega digital'],
  [/\b(aprova[çc][ãa]o\s+garantida|garantimos\s+(a\s+)?(sua\s+)?aprova[çc][ãa]o|passe\s+garantido)\b/gi, ''],
  [/\b(imperd[íi]vel|promo[çc][ãa]o|oferta\s+rel[âa]mpago|[úu]ltimas\s+unidades|s[óo]\s+hoje|compre\s+j[áa]|desconto\s+de\s+\d+\s*%)\b/gi, ''],
  [/[!]+/g, '.'],
  [/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '']
];
const merchantClean = text => {
  let t = String(text || '');
  for (const [re, by] of MERCHANT_PROMO) t = t.replace(re, by);
  return t.replace(/\s+([,.;:])/g, '$1').replace(/([.;:,])\1+/g, '$1').replace(/\s*\+\s*incluso\b/gi, ' + audiobook incluso')
    .replace(/audiobook\s+\+\s+audiobook/gi, 'audiobook').replace(/\s+/g, ' ').replace(/^[\s,.;:·—+-]+|[\s,;:·—+-]+$/g, '').trim();
};

const merchantTitle = p => {
  // "no Papel" é o nome comercial do SME-SP, mas no feed sugeriria livro impresso.
  const base = merchantClean(String(p.name).replace(/\s+no papel\b/i, '')) || merchantClean(p.shortName) || p.slug;
  const titulo = p.kind === 'curso' || p.kind === 'simulados' || /^(apostila|curso|kit|cadernos?)\b/i.test(base)
    ? base
    : 'Apostila ' + base;
  return titulo.length > 150 ? titulo.slice(0, 147).trimEnd() + '...' : titulo;
};
const merchantDescription = p => {
  const entrega = p.kind === 'simulados'
    ? ' Produto digital em PDF, liberado na área do aluno logo após a confirmação do pagamento. Não há envio físico.'
    : ' Produto digital: PDF e áudios liberados na área do aluno logo após a confirmação do pagamento. Não há envio físico.';
  const texto = merchantClean(p.description) + entrega +
    ' Material independente, sem vínculo com bancas ou órgãos públicos.';
  return texto.length > 5000 ? texto.slice(0, 4997).trimEnd() + '...' : texto;
};
const merchantItem = p => {
  const pagina = ORIGIN + (p.kind === 'simulados' ? '/simulados/' : '/apostilas/') + p.slug;
  const extras = ((p.storefront && p.storefront.comboCovers) || []).slice(0, 10);
  return '<item>' +
    `<g:id>${esc(p.slug)}</g:id>` +
    `<g:title>${esc(merchantTitle(p))}</g:title>` +
    `<g:description>${esc(merchantDescription(p))}</g:description>` +
    `<g:link>${pagina}</g:link>` +
    `<g:image_link>${esc(absoluteImageUrl(p.storefront.cover3d))}</g:image_link>` +
    extras.map(i => `<g:additional_image_link>${esc(absoluteImageUrl(i))}</g:additional_image_link>`).join('') +
    '<g:availability>in_stock</g:availability>' +
    `<g:price>${money(p.priceCents)} BRL</g:price>` +
    '<g:condition>new</g:condition>' +
    '<g:brand>Trilha Aprova</g:brand>' +
    '<g:identifier_exists>no</g:identifier_exists>' +
    '<g:google_product_category>543542</g:google_product_category>' +
    `<g:product_type>${p.kind === 'simulados' ? 'Simulados para concurso &gt; PDF' : p.kind === 'curso' ? 'Cursos para concurso &gt; PDF + audiobook' : 'Apostilas para concurso &gt; PDF + audiobook'}</g:product_type>` +
    '<g:shipping><g:country>BR</g:country><g:service>Entrega digital</g:service><g:price>0.00 BRL</g:price>' +
    '<g:min_handling_time>0</g:min_handling_time><g:max_handling_time>0</g:max_handling_time>' +
    '<g:min_transit_time>0</g:min_transit_time><g:max_transit_time>0</g:max_transit_time></g:shipping>' +
    '<g:excluded_destination>Shopping_ads</g:excluded_destination>' +
    '</item>';
};
const merchantFeed = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>' +
  '<title>Trilha Aprova — apostilas digitais para concursos</title>' +
  `<link>${ORIGIN}/</link>` +
  '<description>Apostilas em PDF com audiobook e simulados para concursos públicos. Entrega digital para todo o Brasil.</description>' +
  [...products, ...simulados].map(merchantItem).join('') +
  '</channel></rss>\n';
fs.writeFileSync('public/merchant-feed.xml', merchantFeed);

/* ------------------------------------------------------------------ *
 * IndexNow
 * ------------------------------------------------------------------ *
 * O Google encerrou o ping de sitemap em 2023; o IndexNow é a única notificação
 * ativa que ainda funciona. Vale mais do que parece: quem consome o índice do
 * Bing é o Copilot e parte da busca conectada de assistentes de IA — ou seja,
 * isto é tanto SEO quanto GEO. O protocolo exige que a chave esteja legível em
 * https://host/<chave>.txt, e .txt não é afetado pelo cleanUrls.
 */

const INDEXNOW_KEY = process.env.INDEXNOW_KEY || 'a7f3c19d84b24e6ab05c7d1e93f6428b';
if (!/^[A-Za-z0-9-]{8,128}$/.test(INDEXNOW_KEY)) throw new Error('Invalid IndexNow key');
fs.writeFileSync(`public/${INDEXNOW_KEY}.txt`, INDEXNOW_KEY + '\n');

/* ------------------------------------------------------------------ *
 * Web manifest
 * ------------------------------------------------------------------ */

fs.writeFileSync('public/site.webmanifest', JSON.stringify({
  name: 'Trilha Aprova — apostilas para concursos',
  short_name: 'Trilha Aprova',
  description: 'Apostilas em PDF com audiobook para concursos públicos no Brasil.',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  lang: 'pt-BR',
  background_color: '#ffffff',
  theme_color: '#08284f',
  icons: [
    // O SVG cobre qualquer tamanho que o sistema pedir ao instalar o atalho.
    { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    { src: '/assets/trilha-aprova-logo.webp', sizes: '180x84', type: 'image/webp', purpose: 'any' }
  ]
}, null, 2) + '\n');

/* ------------------------------------------------------------------ *
 * 404
 * ------------------------------------------------------------------ */

fs.writeFileSync('public/404.html',
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Página não encontrada | Trilha Aprova</title>' +
  '<meta name="robots" content="noindex,follow">' +
  '<link rel="stylesheet" href="/legal.css"><link rel="stylesheet" href="/site-footer.css"><link rel="stylesheet" href="/seo.css">' +
  HEADER_CSS_TAG + FAVICON_TAGS +
  '</head><body>' + siteHeader +
  '<main class="guide"><h1>Esta página não existe</h1>' +
  '<p class="answer">O endereço que você abriu não corresponde a nenhuma página da Trilha Aprova. Ele pode ter sido digitado incorretamente ou o conteúdo pode ter mudado de lugar.</p>' +
  '<h2>Para onde ir agora</h2><ul>' +
  `<li><a href="/apostilas-para-concurso">Catálogo de apostilas</a></li>${productLinks}` +
  '<li><a href="/concursos-baixada-santista">Concursos na Baixada Santista</a></li>' +
  '<li><a href="/perguntas-frequentes">Perguntas frequentes</a></li>' +
  '<li><a href="/recuperar">Recuperar minha compra</a></li>' +
  '<li><a href="/contato">Falar com o atendimento</a></li>' +
  '</ul></main>' + footer + '</body></html>');

// O rodapé é a principal malha de links internos do site e cada página estática
// carrega a sua própria cópia. Aqui a cópia é realinhada com lib/site-footer.html
// para que um link novo apareça em todas as páginas de uma vez, sem divergência.
const canonicalFooter = footer.trim();
let footersSynced = 0;
for (const file of fs.readdirSync('public')) {
  if (!file.endsWith('.html')) continue;
  const full = `public/${file}`;
  const html = fs.readFileSync(full, 'utf8');
  const current = html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/);
  if (!current || current[0] === canonicalFooter) continue;
  fs.writeFileSync(full, html.replace(current[0], canonicalFooter));
  footersSynced++;
}
// Páginas estáticas do sitemap (contato, termos, privacidade, cancelamentos) recebem a mesma proteção do e-mail de suporte.
// Páginas fora do sitemap (acesso, compra, obrigado) ficam como estão.
const caminhosSitemap = new Set(urls.map(u => u.loc));
for (const file of fs.readdirSync('public')) {
  if (!file.endsWith('.html') || !caminhosSitemap.has('/' + file.replace(/\.html$/, ''))) continue;
  const full = `public/${file}`;
  const html = fs.readFileSync(full, 'utf8');
  const novo = semOfuscarEmail(html);
  if (novo !== html) fs.writeFileSync(full, novo);
}

/* O cabeçalho segue a mesma lógica do rodapé, e pelo mesmo motivo: ninguém
   entra no site sempre pela home. Quem chega em /termos vindo do Google, ou em
   /obrigado logo depois de comprar, precisa conseguir ir para qualquer lugar
   dali — não apenas voltar para o começo.
   As páginas escritas à mão traziam cada uma o seu próprio header, quase sempre
   só com a logo e um link de volta para a home. Todos eles são removidos e
   substituídos por este; onde não havia header nenhum, ele entra logo depois do
   <body>. */
const SEM_CABECALHO = new Set([
  'dashboard.html' // painel interno: não é site público e não deve puxar visita.
]);
// Cabeçalhos antigos de cada geração do site. Ficam listados para que o build
// consiga reconhecê-los e trocá-los, mesmo os que já não são gerados por aqui.
//
// "guide-header" é o cabeçalho atual, e está nesta lista de propósito: o que a
// página traz é o cabeçalho de *algum* build anterior, não necessariamente o
// desta rodada. Arrancar e recarimbar sempre é o que faz uma troca de logo, de
// link ou de cor chegar às páginas escritas à mão. Enquanto ele não estava
// listado, mudar o cabeçalho resultava em duas barras empilhadas na mesma
// página, porque a antiga sobrevivia e a nova entrava logo acima.
const CABECALHOS_ANTIGOS = /<header[^>]*class="[^"]*(?:portal-site-header|guide-header|ta-header|legal-header|site-header|store-header)[^"]*"[\s\S]*?<\/header>/g;
let headersSynced = 0;
for (const file of fs.readdirSync('public')) {
  if (!file.endsWith('.html') || SEM_CABECALHO.has(file)) continue;
  const full = `public/${file}`;
  const html = fs.readFileSync(full, 'utf8');
  let novo = html.replace(CABECALHOS_ANTIGOS, '');

  /* A folha do portal é escrita inteira sob body.portal-news-ui, de propósito:
     é o que impede o visual do portal de vazar para o painel interno e para
     qualquer página que ainda não tenha sido trazida para cá. As páginas
     escritas à mão não passam por renderPage e por isso nasciam sem a classe —
     recebiam o cabeçalho do portal e o mostravam sem forma nenhuma. */
  novo = novo.replace(/<body([^>]*)>/, (inteiro, attrs) => {
    if (/\bportal-news-ui\b/.test(attrs)) return inteiro;
    if (/\bclass\s*=\s*"/.test(attrs)) return `<body${attrs.replace(/\bclass\s*=\s*"/, 'class="portal-news-ui ')}>`;
    return `<body class="portal-news-ui"${attrs}>`;
  });

  if (!novo.includes(siteHeader)) {
    novo = novo.replace(/<body([^>]*)>/, (_, attrs) => `<body${attrs}>${siteHeader}`);
  }
  // Sem a folha de estilo o menu existe mas não tem forma, então ela entra junto — sem duplicar /site-header.css.
  novo = novo
    .replace(/<link rel="stylesheet" href="\/portal-news\.css">/g, '')
    .replace(/<link rel="stylesheet" href="\/site-header\.css">/g, '')
    .replace('</head>', HEADER_CSS_TAG + '</head>');
  // O ícone da aba também: as páginas à mão não passam por renderPage.
  if (!novo.includes('/favicon.svg')) novo = novo.replace('</head>', FAVICON_TAGS + '</head>');
  if (novo === html) continue;

  fs.writeFileSync(full, novo);
  headersSynced++;
}

// Tabelas responsivas (28/11/2026): tabelas com 3+ colunas recebem a classe "rt" e cada célula leva o nome
// da coluna em data-label; no celular (portal-news.css) cada linha vira um bloco empilhado, sem rolagem lateral.
// Vale para todas as páginas HTML publicadas, inclusive as escritas à mão (idempotente).
let tabelasRotuladas = 0;
(function rotularTabelas(dir) {
  for (const nome of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = require('node:path').join(dir, nome.name);
    if (nome.isDirectory()) { if (!['amostras', 'assets', 'node_modules'].includes(nome.name)) rotularTabelas(f); continue; }
    if (!nome.name.endsWith('.html')) continue;
    const antes = fs.readFileSync(f, 'utf8');
    const depois = antes.replace(/<table\b([^>]*)>([\s\S]*?)<\/table>/g, (inteira, attrs, dentro) => {
      if (/ac-cargos-table|tool-table|radar-tab/.test(attrs)) return inteira;
      const head = dentro.match(/<thead>([\s\S]*?)<\/thead>/);
      if (!head) return inteira;
      const nomes = [...head[1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(x => x[1].replace(/<[^>]+>/g, '').replace(/"/g, '&quot;').trim());
      if (nomes.length < 3) return inteira;
      const corpo = dentro.replace(/<(tbody|tfoot)>([\s\S]*?)<\/\1>/g, (bloco, tag, linhas) =>
        `<${tag}>` + linhas.replace(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g, (_, trAttrs, celulas) => {
          let i = 0;
          return `<tr${trAttrs}>` + celulas.replace(/<(td|th)\b([^>]*)>/g, (cel, t, a) => {
            const n = nomes[i++];
            return n && !/data-label=/.test(a) ? `<${t}${a} data-label="${n}">` : cel;
          }) + '</tr>';
        }) + `</${tag}>`);
      let novosAttrs = attrs;
      if (!/\brt\b/.test(attrs)) novosAttrs = /\bclass="/.test(attrs) ? attrs.replace(/\bclass="/, 'class="rt ') : attrs + ' class="rt"';
      return `<table${novosAttrs}>${corpo}</table>`;
    });
    if (depois !== antes) { fs.writeFileSync(f, depois); tabelasRotuladas++; }
  }
})('public');

// Capas versionadas pelo conteúdo (?v=hash): a CDN guarda /assets por horas; sem isso uma capa nova só aparecia
// depois que o cache expirava. Vale para todas as páginas HTML publicadas (idempotente: troca o ?v= antigo).
let capasVersionadas = 0;
(function versionarCapas(dir) {
  for (const nome of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = require('node:path').join(dir, nome.name);
    if (nome.isDirectory()) { if (!['amostras', 'assets', 'node_modules'].includes(nome.name)) versionarCapas(f); continue; }
    if (!nome.name.endsWith('.html')) continue;
    const antes = fs.readFileSync(f, 'utf8');
    const depois = antes.replace(/(\/assets\/capa-[a-z0-9-]+\.(?:webp|png|jpg))(?:\?v=[0-9a-f]{10})?/g, (m, href) => assetVer(href));
    if (depois !== antes) { fs.writeFileSync(f, depois); capasVersionadas++; }
  }
})('public');
console.log(`Capas versionadas pelo conteúdo em ${capasVersionadas} página(s).`);
console.log(`SEO: ${urls.length} URLs públicas, ${products.length} páginas de produto, ${cities.length} páginas de cidade, ${guides.length} guias.`);
console.log(`Rodapé sincronizado a partir de lib/site-footer.html em ${footersSynced} página(s).`);
console.log(`Cabeçalho de navegação sincronizado em ${headersSynced} página(s).`);
console.log('GEO: robots.txt com liberação para rastreadores de IA, llms.txt, llms-full.txt e feed.xml gerados.');
console.log('Arquivos privados e páginas de compra permanecem fora do sitemap e marcados como noindex.');
