import sys, re, fitz, json
sys.path.insert(0, 'ops/banco-questoes')
import processar as P
titulo, cad, gab = P.pagina_concurso(sys.argv[1])
g = P.ler_gabaritos(P.get(gab[-1][0]))
print('GABARITOS:', [(k, len(v)) for k, v in list(g.items())[:6]])
pdf = P.get(cad[0][0])
doc = fitz.open(stream=pdf, filetype='pdf')
for i in (2, 3):
    d = doc[i].get_text('dict'); h = doc[i].rect.height
    print(f'--- pagina {i+1} h={h}')
    for b in d['blocks'][:30]:
        if b['type'] == 1: print('IMG', [round(x) for x in b['bbox']]); continue
        t = ' / '.join(''.join(s['text'] for s in l['spans']).strip() for l in b['lines'])
        print([round(x) for x in b['bbox']], t[:110])
capa, qs = P.ler_caderno(pdf)
print('CAPA', capa[:150]); print('QUESTOES', len(qs), [ (q['num'], len(q['alts']), q['materia'][:20]) for q in qs[:12]])
