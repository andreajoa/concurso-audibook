"""Somente leitura: mede duração (áudio) e páginas (PDF) da cópia antiga e do arquivo no ar."""
import os, re, json, subprocess, concurrent.futures as cf, boto3, botocore
import pymupdf
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'], config=botocore.config.Config(max_pool_connections=40))
T = {o['Key']: o for p in s3.get_paginator('list_objects_v2').paginate(Bucket='apostila') for o in p.get('Contents', [])}
A = [k for k in T if re.search(r'_antes|backup|_old|anterior', k)]
def atual(k):
    b = re.sub(r'^(audio|docs)/backup-[^/]+/', '', k); b = re.sub(r'(_antes[^/]*|backup-[^/]*)/', '', b); n = b.rsplit('/', 1)
    return next(x for x in [b, n[0] + '/pt-br-v1/' + n[1], n[0] + '/pt-br-v3/' + n[1]] if x in T)
def med(k):
    try:
        if k.endswith('.mp3'):
            u = s3.generate_presigned_url('get_object', Params={'Bucket': 'apostila', 'Key': k}, ExpiresIn=900)
            return round(float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', u], capture_output=True, text=True, timeout=90).stdout))
        b = s3.get_object(Bucket='apostila', Key=k)['Body'].read()
        if k.endswith('.pdf'): return len(pymupdf.open(stream=b))
        if k.endswith('.json'): return ','.join(sorted(json.loads(b)))
        return len(b)
    except Exception as e: return 'ERRO-' + type(e).__name__
P = {k: atual(k) for k in A}; U = sorted(set(P) | set(P.values()))
with cf.ThreadPoolExecutor(24) as ex: M = dict(zip(U, ex.map(med, U)))
for k in sorted(P): print('D', k, M[k], M[P[k]])
