"""Limpeza do banco no R2:
1) gabarito conflitante: questões idênticas (enunciado + alternativas) com gabarito diferente entre provas.
   Prova com 3+ conflitos = casamento de gabarito suspeito → sai inteira. Conflito isolado → sai só a questão.
2) matéria padronizada (maiúsculas, prefixos "Módulo II –", variações de caixa)."""
import json, re, sys, collections
sys.path.insert(0, 'ops/banco-questoes')
import processar as P
cli = P.r2()
ler = lambda k: json.loads(cli.get_object(Bucket='apostila', Key=P.PREFIXO + k)['Body'].read())
idx = ler('indice.json')
dados = {c['arquivo']: ler(c['arquivo']) for c in idx['cadernos']}
chave = lambda q: re.sub(r'\W+', '', (q['enunciado'] + '|'.join(q['alternativas'][l] for l in 'ABCDE')).lower())
grupos = collections.defaultdict(list)
for arq, qs in dados.items():
    for q in qs:
        grupos[chave(q)].append((arq, q['id'], q['gabarito']))
conf_por_arq = collections.Counter(); ids_conf = set()
for v in grupos.values():
    if len({g for _, _, g in v}) > 1:
        for arq, qid, g in v:
            conf_por_arq[arq] += 1; ids_conf.add(qid)
fora = {a for a, n in conf_por_arq.items() if n >= 3}
print('provas retiradas (3+ conflitos):', len(fora)); print('questões isoladas retiradas:', sum(1 for a, qs in dados.items() if a not in fora for q in qs if q['id'] in ids_conf))

