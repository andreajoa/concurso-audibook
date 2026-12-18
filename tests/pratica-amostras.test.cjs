const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const cases = [
  ['portugues-completo-concursos', 'portugues'],
  ['informatica-para-concursos', 'informatica'],
];

for (const [slug, subject] of cases) {
  test('Prática com gabarito e amostra independente em ' + slug, () => {
    const html = fs.readFileSync('public/apostilas/' + slug + '.html', 'utf8');
    const section = fs.readFileSync('lib/pratica/' + subject + '.html', 'utf8').trim();
    assert.equal(html.split(section).length, 2);
    assert.ok(html.includes('/comprar?produto=' + slug));
    assert.ok(html.includes('/amostras/' + slug + '.pdf'));
    assert.ok(html.indexOf('id="amostra"') < html.indexOf(section));
    assert.ok(html.indexOf(section) < html.indexOf('<h2>Conteúdo da apostila'));
    assert.ok(html.includes('/pratica.css'));
    assert.equal(html.split('id="pratica-' + subject + '"').length, 2);
    assert.doesNotMatch(section, /<(script|iframe|form|button)\b|\son\w+=/i);
    const answers = [...section.matchAll(/<details>\s*<summary>([^<]+)<\/summary>\s*<p>([^]*?)<\/p>\s*<\/details>/g)];
    assert.equal(answers.length, 3);
    assert.equal(new Set(answers.map(m => m[1])).size, 3);
    for (const [,summary,answer] of answers) {
      assert.ok(summary.trim() && answer.trim());
    }
  });
}
