"""Confere TODOS pelo sha256 antes de trocar; guarda a cópia do PDF atual; pode rodar de novo."""
import os,json,hashlib,tempfile,boto3
B='apostila';M=json.load(open('troca.json'))
s3=boto3.client('s3',endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com',aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'],region_name='auto')
def sha(k):
    with tempfile.NamedTemporaryFile() as f:
        s3.download_fileobj(B,k,f);f.flush();f.seek(0);return hashlib.file_digest(f,'sha256').hexdigest()
E=lambda s:f'_lotes/lote-2/apostila-{s}.pdf'
er=[];faz=[]
for s,m in M.items():
    v=sha(m['key'])
    if v==m['novo']: print('JA_TROCADO',s);continue
    if v!=m['vivo']: er.append(s+': o PDF no ar mudou')
    if sha(E(s))!=m['novo']: er.append(s+': espera não confere')
    faz.append(s)
assert not er,'NADA FOI TROCADO: '+'; '.join(er)
for s in faz:
    k=M[s]['key'];c=k.rsplit('/',1)[0]+'/_antes_lote2/'+k.rsplit('/',1)[1]
    s3.copy_object(Bucket=B,Key=c,CopySource={'Bucket':B,'Key':k});assert sha(c)==M[s]['vivo'],'cópia de segurança '+s
    s3.copy_object(Bucket=B,Key=k,CopySource={'Bucket':B,'Key':E(s)},MetadataDirective='REPLACE',ContentType='application/pdf',CacheControl='private, no-store')
    assert sha(k)==M[s]['novo'],s;print('TROCADO',s,flush=True)
print('PRONTO',len(faz),'de',len(M))
