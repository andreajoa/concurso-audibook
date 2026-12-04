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
RUIDO_GAB = re.compile(r'(Quest[ãa]o Anulada|TRIBUNAL|EDITAL|GABARITO|P[áa]gina\s+\d|PROVAS? APLICADA|CONCURSO|^FGV$|RETIFICA|ASSEMBLEIA|SECRETARIA|MINIST[ÉE]RIO|PREFEITURA|^\d{2}/\d{2}/\d{4})', re.I)


def ler_gabaritos(pdf, origem=''):
    """Lista de (cargo, tipo, {num: letra|None}, origem). None = anulada.
    O nome do cargo pode quebrar em mais de uma linha antes de '– TIPO n': junta as linhas pendentes."""
    doc = fitz.open(stream=pdf, filetype='pdf')
    linhas = []
    for p in doc:
        linhas += [l.strip() for l in p.get_text('text').splitlines() if l.strip()]
    blocos, atual, nums, pend = [], None, [], []
    for l in linhas:
        m = re.match(r'(.*?)\s*[–-]?\s*TIPO\s*(\d)\b', l, re.I)
        if m and re.search(r'TIPO\s*\d\s*$', l, re.I):
            nome = ' '.join(pend + [m.group(1).strip(' –-')]).strip(' –-')
            atual = [nome, int(m.group(2)), {}, origem]; blocos.append(atual); nums = []; pend = []; continue
        if re.fullmatch(r'\d{1,3}', l):
            nums.append(int(l)); pend = []; continue
        if atual is not None and re.fullmatch(r'[A-E]|X|\*|ANULADA|ANUL\.?|-', l, re.I) and nums:
            n = nums.pop(0)
            atual[2][n] = l.upper() if re.fullmatch(r'[A-E]', l, re.I) else None
            pend = []; continue
        if not RUIDO_GAB.search(l) and len(l) < 120:
            pend.append(l)
            pend = pend[-3:]
        else:
            pend = []
    return [tuple(b) for b in blocos if len(b[2]) >= 10]


# ---------------------------------------------------------------- caderno
CABECALHO = re.compile(r'(Tipo\s+\S*\s*[–-]\s*P[áa]gina\s+\d+|^FGV$|P[áa]gina\s+\d+\s*$)', re.I)
ALT = re.compile(r'^\(([A-E])\)\s*(.*)$', re.S)


