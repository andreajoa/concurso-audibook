// Trava estrutural de SEO e GEO.
//
// O objetivo aqui não é "checar se o build rodou", e sim impedir as três formas
// de quebrar a indexação que já custaram caro neste projeto:
//   1. a verificação do Google Search Console parar de responder 200;
//   2. uma página entrar no sitemap apontando para um arquivo que não existe,
//      ou uma página privada vazar para o índice;
//   3. as páginas de cidade virarem páginas-ponte (mesmo título/descrição
//      repetidos), o que o próprio docs/search-console.md proíbe.
//
// Também bloqueia dados estruturados inventados (avaliação/review sem cliente
// real), porque isso é motivo de ação manual no Search Console.

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd());
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

let failed = false;
const fail = (m) => { console.error('FAIL ' + m); failed = true; };
const ok = (m) => console.log('SEO OK  ' + m);

const ORIGIN = 'https://www.concursotrilhaaprova.online';

// ---------------------------------------------------------------- artefatos
const artifacts = [
  'public/sitemap.xml',
  'public/robots.txt',
  'public/llms.txt',
  'public/llms-full.txt',
  'public/feed.xml',
  'public/site.webmanifest',
  'public/404.html',
  'content/local-seo.json',
  'content/search-guides.json',
  'content/articles.json',
  'content/editorial-backlog.json',
];
for (const file of artifacts) exists(file) ? ok(file) : fail('missing ' + file);

// -------------------------------------------- verificação do Search Console
// cleanUrls faz o Vercel redirecionar (308) qualquer /arquivo.html na raiz, e o
// Google trata redirecionamento como falha de verificação. Por isso o token fica
// em /gsc/*.txt e chega na URL exigida por rewrite, que não redireciona.
const GSC_TOKEN = 'googlef2a7a77b144edac3';
const gscFile = `public/gsc/${GSC_TOKEN}.txt`;
if (!exists(gscFile)) {
  fail('missing ' + gscFile);
} else if (read(gscFile).trim() !== `google-site-verification: ${GSC_TOKEN}.html`) {
  fail('conteúdo do arquivo de verificação do Search Console não confere');
} else {
  ok('arquivo de verificação do Search Console');
}

// Medido em produção em 2026-09-13: na Vercel os redirects gerados por cleanUrls
// são avaliados ANTES dos rewrites. Com cleanUrls ligado, nenhuma URL terminada em
// .html responde 200 — ela vira 308 para a versão sem extensão. Um rewrite de
// /<token>.html é, portanto, configuração morta: nunca chega a ser avaliado.
// Por isso a verificação por arquivo HTML não é usada aqui, e este teste existe
// para impedir que alguém a reintroduza acreditando que funciona.
const vercel = JSON.parse(read('vercel.json'));
const rewriteSources = new Set((vercel.rewrites || []).map((r) => r.source));
if (vercel.cleanUrls) {
  // Um rewrite de /x.html só continua valendo se /x — o destino do 308 — também
  // estiver coberto. É o caso de /acesso.html, que cai em /acesso. Sem essa dupla,
  // o rewrite é inalcançável, como era o do token do Search Console.
  const orphaned = [...rewriteSources]
    .filter((s) => s.endsWith('.html'))
    .filter((s) => !rewriteSources.has(s.slice(0, -'.html'.length)));
  if (orphaned.length) {
    fail('rewrite inalcançável com cleanUrls (o 308 vem antes): ' + orphaned.join(', '));
  } else {
    ok('nenhum rewrite .html inalcançável por causa do cleanUrls');
  }
}

// Segundo método de verificação: a meta tag precisa continuar na home.
const home = read('public/index.html');
if (!/<meta name="google-site-verification" content="[A-Za-z0-9_-]{10,200}">/.test(home)) {
  fail('home sem meta tag google-site-verification');
} else {
  ok('meta tag de verificação na home');
}

// ------------------------------------------------------------------ sitemap
const sitemap = read('public/sitemap.xml');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (locs.length < 15) fail(`sitemap com apenas ${locs.length} URLs`);

