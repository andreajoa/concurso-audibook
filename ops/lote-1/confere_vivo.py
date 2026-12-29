"""Só leitura: sha256 dos PDFs e das capas no ar contra o que foi conferido, e a cópia dos antigos."""
import os, json, hashlib, boto3, glob
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
M = json.load(open('ops/lote-1/manifesto.json')); C = json.load(open('products/catalog.json'))
sha = lambda k: hashlib.sha256(s3.get_object(Bucket='apostila', Key=k)['Body'].read()).hexdigest()
a = b = 0
for s, m in M.items():
    k = C[s]['assets']['pdfKey']; x = sha(k) == m['novo']; y = sha(k.rsplit('/', 1)[0] + '/_antes_lote1/' + k.rsplit('/', 1)[1]) == m['vivo']; a += x; b += y
    if not (x and y): print('DIVERGE', s, x, y)
print('PDF_NOVO_NO_AR', a, 'COPIA_DO_ANTIGO', b, 'de', len(M))
for f in glob.glob('ops/lote-1/saida/*.png'):
    s = os.path.basename(f)[:-4]; print('CAPA', s, sha(C[s]['assets']['coverKey']) == hashlib.sha256(open(f, 'rb').read()).hexdigest())
