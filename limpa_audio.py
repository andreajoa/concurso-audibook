"""Apaga as cópias antigas desta rodada (PDFs e faixas de 01/01/2027), só se o arquivo novo está no ar e é diferente da cópia."""
import os, boto3
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
n = 0; outros = {}
for p in s3.get_paginator('list_objects_v2').paginate(Bucket='apostila'):
    for o in p.get('Contents', []):
        k = o['Key']
        if '/audio/_antes_lote2/' in k or '/docs/_antes_lote2/' in k:
            v = s3.head_object(Bucket='apostila', Key=k.replace('_antes_lote2/', '')); assert v['ContentLength'] > 1e6 and v['ETag'].strip('"') != o['ETag'].strip('"'), k
            s3.delete_object(Bucket='apostila', Key=k); n += 1; print('APAGADO', k)
        elif ('_antes' in k or 'backup' in k or '_old' in k or 'anterior' in k): d = k.rsplit('/', 1)[0]; x = outros.setdefault(d, [0, 0]); x[0] += 1; x[1] += o['Size']
print('TOTAL APAGADO', n); [print('OUTROS (não mexi)', d, x[0], round(x[1] / 1e6), 'MB') for d, x in sorted(outros.items())]
