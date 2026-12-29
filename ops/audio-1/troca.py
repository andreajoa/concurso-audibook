"""Troca os audiobooks gravados na espera. Confere TODOS antes; guarda a cópia do áudio atual em _antes_audio1/; pode rodar de novo."""
import os, json, hashlib, tempfile, boto3
from concurrent.futures import ThreadPoolExecutor
from botocore.exceptions import ClientError
B = 'apostila'; M = json.load(open('ops/audio-1/manifesto.json')); C = json.load(open('products/catalog.json'))
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
def sha(k):
    try:
        with tempfile.NamedTemporaryFile() as f:
            s3.download_fileobj(B, k, f); f.flush(); f.seek(0); return hashlib.file_digest(f, 'sha256').hexdigest()
    except ClientError as e:
        if e.response['Error']['Code'] in ('404', 'NoSuchKey', 'NotFound'): return None
        raise
E = lambda m: f"_lotes/audio-1/{m['slug']}/{m['cap']}.mp3"
ant = lambda k: k.split('/audio/')[0] + '/audio/_antes_audio1/' + k.split('/audio/')[1]
for s in {m['slug'] for m in M}:
    a = C[s]['assets']; assert {m['key'] for m in M if m['slug'] == s} == {x['key'] for x in [a['summary'], *a['chapters']]}, f'{s}: faixas incompletas, nada foi trocado'
with ThreadPoolExecutor(6) as ex:
    esp = list(ex.map(lambda m: sha(E(m)), M)); viv = list(ex.map(lambda m: sha(m['key']), M))
erros = [m['slug'] + '/' + m['cap'] for m, e, v in zip(M, esp, viv) if v is None or (v != m['sha'] and e != m['sha'])]
assert not erros, f'NADA FOI TROCADO: {erros}'
def uma(x):
    m, v = x
    if v == m['sha']: return 'JA_TROCADO'
    k = m['key']; c = ant(k)
    if sha(c) is None: s3.copy_object(Bucket=B, Key=c, CopySource={'Bucket': B, 'Key': k}); assert sha(c) == v
    s3.copy_object(Bucket=B, Key=k, CopySource={'Bucket': B, 'Key': E(m)}, MetadataDirective='REPLACE', ContentType='audio/mpeg', CacheControl='private, no-store')
    assert sha(k) == m['sha'], k; return 'TROCADO'
with ThreadPoolExecutor(6) as ex:
    for m, r in zip(M, ex.map(uma, zip(M, viv))): print(r, m['slug'], m['cap'], flush=True)
print('PRONTO', len({m['slug'] for m in M}), 'audiobooks,', len(M), 'faixas')
