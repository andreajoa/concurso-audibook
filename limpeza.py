"""Somente leitura: lista cópias antigas do R2 e compara com a versão no ar."""
import os, re, json, collections, boto3
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
T = {}
for p in s3.get_paginator('list_objects_v2').paginate(Bucket='apostila'):
    for o in p.get('Contents', []): T[o['Key']] = (o['Size'], o['ETag'].strip('"'), o['LastModified'].isoformat()[:19])
P = re.compile(r'_antes|backup|_old|anterior')
A = {k: v for k, v in T.items() if P.search(k)}
print('BUCKET', len(T), 'SUSPEITOS', len(A), round(sum(v[0] for v in A.values())/1e9, 1), 'GB')
def atual(k):
    b = re.sub(r'^(audio|docs)/backup-[^/]+/', '', k); b = re.sub(r'(_antes[^/]*|backup-[^/]*)/', '', b); n = b.rsplit('/', 1)
    return [b, n[0] + '/pt-br-v1/' + n[1], n[0] + '/pt-br-v3/' + n[1]]
for k, v in sorted(A.items()):
    a = next((x for x in atual(k) if x in T), None); print('M', k, *v, a, *(T[a] if a else ('-', '-', '-')))
