"""
Banco de questões reais — provas oficiais publicadas pela própria banca (04/12/2026).

Fonte desta versão: FGV Conhecimento (conhecimento.fgv.br/concursos/<slug>), que publica, na página
pública de cada concurso, o caderno de prova de cada cargo (Tipo 1, 2, 3...) e o gabarito definitivo.
Questão de prova não tem proteção de direito autoral (Lei 9.610/98, art. 8º, I; TJ-SP, Ap. 1112376-
68.2021.8.26.0100). Não copiamos banco de outra plataforma: tudo sai do PDF oficial, com a fonte
gravada em cada questão. Textos de apoio vão com a referência que a própria prova traz.

Uso (no GitHub Actions):  python ops/banco-questoes/processar.py [slug ...]   (sem slug = todos)
Saída: R2 bucket 'apostila', prefixo banco/v1/  (nada de prova ou questão no repositório público).
"""
import io, json, os, re, sys, unicodedata, urllib.request, hashlib, datetime
import fitz

UA = {'User-Agent': 'Mozilla/5.0 (TrilhaAprova; banco de questoes de provas oficiais)'}
BASE = 'https://conhecimento.fgv.br'
PREFIXO = 'banco/v1/'
HOJE = datetime.date.today().isoformat()


def get(u, tries=3):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90).read()
        except Exception as e:
            if i == tries - 1:
                raise
    return b''


def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def slugify(s):
    return norm(s).replace(' ', '-')[:90]


STOP = set('de da do das dos e em a o area nivel qualquer graduacao tipo cargo especialidade para com'.split())


def tokens(s):
    return {t for t in norm(s).split() if t not in STOP and len(t) > 1}


# ---------------------------------------------------------------- descoberta
def concursos():
    vistos, slugs = set(), []
    for pagina in range(0, 40):
        try:
            t = get(f'{BASE}/concursos?page={pagina}').decode('utf-8', 'ignore')
        except Exception:
            break
        novos = [s for s in re.findall(r'href="/concursos/([a-z0-9-]+)"', t) if s not in vistos]
        if not novos:
            break
        for s in novos:
            vistos.add(s); slugs.append(s)
    return slugs


def pagina_concurso(slug):
    t = get(f'{BASE}/concursos/{slug}').decode('utf-8', 'ignore')
    titulo = re.search(r'<title>(.*?)</title>', t, re.S)
    titulo = ' '.join(re.sub('<[^>]+>', ' ', titulo.group(1)).split()).split('|')[0].strip() if titulo else slug
    links = []
    for m in re.finditer(r'<a[^>]+href="([^"]+\.pdf)"[^>]*>(.*?)</a>', t, re.S):
        href = m.group(1) if m.group(1).startswith('http') else BASE + m.group(1)
        rot = ' '.join(re.sub('<[^>]+>', ' ', m.group(2)).split())
        ctx = ' '.join(re.sub('<[^>]+>', ' ', t[max(0, m.start() - 600):m.start()]).split())
        links.append((href, rot, ctx))
    cad = [l for l in links if re.search(r'tipo[-_ ]?0?1(?:[_-]\d)?\.pdf$', l[0], re.I) or re.fullmatch(r'Tipo\s*1', l[1])]
    gab = [l for l in links if re.search(r'gabarito', l[1], re.I) and re.search(r'definitiv|final', l[1], re.I)]
    return titulo, cad, gab


# ---------------------------------------------------------------- gabarito
def ler_gabaritos(pdf):
    """{(cargo, tipo): {num: letra|None}}  None = anulada."""
    doc = fitz.open(stream=pdf, filetype='pdf')
    linhas = []
    for p in doc:
        linhas += [l.strip() for l in p.get_text('text').splitlines() if l.strip()]
    blocos, atual, nums = {}, None, []
    for l in linhas:
        m = re.match(r'(.+?)\s*[–-]\s*TIPO\s*(\d)\b', l, re.I)
        if m:
            atual = (m.group(1).strip(), int(m.group(2))); blocos[atual] = {}; nums = []; continue
        if atual is None:
            continue
        if re.fullmatch(r'\d{1,3}', l):
            nums.append(int(l)); continue
        if re.fullmatch(r'[A-E]|X|\*|ANULADA|ANUL\.?|-', l, re.I) and nums:
            n = nums.pop(0)
            blocos[atual][n] = l.upper() if re.fullmatch(r'[A-E]', l, re.I) else None
    return {k: v for k, v in blocos.items() if len(v) >= 10}


# ---------------------------------------------------------------- caderno
CABECALHO = re.compile(r'(Tipo\s+\S*\s*[–-]\s*P[áa]gina\s+\d+|^FGV$|P[áa]gina\s+\d+\s*$)', re.I)
ALT = re.compile(r'^\(([A-E])\)\s*(.*)$', re.S)


