"""Amostra: baixa 1 caderno (Tipo 1) e o gabarito definitivo de um concurso FGV e imprime o texto extraído."""
import re, sys, urllib.request, fitz
UA = {'User-Agent': 'Mozilla/5.0 (TrilhaAprova banco de questoes)'}
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read()
slug = sys.argv[1]
t = get('https://conhecimento.fgv.br/concursos/' + slug).decode('utf-8', 'ignore')
L = [(m.group(1), ' '.join(re.sub('<[^>]+>', ' ', m.group(2)).split()), ' '.join(re.sub('<[^>]+>', ' ', t[max(0, m.start()-500):m.start()]).split())[-90:])
     for m in re.finditer(r'<a[^>]+href="([^"]+\.pdf)"[^>]*>(.*?)</a>', t, re.S)]
cad = [l for l in L if re.search(r'tipo-?1', l[0].split('/')[-1], re.I) or l[1] == 'Tipo 1']
gab = [l for l in L if re.search('gabarito.*definitiv', l[1], re.I)]
print('CADERNOS TIPO 1:', len(cad)); [print('  ', c[2][-70:], '|', c[0].split('/')[-1]) for c in cad[:40]]
def texto(u, pags=None):
    doc = fitz.open(stream=get(u if u.startswith('http') else 'https://conhecimento.fgv.br' + u), filetype='pdf')
    out = []
    for i, p in enumerate(doc):
        if pags and i not in pags: continue
        out.append(f'===== PAG {i+1} =====\n' + p.get_text('text'))
    return len(doc), '\n'.join(out)
n, tx = texto(cad[0][0], pags=range(0, 6)); print('\n#### CADERNO', cad[0][0], 'paginas', n); print(tx[:14000])
n, tx = texto(gab[0][0]); print('\n#### GABARITO', gab[0][0], 'paginas', n); print(tx[:5000])
