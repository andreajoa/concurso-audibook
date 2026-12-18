import re, json, sys
def rd(p): return open(p, encoding="utf-8").read()
def wr(p, s): open(p, "w", encoding="utf-8").write(s)
def rep(s, old, new, n=1):
    c = s.count(old)
    if c != n: sys.exit(f"PATCH FALHOU: esperado {n}x, achei {c}x: {old[:90]!r}")
    return s.replace(old, new)
F = "scripts/build-seo.cjs"; s = rd(F)
# 1) FAQ: aceita par [pergunta, resposta] e barra pergunta/resposta em branco
s = rep(s, "const breadcrumbNode = (url, trail) => ({",
"""/* FAQ chega como {q, a} ou como par [pergunta, resposta] (banco de questões). O HTML visível, o JSON-LD
   e a busca interna leem {q, a}; pergunta ou resposta em branco derruba o build em vez de publicar FAQ vazio. */
const normalizaFaq = (lista, onde) => (lista || []).map(f => Array.isArray(f) ? { q: f[0], a: f[1] } : f).map(f => {
  const q = String((f && f.q) || '').trim();
  const a = String((f && f.a) || '').trim();
  if (!q || !a) throw new Error(`FAQ com pergunta ou resposta em branco em ${onde}`);
  return { ...f, q, a };
});

const breadcrumbNode = (url, trail) => ({""")
s = rep(s, "body, faq = [], nodes = [], trail = [], image = COVER, updated = BUILD_DATE,", "body, faq: faqEntrada = [], nodes = [], trail = [], image = COVER, updated = BUILD_DATE,")
i = s.index("function renderPage(opts) {"); j = s.index("} = opts;\n", i) + len("} = opts;\n")
s = s[:j] + "  const faq = normalizaFaq(faqEntrada, path);\n" + s[j:]
# 2) só o e-mail público de suporte fica fora da ofuscação da Cloudflare (link /cdn-cgi/l/email-protection = 404 para o Googlebot)
s = rep(s, "const money = cents =>", r"""/* A Cloudflare troca e-mails do HTML por links /cdn-cgi/l/email-protection, que o Googlebot segue e recebe 404.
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
const money = cents =>""")
s = rep(s, "fs.writeFileSync('public' + path + '.html', html);", "fs.writeFileSync('public' + path + '.html', semOfuscarEmail(html));")
s = rep(s, "  footersSynced++;\n}\n", r"""  footersSynced++;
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
""")
# 3) descrição cortada não termina em preposição solta ("... abertas para.")
s = rep(s, "const cortaMeta = (t, n) => t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n - 1)).replace(/[\\s,.;:–-]+$/, '') + '.';",
           "const cortaMeta = (t, n) => t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n - 1)).replace(/[\\s,.;:–-]+$/, '').replace(/\\s+(de|do|da|dos|das|e|em|para|a|o|com)$/i, '') + '.';")
# 4) ficha do concurso: apostila de edição encerrada aparece como página de arquivo, sem botão de compra
i = s.index("const materiais = (c.produtos || [])"); j = s.index(".filter(Boolean);", i) + len(".filter(Boolean);")
s = s[:j] + """
  // Edição encerrada continua no ar como página de arquivo (prova, matérias, o que caiu); aqui entra só o link, sem compra.
  const arquivo = (c.produtos || []).filter(slug => !materiais.some(p => p.slug === slug))
    .map(slug => encerrados.find(p => p.slug === slug)).filter(Boolean);""" + s[j:]
k = s.index("'</article>';", j)
s = s[:k] + """(arquivo.length
      ? '<div class="concurso-material concurso-arquivo"><p><strong>Páginas de arquivo deste edital</strong> (' + (arquivo.length > 1 ? 'apostilas fora de catálogo' : 'apostila fora de catálogo') + ')</p><ul>' +
        arquivo.map(p => `<li><a href="/apostilas/${p.slug}">${esc(p.shortName)}</a> — banca, matérias e o que caiu na prova</li>`).join('') +
        '</ul></div>'
      : '') +
    """ + s[k:]
# 5) índice /concursos: provas anteriores (todas as páginas de arquivo a 2 cliques da home)
s = rep(s, "    '<h2>Antes de escolher o que estudar</h2>' +", """    (encerrados.length
      ? '<h2>Provas anteriores: páginas de arquivo</h2>' +
        '<p>Apostilas fora de catálogo, de concursos que já fizeram a prova ou de edições encerradas. Cada página mostra a banca, as matérias cobradas, o que caiu na prova e, quando confirmada, a data, e indica apostilas à venda para concursos parecidos. Quem comprou continua com acesso.</p><ul class="municipio-links">' +
        [...encerrados].sort((a, b) => String((b.exam && b.exam.date) || '').localeCompare(String((a.exam && a.exam.date) || '')))
          .map(p => `<li><a href="/apostilas/${p.slug}">${esc(p.shortName)}</a>${p.exam && p.exam.date && p.exam.confirmed ? ' — prova em ' + esc(cn.brDate(p.exam.date)) : ''}</li>`).join('') +
        '</ul>'
      : '') +
    '<h2>Antes de escolher o que estudar</h2>' +""")
# 6) /ferramentas: caminho HTML visível até o banco de questões
s = rep(s, """'<h2>As ferramentas</h2><div class="tool-cards">' +""",
        """'<p>Para treinar com provas anteriores, use o <a href="/banco-de-questoes">banco de questões com provas oficiais e gabarito definitivo</a>: resolva até 10 questões por dia de graça, sem cadastro.</p>' +
    '<h2>As ferramentas</h2><div class="tool-cards">' +""")
wr(F, s)
G = "lib/site-footer.html"; f = rd(G)
f = rep(f, '<a href="mailto:suporte@concursotrilhaaprova.online">suporte@concursotrilhaaprova.online</a>',
        '<!--email_off--><a href="mailto:suporte@concursotrilhaaprova.online">suporte@concursotrilhaaprova.online</a><!--/email_off-->')
wr(G, f)
C = "content/concursos.json"; c = rd(C)
c, n = re.subn(r'("inspetor-de-alunos-ibam-santos-2026",)(\n\s*)', r'\1\2"secretario-de-unidade-escolar-ibam-santos-2026",\2', c)
assert n == 1, "santos 73"
i = c.index('"id": "sp-matao-prefeitura-cp-01-2026"'); j = c.index('"produtos": []', i)
assert j - i < 4000, "matao produtos longe"
c = c[:j] + '"produtos": ["matao-sp-assistente-administrativo-2026"]' + c[j + len('"produtos": []'):]
json.loads(c); wr(C, c)
print("patch A aplicado")