def ler_caderno(pdf):
    doc = fitz.open(stream=pdf, filetype='pdf')
    capa = doc[0].get_text('text')
    cargo_capa = ' '.join(l.strip() for l in capa.splitlines()[:8] if l.strip())
    itens = []           # sequência de ('h', texto) | ('b', texto) | ('img', None)
    cab_linhas = set()
    for i, p in enumerate(doc):
        if i == 0:
            continue
        d = p.get_text('dict')
        h = p.rect.height
        for b in d['blocks']:
            y0, y1 = b['bbox'][1], b['bbox'][3]
            if b['type'] == 1:
                if (b['bbox'][2] - b['bbox'][0]) > 40 and (y1 - y0) > 25 and y0 > h * 0.08 and y1 < h * 0.95:
                    itens.append(('img', None))
                continue
            linhas = []
            for ln in b['lines']:
                txt = ''.join(s['text'] for s in ln['spans']).rstrip()
                if txt.strip():
                    linhas.append(txt.strip())
            if not linhas:
                continue
            texto = '\n'.join(linhas)
            if y0 < h * 0.085 or y1 > h * 0.95 or CABECALHO.search(texto) and len(texto) < 140:
                cab_linhas.add(linhas[0]); continue
            itens.append(('b', texto))
    # ---- monta questões
    qs, cur, esperado, materia, apoio, apoio_escopo = [], None, 1, '', None, None
    def fecha():
        if cur:
            qs.append(cur)
    for tipo, texto in itens:
        if tipo == 'img':
            if cur: cur['imagem'] = True
            continue
        primeira, _, resto = texto.partition('\n')
        if re.fullmatch(r'%d' % esperado, primeira.strip()):
            fecha()
            cur = {'num': esperado, 'materia': materia, 'enunciado': resto.strip(), 'alts': {}, 'imagem': False, 'apoio': None}
            if apoio and (apoio_escopo is None or esperado in apoio_escopo):
                cur['apoio'] = apoio
            esperado += 1
            continue
        m = ALT.match(texto)
        if m and cur is not None:
            # um bloco pode trazer várias alternativas
            partes = re.split(r'\n(?=\([A-E]\)\s)', texto)
            for parte in partes:
                mm = ALT.match(parte)
                if mm:
                    cur['alts'][mm.group(1)] = ' '.join(mm.group(2).split())
                elif cur['alts']:
                    last = sorted(cur['alts'])[-1]; cur['alts'][last] += ' ' + ' '.join(parte.split())
            continue
        if cur is not None and not cur['alts']:
            cur['enunciado'] += '\n' + texto
            continue
        if cur is not None and cur['alts'] and len(cur['alts']) < 5 and not re.match(r'^(Texto|Atenção|Considere|Leia)', texto):
            last = sorted(cur['alts'])[-1]; cur['alts'][last] += ' ' + ' '.join(texto.split())
            continue
        # fora de questão: título de matéria ou texto de apoio
        so = ' '.join(texto.split())
        if len(so) <= 70 and '\n' not in texto and not re.search(r'[.:;?]$', so) and not re.match(r'^(Texto|Atenção)', so):
            materia = so; apoio = None; apoio_escopo = None
            continue
        rng = re.search(r'quest(?:ões|oes)\s+(\d+)\s*(?:a|e|até)\s*(\d+)', so, re.I)
        if apoio and not rng and re.match(r'^(Texto|Atenção|Considere|Leia)', so) is None:
            apoio += '\n' + texto
        else:
            apoio = texto
        apoio_escopo = set(range(int(rng.group(1)), int(rng.group(2)) + 1)) if rng else None
    fecha()
    # fonte do texto de apoio, quando a prova a traz no fim ("Adaptado de ...", "Fonte: ...")
    return cargo_capa, qs


def valida(q):
    return (len(q['alts']) == 5 and all(len(v) > 0 for v in q['alts'].values()) and len(q['enunciado']) >= 15
            and not q['imagem'] and len(q['enunciado']) < 6000)


def casa_gabarito(cargo_capa, nome_link, gabs, nq):
    alvo = tokens(cargo_capa) | tokens(nome_link)
    melhor, nota = None, 0
    for (cargo, tipo), g in gabs.items():
        if tipo != 1:
            continue
        tk = tokens(cargo)
        if not tk:
            continue
        j = len(tk & alvo) / len(tk)
        if abs(len(g) - nq) > max(3, nq * 0.1):
            j *= 0.5
        if j > nota:
            melhor, nota = (cargo, g), j
    return (melhor, nota) if nota >= 0.6 else (None, nota)


# ---------------------------------------------------------------- R2
def r2():
    import boto3
    return boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com',
                        aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'],
                        region_name='auto')


def grava(cli, chave, obj):
    cli.put_object(Bucket='apostila', Key=PREFIXO + chave, Body=json.dumps(obj, ensure_ascii=False).encode(), ContentType='application/json')