SIGLAS = {'SUS', 'TI', 'LGPD', 'CLT', 'ECA', 'LDB', 'SQL', 'BIM', 'CF', 'TCE', 'TJ', 'MP', 'PCD'}
def materia(m):
    m = re.sub(r'\s+ATEN[ÇC][ÃA]O[!:.]?$', '', m.strip(), flags=re.I)
    m = re.sub(r'^[A-Za-z]{2,}\d{2,}_', '', m)
    m = re.sub(r'^Prova\s+Objetiva\s*[–:-]?\s*', '', m.strip(), flags=re.I)
    m = re.sub(r'^(M[óo]dulo|Bloco|Parte|Prova|Eixo)\s+[IVX0-9]+\s*[–:-]?\s*(?=\S)', '', m, flags=re.I)
    m = re.sub(r'^M[óo]dulo\s+de\s+', '', m, flags=re.I)
    m = re.sub(r'\s+', ' ', m).strip(' –-:')
    # título do bloco grudado na matéria: "Conhecimentos Básicos Língua Portuguesa" → "Língua Portuguesa"
    m2 = re.sub(r'^Conhecimentos?\s+(B[áa]sicos|Gerais|Espec[íi]ficos|Complementares|Comuns)\s*[–:-]?\s+(?!(Avan[çc]ados|Complementares|e\b))', '', m, flags=re.I)
    if len(m2) >= 4: m = m2
    m3 = re.sub(r'^(B[áa]sicos|Gerais|Espec[íi]ficos|Comuns)\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇa-z])(?!(Avan[çc]ados|e\b))', '', m, flags=re.I)
    if len(m3) >= 4 and m3 != m: m = m3
    if re.fullmatch(r'(B[áa]sicos|Gerais|Espec[íi]ficos|Especializados|Pedag[óo]gicos)', m, flags=re.I): m = 'Conhecimentos ' + m
    m = re.sub(r'(?i)racioc[íi]nio l[óo]gico[- ]+matem[áa]tico', 'Raciocínio Lógico-Matemático', m)
    if not m: return 'Geral'
    pal = []
    for i, w in enumerate(m.split(' ')):
        if w.upper() in SIGLAS: pal.append(w.upper()); continue
        lw = w.lower()
        pal.append(lw if (i and lw in ('de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'à', 'ao', 'para', 'com', 'na', 'no')) else lw[:1].upper() + lw[1:])
    s = re.sub(r'/(\w)', lambda x: '/' + x.group(1).upper(), ' '.join(pal))
    return re.sub(r'\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii)\b', lambda x: x.group(1).upper(), s)

# matéria que aparece numa única questão do concurso inteiro = linha de tabela/figura lida como título
uso_conc = collections.Counter()
for c in idx['cadernos']:
    if c['arquivo'] in dados:
        for q in dados[c['arquivo']]:
            uso_conc[(c['concurso_slug'], materia(q['materia']))] += 1
novos = []
for c in idx['cadernos']:
    a = c['arquivo']
    if a in fora:
        cli.delete_object(Bucket='apostila', Key=P.PREFIXO + a); continue
    qs = [q for q in dados[a] if q['id'] not in ids_conf]
    for q in qs:
        bruto = q['materia']
        q['materia'] = materia(bruto)
        sem = lambda s: re.sub(r'\W+', ' ', s.lower()).strip()
        m_, c_ = sem(q['materia']), sem(q.get('cargo', ''))
        if m_ and c_ and (m_ in c_ or c_ in m_ or re.match(r'^(t[ée]cnico|analista|professor|m[ée]dico|enfermeiro|agente|auxiliar|assistente|engenheiro|psic[óo]logo|cirurgi[ãa]o|veterin[áa]rio|fiscal|auditor|procurador|juiz)\b', m_)):
            q['materia'] = 'Conhecimentos Específicos'
    # trecho de enunciado/tabela lido como título: "matéria" de 1–3 questões, ou com cara de instrução,
    # herda a matéria da questão anterior
    qs.sort(key=lambda q: q['num'])
    runs, i = [], 0
    while i < len(qs):
        j = i
        while j + 1 < len(qs) and qs[j + 1]['materia'] == qs[i]['materia']: j += 1
        runs.append((i, j)); i = j + 1
    for k, (i, j) in enumerate(runs):
        m = qs[i]['materia']
        instrucao = re.search(r'(considere|exibid|a seguir|respectiv|\.$)', m, re.I) or (j == i and uso_conc[(c['concurso_slug'], m)] <= 1)
        curto = (j - i + 1) <= 3 and 0 < k < len(runs) - 1 and qs[runs[k - 1][0]]['materia'] == qs[runs[k + 1][0]]['materia']
        if (instrucao or curto) and k > 0:
            for q in qs[i:j + 1]: q['materia'] = qs[runs[k - 1][0]]['materia']
    if len(qs) < 10:
        cli.delete_object(Bucket='apostila', Key=P.PREFIXO + a); continue
    P.grava(cli, a, qs)
    mats = collections.Counter(q['materia'] for q in qs)
    novos.append({**c, 'total': len(qs), 'materias': dict(mats)})
P.grava(cli, 'indice.json', {'atualizado_em': P.HOJE, 'total': sum(c['total'] for c in novos), 'cadernos': novos})
mats = collections.Counter()
for c in novos: mats.update(c['materias'])
print('FINAL', sum(c['total'] for c in novos), 'questões em', len(novos), 'provas de', len({c['concurso_slug'] for c in novos}), 'concursos')
print('materias', len(mats), mats.most_common(25))

# metadados públicos (sem questões) para as páginas de SEO: concurso, ano, cargos, matérias e totais
import os
meta = collections.defaultdict(lambda: {'cargos': {}, 'materias': collections.Counter(), 'total': 0})
for c in novos:
    m = meta[c['concurso_slug']]
    m.update({'banca': c['banca'], 'concurso': c['concurso'], 'ano': c['ano'], 'slug': c['concurso_slug']})
    m['cargos'][c['cargo']] = m['cargos'].get(c['cargo'], 0) + c['total']
    m['materias'].update(c['materias']); m['total'] += c['total']
os.makedirs('saida', exist_ok=True)
json.dump({'atualizado_em': P.HOJE, 'total': sum(c['total'] for c in novos),
           'concursos': sorted([{**v, 'materias': dict(v['materias'])} for v in meta.values()], key=lambda x: (-(x['ano'] or 0), x['concurso']))},
          open('saida/banco-meta.json', 'w'), ensure_ascii=False, indent=1)
print('meta', len(meta), 'concursos')
