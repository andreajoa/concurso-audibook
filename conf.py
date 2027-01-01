import os,re,json,collections,hashlib,boto3,pymupdf
s=os.environ['SLUG'];J=json.load(open('p/lote.json'))[s];B='apostila'
s3=boto3.client('s3',endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com',aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'],region_name='auto')
s3.download_file(B,J['key'],'vivo.pdf');novo=f'p/f/{s}/v1/apostila.pdf'
T=lambda f:[p.get_text() for p in pymupdf.open(f)]
a,b=T('vivo.pdf'),T(novo)
def W(x):
    c=collections.Counter()
    for p in x:
        for l in p.splitlines():
            if l.startswith('T R I L H A') or re.fullmatch(r'[\s\d]+',l): continue
            c.update(re.findall(r'\S+',l))
    return c
A,N=W(a),W(b);sai,ent=A-N,N-A
json.dump({'s':s,'sai':sai.most_common(400),'entra':ent.most_common(400)},open('dif.json','w'),ensure_ascii=False)
sha=lambda f:hashlib.sha256(open(f,'rb').read()).hexdigest()
print('RESULTADO',json.dumps({'s':s,'vivo':len(a),'novo':len(b),'sai':sum(sai.values()),'entra':sum(ent.values()),'total':sum(A.values()),'sha_vivo':sha('vivo.pdf'),'sha_novo':sha(novo),'curtas':[i+1 for i,p in enumerate(b) if len(p.split())<40]}),flush=True)
t=re.sub(r'\s+',' ',' '.join(b))
for x in J['fora']: assert x not in t,'sobrou texto antigo'
assert J['dentro'] in t,'faltou texto novo'
assert len(a)==len(b),'páginas mudaram'
assert sum(sai.values())<=J['max'] and sum(ent.values())<=J['max'],'o PDF no ar tem outras diferenças'
k=f'_lotes/lote-2/apostila-{s}.pdf';s3.upload_file(novo,B,k,ExtraArgs={'ContentType':'application/pdf','CacheControl':'private, no-store'})
assert s3.head_object(Bucket=B,Key=k)['ContentLength']==os.path.getsize(novo);print('ESPERA_OK',s)
