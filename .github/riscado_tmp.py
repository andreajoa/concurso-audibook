"""Sinais de texto riscado (revogado) do Planalto misturado à lei seca: o mesmo dispositivo duas vezes seguidas
(sem outro rótulo no meio) com anotação legislativa entre os dois — ex.: 'IV – (texto antigo) (Incluído pela Lei X) IV – (texto novo)'."""
import re,sys,json,os
ROT=re.compile(r'(?m)(?:^(?:\*\*|> )?|(?<=\d{4}\) ))(Artigo\s+\d+(?:\.\d{3})*(?:-[A-Z])?|Art\.\s*\d+(?:\.\d{3})*(?:º|°|o)?(?:-[A-Z])?|§\s*\d+(?:º|°|o)?(?:-[A-Z])?|Parágrafo único|[IVXL]{1,6}(?:-[A-Z])?\s*[-–])')
ANOT=re.compile(r'\((?:Redação dada|Incluíd|Revogad|Acrescid|Vide|Renumerad|NR\))|\(NR\)|redação dada pela', re.I)
ALT=re.compile(r'(?m)^\s*(?:[A-E]\)|\([A-E]\)|[A-E] )')
def norm(s): return re.sub(r'\s+','',s).replace('–','-').replace('°','º').replace('o','º').rstrip('.')
def scan(t):
    out=[]; prev=None; prevpos=0; prevend=0
    for m in ROT.finditer(t):
        ls=t.rfind('\n',0,m.start())+1
        if ALT.match(t,ls): prev=None; continue
        le=t.find('\n',m.end()); le=len(t) if le<0 else le
        if m.group(1).startswith('Artigo') and not t[m.end():le].strip(): continue  # cabeçalho 'Artigo N' sozinho na linha (ALESP)
        k=norm(m.group(1))
        if k==prev and m.start()-prevpos<2500 and ANOT.search(t,prevend,m.start()+400):
            out.append(t[max(0,prevpos-10):m.start()+170].replace('\n',' ⏎ '))
        prev=k; prevpos=m.start(); prevend=m.end()
    return out
for f in sys.argv[1:]:
    t=open(f,encoding='utf-8',errors='replace').read()
    if f.endswith('.json'):
        try: t=json.dumps(json.loads(t),ensure_ascii=False).replace('\\n','\n')
        except Exception: pass
    r=scan(t)
    print(f'{len(r):4d}  {f}')
    for x in r[:int(os.environ.get("N","0"))]: print('      ',x[:420])
