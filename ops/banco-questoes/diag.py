import sys, re, fitz, json
sys.path.insert(0, 'ops/banco-questoes')
import processar as P
titulo, cad, gab = P.pagina_concurso(sys.argv[1])
g = P.ler_gabaritos(P.get(gab[-1][0]))
print('GABARITOS:', [(k, len(v)) for k, v in list(g.items())[:6]])
pdf = P.get(cad[0][0])
doc = fitz.open(stream=pdf, filetype='pdf')
capa, qs = P.ler_caderno(pdf)
print('RODAPE', capa); print('QUESTOES', len(qs))
for q in qs[:3] + qs[10:13] + qs[-2:]:
    print(json.dumps(q, ensure_ascii=False)[:900])
print('par', P.casa_gabarito(capa, cad[0][0].split('/')[-1], g, len(qs))[1])
import collections; print(collections.Counter(q['materia'] for q in qs)); print('sem5', [q['num'] for q in qs if len(q['alts'])!=5], 'img', [q['num'] for q in qs if q['imagem']])
