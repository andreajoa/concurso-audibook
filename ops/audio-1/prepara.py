import os, sys, json, glob, re, subprocess
S, N = os.environ['SLUG'], os.environ['N']; ant = open(f'tts0/{N}.txt', encoding='utf-8').read(); t = open(f'tts/{N}.txt', encoding='utf-8').read()
fr = lambda x: [y.strip() for y in re.split(r'(?<=[.;:])\s+', x)]; A = set(fr(ant)); novo = sorted({y for y in fr(t) if y not in A and len(y) > 25})
assert (t != ant) == bool(novo); json.dump(novo, open('novo.json', 'w'), ensure_ascii=False); print('TRECHOS_NOVOS', len(novo), 'PALAVRAS', len(t.split()))
