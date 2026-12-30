"""Modo listar: só leitura. Modo apagar: remove SÓ as cópias das 240 faixas do manifesto, por chave exata, e só se a faixa no ar bater com o sha256."""
import os, re, json, hashlib, tempfile, collections, boto3
from concurrent.futures import ThreadPoolExecutor
from botocore.exceptions import ClientError
B = 'apostila'; M = json.load(open('ops/audio-1/faixas_240.json')); MODO = json.load(open('ops/audio-1/limpeza.json'))['modo']
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
def tudo(): return {o['Key']: o['Size'] for p in s3.get_paginator('list_objects_v2').paginate(Bucket=B) for o in p.get('Contents', [])}
def sha(k):
    try:
        with tempfile.NamedTemporaryFile() as f:
            s3.download_fileobj(B, k, f); f.flush(); f.seek(0); return hashlib.file_digest(f, 'sha256').hexdigest()
    except ClientError as e:
        if e.response['Error']['Code'] in ('404', 'NoSuchKey', 'NotFound'): return None
        raise
E = lambda m: f"_lotes/audio-1/{m['slug']}/{m['cap']}.mp3"
ant = lambda k: k.split('/audio/')[0] + '/audio/_antes_audio1/' + k.split('/audio/')[1]
G = lambda n: f'{n/1e9:.3f} GB'
T = tudo(); cat = open('catalogo_main.json').read(); usado = {k for k in T if json.dumps(k, ensure_ascii=False) in cat}
A = {ant(m['key']) for m in M}; S = {E(m) for m in M}; V = {m['key'] for m in M}
assert len(M) == len(V) == len(A) == len(S) == 240 and not (A | S) & V and not (A | S) & usado, 'chaves não batem'
soma = lambda K: sum(T.get(k, 0) for k in K)
print('BALDE', len(T), 'arquivos', G(sum(T.values())), '| usados pelo catálogo', len(usado), G(soma(usado)))
print('ANTIGAS', len(A & T.keys()), 'de 240', G(soma(A)), '| REPETIDAS', len(S & T.keys()), 'de 240', G(soma(S)), '| NO AR', len(V & T.keys()), G(soma(V)))
if MODO == 'listar':
    fora = [k for k in T if ('_antes_audio1/' in k or k.startswith('_lotes/audio-1/')) and k not in A | S]
    print('FORA DAS 240:', len(fora), G(soma(fora))); [print('  FORA', T[k], k) for k in fora[:60]]
    g = collections.defaultdict(list)
    for k in T:
        if k in usado | A | S: continue
        m = re.search(r'(^|/)(_[^/]+)/', k)
        r = (m.group(2) + ('/' + k.split('/')[1] if k.startswith('_lotes/') and k.count('/') > 1 else '')) if m else 'sem marca'
        g[(r, k.rsplit('.', 1)[-1].lower()[:5])].append(k)
    for (r, x), K in sorted(g.items(), key=lambda z: -soma(z[1])): print('SOBRA', r, x, len(K), G(soma(K)), '| ex.:', K[0])
    C = set(json.loads(cat)); h = collections.defaultdict(list); MEUS = ('/_antes_lote1/', '/_antes_edicao2_20261229/', '/_antes_audio1/')
    for k in T:
        if k in usado or k.endswith('.json'): continue
        p = k.split('/')
        if k.startswith('_lotes/lote-1/') or any(z in k for z in MEUS) or (p[0] == 'pm-sp-aluno-soldado-2027' and '/_antes_20261229/' in k): r = 'TROCAS DO DIA 29 (esta tarefa)'
        elif re.search(r'(^|/)(_antes|backups?|_backup|_old|_lotes)', k): r = 'cópia com nome de backup, produto ' + ('à venda' if p[0] in C else 'FORA do catálogo')
        elif p[0] not in C: r = 'produto FORA do catálogo: ' + p[0]
        else: r = 'sem nome de backup, produto à venda: ' + '/'.join(p[1:-1])
        h[r].append(k)
    for r, K in sorted(h.items(), key=lambda z: -soma(z[1])): print('GRUPO', r, '|', len(K), G(soma(K)), '| ex.:', K[0])
    up = [u for p in s3.get_paginator('list_multipart_uploads').paginate(Bucket=B) for u in p.get('Uploads', [])]; print('ENVIOS INCOMPLETOS', len(up))
    print('NADA FOI ALTERADO'); raise SystemExit
assert MODO == 'apagar'
with ThreadPoolExecutor(8) as ex: v1 = list(ex.map(lambda m: sha(m['key']), M)); dup = list(ex.map(lambda m: sha(E(m)), M))
ok = [m for m, v in zip(M, v1) if v == m['sha']]; ruins = [m['key'] for m, v in zip(M, v1) if v != m['sha']]
print('NO AR CONFERIDAS', len(ok), 'de 240 | não batem (cópias mantidas):', ruins)
iguais = {E(m) for m, d in zip(M, dup) if d == m['sha']}; dif = [E(m) for m, d in zip(M, dup) if d not in (None, m['sha'])]; print('REPETIDAS que diferem do manifesto (mantidas):', dif)
alvo = sorted(k for k in ({ant(m['key']) for m in ok} | ({E(m) for m in ok} & iguais)) if k in T)
assert not set(alvo) & (V | usado) and set(alvo) <= A | S
for k in alvo: s3.delete_object(Bucket=B, Key=k)
T2 = tudo(); foi = [k for k in alvo if k not in T2]; resto = [k for k in T if k not in T2 and k not in alvo]
print('APAGADAS', len(foi), 'de', len(alvo), G(soma(foi)), '| sumiu algo fora do alvo:', resto)
with ThreadPoolExecutor(8) as ex: v2 = list(ex.map(lambda m: sha(m['key']), M))
n = sum(v == m['sha'] for v, m in zip(v2, M)); print('NO AR DEPOIS', n, 'de 240 batem | balde agora', len(T2), G(sum(T2.values())))
assert n == len(ok) and len(foi) == len(alvo)
