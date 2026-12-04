"""Auditoria do banco no R2: sujeira de cabeçalho, alternativas quebradas, duplicadas, distribuição do gabarito e amostra."""
import json, os, re, random, collections, sys
sys.path.insert(0, 'ops/banco-questoes')
import processar as P
cli = P.r2()
idx = json.loads(cli.get_object(Bucket='apostila', Key=P.PREFIXO + 'indice.json')['Body'].read())
cad = idx['cadernos']
print('cadernos', len(cad), 'total', idx['total'])
SUJ = re.compile(r'(P[áa]gina\s+\d+|Tipo\s+\d\s*[–-]|\bFGV\b\s*$|Realiza[çc][ãa]o|^\s*\d+\s*$)', re.M)
prob = collections.Counter(); exemplos = collections.defaultdict(list); vistos = {}; dup = 0
todos = []
for c in cad:
    qs = json.loads(cli.get_object(Bucket='apostila', Key=P.PREFIXO + c['arquivo'])['Body'].read())
    letras = collections.Counter(q['gabarito'] for q in qs)
    if len(qs) >= 20 and max(letras.values()) / len(qs) > 0.5:
        prob['gabarito_concentrado'] += 1; exemplos['gabarito_concentrado'].append((c['concurso_slug'], c['cargo'], dict(letras)))
    for q in qs:
        todos.append(q)
        txt = q['enunciado'] + ' ' + ' '.join(q['alternativas'].values())
        if SUJ.search(q['enunciado']) or any(SUJ.search(v) for v in q['alternativas'].values()):
            prob['sujeira'] += 1; exemplos['sujeira'].append((q['id'], (q['enunciado'][-120:], q['alternativas'].get('E', '')[-80:])))
        if any(len(v) < 1 for v in q['alternativas'].values()): prob['alt_vazia'] += 1
        if re.search(r'\([A-E]\)', q['enunciado']): prob['alt_no_enunciado'] += 1; exemplos['alt_no_enunciado'].append((q['id'], q['enunciado'][-150:]))
        if any(len(v) > 900 for v in q['alternativas'].values()): prob['alt_gigante'] += 1; exemplos['alt_gigante'].append((q['id'], max(q['alternativas'].values(), key=len)[-200:]))
        if q['materia'] in ('', 'Geral'): prob['sem_materia'] += 1
        k = re.sub(r'\W+', '', (q['enunciado'] + q['alternativas'].get('A', '')).lower())[:300]
        if k in vistos and vistos[k] != q['gabarito']: prob['dup_gabarito_diferente'] += 1; exemplos['dup_gabarito_diferente'].append(q['id'])
        elif k in vistos: dup += 1
        vistos[k] = q['gabarito']
print('questoes', len(todos), 'duplicadas_mesmo_gabarito', dup)
print('PROBLEMAS', dict(prob))
for k, v in exemplos.items():
    print('==', k); [print('   ', json.dumps(e, ensure_ascii=False)[:400]) for e in v[:6]]
mats = collections.Counter(q['materia'] for q in todos)
print('MATERIAS', len(mats), mats.most_common(40))
random.seed(7)
for q in random.sample(todos, 12):
    print('\n#### ', q['concurso'], '|', q['cargo'], '| q', q['num'], '|', q['materia'], '| GAB', q['gabarito'])
    if q.get('apoio'): print('APOIO:', q['apoio'][:400].replace('\n', ' '))
    print(q['enunciado'][:900])
    for l, v in q['alternativas'].items(): print(f'({l})', v[:300])