const PRIVATE = ['/dashboard', '/comprar', '/obrigado', '/recuperar', '/acesso', '/api/', '/gsc/'];
for (const loc of locs) {
  if (!loc.startsWith(ORIGIN)) { fail('sitemap com URL fora do domínio: ' + loc); continue; }
  const route = loc.slice(ORIGIN.length) || '/';
  if (PRIVATE.some((p) => route.startsWith(p))) fail('sitemap expõe rota privada: ' + route);
  const file = route === '/' ? 'public/index.html' : `public${route}.html`;
  if (!exists(file)) fail(`sitemap aponta para página inexistente: ${route} (${file})`);
  else {
    const h = read(file);
    // 21/12/2026: página fora do índice não pode estar no sitemap, e toda página
    // indexável leva o redirect do host canônico (sem www / Vercel -> www).
    if (/<meta name="robots" content="noindex/.test(h)) fail(`sitemap lista página noindex: ${route}`);
    if (!h.includes('location.replace("https://www.concursotrilhaaprova.online"')) fail(`página sem redirect de host canônico: ${route}`);
  }
}
if (new Set(locs).size !== locs.length) fail('sitemap com URLs duplicadas');
if (!/<lastmod>/.test(sitemap)) fail('sitemap sem lastmod');
const imgLocs = [...sitemap.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map((m) => m[1]);
const badImgLocs = imgLocs.filter((u) => !/^https:\/\//.test(u));
if (badImgLocs.length) fail(`sitemap com ${badImgLocs.length} image:loc relativa(s), ex.: ${badImgLocs[0]}`);
else ok(`sitemap com ${locs.length} URLs e ${imgLocs.length} imagens absolutas, todas existentes em disco`);

// Home: H1 transacional de catálogo (não produto único), SearchAction e sem CSS duplicado
const homeH1 = (home.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
if (!/apostilas para concursos/i.test(homeH1)) fail(`home H1 fora do tema principal: "${homeH1}"`);
else ok(`home H1 transacional: "${homeH1}"`);
if (!/"SearchAction"/.test(home)) fail('home sem SearchAction no schema WebSite');
else ok('home com SearchAction no schema WebSite');
if ((home.match(/href="\/site-header\.css"/g) || []).length > 1) fail('home carrega /site-header.css duplicado');
else ok('home sem folhas /site-header.css duplicadas');

// -------------------------------------------------------------------- robots
const robots = read('public/robots.txt');
if (!robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`)) fail('robots.txt sem linha Sitemap');
if (!robots.includes('Disallow: /gsc/')) fail('robots.txt deve esconder /gsc/ do índice');
// GEO: sem estes agentes liberados o site não é lido pelos buscadores de IA.
const AI_AGENTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User',
  'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'meta-externalagent', 'CCBot'];
const missingAgents = AI_AGENTS.filter((a) => !new RegExp(`User-agent: ${a}\\b`).test(robots));
if (missingAgents.length) fail('robots.txt sem liberação para: ' + missingAgents.join(', '));
else ok(`robots.txt libera ${AI_AGENTS.length} rastreadores de IA`);

// ------------------------------------------------------------------ llms.txt
const llms = read('public/llms.txt');
if (!llms.startsWith('# Trilha Aprova')) fail('llms.txt deve começar com o título do site');
if (!llms.includes('> ')) fail('llms.txt sem resumo em blockquote (convenção llmstxt.org)');
if (read('public/llms-full.txt').length < 20000) fail('llms-full.txt curto demais para ser útil a uma IA');
ok('llms.txt e llms-full.txt no formato esperado');

// --------------------------------------------------- auditoria página a página
const subdir = (d) => exists(d) ? fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.html')).map((f) => `${d}/${f}`) : [];

const pages = fs.readdirSync(path.join(root, 'public'))
  .filter((f) => f.endsWith('.html'))
  .map((f) => `public/${f}`)
  .concat(
    subdir('public/apostilas'),
    subdir('public/apostilas/banca'),
    subdir('public/apostilas/area'),
    subdir('public/apostilas/estado'),
    subdir('public/apostilas/nivel'),
    subdir('public/simulados'),
    subdir('public/materias'),
    subdir('public/ferramentas')
  );

const titles = new Map();
const descriptions = new Map();
let indexable = 0;

for (const page of pages) {
  const html = read(page);
  const isNoindex = /content="noindex/.test(html);

  // JSON-LD quebrado é pior que ausente: o Google descarta o bloco inteiro em silêncio.
  const parsedLdBlocks = [];
  for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      parsedLdBlocks.push(JSON.parse(block[1]));
    } catch (e) {
      fail(`JSON-LD inválido em ${page}: ${e.message}`);
    }
    if (/banca Conforme edital/i.test(block[1])) {
      fail(`JSON-LD em ${page} contém texto quebrado "banca Conforme edital"`);
    }
    if ((block[1].match(/Compare o sum[áa]rio/gi) || []).length > 1 && page.startsWith('public/apostilas/') && !page.includes('/apostilas/banca/') && !page.includes('/apostilas/area/') && !page.includes('/apostilas/estado/') && !page.includes('/apostilas/nivel/')) {
      fail(`JSON-LD em ${page} duplica "Compare o sumário" no FAQPage`);
    }
  }
  if (/"aggregateRating"|"@type":\s*"Review"/.test(html)) {
    fail(`${page} declara avaliação/review — só é permitido com avaliação real de comprador`);
  }

  if (isNoindex) continue;
  indexable++;

  const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
  const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
  const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
  const h1Count = (html.match(/<h1[\s>]/g) || []).length;

  if (!title) fail(`${page} sem <title>`);
  else if (title.length > 70) fail(`${page} com title de ${title.length} caracteres (corta na SERP)`);
  if (!description) fail(`${page} sem meta description`);
  else if (description.length < 70 || description.length > 160) {
    // O Google corta a descrição por volta de 160 caracteres; passar disso
    // significa entregar uma frase truncada no meio na página de resultados.
    fail(`${page} com meta description de ${description.length} caracteres (ideal 70–160)`);
  }
  if (!canonical) fail(`${page} sem canonical`);
  else if (!canonical.startsWith(ORIGIN)) fail(`${page} com canonical fora do domínio`);
  if (h1Count !== 1) fail(`${page} tem ${h1Count} elementos h1 (deve ter exatamente 1)`);
  if (!/hreflang="pt-BR"/.test(html)) fail(`${page} sem hreflang pt-BR`);

  // Com cleanUrls, um link interno para /pagina.html custa um 308 em cada clique
  // e dilui o link interno. Os links têm de apontar direto para a URL limpa.
  for (const link of html.matchAll(/href="(\/[^"]*\.html)"/g)) {
    fail(`${page} linka ${link[1]} — use a URL sem .html (cleanUrls redireciona)`);
  }
  if (!/<script type="application\/ld\+json">/.test(html)) fail(`${page} sem dados estruturados`);
  if (/banca Conforme edital/i.test(html)) fail(`${page} contém texto quebrado "banca Conforme edital"`);

  // Trava RAG / SpeakableSpecification: todo seletor CSS anunciado ao Google/IAs precisa existir no HTML real.
  const hasCssSelector = (sel) => {
    if (sel === 'h1') return /<h1[\s>]/.test(html);
    if (sel.startsWith('.')) {
      const cls = sel.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`class="[^"]*\\b${cls}\\b`).test(html);
    }
    return true;
  };
  for (const ld of parsedLdBlocks) {
    const graphNodes = Array.isArray(ld?.['@graph']) ? ld['@graph'] : [ld];
    for (const node of graphNodes) {
      const selectors = node?.speakable?.cssSelector;
      if (Array.isArray(selectors)) {
        for (const sel of selectors) {
          if (!hasCssSelector(sel)) {
            fail(`${page} anuncia SpeakableSpecification "${sel}" ausente no HTML`);
          }
        }
      }
    }
  }

  // Páginas de apostila individual (/apostilas/<slug>.html) exigem ficha RAG completa (.answer + .key-facts + tabela comparativa + espelho .md).
  if (/^public\/apostilas\/[^/]+\.html$/.test(page)) {
    if (!hasCssSelector('.answer') || !hasCssSelector('.key-facts')) {
      fail(`${page} sem bloco .answer ou .key-facts para extração RAG`);
    }
    if (!/<table\b/.test(html)) {
      fail(`${page} sem tabela comparativa HTML (<table>) para RAG comercial`);
    }
    if (!/<link rel="alternate" type="text\/markdown" href="https:\/\/[^"]+\.md">/.test(html)) {
      fail(`${page} sem link alternate text/markdown`);
    }
    const mdFile = page.replace(/\.html$/, '.md');
    if (!exists(mdFile)) {
      fail(`espelho Markdown ausente para ${page}: ${mdFile}`);
    } else {
      const mdText = read(mdFile);
      if (mdText.length < 500 || /banca Conforme edital/i.test(mdText)) {
        fail(`espelho Markdown inválido ou truncado em ${mdFile}`);
      }
    }
  }

  // Título ou descrição repetidos entre páginas é a assinatura de página-ponte.
  if (title) {
    if (titles.has(title)) fail(`title duplicado entre ${titles.get(title)} e ${page}`);
    titles.set(title, page);
  }
  if (description) {
    if (descriptions.has(description)) {
      fail(`meta description duplicada entre ${descriptions.get(description)} e ${page}`);
    }
    descriptions.set(description, page);
  }
}
ok(`${indexable} páginas indexáveis auditadas: title, description, canonical, h1, hreflang e JSON-LD`);

// -------------------------------------------------- páginas de cidade (local)
// O docs/search-console.md proíbe repetir a mesma página por cidade. Aqui a regra
// vira teste: cada cidade precisa citar órgãos oficiais próprios e ter corpo próprio.
const cities = JSON.parse(read('content/local-seo.json'));
const bodies = new Map();
for (const city of cities) {
  const page = `public/${city.slug}.html`;
  if (!exists(page)) { fail('página de cidade não gerada: ' + city.slug); continue; }
  const html = read(page);
  if (!html.includes(city.city)) fail(`${page} não menciona ${city.city}`);
  if (!Array.isArray(city.orgaos) || city.orgaos.length < 2) {
    fail(`${city.slug} precisa citar ao menos 2 órgãos oficiais`);
  }
  const text = (html.match(/<main[\s\S]*?<\/main>/)?.[0] || '').replace(/<[^>]+>/g, ' ');
  const fingerprint = text.replace(/\s+/g, ' ').trim().slice(0, 600);
  if (bodies.has(fingerprint)) fail(`conteúdo de cidade repetido entre ${bodies.get(fingerprint)} e ${city.slug}`);
  bodies.set(fingerprint, city.slug);
  // Promessa de vaga é o que transforma conteúdo local em problema jurídico e de
  // qualidade. As páginas citam esses termos de propósito, mas sempre negados
  // ("não divulgamos vagas"), então só conta como anúncio o que não vem negado.
  for (const m of text.matchAll(/vagas? abertas?|inscrições abertas|salário de R\$/gi)) {
    const before = text.slice(Math.max(0, m.index - 90), m.index);
    if (!/\bn[ãa]o\b|\bnem\b|\bsem\b/i.test(before)) {
      fail(`${page} anuncia "${m[0]}" sem negação — o site não divulga edital`);
    }
  }
}
ok(`${cities.length} páginas de cidade com conteúdo próprio e sem promessa de vaga`);

// ------------------------------------------------- matérias escritas por IA
// Estas páginas não foram escritas por uma pessoa. A validação em
// lib/editorial.js roda ANTES de publicar, mas ela vive no worker: se alguém
// editar content/articles.json à mão, ou se o worker for alterado, a única
// coisa entre uma vaga inventada e o índice do Google é esta trava aqui. Por
// isso ela repete a verificação factual em vez de confiar na anterior.
const articles = JSON.parse(read('content/articles.json'));
const { factualProblems } = await import('../lib/editorial.js').then((m) => m.default || m);

for (const a of articles) {
  const page = `public/materias/${a.slug}.html`;
  if (!exists(page)) { fail('matéria não gerada: ' + a.slug); continue; }
  const html = read(page);
  const text = (html.match(/<main[\s\S]*?<\/main>/)?.[0] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  const problems = factualProblems(text);
  if (problems.length) fail(`matéria ${a.slug} afirma o que não pode sustentar — ${problems.join('; ')}`);

  // Uma matéria sem link interno é um beco sem saída: não distribui autoridade
  // e não leva o leitor a lugar nenhum.
  const internal = [...html.matchAll(/<main[\s\S]*?<\/main>/g)][0]?.[0] || '';
  if ((internal.match(/href="\//g) || []).length < 5) fail(`matéria ${a.slug} com poucos links internos`);
  if (!a.published || !/^\d{4}-\d{2}-\d{2}$/.test(a.published)) fail(`matéria ${a.slug} sem data de publicação válida`);
  if (!a.topicId) fail(`matéria ${a.slug} sem pauta de origem`);
}
const topicIds = articles.map((a) => a.topicId);
if (new Set(topicIds).size !== topicIds.length) fail('a mesma pauta foi publicada duas vezes');
ok(`${articles.length} matéria(s) publicada(s) sem afirmação factual não sustentável`);

// O backlog é o que impede o cron de inventar pauta quando a fila acaba.
const backlog = JSON.parse(read('content/editorial-backlog.json'));
const remaining = backlog.filter((t) => !topicIds.includes(t.id)).length;
if (new Set(backlog.map((t) => t.id)).size !== backlog.length) fail('backlog editorial com id duplicado');
for (const t of backlog) {
  if (!t.id || !t.title || !t.angle || !t.keyword || !t.scope || !t.type) fail(`pauta incompleta no backlog: ${t.id || '(sem id)'}`);
}
ok(`backlog editorial com ${remaining} pauta(s) restante(s) (${Math.floor(remaining / 4)} meses de publicação semanal)`);

// -------------------------------------------------------- ferramentas grátis
// A promessa da página é forte — "roda no navegador, não pedimos cadastro, nada
// é enviado". A assinatura do caderno abriu a única exceção, e ela é estreita:
// uma saída de rede, dentro de sincronizar, que não acontece sem chave paga; e
// um campo de e-mail, na única ferramenta que tem algo a vender. Tudo o que
// passar disso volta a ser mentira impressa na página, e é o que estas travas
// continuam impedindo.
const tools = JSON.parse(read('content/ferramentas.json'));
const TOOL_COM_ASSINATURA = 'caderno-de-erros';

if (!exists('public/ferramentas.js')) fail('public/ferramentas.js ausente: as ferramentas não funcionariam');
if (!exists('public/ferramentas.css')) fail('public/ferramentas.css ausente');

const toolJs = read('public/ferramentas.js');
if (/XMLHttpRequest|navigator\.sendBeacon|new Image\s*\(/.test(toolJs)) {
  fail('ferramentas.js abre canal de rede por fora da sincronização do caderno');
}
const saidasDeRede = toolJs.match(/\bfetch\s*\(/g) || [];
if (saidasDeRede.length > 1) {
  fail(`ferramentas.js faz ${saidasDeRede.length} requisições — só a sincronização do caderno pode sair para a rede`);
}
if (saidasDeRede.length === 1) {
  const sincronizar = toolJs.slice(toolJs.indexOf('function sincronizar('), toolJs.indexOf('fetch('));
  if (!/function sincronizar\(/.test(sincronizar) || !/if \(!chave/.test(sincronizar)) {
    fail('a requisição de ferramentas.js não está atrás do guarda de chave: quem não assina não pode enviar nada');
  }
}
if (!/localStorage/.test(toolJs)) fail('ferramentas.js não persiste nada: o progresso seria perdido a cada visita');

for (const t of tools) {
  const page = `public/ferramentas/${t.slug}.html`;
  if (!exists(page)) { fail('ferramenta não gerada: ' + t.slug); continue; }
  const html = read(page);
  const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] || '';

  if (!main.includes(`data-tool="${t.tool}"`)) fail(`ferramenta ${t.slug} sem o contêiner data-tool no HTML`);
  if (!html.includes('/ferramentas.js')) fail(`ferramenta ${t.slug} não carrega o script`);
  if (!html.includes('/ferramentas.css')) fail(`ferramenta ${t.slug} não carrega o CSS`);
  if (!/"SoftwareApplication"/.test(html)) fail(`ferramenta ${t.slug} sem JSON-LD de SoftwareApplication`);

  const text = main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const problems = factualProblems(text);
  if (problems.length) fail(`ferramenta ${t.slug} afirma o que não pode sustentar — ${problems.join('; ')}`);
  if ((main.match(/href="\//g) || []).length < 5) fail(`ferramenta ${t.slug} com poucos links internos`);

  // A isca de e-mail é exatamente o que estas páginas prometem não fazer. O
  // caderno pede um, mas só no formulário de pagamento — não em troca de usar
  // a ferramenta, que continua aberta sem informar nada.
  if (/type="email"/.test(main) && t.slug !== TOOL_COM_ASSINATURA) {
    fail(`ferramenta ${t.slug} pede e-mail, contrariando a promessa da página`);
  }
  if (t.slug === TOOL_COM_ASSINATURA) {
    const campos = main.match(/type="email"/g) || [];
    if (campos.length > 1) fail('o caderno só pode ter um campo de e-mail, o do pagamento');
    if (campos.length && !/data-assinatura-email/.test(main)) {
      fail('o campo de e-mail do caderno precisa ser o do pagamento, não uma isca de cadastro');
    }
  }
}

const toolSlugs = tools.map((t) => t.slug);
if (new Set(toolSlugs).size !== toolSlugs.length) fail('duas ferramentas com o mesmo slug');
if (!exists('public/ferramentas.html')) fail('hub /ferramentas não gerado');
ok(`${tools.length} ferramenta(s) gratuita(s) sem cadastro, com dados estruturados e sem saída de rede fora da sincronização paga`);

// ---------------------------------------- Matão: concurso aberto e venda segura
const paginaMatao = 'public/concursos/sp/matao.html';
const catMatao = JSON.parse(read('products/catalog.json'))['matao-sp-assistente-administrativo-2026'];
if (!exists(paginaMatao)) {
  fail('página de Matão não foi gerada');
} else {
  const html = read(paginaMatao);
  // As inscrições mudam com a data (o site é refeito todo dia): a página mostra um aviso ou o outro, nunca os dois.
  const avisoAberto = html.includes('Já há concursos com inscrições abertas em Matão.');
  const avisoFechado = html.includes('Quer saber quando abrir concurso em Matão?');
  if (avisoAberto === avisoFechado) fail('Matão precisa exibir exatamente um aviso de inscrições (aberto ou fechado)');
  const temCheckout = html.includes('href="/comprar?produto=matao-sp-assistente-administrativo-2026"');
  const { createRequire } = await import('node:module');
  const { sellable } = createRequire(import.meta.url)('../lib/exam-watch.js');
  if (catMatao?.active === true && sellable(catMatao, process.env.SITE_UPDATED ? new Date(process.env.SITE_UPDATED + 'T12:00:00Z') : new Date())) {
    if (!html.includes('apostila-matao')) fail('Matão sem apresentação da nova apostila');
    if (!/R\$ \d+,\d{2}/.test(html)) fail('Matão sem preço da nova apostila');
    if (!temCheckout) fail('produto de Matão ativo sem link de compra na página do concurso');
  } else {
    // Retirada da venda (08/12/2026): nem checkout nem a apresentação da apostila na página do município.
    if (temCheckout) fail('Matão indisponível com checkout liberado indevidamente');
    if (html.includes('class="apostila-matao"')) fail('Matão retirada da venda ainda aparece na página do município');
  }
  ok('Página de Matão com checkout e apresentação da apostila sincronizados com o catálogo');
}

// ------------------------------------------------------------------ IndexNow
const keyFile = fs.readdirSync(path.join(root, 'public')).find((f) => /^[A-Za-z0-9-]{8,128}\.txt$/.test(f) && f !== 'robots.txt' && !f.startsWith('llms'));
if (!keyFile) {
  fail('sem arquivo de chave do IndexNow na raiz pública');
} else if (read(`public/${keyFile}`).trim() !== keyFile.replace(/\.txt$/, '')) {
  fail('o arquivo de chave do IndexNow precisa conter exatamente a própria chave');
} else {
  ok('chave do IndexNow publicada na raiz');
}

// ------------------------------------------------- páginas parecidas demais (15/12/2026)
// O Google lê páginas quase iguais em volume como conteúdo automatizado. Mede o texto visível de cada
// página de apostila à venda em trechos de 8 palavras; dois cargos não podem repetir mais de 75% entre si.
// Medição de 15/12: mediana 32%, máximo 69% (Cofen Enfermeiro × Enfermeiro Fiscal). Concurso encerrado fica de fora.
{
  const LIMITE = 0.75;
  const dir = path.join(root, 'public/apostilas');
  const trechos = (html) => {
    const t = html.replace(/<(script|style|header|footer|nav)[^>]*>[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').toLowerCase().trim().split(' ');
    const out = new Set();
    for (let i = 0; i + 8 <= t.length; i++) out.add(t.slice(i, i + 8).join(' '));
    return out;
  };
  const pags = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => [f, read('public/apostilas/' + f)])
    .filter(([, h]) => h.includes('/comprar?produto=') && !h.includes('combo-hero-arquivo'))
    .map(([f, h]) => [f.replace(/\.html$/, ''), trechos(h)]).filter(([, s]) => s.size > 300);
  let pior = [0, '', ''];
  for (let i = 0; i < pags.length; i++) for (let j = i + 1; j < pags.length; j++) {
    const [a, A] = pags[i], [b, B] = pags[j];
    const [m, M] = A.size < B.size ? [A, B] : [B, A];
    let n = 0; for (const x of m) if (M.has(x)) n++;
    const r = n / m.size;
    if (r > pior[0]) pior = [r, a, b];
  }
  if (pior[0] > LIMITE) fail(`páginas parecidas demais (${Math.round(pior[0] * 100)}% igual): ${pior[1]} × ${pior[2]} — escreva descrição, destaques e FAQ próprios do cargo`);
  else ok(`${pags.length} páginas de apostila com texto próprio (par mais parecido: ${Math.round(pior[0] * 100)}%, limite ${LIMITE * 100}%)`);
}

// Verifica a saída final, inclusive metadados e respostas de FAQ. Nomes de disciplinas
// e assuntos previstos em edital podem conter a sigla sem descrever o produto.
{
  const promessa = /\b(?:audiobooks?|narraç(?:ão|ões)|apostilas?|correç(?:ão|ões)|explicaç(?:ão|ões)|questões|redaç(?:ão|ões))\s+(?:(?:feit|gerad|produzid|narrad)[oa]s?\s+)?(?:com|por)\s+(?:IA\b|inteligência artificial)|\b(?:A IA (?:explica|mostra|pode errar)|Explicar com IA|Assinatura e IA)\b/i;
  for (const arquivo of ['index.html', 'sobre.html', 'concursos.html', 'perguntas-frequentes.html',
    'apostilas-para-concurso.html', 'plus.html', 'banco-de-questoes.html', 'corretor.html',
    'banco-questoes.js', 'ia-explica.js', 'trilha-ads.js', 'llms.txt', 'llms-full.txt']) {
    if (promessa.test(read('public/' + arquivo))) fail('Revisar descrição do material em ' + arquivo);
  }
  const guia = read('public/concursos.html');
  for (const destino of ['/apostilas-para-concurso', '/apostilas-por-banca', '/banco-de-questoes', '/ferramentas/edital-verticalizado']) {
    if (!guia.includes('href="' + destino + '"') || !exists('public' + destino + '.html')) fail('Link ausente ou inválido na página de concursos ' + destino);
  }
  if (!guia.includes('Como participar de um concurso público?') || !guia.includes('Como prestar concurso público')) fail('Orientação de inscrição ausente');
  if (!read('public/sobre.html').includes('conteúdo programático do cargo')) fail('Falta indicar a base da apostila');
}

// ---------------------------------------- cauda longa regional (24/12/2026)
// Toda apostila pesquisada a partir de 24/12/2026 só passa com buscas reais, perguntas próprias, região e guia do concurso.
{
  const cat = JSON.parse(read('products/catalog.json'));
  // Depois da prova a apostila vira página de arquivo, sem o bloco regional de venda: a exigência vale só para o que está à venda.
  const { createRequire } = await import('node:module');
  const { sellable } = createRequire(import.meta.url)('../lib/exam-watch.js');
  const agora = process.env.SITE_UPDATED ? new Date(process.env.SITE_UPDATED + 'T12:00:00Z') : new Date();
  const guiasSlugs = new Set(JSON.parse(read('content/search-guides.json')).map((g) => g.slug));
  const concursosTxt = JSON.parse(read('content/concursos.json'));
  let conferidas = 0;
  for (const arq of fs.readdirSync(path.join(root, 'content/seo-pesquisa')).filter((f) => f.endsWith('.json'))) {
    const q = JSON.parse(read('content/seo-pesquisa/' + arq)); const p = cat[q.slug];
    if (!p || !sellable(p, agora) || (String(q.data || '') < '2026-12-24' && !q.revisaoRegional && !p.regiao)) continue;
    conferidas++;
    const falta = [];
    const fq = Array.isArray(p.faqExtra) ? p.faqExtra : [];
    if ((q.caudaLonga || []).length < 8) falta.push('8 buscas reais de cauda longa');
    if (fq.length < 12) falta.push('12 perguntas próprias');
    if (new Set(fq.map((f) => f.id)).size !== fq.length || fq.some((f) => !f.id)) falta.push('âncora única por pergunta');
    if (!p.regiao || !p.regiao.uf || !p.regiao.estado || !p.regiao.cidade) falta.push('região (uf, estado, cidade)');
    else {
      if (fq.filter((f) => (f.q + ' ' + f.a).includes(p.regiao.cidade)).length < 2) falta.push('2 perguntas com a cidade');
      if (!fq.some((f) => f.q.includes(p.regiao.estado) || f.q.includes(p.regiao.cidade))) falta.push('pergunta com a região no enunciado');
      const html = read('public/apostilas/' + q.slug + '.html');
      if (p.regiao.nacional ? !html.includes('Guia da seleção nacional') : (!html.includes('"State"') || !html.includes(p.regiao.estado))) falta.push('região no JSON-LD');
      if (!read('public/apostilas/' + q.slug + '.md').includes('## Região do concurso')) falta.push('região no espelho Markdown');
    }
    if (!guiasSlugs.has(p.guia)) falta.push('guia do concurso');
    if (!concursosTxt.some((c) => (c.produtos || []).includes(q.slug))) falta.push('ficha em concursos.json');
    if (falta.length) fail(`apostila ${q.slug} sem: ${falta.join('; ')}`);
  }
  // A revisão continua obrigatória mesmo se o arquivo de pesquisa for removido.
  for (const slug of JSON.parse(read('content/revisao-regional-2026-12.json'))) {
    const p = cat[slug];
    if (!p) fail('Produto regional ausente: ' + slug);
    if (!sellable(p, agora)) continue;
    const pesquisa = 'content/seo-pesquisa/' + slug + '.json';
    if (!exists(pesquisa)) fail('Pesquisa regional ausente: ' + slug);
    const q = JSON.parse(read(pesquisa));
    if (q.slug !== slug || !p.regiao || !p.guia) fail('Revisão regional incompleta: ' + slug);
    const pagina = read('public/apostilas/' + slug + '.html');
    const guia = read('public/' + p.guia + '.html');
    if (!pagina.includes('href="/' + p.guia + '"') || !guia.includes('href="/apostilas/' + slug + '"')) fail('Links entre guia e apostila: ' + slug);
    if (p.regiao?.texto && !pagina.includes(p.regiao.texto)) fail('Texto regional ausente: ' + slug);
  }
  ok(`${conferidas} apostila(s) com cauda longa, região, guia e perguntas próprias`);
}

if (failed) process.exit(1);
console.log('\nVerificação de SEO/GEO aprovada: indexação, dados estruturados e camada para IAs.');
