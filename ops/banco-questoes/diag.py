"""Investiga questões iguais com gabarito diferente."""
import json, re, sys, collections
sys.path.insert(0, 'ops/banco-questoes')
import processar as P
cli = P.r2()
idx = json.loads(cli.get_object(Bucket='apostila', Key=P.PREFIXO + 'indice.json')['Body'].read())
grupos = collections.defaultdict(list)
for c in idx['cadernos']:
    for q in json.loads(cli.get_object(Bucket='apostila', Key=P.PREFIXO + c['arquivo'])['Body'].read()):
        k = re.sub(r'\W+', '', (q['enunciado'] + '|'.join(q['alternativas'][l] for l in 'ABCDE')).lower())
        grupos[k].append((c['arquivo'], q['num'], q['gabarito'], q['cargo']))
conf = [v for v in grupos.values() if len({x[2] for x in v}) > 1]
print('conflitos (texto e alternativas idênticos):', len(conf))
por_arq = collections.Counter(x[0] for v in conf for x in v)
print('arquivos mais envolvidos:'); [print('  ', n, a) for a, n in por_arq.most_common(25)]
for v in conf[:8]: print(v)
