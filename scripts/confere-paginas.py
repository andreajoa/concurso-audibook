"""Confere as páginas de TODOS os PDFs à venda contra o catálogo e a régua da auditoria (não para no primeiro erro)."""
import importlib.util, json, os, re, tempfile, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import boto3, pymupdf
from botocore.config import Config
sp = importlib.util.spec_from_file_location("a", "scripts/audit-study-media.py"); a = importlib.util.module_from_spec(sp); sp.loader.exec_module(a)
s3 = boto3.client("s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com", aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"], aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"], region_name="auto", config=Config(max_pool_connections=8))
bucket = os.environ.get("R2_BUCKET_NAME") or "apostila"
cat = json.load(open("products/catalog.json", encoding="utf-8"))
tmp = Path(tempfile.mkdtemp())
def um(it):
    slug, p = it
    key = (p.get("assets") or {}).get("pdfKey")
    if not key: return
    try:
        f = tmp / f"{slug}.pdf"; s3.download_file(bucket, key, str(f)); d = pymupdf.open(f); n = d.page_count
        body = "\n".join(x.get_text() for x in d).lower(); d.close(); f.unlink()
    except Exception as e: return f"FALHA {slug} {type(e).__name__} {str(e)[:80]}"
    exp = a.PRODUCT_EXPECTATIONS.get(slug) or {}
    fala = " ".join(json.dumps(p.get(k), ensure_ascii=False) for k in ("description", "proofPoints", "storefront", "seoDescription"))
    ditos = {int(x.replace(".", "")) for x in re.findall(r"(\d{1,2}\.\d{3}|\d{3})\s+(?:páginas|págs)", fala)}
    anunc = ((p.get("storefront") or {}).get("concurso") or {}).get("paginas")
    err = []
    if exp and exp.get("pages") != n: err.append(f"régua {exp.get('pages')}")
    if anunc and int(re.sub(r"\D", "", str(anunc)) or 0) != n: err.append(f"ficha {anunc}")
    if ditos and n not in ditos: err.append(f"texto {sorted(ditos)}")
    falta = [t for t in exp.get("topics", []) if t.lower() not in body]
    if falta: err.append(f"tópicos ausentes {falta}")
    return f"DIFERE {slug} pdf={n} " + "; ".join(err) if err else f"OK {slug} {n}"
itens = sorted((s, p) for s, p in cat.items() if isinstance(p, dict))
parte, total = int(sys.argv[1]), int(sys.argv[2])
with ThreadPoolExecutor(4) as ex:
    for r in ex.map(um, itens[parte::total]):
        if r: print("RES", r, flush=True)
