"""Teste do leitor (sem gravar nada): para cada concurso, lê os cadernos e mostra matérias e nº de questões válidas."""
import sys, collections
sys.path.insert(0, 'ops/banco-questoes')
import processar as P
for slug in sys.argv[1:]:
    titulo, cad, gabl = P.pagina_concurso(slug)
    print('==', slug, '|', titulo[:80], '|', len(cad), 'cadernos')
    for href, rot, ctx in cad[:4]:
        cargo, qs = P.ler_caderno(P.get(href))
        val = [q for q in qs if P.valida(q)]
        print('  ', href.split('/')[-1][:50], '| lidas', len(qs), 'válidas', len(val), '|', dict(collections.Counter(q['materia'] for q in qs)))
        for q in qs:
            if any(k in q['enunciado'] for k in ('Cachorro', '890.000', '1970', '=PI', '=pi')):
                print('     Q', q['num'], q['materia'], '|', q['enunciado'][:220].replace('\n', ' '))