def ano_de(titulo, slug):
    m = re.search(r'20\d\d', titulo) or re.search(r'(\d\d)$', slug)
    if not m:
        return None
    a = m.group(0)
    return int(a) if len(a) == 4 else 2000 + int(a)


def main():
    slugs = sys.argv[1:] or concursos()
    print('concursos:', len(slugs))
    cli = r2() if os.environ.get('R2_ACCESS_KEY_ID') and not os.environ.get('DRY') else None
    amostras = 0
    relatorio, indice = [], []
    for slug in slugs:
        try:
            titulo, cad, gabl = pagina_concurso(slug)
        except Exception as e:
            print('ERRO pagina', slug, e); continue
        if not cad or not gabl:
            continue
        gabs = {}
        for g in gabl:
            try:
                gabs.update(ler_gabaritos(get(g[0])))
            except Exception as e:
                print('  gabarito ilegível', g[0][-60:], e)
        if not gabs:
            print(slug, 'sem gabarito legível'); continue
        gab_url = gabl[-1][0]
        for href, rot, ctx in cad:
            try:
                cargo_capa, qs = ler_caderno(get(href))
            except Exception as e:
                print('  caderno ilegível', href[-60:], e); continue
            nome = ctx[-120:]
            par, nota = casa_gabarito(cargo_capa, href.split('/')[-1] + ' ' + nome, gabs, len(qs))
            if not par:
                print(f'  SEM GABARITO ({nota:.2f})', href.split('/')[-1][:70]); relatorio.append({'slug': slug, 'caderno': href, 'erro': 'gabarito'}); continue
            cargo, g = par
            ok, ruins = [], 0
            for q in qs:
                letra = g.get(q['num'], 'falta')
                if letra in (None, 'falta') or not valida(q):
                    ruins += 1; continue
                qid = hashlib.sha1(f"fgv|{slug}|{cargo}|{q['num']}".encode()).hexdigest()[:16]
                ok.append({
                    'id': qid, 'banca': 'FGV', 'concurso': titulo, 'concurso_slug': slug, 'ano': ano_de(titulo, slug),
                    'cargo': cargo, 'num': q['num'], 'materia': q['materia'] or 'Geral',
                    'enunciado': q['enunciado'].strip(), 'apoio': q['apoio'], 'alternativas': q['alts'], 'gabarito': letra,
                    'fonte': {'prova': href, 'gabarito': gab_url, 'pagina': f'{BASE}/concursos/{slug}',
                              'descricao': f'Prova oficial FGV — {titulo} — {cargo} (caderno Tipo 1) — gabarito definitivo'},
                    'coletado_em': HOJE
                })
            taxa = len(ok) / max(1, len(g))
            linha = {'slug': slug, 'cargo': cargo, 'caderno': href, 'gabarito_n': len(g), 'lidas': len(qs), 'ok': len(ok), 'taxa': round(taxa, 3)}
            relatorio.append(linha)
            print(f"  {slug} | {cargo[:55]:55} | gab {len(g):3} lidas {len(qs):3} ok {len(ok):3} ({taxa:.0%})")
            if amostras < 3 and ok:
                amostras += 1
                for q in ok[:2] + ok[-1:]:
                    print(json.dumps(q, ensure_ascii=False, indent=1)[:2500])
            if taxa < 0.6 or len(ok) < 10:
                continue   # leitura duvidosa: fica de fora até revisão
            chave = f"questoes/fgv/{slug}/{slugify(cargo)}.json"
            if cli:
                grava(cli, chave, ok)
            mats = {}
            for q in ok:
                mats[q['materia']] = mats.get(q['materia'], 0) + 1
            indice.append({'arquivo': chave, 'banca': 'FGV', 'concurso': titulo, 'concurso_slug': slug, 'ano': ano_de(titulo, slug),
                           'cargo': cargo, 'total': len(ok), 'materias': mats})
    total = sum(i['total'] for i in indice)
    print(f'\nTOTAL: {total} questões válidas em {len(indice)} cadernos de {len({i["concurso_slug"] for i in indice})} concursos')
    if cli and indice:
        # junta com o índice existente (rodadas por concurso não apagam as anteriores)
        try:
            velho = json.loads(cli.get_object(Bucket='apostila', Key=PREFIXO + 'indice.json')['Body'].read())
        except Exception:
            velho = {'cadernos': []}
        novos = {i['arquivo'] for i in indice}
        cadernos = [c for c in velho.get('cadernos', []) if c['arquivo'] not in novos] + indice
        grava(cli, 'indice.json', {'atualizado_em': HOJE, 'total': sum(c['total'] for c in cadernos), 'cadernos': cadernos})
        grava(cli, f'relatorios/{HOJE}.json', relatorio)
    os.makedirs('saida', exist_ok=True)
    json.dump({'indice': indice, 'relatorio': relatorio}, open('saida/relatorio.json', 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
