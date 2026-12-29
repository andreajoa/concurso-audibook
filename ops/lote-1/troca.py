"""Troca os 39 PDFs do lote 1. Primeiro confere TODOS (espera e no ar) pelo sha256; se um só divergir, para sem trocar nada.
Antes de cada troca guarda a cópia do PDF atual em _antes_lote1/. Pode rodar de novo: o que já foi trocado é pulado."""
import os, json, hashlib, tempfile, boto3
from botocore.exceptions import ClientError
B = 'apostila'; A = os.path.dirname(os.path.abspath(__file__)); M = json.load(open(f'{A}/manifesto.json')); C = json.load(open('products/catalog.json'))
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto',
                  aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
def sha(k):
    with tempfile.NamedTemporaryFile() as f:
        s3.download_fileobj(B, k, f); f.flush(); f.seek(0); return hashlib.file_digest(f, 'sha256').hexdigest()
def existe(k):
    try: return s3.head_object(Bucket=B, Key=k)['ContentLength']
    except ClientError as e:
        if e.response['Error']['Code'] in ('404', 'NoSuchKey', 'NotFound'): return None
        raise
E = lambda s: f'_lotes/lote-1/apostila-{s}.pdf'
K = lambda s: C[s]['assets']['pdfKey']
cop = lambda k, pasta: k.rsplit('/', 1)[0] + f'/{pasta}/' + k.rsplit('/', 1)[1]
erros = []; fazer = []
for s, m in M.items():
    v = sha(K(s))
    if v == m['novo']: print('JA_TROCADO', s, flush=True); continue
    if v != m['vivo']: erros.append(f'{s}: o PDF no ar mudou desde a conferência')
    if sha(E(s)) != m['novo']: erros.append(f'{s}: o PDF da espera não é o conferido')
    fazer.append(s)
assert not erros, 'NADA FOI TROCADO: ' + '; '.join(erros)
for s in fazer:
    k = K(s); c = cop(k, '_antes_lote1')
    if existe(c) is None: s3.copy_object(Bucket=B, Key=c, CopySource={'Bucket': B, 'Key': k})
    assert sha(c) == M[s]['vivo'], f'cópia de segurança de {s} não confere'
    s3.copy_object(Bucket=B, Key=k, CopySource={'Bucket': B, 'Key': E(s)}, MetadataDirective='REPLACE', ContentType='application/pdf', CacheControl='private, no-store')
    assert sha(k) == M[s]['novo'], f'{s}: não conferiu depois da troca'; print('TROCADO', s, flush=True)
for f in sorted(os.listdir(f'{A}/capas')):
    s = f[:-4]; k = C[s]['assets']['coverKey']; c = cop(k, '_antes_lote1')
    if existe(c) is None: s3.copy_object(Bucket=B, Key=c, CopySource={'Bucket': B, 'Key': k})
    assert existe(c); s3.upload_file(f'{A}/capas/{f}', B, k, ExtraArgs={'ContentType': 'image/png', 'CacheControl': 'private, no-store'}); print('CAPA', s, flush=True)
print('PRONTO', len(fazer), 'de', len(M))
