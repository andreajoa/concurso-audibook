"""Acerta o texto falado dos audiobooks do lote 1 pela lei que cada edital cobra. Uso: corrige_fala.py <slug> <pasta tts> <pasta v1/modulos>
O quadro do decreto novo sai do próprio material corrigido, não fica escrito aqui."""
import sys, re, glob
def quadro(mods, aee):
    for f in sorted(glob.glob(mods + '/*.md')):
        L = open(f, encoding='utf-8').read().split('\n')
        i = next((n for n, l in enumerate(L) if 'Decreto novo.' in l), None)
        if i is None: continue
        B = []
        while i < len(L) and L[i].startswith('>'):
            t = re.sub(r'^[>\s]*(- )?', '', L[i]).strip(); i += 1
            if t: B.append(t if t[-1] in '.:;' else t + '.')
        t = ' '.join(B).replace('**', '').replace('*', '')
        for a, b in ((r'\bnº\s*', 'número '), (r'(\d)/(\d{4})\b', r'\1 de \2'), (r'\barts?\. (\d+)º? e (\d+)º?', r'artigos \1 e \2'), (r'\bart\. (\d+)º?', r'artigo \1'),
                     (r' \((artigos? [\d e]+)\):', r', \1:'), (r' \((alterado pelo [^)]*)\)', r', \1'), (r'\bPAEE\b', 'P ' + aee), (r'\bAEE\b', aee), (r'\bPEI\b', 'pê é í' if aee == 'a é é' else 'P E I'), (r'\bTEA\b', 'T E A')):
            t = re.sub(a, b, t)
        assert not re.search(r'[*>()/º|_]', t), t
        return t
    raise SystemExit('sem quadro do decreto novo')
def troca(t, a, b, n=1, rx=False):
    k = len(re.findall(a, t)) if rx else t.count(a)
    assert k == n, f'{a[:60]!r}: {k} em vez de {n}'
    return re.sub(a, b, t) if rx else t.replace(a, b)
J = (r'(?i)(jornada: até 8 horas diárias e )40 semanais, emenda constitucional número 141 de 2026: redução progressiva, com 42 horas a partir de dezembro de 2026 e 40 horas um ano depois, sem redução salarial,? ?;',
     r'\g<1>44 semanais. É o que vale na prova, pela data do edital. A emenda constitucional número 141 de 2026, posterior ao edital, reduz para 40 horas de forma progressiva;')
D = (r'(?i)a emenda constitucional número 141 de 2026 o amplia para 2 dias, um deles preferencialmente aos domingos, a partir de dezembro de 2026\.',
     'É o que vale na prova. A emenda constitucional número 141 de 2026, posterior ao edital, o amplia para 2 dias.')
def corrige(slug, T, mods):
    N = dict(T); f = lambda p: next(k for k in T if p(k))
    if slug.startswith('camara-dos-deputados'):
        k = f(lambda x: x.startswith('04-')); t = troca(troca(T[k], *J, rx=True), *D, rx=True)
        t = troca(t, 'em segurança pública e matéria penal, artigo 49, V-A.', 'em segurança pública e matéria penal, artigo 49, V-A. Essas três emendas são posteriores ao edital, de 2 de outubro de 2026, e a prova só cobra as alterações em vigor até a publicação. Conheça as novidades, mas responda pelo texto anterior.')
        t = troca(t, 'desde a emenda constitucional 142 de 2026, atos', 'desde a emenda constitucional 142 de 2026, posterior ao edital, atos')
        N[k] = t
        for k in N:
            N[k] = re.sub(r'X-A, emenda constitucional 142 de 2026(,? ?;)', r'X-A, emenda constitucional 142 de 2026, posterior ao edital;', N[k])
            N[k] = N[k].replace('Novidades: 49, V-A e X-A, emenda constitucional 142 de 2026.', 'Novidades: 49, V-A e X-A, emenda constitucional 142 de 2026, posteriores ao edital: não valem na sua prova.')
    elif slug.startswith('tce-go'):
        k = f(lambda x: '141 de 2026' in T[x]); N[k] = troca(troca(T[k], *J, rx=True), *D, rx=True)
    elif slug.startswith('see-sp'):
        q = quadro(mods, 'a é é'); k = f(lambda x: x.startswith('03-'))
        N[k] = troca(T[k], 'dupla matrícula no financiamento, classe comum mais a é é.', 'dupla matrícula no financiamento, classe comum mais a é é. ' + q)
        for k in N:
            N[k] = re.sub(r'(Decreto número 7\.611 de 2011: A é é complementar, deficiência e T E A, ou suplementar, altas habilidades ou superdotação\.)', r'\1 Foi revogado pelo Decreto número 12.686 de 2025, que manteve essa definição.', N[k])
    elif slug.startswith(('pc-pe', 'guarda-municipal-sao-goncalo')):
        assert not re.search(r'(?i)diárias e 40 semanais', ' '.join(T.values())), 'texto antigo ainda aqui'
        assert re.search(r'(?i)44 (horas )?semanais', ' '.join(T.values()))
    else:
        q = quadro(mods, 'A E E'); k = f(lambda x: '7.611' in T[x]); t = T[k]
        if 'regulamentado pelo Decreto número 7.611 de 2011' in t:
            t = troca(t, 'regulamentado pelo Decreto número 7.611 de 2011', 'regulamentado pelo Decreto número 12.686 de 2025')
            t = troca(t, r'(O professor do A E E identifica barreiras, [^.]*\.)', lambda m: m[1] + ' ' + q, rx=True)
        else:
            t = troca(t, r'Decreto 7\.611 de 2011: [Rr]egulamenta o A E E e a educação especial\.', lambda m: q, rx=True)
        N[k] = t
    return N
if __name__ == '__main__':
    s, d, m = sys.argv[1:4]; T = {p.split('/')[-1]: open(p, encoding='utf-8').read() for p in glob.glob(d + '/*.txt')}
    N = corrige(s, T, m)
    for k in N:
        if N[k] != T[k]: open(f'{d}/{k}', 'w', encoding='utf-8').write(N[k]); print('CORRIGIDO', s, k, len(N[k]) - len(T[k]))
