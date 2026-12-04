import sys, fitz
sys.path.insert(0, 'ops/banco-questoes')
import processar as P
for slug in sys.argv[1:]:
    titulo, cad, gabl = P.pagina_concurso(slug)
    for g in gabl:
        print('GABFILE', g[0].split('/')[-1], '|', g[1][:60])
        pdf = P.get(g[0])
        for c, t, gg, o in P.ler_gabaritos(pdf, g[0]):
            if t == 1: print('   T1', len(gg), '|', c)
        if slug == 'trt16':
            doc = fitz.open(stream=pdf, filetype='pdf')
            ls = [l.strip() for l in doc[3].get_text('text').splitlines() if l.strip()]
            print('   PAG4', ' | '.join(ls[:60]))
