"""Apaga só as cópias antigas da lista conferida: cópia igual à conferida e versão nova presente, diferente e mais recente."""
import os, re, boto3
s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
def lista(): return {o['Key']: o for p in s3.get_paginator('list_objects_v2').paginate(Bucket='apostila') for o in p.get('Contents', [])}
T = lista(); D = []; G = 0; novos = set()
for l in open('lista.txt'):
    k, e, a = l.split()
    if k not in T: continue
    o, n = T[k], T.get(a)
    if re.search(r'/(_antes_|backup-)', k) and not re.search(r'_antes|backup', a) and o['ETag'].strip('"') == e and n and n['ETag'] != o['ETag'] and n['LastModified'] >= o['LastModified'] and n["Size"] > 100: D.append(k); G += o['Size']; novos.add(a)
    else: print('PULADO', k)
for i in range(0, len(D), 500):
    r = s3.delete_objects(Bucket='apostila', Delete={'Objects': [{'Key': k} for k in D[i:i + 500]], 'Quiet': True}); print('ERROS', r.get('Errors', []))
F = lista()
print('APAGADOS', sum(k not in F for k in D), 'de', len(D), round(G / 1e9, 1), 'GB; atuais intactos', sum(a in F and F[a]['ETag'] == T[a]['ETag'] for a in novos), 'de', len(novos))
print('SUMIU FORA DA LISTA', [k for k in T if k not in F and k not in D]); [print('RESTA', k) for k in F if re.search(r'_antes|backup|_old|anterior', k)]
