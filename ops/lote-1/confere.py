"""Só leitura: compara os PDFs da área de espera com os que estão no ar. Não grava nada no R2 e não imprime conteúdo."""
import os, re, json, hashlib, boto3, pymupdf, sys
from concurrent.futures import ProcessPoolExecutor
D = json.load(open('ops/lote-1/sondas.json')); C = json.load(open('products/catalog.json')); L = 28
H = lambda x: hashlib.sha256(x.encode()).hexdigest()[:16]
al = lambda t: ''.join(c for c in t.lower() if c.isalnum())
def r2():
    return boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto',
        aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
def le(f):
    d = pymupdf.open(f); corpo = ''; pags = []; fora = set()
    for i, p in enumerate(d):
        r = p.rect; t = p.get_text(clip=pymupdf.Rect(0, r.height * .062, r.width, r.height * .938)); pags.append(p.get_text()); corpo += al(t)
        for x in p.get_fonts():
            if x[1] in ('n/a', '') and x[2] != 'Type3': fora.add(x[3])
    return d, corpo, pags, fora
def uma(s):
    s3 = r2(); k = C[s]['assets']['pdfKey']; a, b = f'/tmp/{s}.vivo.pdf', f'/tmp/{s}.novo.pdf'
    s3.download_file('apostila', k, a); s3.download_file('apostila', f'_lotes/lote-1/apostila-{s}.pdf', b)
    da, ta, pa, _ = le(a); db, tb, pb, fora = le(b)
    jan = lambda t: {t[i:i+L] for i in range(len(t) - L + 1)}
    Ja, Jb = jan(ta), jan(tb); ha, hb = {H(x) for x in Ja}, {H(x) for x in Jb}
    q = D[s]; n = q['novas']; v = q['velhas']; mud = {q['mud'][i:i+8] for i in range(0, len(q['mud']), 8)}
    achou = lambda G, h: [i for i, g in enumerate(G) if any(x in h for x in g)]
    soltas = [i for i in range(len(tb) - L + 1) if tb[i:i+L] not in Ja and H(tb[i:i+L])[:8] not in mud]
    grupos = sum(1 for j, i in enumerate(soltas) if j == 0 or i > soltas[j-1] + L)
    am = f'public/amostras/{s}.pdf'; amo = '-'
    if os.path.exists(am):
        x = [al(p.get_text()) for p in pymupdf.open(am)]; y = {al(t) for t in pb[:40]}; amo = f'{sum(t not in y for t in x)}/{len(x)}'
    nums = sorted(set(re.findall(r'(\d[\d.]*) páginas', ' '.join(pb[:14]))))
    return dict(slug=s, pags=(len(da), len(db)), cat=C[s]['storefront']['concurso'].get('paginas'), novas=f'{len(achou(n, hb))}/{len(n)}', novas_faltam=[i for i in range(len(n)) if i not in achou(n, hb)], novas_no_vivo=len(achou(n, ha)),
        velhas=f'{len(achou(v, hb))}/{len(v)}', velhas_ficam=achou(v, hb), velhas_no_vivo=len(achou(v, ha)), sem_explicacao=grupos,
        vazias=[i + 1 for i, t in enumerate(pb) if len(t.split()) < 40], fontes_fora=sorted(fora), indice=(len(da.get_toc()), len(db.get_toc())), mb=(round(os.path.getsize(a)/1e6, 1), round(os.path.getsize(b)/1e6, 1)),
        amostra_dif=amo, diz_paginas=nums, sha=hashlib.sha256(open(b, 'rb').read()).hexdigest(), sha_vivo=hashlib.sha256(open(a, 'rb').read()).hexdigest())
if __name__ == '__main__':
    with ProcessPoolExecutor(3) as ex:
        for r in ex.map(uma, D): print('CONFERE', json.dumps(r, ensure_ascii=False), flush=True)