def ler_caderno(pdf):
    """Lê linha a linha, por página → coluna → altura. Devolve (cargo do rodapé, questões)."""
    doc = fitz.open(stream=pdf, filetype='pdf')
    cargo_rod = ''
    linhas = []   # (pag, col, y, tipo, texto, tamanho)
    for i, p in enumerate(doc):
        if i == 0:
            continue
        W, H = p.rect.width, p.rect.height
        for b in p.get_text('dict')['blocks']:
            x0, y0, x1, y1 = b['bbox']
            col = 0 if x0 < W * 0.48 else 1
            if b['type'] == 1:
                if i == len(doc) - 1 and y0 > H * 0.6:
                    continue   # logo da contracapa
                if (x1 - x0) > 40 and (y1 - y0) > 25 and y0 > H * 0.068 and y1 < H * 0.935:
                    linhas.append((i, col, y0, 'img', '', 0))
                continue
            for ln in b['lines']:
                txt = ''.join(s['text'] for s in ln['spans']).strip()
                if not txt:
                    continue
                ly0, ly1 = ln['bbox'][1], ln['bbox'][3]
                if ly1 <= H * 0.068 or ly0 >= H * 0.935:
                    if ly0 >= H * 0.935 and not cargo_rod and not CABECALHO.search(txt) and len(txt) > 8:
                        cargo_rod = txt
                    continue
                if re.fullmatch(r'Realiza[çc][ãa]o', txt):
                    continue
                tam = max(s['size'] for s in ln['spans'])
                negrito = all((s['flags'] & 16) or 'Bold' in s['font'] for s in ln['spans'] if s['text'].strip())
                lx0, lx1 = ln['bbox'][0], ln['bbox'][2]
                lcol = -1 if (lx0 < W * 0.46 and lx1 > W * 0.54) else (0 if lx0 < W * 0.48 else 1)
                linhas.append((i, lcol, ly0, 'b' if negrito else 't', txt, tam))
    # página em 2 colunas: cada linha larga (título centralizado) abre uma faixa nova; a ordem de
    # leitura é página → faixa → coluna → altura, assim o título fica entre o que vem antes e depois dele
    largas = {}
    for r in linhas:
        if r[1] == -1:
            largas.setdefault(r[0], []).append(r[2])
    def faixa(r):
        return sum(1 for y in largas.get(r[0], []) if y < r[2] - 0.5) + (0 if r[1] == -1 else 0.5)
    linhas.sort(key=lambda r: (r[0], faixa(r), max(r[1], 0), r[2]))
    # cabeçalho corrido (mesmo texto em negrito em 3+ páginas) não é título de matéria
    from collections import defaultdict
    pags_txt = defaultdict(set)
    for r in linhas:
        if r[3] == 'b':
            pags_txt[r[4]].add(r[0])
    corrido = {k for k, v in pags_txt.items() if len(v) >= 3 and not re.fullmatch(r'\d+', k)}
    corpo = sorted(r[5] for r in linhas if r[3] == 't')
    base = corpo[len(corpo) // 2] if corpo else 10
    qs, cur, esperado, materia = [], None, 1, ''
    apoio, apoio_escopo, alt = None, None, None
    fora = []   # texto fora de questão acumulado (texto de apoio)
    titulo_aberto = False

    def fecha_fora():
        nonlocal apoio, apoio_escopo, fora
        if not fora:
            return
        so = ' '.join(' '.join(fora).split())
        rng = re.search(r'quest(?:ões|oes)\s+(\d+)\s*(?:a|e|até)\s*(\d+)', so, re.I)
        apoio = '\n'.join(fora)
        apoio_escopo = set(range(int(rng.group(1)), int(rng.group(2)) + 1)) if rng else None
        fora = []

    for pag, col, y, tipo, txt, tam in linhas:
        if tipo == 'img':
            if cur is not None and not fora:
                cur['imagem'] = True
            elif fora:
                fora.append('[figura]')
            continue
        if re.fullmatch(str(esperado), txt):
            fecha_fora()
            if cur:
                qs.append(cur)
            cur = {'num': esperado, 'materia': materia, 'enunciado': '', 'alts': {}, 'imagem': False, 'apoio': None}
            if apoio and (apoio_escopo is None or esperado in apoio_escopo):
                cur['apoio'] = apoio
            esperado += 1; alt = None; titulo_aberto = False
            continue
        if txt in corrido:
            continue
        if re.fullmatch(r'(ATEN[ÇC][ÃA]O|Aten[çc][ãa]o)[!:.]?', txt):
            continue
        if (tam >= base + 1.5 and tipo == 'b' and len(txt) <= 70 and not re.match(r'^\(?[A-E]\)', txt)
                # dentro de uma questão ainda sem as 5 alternativas é tabela/figura/destaque, não título
                and not (cur is not None and len(cur['alts']) < 5)
                and re.search(r'[A-Za-zÀ-ÿ]{3,}', txt) and not re.match(r'^[\d(=.,-]', txt)
                and not re.match(r'^(Texto|T[íi]tulo|Tabela|Figura|Gr[áa]fico|Quadro)\s*[IVX\d]', txt, re.I)
                and not re.search(r'enunciado|quest(ões|ao|ão)\s+\d', txt, re.I)):
            # título de matéria
            fecha_fora()
            if cur:
                qs.append(cur); cur = None
            # título quebrado em duas linhas ("Conhecimentos Específicos" / "Avançados") vira um só
            materia = (materia + ' ' + txt) if titulo_aberto else txt
            titulo_aberto = True; apoio = None; apoio_escopo = None
            continue
        m = re.match(r'^\(([A-E])\)\s*(.*)$', txt)
        if m and cur is not None and not fora:
            alt = m.group(1); cur['alts'][alt] = m.group(2)
            continue
        if cur is not None and not fora:
            if alt and len(cur['alts']) == 5 and alt == 'E' and re.match(r'^(Texto|Atenção|Leia|Considere o texto|O texto|Os textos)', txt):
                fora.append(txt); qs.append(cur); cur = None; alt = None; continue
            if alt:
                cur['alts'][alt] += ' ' + txt
            else:
                cur['enunciado'] += ('\n' if cur['enunciado'] else '') + txt
            continue
        fora.append(txt)
    if cur:
        qs.append(cur)
    for q in qs:
        q['alts'] = {k: ' '.join(v.split()) for k, v in q['alts'].items()}
        q['enunciado'] = re.sub(r'[ \t]+', ' ', q['enunciado']).strip()
    return cargo_rod, qs


def valida(q):
    return (len(q['alts']) == 5 and all(len(v) > 0 for v in q['alts'].values()) and len(q['enunciado']) >= 15
            and not q['imagem'] and len(q['enunciado']) < 6000)


def casa_gabarito(cargo_rod, nome_arq, gabs, nq):
    """Só aceita gabarito Tipo 1 com o MESMO número de questões e casamento sem ambiguidade.
    Se existe um cargo mais específico que o escolhido e o caderno tem palavras a mais, recusa
    (evita dar a uma prova de Medicina o gabarito da Área Administrativa geral)."""
    alvo = tokens(cargo_rod) or tokens(nome_arq)
    import math
    nomes = [tokens(c) for (c, tp, gg, o) in gabs if tp == 1]
    df = {}
    for s in nomes:
        for w in s:
            df[w] = df.get(w, 0) + 1
    N = max(1, len(nomes))
    peso = lambda w: math.log(1 + N / df.get(w, 0.5))
    soma = lambda s: sum(peso(w) for w in s)
    # palavra que só um gabarito tem (Medicina, Biblioteconomia...) decide, se o nº de questões bate
    unicas = [w for w in alvo if df.get(w) == 1]
    donos = {}
    for (cargo, tipo, g, origem) in gabs:
        if tipo == 1 and len(g) == nq and any(w in tokens(cargo) for w in unicas):
            donos[cargo] = g
    if len(donos) == 1:
        cargo, g = next(iter(donos.items()))
        return (cargo, g), 9.0
    cand = []
    for (cargo, tipo, g, origem) in gabs:
        if tipo != 1 or len(g) != nq:
            continue
        tk = tokens(cargo)
        if not tk:
            continue
        inter = tk & alvo
        nota = soma(inter) / max(1e-9, soma(tk | alvo)) + 0.5 * soma(inter) / max(1e-9, soma(tk))
        cand.append((nota, cargo, g, tk, origem))
    if not cand:
        return None, 0
    cand.sort(key=lambda c: -c[0])
    nota, cargo, g, tk, origem = cand[0]
    if nota < 0.7:
        return None, nota
    if len(cand) > 1 and abs(cand[1][0] - nota) < 1e-9 and cand[1][2] != g:
        return None, -1          # empate entre gabaritos diferentes
    sobra = alvo - tk
    if sobra:
        todos = [set(tokens(c)) for (c, tp, gg, o) in gabs if tp == 1]
        if any(tk < outro for outro in todos):
            return None, -2      # há cargo mais específico; não arriscar
    return (cargo, g), nota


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
        gabs = []
        for g in gabl:
            try:
                gabs += ler_gabaritos(get(g[0]), g[0])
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
            par, nota = casa_gabarito(cargo_capa, href.split('/')[-1], gabs, len(qs))
            if not par:
                print(f'  SEM GABARITO ({nota:.2f})', href.split('/')[-1][:70]); relatorio.append({'slug': slug, 'caderno': href, 'erro': 'gabarito'}); continue
            cargo, g = par
            ok, ruins = [], 0
            for q in qs:
                letra = g.get(q['num'], 'falta')
                if letra in (None, 'falta') or not valida(q):
                    ruins += 1; continue
                qid = hashlib.sha1(f"fgv|{href}|{q['num']}".encode()).hexdigest()[:16]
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
            chave = f"questoes/fgv/{slug}/{slugify(cargo)}-{hashlib.sha1(href.encode()).hexdigest()[:6]}.json"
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
