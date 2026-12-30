"""Cópias antigas de produtos à venda. conferir: só leitura. apagar: SÓ as chaves exatas que a conferência listou (mesmo resumo sha), de produtos com tudo no ar e abrindo."""
import os, re, json, hashlib, tempfile, collections, subprocess, boto3
from concurrent.futures import ThreadPoolExecutor
from pypdf import PdfReader
from PIL import Image
B = 'apostila'; CFG = json.load(open('ops/audio-1/sobras.json')); C = json.load(open('catalogo_main.json')); cat = open('catalogo_main.json').read()
from botocore.config import Config
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'], config=Config(max_pool_connections=40, signature_version='s3v4'))
def tudo(): return {o['Key']: (o['Size'], o['ETag']) for p in s3.get_paginator('list_objects_v2').paginate(Bucket=B) for o in p.get('Contents', [])}
T = tudo(); soma = lambda K: sum(T[k][0] for k in K if k in T); G = lambda K: f'{len(K)} arquivos {soma(K)/1e9:.3f} GB'
def strs(o):
    if isinstance(o, dict): return [y for v in o.values() for y in strs(v)]
    if isinstance(o, list): return [y for v in o for y in strs(v)]
    return [o] if isinstance(o, str) else []
usado = {k for k in T if k in set(strs(C))} | {k for k in T if json.dumps(k, ensure_ascii=False)[1:-1] in cat}
ativos = {}   # tudo que o site entrega vem de catalog[slug].assets (lib/r2.js)
for s, p in C.items():
    a = p['assets']; ativos[s] = [k for k in [a.get('pdfKey'), a.get('coverKey'), (a.get('summary') or {}).get('key'), *[c['key'] for c in a.get('chapters', [])]] if k]
V = [(s, k) for s in ativos for k in ativos[s]]
def abre(x):
    s, k = x
    try:
        if k not in T or T[k][0] < 1000: return s, k, 'falta ou vazio'
        if k.endswith('.mp3'):
            u = s3.generate_presigned_url('get_object', Params={'Bucket': B, 'Key': k}, ExpiresIn=1800)
            d = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', u], capture_output=True, text=True, timeout=90, check=True).stdout)
            if d < 30: return s, k, f'só {d:.0f}s'
            for ini in (0, max(0, d - 12)):
                r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(ini), '-t', '8', '-i', u, '-f', 's16le', '-ac', '1', '-ar', '8000', '-'], capture_output=True, timeout=90)
                if r.returncode or len(r.stdout) < 60000: return s, k, f'não toca em {ini:.0f}s'
        else:
            with tempfile.NamedTemporaryFile() as f:
                s3.download_fileobj(B, k, f); f.flush()
                if k.endswith('.pdf'):
                    r = PdfReader(f.name); n = len(r.pages); r.pages[n - 1].extract_text()
                    if n < 20: return s, k, f'{n} páginas'
                else: Image.open(f.name).load()
        return s, k, ''
    except Exception as e: return s, k, type(e).__name__
R = []
if CFG['modo'] == 'conferir':
    with ThreadPoolExecutor(24) as ex: R = list(ex.map(abre, V))
    ruim = [x for x in R if x[2]]; print('NO AR', len(C), 'produtos', len(V), 'arquivos, abrindo', len(V) - len(ruim)); [print('PROBLEMA', *x) for x in ruim]
    falta = {x[0] for x in ruim}; semaud = [s for s in C if len(ativos[s]) < 11]; print('SEM AUDIOBOOK COMPLETO NO CATÁLOGO', semaud)
else: falta = set(CFG['manter'])
DIR = re.compile(r'^(_antes|backups?($|[-_])|_backup|_old|_lotes$)'); eh = lambda k: any(DIR.match(p) for p in k.split('/')[:-1])
cop = [k for k in T if eh(k) and k not in usado and not k.startswith('seduc-am-') and not k.endswith('.json')]
def dono(k):
    if k.startswith('_lotes/lote-1/'):
        n = k.split('/')[-1]; z = [s for s in C if C[s]['assets']['pdfKey'].endswith('/' + n)]; return z[0] if len(z) == 1 else None
    return k.split('/')[0]
venda = [k for k in cop if dono(k) in C]; alvo = sorted(k for k in venda if dono(k) not in falta); fora = [k for k in cop if k not in set(venda)]
assert not set(alvo) & {k for _, k in V} and not set(alvo) & usado
h = hashlib.sha256('\n'.join(sorted(venda)).encode()).hexdigest(); print('MANTIDAS (produto incompleto)', G([k for k in venda if k not in set(alvo)]), sorted(falta)); print('CÓPIAS à venda', G(venda), '| ALVO', G(alvo), '| sha', h, '| FORA', G(fora))
print('TIPOS', collections.Counter(k.rsplit('.', 1)[-1] for k in alvo)); print('PASTAS', collections.Counter(next(p for p in k.split('/') if DIR.match(p)) for k in alvo).most_common(80))
print('com backup só no nome do arquivo (não mexo):', [k for k in T if re.search(r'(^|/)(_antes|backup|_old)', k) and not eh(k) and k not in usado][:20])
if CFG['modo'] == 'conferir':
    # as que não têm produto com esse nome no catálogo
    g = collections.defaultdict(list); comum = {'audio', 'docs', 'images', 'pt-br-v1', '_lotes'}
    for k in fora: g[next((p for p in k.split('/')[:-1] if p not in comum and not DIR.match(p)), '(raiz) ' + '/'.join(k.split('/')[:-1]))].append(k)
    nomes = collections.defaultdict(set); [nomes[v[1]].add(k) for k, v in T.items() if k in usado]
    for s, K in sorted(g.items(), key=lambda z: -soma(z[1])):
        vivo = [k for k in T if k.startswith(s + '/') and not eh(k) and not k.endswith('.json')]; ig = sum(T[k][1] in nomes for k in K)
        print('FORA_ITEM', s, '|', G(K), '| no catálogo com esse nome:', s in C, '| arquivo atual no R2:', len(vivo), '| idênticos a um arquivo à venda:', ig, '| ex.:', K[0])
    print('NADA FOI ALTERADO'); raise SystemExit
assert CFG['modo'] == 'apagar' and h == CFG['sha'] and len(venda) == CFG['n'], 'a lista mudou; nada foi apagado'
with ThreadPoolExecutor(24) as ex: R = [x for x in ex.map(abre, V) if x[2]]
assert not R, ('algo no ar não abre; nada foi apagado', R)
print('ANTES: tudo que o cliente recebe abre:', len(V), flush=True)
with ThreadPoolExecutor(8) as ex: list(ex.map(lambda k: s3.delete_object(Bucket=B, Key=k), alvo))
T2 = tudo(); foi = [k for k in alvo if k not in T2]; print('APAGADAS', G(foi), '| sumiu fora do alvo:', [k for k in T if k not in T2 and k not in set(alvo)])
ig = sum(T2.get(k) == T.get(k) and k in T2 for _, k in V); print('NO AR IGUAIS', ig, 'de', len(V), '| balde agora', len(T2), f'{sum(v[0] for v in T2.values())/1e9:.3f} GB')
assert len(foi) == len(alvo)
with ThreadPoolExecutor(24) as ex: R = list(ex.map(abre, V))
print('DEPOIS abrindo', sum(not x[2] for x in R), 'de', len(V)); [print('PROBLEMA', *x) for x in R if x[2]]
