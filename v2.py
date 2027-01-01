import boto3,os,json,re,sys,fitz
s3=boto3.client('s3',endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com',aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'],region_name='auto')
i,n=int(sys.argv[1]),int(sys.argv[2])
R={'tortura3':r'submeter mulher,? reiteradamente','tortura_base':r'Constitui crime de tortura','tortura_formas':r'(?:modalidades|formas|espécies) (?:de|da) tortura',
'fauna32':r'Praticar ato de abuso, maus-tratos.{0,120}','fauna_nova':r'15\.587|art\. 29-A','a183':r'183-A','agencia':r'Autoridade Nacional de Proteção de Dados',
'me80':r'até R\$ 80\.000,00|oitenta mil reais','me_nova':r'definido no (?:inciso I do )?(?:caput do )?art\. 75','ctn':r'113-A','rosa':r'sertão é o mundo','nda':r'nenhuma das anteriores',
'cinco':r'cinco formas de viol|PA-MO\b','video':r'audiência de custódia.{0,80}videoconferência','dec7611':r'7\.611','jorn40':r'quarenta horas semanais'}
o=[]
for s,k in sorted(json.load(open('keys.json')).items())[i::n]:
    try:
        d=fitz.open(stream=s3.get_object(Bucket='apostila',Key=k)['Body'].read(),filetype='pdf')
        t=re.sub(r'\s+',' ',re.sub(r'-\n(?=[a-zà-ú])','',' '.join(p.get_text() for p in d)))
        x={'s':s,'pg':len(d)}
        for a,r in R.items():
            m=list(re.finditer(r,t,re.I)); x[a]=[len(m)]+[t[max(0,q.start()-170):q.end()+170] for q in m[:5]]
        o.append(x)
    except Exception as e: print('ERRO',s,str(e)[:90],flush=True)
json.dump(o,open(f'r{i}.json','w'),ensure_ascii=False); print('OK',len(o))
