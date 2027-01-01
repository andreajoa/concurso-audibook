import boto3,os,json,re,sys,fitz
s3=boto3.client('s3',endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com',aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'],region_name='auto')
i,n=int(sys.argv[1]),int(sys.argv[2])
R={'mp':r'Maria da Penha','a1':r'cinco formas','a2':r'vicári','a3':r'seis formas',
'a4':r'(?:física, psicológica, sexual, patrimonial e moral)','t0':r'9\.455','t1':r'15\.410','f0':r'9\.605','f1':r'15\.587',
'g0':r'183-A','g1':r'14\.967','l0':r'Autoridade Nacional de Proteção','l1':r'Agência Nacional de Proteção',
'c0':r'Código Tributário','c1':r'113-A','m0':r'80\.000,00|oitenta mil reais','m1':r'LC (?:nº )?238|Complementar (?:nº )?238',
'p0':r'recurso especial','p1':r'1\.035-A','x1':r'sertão é o mundo','x2':r'nenhuma das anteriores','x3':r'15\.358|Antifac'}
for s,k in sorted(json.load(open('keys.json')).items())[i::n]:
    try:
        h=s3.get_object(Bucket='apostila',Key=k); d=fitz.open(stream=h['Body'].read(),filetype='pdf')
        t=re.sub(r'\s+',' ',re.sub(r'-\n(?=[a-zà-ú])','',' '.join(p.get_text() for p in d)))
        print('V',json.dumps({'s':s,'pg':len(d),'mod':h['LastModified'].strftime('%m-%d %H:%M'),'w':round(d[0].rect.width),**{a:len(re.findall(r,t,re.I)) for a,r in R.items()}}),flush=True)
    except Exception as e: print('ERRO',s,str(e)[:90],flush=True)
