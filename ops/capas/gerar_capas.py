"""Capas 3D padrão Trilha Aprova: 3 capas por apostila (Simulados · Apostila Completa · 3º caderno),
todas a partir do MESMO molde (capa 3D do Professor Adjunto I), trocando só os textos.

Uso:  PYTHONPATH=<deps com PIL e numpy> python3.12 ops/capas/gerar_capas.py [slug ...]
Saída: public/assets/capa-<slug>-<parte>-3d.png  (parte = completa | simulados | terceiro)
Baseado em capa3d.py da produção de Aparecida (12/11/2026), aprovado pelo André.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
MOLDE = ROOT / 'public/assets/apostila-professor-adjunto-i-3d.png'
SUP = '/System/Library/Fonts/Supplemental/'; SYS = '/System/Library/Fonts/'
TF = SUP + 'Georgia Bold.ttf'; AV = SYS + 'Avenir Next.ttc'
NAVY = (14, 33, 58); COPPER = (176, 92, 42); INK = (30, 40, 55)

def font(path, size, index=0): return ImageFont.truetype(path, size, index=index)
def coeffs(src, dst):
    m = []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); m.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    return np.linalg.solve(np.array(m, float), np.array(src, float).reshape(8)).tolist()
def paint_rows(img, x0, x1, y0, y1, xl, xr, fx=45, fy=5):
    a = np.array(img).astype(float); b = a.copy()
    for y in range(y0, y1):
        cl = a[y, xl, :3]; cr = a[y, xr, :3]; t = np.linspace(0, 1, x1 - x0)[:, None]
        b[y, x0:x1, :3] = cl * (1 - t) + cr * t
    m = np.zeros(a.shape[:2]); m[y0:y1, x0:x1] = 1
    for i in range(fx):
        w = (i + 1) / (fx + 1); m[y0:y1, x0 + i] = np.minimum(m[y0:y1, x0 + i], w); m[y0:y1, x1 - 1 - i] = np.minimum(m[y0:y1, x1 - 1 - i], w)
    for i in range(fy):
        w = (i + 1) / (fy + 1); m[y0 + i, x0:x1] *= w; m[y1 - 1 - i, x0:x1] *= w
    a[:, :, :3] = a[:, :, :3] * (1 - m[:, :, None]) + b[:, :, :3] * m[:, :, None]
    return Image.fromarray(a.astype('uint8'), img.mode)
def paint_cols(img, x0, x1, y0, y1, ysample):
    a = np.array(img).astype(float); a[y0:y1, x0:x1, :3] = a[ysample, x0:x1, :3][None, :, :]
    return Image.fromarray(a.astype('uint8'), img.mode)
def fit(draw, text, path, maxw, start, index=0):
    s = start
    while s > 8:
        f = font(path, s, index)
        if draw.textlength(text, font=f) <= maxw: return f
        s -= 1
    return font(path, s, index)
def center(draw, cx, y, text, f, fill):
    w = draw.textlength(text, font=f); draw.text((cx - w / 2, y), text, font=f, fill=fill)

FQ = [(248, 7), (1062, 104), (1062, 1326), (248, 1390)]; FW, FH = 900, 1380
SQ = [(106, 48), (246, 4), (246, 1391), (106, 1368)]; SW, SH = 150, 1380

def gerar(t1, t2, cobre, caixa, linhas, lombada, lombada3, destino):
    src = Image.open(MOLDE).convert('RGBA')
    front = src.transform((FW, FH), Image.PERSPECTIVE, coeffs(FQ, [(0, 0), (FW, 0), (FW, FH), (0, FH)]), Image.BICUBIC)
    spine = src.transform((SW, SH), Image.PERSPECTIVE, coeffs(SQ, [(0, 0), (SW, 0), (SW, SH), (0, SH)]), Image.BICUBIC)
    # o molde traz "CURSO PREPARATÓRIO NO PAPEL"; o produto é digital, então a faixa vira um selo verdadeiro (revisão de deturpação do Merchant, 28/11/2026)
    front = paint_rows(front, 120, 720, 400, 440, 110, 730, fx=12, fy=3)
    front = paint_rows(front, 30, 875, 446, 668, 22, 882)
    front = paint_rows(front, 30, 848, 664, 718, 22, 850, fx=14, fy=3)
    front = paint_rows(front, 60, 788, 738, 864, 57, 791, fx=6, fy=3)
    # apaga "PREFEITURA MUNICIPAL DE SANTOS" do frontão do prédio
    reg = (640, 870, 900, 1010); patch = front.crop(reg).convert('RGBA')
    poly = [(18, 92), (240, 14), (246, 52), (24, 132)]
    m = Image.new('L', patch.size, 0); ImageDraw.Draw(m).polygon(poly, fill=255)
    arr = np.array(patch).astype(float); mm = np.array(m) > 0
    for x in range(patch.width):
        ys = np.where(mm[:, x])[0]
        if len(ys) == 0: continue
        y0, y1 = max(ys.min() - 3, 0), min(ys.max() + 3, patch.height - 1)
        top = arr[y0, x, :3]; bot = arr[y1, x, :3]
        for y in range(y0, y1 + 1):
            t = (y - y0) / max(1, (y1 - y0)); arr[y, x, :3] = top * (1 - t) + bot * t
    fill = Image.fromarray(arr.astype('uint8'), 'RGBA').filter(ImageFilter.GaussianBlur(1.5))
    patch.paste(fill, (0, 0), m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(3))); front.paste(patch, reg[:2])
    d = ImageDraw.Draw(front)
    selo = 'APOSTILA DIGITAL EM PDF + AUDIOBOOK'; center(d, 418, 405, selo, fit(d, selo, AV, 560, 30, index=2), COPPER)
    f1 = fit(d, t1, TF, 720, 130); center(d, 450, 438, t1, f1, NAVY)
    if t2:
        f2 = fit(d, t2, TF, 720, f1.size + 6); center(d, 450, 548 + max(0, (f1.size - f2.size) // 2), t2, f2, NAVY)
    center(d, 405, 674, cobre, fit(d, cobre, AV, 700, 34, index=2), COPPER)
    center(d, 425, 750, caixa, fit(d, caixa, AV, 700, 25, index=2), NAVY)
    for i, t in enumerate(linhas[:3]): center(d, 425, 786 + i * 25, t, fit(d, t, AV, 712, 19, index=0), INK)
    spine = paint_cols(spine, 6, 148, 352, 938, 350); spine = paint_cols(spine, 8, 145, 985, 1128, 975)
    sd = ImageDraw.Draw(spine); ft = font(TF, 58)
    while ft.size > 20 and sd.textlength(lombada, font=ft) > 640: ft = font(TF, ft.size - 1)
    w = int(sd.textlength(lombada, font=ft)); bb = ft.getbbox(lombada); h = bb[3] - bb[1]
    lay = Image.new('RGBA', (w + 10, h + 20), (0, 0, 0, 0)); ImageDraw.Draw(lay).text((5, 10 - bb[1]), lombada, font=ft, fill=NAVY + (255,))
    lay = lay.rotate(-90, expand=True); spine.paste(lay, (int(SW / 2 - lay.width / 2) + 2, int(605 - lay.height / 2)), lay)
    for i, t in enumerate(lombada3[:3]): center(sd, SW / 2 + 2, 1000 + i * 30, t, fit(sd, t, AV, 130, 19, index=2), NAVY)
    out = src.copy()
    fw = front.transform(src.size, Image.PERSPECTIVE, coeffs([(0, 0), (FW, 0), (FW, FH), (0, FH)], FQ), Image.BICUBIC)
    sw = spine.transform(src.size, Image.PERSPECTIVE, coeffs([(0, 0), (SW, 0), (SW, SH), (0, SH)], SQ), Image.BICUBIC)
    def qmask(q, shrink=3):
        mk = Image.new('L', src.size, 0); ImageDraw.Draw(mk).polygon(q, fill=255)
        return mk.filter(ImageFilter.MinFilter(2 * shrink + 1)).filter(ImageFilter.GaussianBlur(1.2))
    alpha = src.getchannel('A'); out.paste(sw, (0, 0), qmask(SQ)); out.paste(fw, (0, 0), qmask(FQ))
    al = np.array(alpha); al[np.array(qmask(FQ, 0)) > 0] = 255
    al[np.array(qmask(SQ, 0)) > 0] = np.maximum(al[np.array(qmask(SQ, 0)) > 0], 250); out.putalpha(Image.fromarray(al))
    out.save(destino, optimize=True); print(destino.name, out.size)

# textos por apostila: centro (Apostila Completa), simulados (esquerda) e terceiro caderno (direita)
SPEC = {
 'aparecida-de-goiania-pe1-pedagogia-2026': dict(sigla='PE-I', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I • 2026'],
   completa=('PEDAGOGIA', 'PE-I', ['Instituto Verbena/UFG • Educação Infantil e anos iniciais • BNCC • PNE 2026', 'CF, LDB, ECA e LBI • Lei Orgânica • Goiás e Aparecida • alfabetização', 'inclusão • redação dissertativa • questões comentadas • 2 simulados']),
   simulados=['2 simulados de 50 questões • 4 alternativas • formato da prova', 'gabarito comentado questão a questão • tempo de prova cronometrado', 'Língua Portuguesa • Raciocínio Lógico • Goiás • Conhecimentos Específicos'],
   terceiro=('LEGISLAÇÃO', ['Constituição Federal • LDB (Lei 9.394/1996) • ECA (Lei 8.069/1990)', 'Novo PNE (Lei 15.388/2026) • BNCC • Lei Brasileira de Inclusão', 'Lei Orgânica de Aparecida de Goiânia • textos oficiais compilados'])),
 'tjsp-escrevente-tecnico-judiciario-2026': dict(sigla='TJ-SP', cobre='TRIBUNAL DE JUSTIÇA DE SÃO PAULO • 2026', ed='EDITAL Nº 02/2026', lomb=['TJ-SP', 'ESCREVENTE', 'VUNESP • 2026'],
   completa=('ESCREVENTE', 'TJ-SP', ['VUNESP • Português • Matemática • Raciocínio Lógico • Informática', 'Direito Constitucional, Penal, Processual Penal e Processual Civil', 'Direito Administrativo • Normas da Corregedoria • redação']),
   simulados=['simulado autoral de 70 questões no estilo VUNESP', 'gabarito comentado questão a questão', 'Português • Matemática • Informática • Direito • Normas'],
   terceiro=('LEGISLAÇÃO', ['Constituição Federal • Código Penal • Código de Processo Penal', 'Código de Processo Civil • Estatuto dos Servidores • Regimento Interno', 'Normas da Corregedoria • textos oficiais do edital'])),
 'banestes-tecnico-bancario-2026': dict(sigla='BANESTES', cobre='BANCO DO ESTADO DO ESPÍRITO SANTO • 2026', ed='EDITAL Nº 01/2026', lomb=['BANESTES', 'TÉCNICO', 'FCC • 2026'],
   completa=('TÉCNICO', 'BANCÁRIO', ['Fundação Carlos Chagas • Conhecimentos Bancários • Vendas e Negociação', 'Matemática Financeira • Probabilidade e Estatística • Informática', 'Português • Atualidades do mercado • Ética, compliance e ESG']),
   simulados=['2 simulados de 70 questões • 5 alternativas • formato FCC', 'gabarito comentado questão a questão', 'Bancários • Vendas • Matemática Financeira • Português • Informática'],
   terceiro=('NORMAS', ['Guia de Conduta Ética do Banestes', 'Resolução CMN 4.966/2021', 'compliance, prevenção e regulação bancária'])),
 'ibge-recenseador-censo-agro-2026': dict(sigla='IBGE', cobre='IBGE • 12º CENSO AGROPECUÁRIO • 2026', ed='EDITAL Nº 03/2026', lomb=['IBGE', 'RECENSEADOR', 'CESGRANRIO'],
   completa=('RECENSEADOR', 'IBGE', ['Fundação Cesgranrio • Língua Portuguesa • Matemática', 'Conhecimentos Técnicos do Censo Agro capítulo a capítulo', 'setores censitários • coordenadas • estabelecimento agropecuário']),
   simulados=['2 simulados de 60 questões • 5 alternativas • formato Cesgranrio', 'gabarito comentado questão a questão', 'Português • Matemática • Conhecimentos Técnicos'],
   terceiro=('TÉCNICO', ['Documento técnico oficial do IBGE na íntegra', 'conceitos e procedimentos do Censo Agropecuário', 'material de consulta para a parte técnica da prova'])),
 'matao-sp-fiscal-de-obras-ed02-2026': dict(sigla='FISCAL', cobre='PREFEITURA DE MATÃO - SP • 2026', ed='CONCURSO PÚBLICO Nº 02/2026', lomb=['MATÃO', 'FISCAL', 'IBAM • 2026'],
   completa=('FISCAL', 'DE OBRAS', ['IBAM • 22 unidades: Português, Matemática, Informática', 'Projetos, medições, construção, fiscalização e drenagem', 'Legislação e Defesa Civil • relatórios e documentação']),
   simulados=['2 simulados de 40 questões + exercícios • 160 questões', 'gabarito comentado questão a questão', 'Português • Matemática • Informática • Conhecimentos Específicos'],
   terceiro=('REVISÃO', ['revisão final por unidade do edital', 'matriz do edital e fontes oficiais', 'roteiro para a reta final da prova'])),
 'matao-sp-assistente-administrativo-2026': dict(sigla='ASSISTENTE', cobre='PREFEITURA DE MATÃO - SP • 2026', ed='CONCURSO PÚBLICO Nº 01/2026', lomb=['MATÃO', 'ASSISTENTE', 'IBAM • 2026'],
   completa=('ASSISTENTE', 'ADMINISTRATIVO', ['IBAM • cargo 101 • Língua Portuguesa • Matemática', 'Informática • Legislação aplicada à administração pública', '160 questões autorais comentadas • 2 simulados de 40 itens']),
   simulados=['2 simulados de 40 questões + 80 exercícios comentados', 'gabarito comentado questão a questão', 'Português • Matemática • Informática • Legislação'],
   terceiro=('REVISÃO', ['roteiro da primeira leitura à revisão', 'pontos-chave do edital do cargo 101', 'plano para a semana da prova'])),
 'professor-adjunto-i-ibam-santos-2026': dict(sigla='PROF. ADJ. I', cobre='PREFEITURA DE SANTOS • 2026', ed='EDITAL Nº 79/2026', lomb=['SANTOS', 'PROFESSOR', 'IBAM • 2026'],
   completa=None,
   simulados=['200 questões, incluindo 3 simulados completos', 'gabarito comentado questão a questão', 'Legislação • autores • Educação Infantil, anos iniciais e EJA'],
   terceiro=('REVISÃO', ['revisão final: o que foi conferido no edital', 'mapa de cobertura do Edital 79/2026 e rerratificações', 'prova dissertativa: mapas de argumentação'])),
 'sme-sp-peif-pre-edital-2026': dict(sigla='PEIF', cobre='SME-SP • PROFESSOR PEIF • PRÉ-EDITAL 2026', ed='EDIÇÃO PRÉ-EDITAL 2026', lomb=['SME-SP', 'PEIF', 'PRÉ-EDITAL'],
   completa=None,
   simulados=['simulado final de 60 questões autorais', '18 estudos de caso e 12 pontos de prova prática', 'gabarito comentado questão a questão'],
   terceiro=('REVISÃO', ['roteiros de estudo por módulo', 'revisão final dos 14 módulos', 'Currículo da Cidade • legislação • autores'])),
 'redacao-nivel-fundamental-2026': dict(sim_t1='EXERCÍCIOS', sigla='REDAÇÃO', cobre='CONCURSOS DE NÍVEL FUNDAMENTAL • 2026', ed='CONCURSOS 2026', lomb=['REDAÇÃO', 'NÍVEL', 'FUNDAMENTAL'],
   completa=('REDAÇÃO', 'NÍVEL FUNDAMENTAL', ['19 módulos • 325 páginas • 500 questões com gabarito comentado', 'dissertação, narração, relato, descrição, carta, e-mail, bilhete e aviso', 'ortografia • acentuação • pontuação • concordância • interpretação']),
   simulados=['500 questões de múltipla escolha, módulo a módulo', 'gabarito comentado de todas as questões', 'comando, revisão e reescrita • português da prova objetiva'],
   terceiro=('MODELOS', ['20 propostas comentadas com redação-modelo', 'modelos de carta, requerimento, declaração, aviso e relato', 'folhas pautadas para treinar no tempo da prova'])),
 'curso-redacao-concursos-2026': dict(sim_t1='SIMULADOS', sigla='REDAÇÃO', cobre='CONCURSOS PÚBLICOS • TODAS AS BANCAS • 2026/2027', ed='2026/2027', lomb=['CURSO DE', 'REDAÇÃO', '2026/2027'],
   completa=('CURSO DE', 'REDAÇÃO', ['22 módulos + 10 anexos • 728 páginas • 1.616 questões comentadas', 'tese, planejamento, coesão, conclusão e a gramática que derruba nota', 'redação por banca: Cebraspe, FGV, Vunesp, FCC, Cesgranrio, IBFC e Ibam']),
   simulados=['30 propostas inéditas no formato das bancas', 'grade de autocorreção e 3 correções comentadas', '75 questões discursivas por área de cargo'],
   terceiro=('MODELOS', ['60 textos-modelo comentados: redações, respostas e documentos', 'banco de 80 temas com planejamento pronto', 'ofício, requerimento, relatório, ata e parecer'])),
 'aparecida-de-goiania-agente-educativo-2026': dict(sim_t1='SIMULADOS', sigla='AGENTE EDUCATIVO', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026', lomb=['APARECIDA', 'DE GOIÂNIA', 'AGENTE • 2026'],
   completa=('AGENTE', 'EDUCATIVO', ['Instituto Verbena/UFG • 654 páginas • 1.512 questões comentadas', 'Português • Raciocínio Lógico • Goiás e Aparecida • Conhecimentos Específicos', 'ética e sigilo • LDB • ECA • rotinas • primeiros socorros • inclusão']),
   simulados=['2 simulados de 40 questões • 4 alternativas • formato da prova', 'mesma distribuição e pesos do edital • tabela para calcular a nota', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['LDB (arts. 2º a 7º e 29 a 31) • ECA aplicado à escola', 'Estatuto da Pessoa com Deficiência (arts. 3º e 27 a 30)', 'Lei Orgânica de Aparecida: educação e servidores públicos'])),
 'pm-sp-aluno-soldado-2027': dict(sim_t1='SIMULADOS', sigla='ALUNO-SOLDADO PM', cobre='POLÍCIA MILITAR DO ESTADO DE SÃO PAULO • 2027', ed='EDITAL DP-4/321/26', lomb=['PM-SP', 'SOLDADO', 'VUNESP • 2027'],
   completa=('SOLDADO', 'PM-SP', ['Fundação VUNESP • 882 páginas • 1.530 questões comentadas', 'Português • Matemática • Conhecimentos Gerais • Informática', 'Administração Pública • Redação VUNESP • legislação na íntegra']),
   simulados=['2 simulados de 60 questões • 5 alternativas • formato da prova', 'Português 20 • Matemática 15 • Gerais 15 • Informática 5 • Adm. 5', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Constituição Federal: arts. 5º, 14 a 16, 37, 38, 42 e 144', 'Constituição Paulista: Executivo, Justiça Militar, servidores e PM', 'Lei de Acesso à Informação e Decreto estadual nº 68.155/2023'])),
 'portugues-completo-concursos': dict(sim_t1='SIMULADOS', sigla='PORTUGUÊS', cobre='PARA TODOS OS CONCURSOS • NÍVEIS FUNDAMENTAL, MÉDIO E SUPERIOR', ed='ACORDO ORTOGRÁFICO VIGENTE', lomb=['PORTUGUÊS', 'COMPLETO', 'CONCURSOS'],
   completa=('PORTUGUÊS', 'COMPLETO', ['752 páginas • 1.526 questões comentadas • estilo das bancas', 'interpretação • coesão • semântica • ortografia • morfologia • sintaxe', 'pontuação • concordância • regência • crase • colocação • redação oficial']),
   simulados=['3 simulados de 40 questões: VUNESP, FGV e Cebraspe', 'múltipla escolha e itens de Certo ou Errado', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO OFICIAL', ['Manual de Redação da Presidência da República (3ª ed.)', 'padrão ofício • pronomes de tratamento • fechos', 'correio eletrônico • requerimento • atestado'])),
 'matematica-raciocinio-logico-concursos': dict(sim_t1='SIMULADOS', sigla='MATEMÁTICA', cobre='PARA TODOS OS CONCURSOS • NÍVEIS FUNDAMENTAL, MÉDIO E SUPERIOR', ed='MATEMÁTICA E RLM', lomb=['MATEMÁTICA', 'RACIOCÍNIO', 'LÓGICO'],
   completa=('MATEMÁTICA', 'E RLM', ['643 páginas • 1.592 questões comentadas • passo a passo', 'frações • MMC e MDC • proporção • porcentagem • juros', 'equações • geometria • estatística • probabilidade • lógica']),
   simulados=['2 simulados de 40 questões com gabarito comentado', 'múltipla escolha e itens de Certo ou Errado', '1.592 questões em 13 módulos de treino'],
   terceiro=('RACIOCÍNIO LÓGICO', ['conectivos, tabela-verdade, negações e equivalências', 'argumentos, quantificadores e diagramas de conjuntos', 'sequências, calendário, verdades e mentiras'])),
 'informatica-para-concursos': dict(sim_t1='SIMULADOS', sigla='INFORMÁTICA', cobre='PARA TODOS OS CONCURSOS • NÍVEIS FUNDAMENTAL, MÉDIO E SUPERIOR', ed='WINDOWS 11 • MICROSOFT 365', lomb=['INFORMÁTICA', 'PARA', 'CONCURSOS'],
   completa=('INFORMÁTICA', 'CONCURSOS', ['616 páginas • 1.949 questões comentadas • todas as bancas', 'hardware • Windows • Linux • Word e Writer • Excel e Calc', 'redes • internet • e-mail • segurança • nuvem • LGPD • IA']),
   simulados=['2 simulados de 40 questões com gabarito comentado', 'múltipla escolha e itens de Certo ou Errado', '1.949 questões em 11 módulos de treino'],
   terceiro=('SEGURANÇA DIGITAL', ['vírus, worm, trojan, ransomware e golpes de phishing', 'backup completo, incremental e diferencial', 'criptografia, assinatura e certificado digital'])),
 'direito-constitucional-administrativo-concursos': dict(sim_t1='SIMULADOS', sigla='DIREITO', cobre='PARA TODOS OS CONCURSOS • NÍVEIS MÉDIO E SUPERIOR', ed='LEI VIGENTE • LEI 14.133 • LEI 14.230', lomb=['DIREITO', 'CONSTITUCIONAL', 'E ADMINISTRATIVO'],
   completa=('DIREITO CONST.', 'E ADMINISTRATIVO', ['807 páginas • 1.759 questões comentadas • todas as bancas', 'princípios • art. 5º • organização do Estado • art. 37 • Poderes', 'atos administrativos • 9.784 • 14.133 • 8.112 • improbidade • LAI']),
   simulados=['2 simulados de 40 questões com gabarito comentado', 'múltipla escolha e itens de Certo ou Errado', '1.759 questões em 11 módulos de treino'],
   terceiro=('LETRA DA LEI', ['texto oficial e vigente: Constituição e leis federais', 'complete a lacuna • redação correta do artigo', 'gabarito com o dispositivo literal'])),
 'cadernos-questoes-por-banca': dict(sim_t1='SIMULADOS', sigla='CADERNOS', cobre='VUNESP • FGV • FCC • CEBRASPE', ed='4 BANCAS • QUESTÕES COMENTADAS', lomb=['CADERNOS', 'POR BANCA', 'VUNESP • FGV'],
   completa=('CADERNOS', 'POR BANCA', ['887 páginas • 2.010 questões comentadas • 4 bancas', 'raio-X de cada banca • técnicas de prova • estratégia', 'Português • Matemática e RLM • Informática • Direito']),
   simulados=['4 simulados de 40 questões, um por banca', 'VUNESP, FGV e FCC: 5 alternativas', 'Cebraspe: Certo ou Errado • nota líquida'],
   terceiro=('CEBRASPE', ['500 itens de Certo ou Errado comentados', 'Português, RLM, Informática e Direito', 'estratégia: quando deixar em branco'])),
 'kit-base-plano-de-estudos': dict(sim_t1='SIMULADOS', sigla='KIT BASE', cobre='PORTUGUÊS • MATEMÁTICA • INFORMÁTICA • REDAÇÃO', ed='4 APOSTILAS + PLANO DE ESTUDOS', lomb=['KIT BASE', 'PLANO DE', 'ESTUDOS'],
   completa=('KIT BASE', 'CONCURSOS', ['2.395 páginas • 5.627 questões comentadas • 5 audiobooks', 'Português • Matemática e RLM • Informática • Redação', 'Plano de Estudos: 30, 60 e 90 dias • ciclo • revisões']),
   simulados=['simulado diagnóstico de 60 questões', 'simulados finais em cada apostila', 'fichas de controle para imprimir'],
   terceiro=('PLANO DE ESTUDOS', ['planos de 30, 60 e 90 dias', 'ciclo de estudos e revisões 24h, 7d, 30d', 'técnicas com base científica e reta final'])),
 'tce-go-tecnico-controle-externo-2027': dict(sim_t1='SIMULADOS', sigla='TCE-GO', cobre='TRIBUNAL DE CONTAS DO ESTADO DE GOIÁS • 2026/2027', ed='EDITAL Nº 01/2026 • FCC', lomb=['TCE-GO', 'TÉCNICO', 'FCC • 2027'],
   completa=('TCE-GO', 'CONTROLE EXTERNO', ['Fundação Carlos Chagas • 2.106 páginas • 2.010 questões comentadas', 'Português • Matemática e RLM • Legislação do TCE-GO e de Goiás', 'Controle Externo • AFO e LRF • Contabilidade Pública • Administração']),
   simulados=['2 simulados de 70 questões • 5 alternativas • formato FCC', '25 gerais (peso 1) + 45 específicas (peso 2)', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Constituição de Goiás e Lei Orgânica do TCE-GO (16.168/2007)', 'Regimento Interno • Lei 15.122/2005 • Estatuto (Lei 20.756/2020)', 'Leis estaduais 13.800/2001 e 18.025/2013, texto vigente'])),
 'ifg-assistente-administracao-2027': dict(sim_t1='SIMULADOS', sigla='IFG', cobre='INSTITUTO FEDERAL DE GOIÁS • 2026/2027', ed='EDITAL Nº 001/2026 • INSTITUTO AOCP', lomb=['IFG', 'ASSISTENTE', 'AOCP • 2027'],
   completa=('IFG', 'ASSISTENTE ADM.', ['Instituto AOCP • 916 páginas • 1.602 questões comentadas', 'Português • Legislação • Raciocínio Lógico • Informática', 'Arquivologia • Administração • Materiais • Finanças']),
   simulados=['2 simulados de 50 questões • 5 alternativas • formato AOCP', 'pesos da prova: Português 2 • Específicos 3', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['LDB • Lei 11.892/2008 (Institutos Federais)', 'Lei 11.091/2005 (carreira TAE) • Código de Ética', 'Lei 8.112 • 9.784 • 14.133 • LAI • LGPD, texto vigente'])),
 'sao-luis-montes-belos-professor-pedagogia-2027': dict(sim_t1='SIMULADOS', sigla='SÃO LUÍS', cobre='SÃO LUÍS DE MONTES BELOS • 2026/2027', ed='EDITAL Nº 01/2026 • INSTITUTO VERBENA/UFG', lomb=['MONTES BELOS', 'PROFESSOR', 'VERBENA • 2027'],
   completa=('MONTES BELOS', 'PROFESSOR PEDAGOGIA', ['Instituto Verbena/UFG • 782 páginas • 1.653 questões comentadas', 'Português • RLM • Goiás e o município • Informática', 'Legislação educacional • Pedagogia • Redação']),
   simulados=['2 simulados de 50 questões • 4 alternativas • formato Verbena', 'pesos da prova: Específicos 3 • Português 2', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Lei Orgânica de São Luís de Montes Belos', 'Estatuto dos Servidores (Lei 919/1990)', 'LDB • ECA • PNE 2026–2036 • BNCC'])),
 'petrolina-de-goias-professor-pedagogo-2027': dict(sim_t1='SIMULADOS', sigla='PETROLINA', cobre='PETROLINA DE GOIÁS • 2026/2027', ed='EDITAL Nº 001/2026 • GANZAROLI', lomb=['PETROLINA', 'PEDAGOGO', 'GANZAROLI • 2027'],
   completa=('PETROLINA', 'PROFESSOR PEDAGOGO', ['Ganzaroli • 660 páginas • 1.439 questões comentadas', 'Português • Matemática • Conhecimentos Gerais', 'Pedagogia • Legislação • Estatuto do Magistério • Redação']),
   simulados=['2 simulados de 40 questões • 4 alternativas', 'pesos da prova: Português 2 • Específicos 1,5', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Estatuto do Magistério (Lei 1.408/2026)', 'LDB • ECA • PNE 2026–2036 • BNCC • LBI', 'Constituição: arts. 205 a 214'])),
 'faina-professor-pedagogo-2027': dict(sim_t1='SIMULADOS', sigla='FAINA', cobre='FAINA • GOIÁS • 2026/2027', ed='CONCURSO Nº 01/2024 • ITAME', lomb=['FAINA', 'PEDAGOGO', 'ITAME • 2027'],
   completa=('FAINA', 'PROFESSOR PEDAGOGO', ['ITAME • 826 páginas • 1.833 questões comentadas', 'Português • Matemática • Informática • Conhecimentos Gerais', 'Pedagogia • Legislação educacional • Lei Orgânica e Estatuto']),
   simulados=['2 simulados de 40 questões • 4 alternativas', 'Específicos e Legislação: peso 3', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Lei Orgânica de Faina (revisão 2020)', 'Estatuto dos Servidores (Lei 025/1990)', 'CF arts. 1º a 6º • LDB • ECA • Fundeb']))
,
 'uirapuru-professor-pedagogo-2027': dict(sim_t1='SIMULADOS', sigla='UIRAPURU', cobre='UIRAPURU • GOIÁS • 2026/2027', ed='EDITAL Nº 001/2026 • GANZAROLI', lomb=['UIRAPURU', 'PEDAGOGO', 'GANZAROLI • 2027'],
   completa=('UIRAPURU', 'PROFESSOR PEDAGOGO', ['Ganzaroli • 657 páginas • 1.431 questões comentadas', 'Português • Matemática • Conhecimentos Gerais', 'Pedagogia • Legislação • Estatuto do Magistério • Redação']),
   simulados=['2 simulados de 40 questões • 4 alternativas', 'pesos da prova: Português 2 • Específicos 1,5', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Estatuto do Magistério (Lei 479/2013)', 'LDB • ECA • PNE 2026–2036 • BNCC • LBI', 'Constituição: arts. 205 a 214'])),
 'campo-limpo-de-goias-professor-2027': dict(sim_t1='SIMULADOS', sigla='CAMPO LIMPO', cobre='CAMPO LIMPO DE GOIÁS • 2026/2027', ed='CONCURSO Nº 01/2026 • ITAME', lomb=['CAMPO LIMPO', 'PROFESSOR', 'ITAME • 2027'],
   completa=('CAMPO LIMPO', 'PROFESSOR', ['ITAME • 748 páginas • 1.535 questões comentadas', 'Português • Redação • Informática • Conhecimentos Gerais', 'Pedagogia • Legislação educacional • Lei Orgânica e Estatuto']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'Específicos e Legislação: 30 questões, peso 1,5', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Lei Orgânica de Campo Limpo (2014)', 'Estatuto dos Servidores (LC 006/2008)', 'CF arts. 1º a 6º • LDB • ECA • Fundeb']))
,
 'sao-francisco-de-goias-professor-2027': dict(sim_t1='SIMULADOS', sigla='SÃO FRANCISCO', cobre='SÃO FRANCISCO DE GOIÁS • 2026/2027', ed='CONCURSO Nº 001/2026 • VERSÁTIL', lomb=['SÃO FRANCISCO', 'PROFESSOR', 'VERSÁTIL • 2027'],
   completa=('SÃO FRANCISCO', 'PROFESSOR', ['Versátil • 873 páginas • 1.885 questões comentadas', 'Português • Matemática e Desenho • Atualidades • Informática', 'Educação Infantil • Prova didática • Lei Orgânica e Estatuto']),
   simulados=['2 simulados de 45 questões • 4 alternativas', 'Específicos e Legislação: 15 questões, peso 3', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Lei Orgânica de São Francisco (com emendas de 2024)', 'Estatuto do Magistério (LC 300/2020)', 'LDB • ECA • BNCC • DCNEI']))
,
 'aparecida-de-goiania-auxiliar-de-secretaria-2026': dict(sim_t1='SIMULADOS', sigla='AUX. DE SECRETARIA', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'AUX. SECRETARIA • 2026'],
   completa=('AUXILIAR DE', 'SECRETARIA', ['Verbena/UFG • 656 páginas • 1.302 questões comentadas', 'Português • Raciocínio Lógico • Goiás e Aparecida', 'Secretaria escolar • Arquivo • LAI e LGPD • Redação oficial']),
   simulados=['2 simulados de 40 questões • 4 alternativas', 'pesos da prova: Português 4 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Constituição: arts. 205 a 214', 'LDB • ECA • LAI • LGPD', 'Lei Orgânica de Aparecida de Goiânia']))
,
 'aparecida-de-goiania-pe1-lingua-portuguesa-2026': dict(sim_t1='SIMULADOS', sigla='LÍNGUA PORTUGUESA', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I PORTUGUÊS • 2026'],
   completa=('PE-I', 'LÍNGUA PORTUGUESA', ['Verbena/UFG • 815 páginas • 1.712 questões comentadas', 'Português • Redação • Raciocínio Lógico • Goiás', 'BNCC • Gêneros • Análise linguística • Letramentos']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'pesos da prova: Português 3 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('ENSINO DA LÍNGUA', ['Concepções de linguagem e variação', 'Gêneros, leitura e produção de textos', 'Letramento literário e alfabetização']))
,
 'aparecida-de-goiania-pe1-matematica-2026': dict(sim_t1='SIMULADOS', sigla='MATEMÁTICA', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I MATEMÁTICA • 2026'],
   completa=('PE-I', 'MATEMÁTICA', ['Verbena/UFG • 1.092 páginas • 2.706 questões comentadas', 'Português • Redação • Raciocínio Lógico • Goiás', 'BNCC • Números • Geometria • Estatística • Educação Matemática']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'pesos da prova: Português 3 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('ENSINO DA MATEMÁTICA', ['Pólya, Brousseau, Vergnaud e Duval', 'Modelagem e Etnomatemática', 'Planejamento, avaliação e tecnologias']))
,
 'aparecida-de-goiania-pe1-geografia-2026': dict(sim_t1='SIMULADOS', sigla='GEOGRAFIA', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I GEOGRAFIA • 2026'],
   completa=('PE-I', 'GEOGRAFIA', ['Verbena/UFG • 1.130 páginas • 2.550 questões comentadas', 'Português • Redação • Raciocínio Lógico • Goiás', 'BNCC • Cartografia • Natureza • Geopolítica • População']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'pesos da prova: Português 3 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('ENSINO DE GEOGRAFIA', ['Categorias, escalas e raciocínio geográfico', 'Alfabetização cartográfica e estudo do meio', 'Geotecnologias e geografia da saúde']))
,
 'aparecida-de-goiania-pe1-historia-2026': dict(sim_t1='SIMULADOS', sigla='HISTÓRIA', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I HISTÓRIA • 2026'],
   completa=('PE-I', 'HISTÓRIA', ['Verbena/UFG • 916 páginas • 1.805 questões comentadas', 'Português • Redação • Raciocínio Lógico • Goiás', 'BNCC • Leis 10.639 e 11.645 • Geral • Brasil • Goiás']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'pesos da prova: Português 3 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('ENSINO DE HISTÓRIA', ['Fontes, tempo histórico e consciência histórica', 'Patrimônio e comunidades tradicionais', 'Didática, linguagens e metodologias ativas']))
,
 'aparecida-de-goiania-pe1-artes-2026': dict(sim_t1='SIMULADOS', sigla='ARTES', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I ARTES • 2026'],
   completa=('PE-I', 'ARTES', ['Verbena/UFG • 841 páginas • 1.838 questões comentadas', 'Português • Redação • Raciocínio Lógico • Goiás', 'BNCC • História da Arte • Linguagens • Patrimônio']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'pesos da prova: Português 3 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('ENSINO DE ARTE', ['Abordagem Triangular e dimensões da BNCC', 'Matrizes estéticas e patrimônio de Goiás', 'Arte e tecnologia, projetos e inclusão']))
,
 'aparecida-de-goiania-pe1-ciencias-2026': dict(sim_t1='SIMULADOS', sigla='CIÊNCIAS', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I CIÊNCIAS • 2026'],
   completa=('PE-I', 'CIÊNCIAS', ['Verbena/UFG • 1.096 páginas • 2.367 questões comentadas', 'Português • Redação • Raciocínio Lógico • Goiás', 'BNCC • Vida • Matéria e Energia • Terra e Universo']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'pesos da prova: Português 3 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('ENSINO DE CIÊNCIAS', ['Alfabetização científica e ensino por investigação', 'Instrumentos, medidas e atividades experimentais', 'Corpo humano, saúde e sexualidade']))
,
 'aparecida-de-goiania-pe1-ingles-2026': dict(sim_t1='SIMULADOS', sigla='INGLÊS', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I INGLÊS • 2026'],
   completa=('PE-I', 'INGLÊS', ['Verbena/UFG • 810 páginas • 2.176 questões comentadas', 'Português • Redação • Raciocínio Lógico • Goiás', 'BNCC de Inglês • Abordagens • Linguística Aplicada']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'pesos da prova: Português 3 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('ENSINO DE INGLÊS', ['Abordagem comunicativa, lexical e por tarefas', 'Gramática em contexto e as quatro habilidades', 'Multiletramentos e interculturalidade']))
,
 'aparecida-de-goiania-pe1-educacao-fisica-2026': dict(sim_t1='SIMULADOS', sigla='EDUCAÇÃO FÍSICA', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026', ed='EDITAL Nº 01/2026 • VERBENA/UFG', lomb=['APARECIDA', 'DE GOIÂNIA', 'PE-I ED. FÍSICA • 2026'],
   completa=('PE-I', 'EDUCAÇÃO FÍSICA', ['Verbena/UFG • 307 páginas • 868 questões comentadas', 'Português • Redação • Raciocínio Lógico • Goiás', 'BNCC • Abordagens • Esporte educacional • Saúde • Inclusão']),
   simulados=['2 simulados de 50 questões • 4 alternativas', 'pesos da prova: Português 3 • Específicos 2', 'gabarito comentado questão a questão'],
   terceiro=('EDUCAÇÃO FÍSICA', ['BNCC: unidades temáticas e dimensões', 'Abordagens pedagógicas e história', 'Esporte educacional • corpo e saúde']))
,
 'santana-de-parnaiba-alfabetizado-2027': dict(sim_t1='SIMULADOS', sigla='SANTANA DE PARNAÍBA', cobre='PREFEITURA MUNICIPAL DE SANTANA DE PARNAÍBA • SP', ed='CONCURSO PÚBLICO Nº 07/2026 • INSTITUTO MAIS', lomb=['SANTANA DE PARNAÍBA', 'NÍVEL', 'ALFABETIZADO'],
   completa=('NÍVEL', 'ALFABETIZADO', ['Agente de Alimentação • Serviços Públicos • Limpeza • Serviços Gerais', '1.645 questões comentadas • 4 alternativas', 'Português • Matemática • Raciocínio Lógico • Prova Prática']),
   simulados=['2 simulados de 30 questões • 4 alternativas', '15 Português + 8 Matemática + 7 Raciocínio Lógico', 'gabarito comentado questão a questão'],
   terceiro=('PROVA PRÁTICA', ['Higiene e boas práticas na cozinha', 'Limpeza, EPI e segurança no trabalho', 'Coleta seletiva e atendimento ao público'])),
 'policia-penal-pe-2026': dict(sim_t1='SIMULADOS', sigla='POLÍCIA PENAL PE', cobre='SECRETARIA DE ADMINISTRAÇÃO PENITENCIÁRIA • PE', ed='EDITAL Nº 1 – SAD/SEAP-PE/2026 • CEBRASPE', lomb=['POLÍCIA PENAL', 'PERNAMBUCO', 'POLICIAL PENAL'],
   completa=('POLICIAL', 'PENAL', ['700 vagas • 1.563 questões comentadas • 5 alternativas', 'Execução Penal • LEP • Código Penitenciário de PE', 'Penal • Processo Penal • Direitos Humanos • Ética • Português']),
   simulados=['2 simulados de 60 questões • 5 alternativas', '20 Conhecimentos Gerais + 40 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA COMPLETA', ['LEP • Código Penitenciário • LCs 106, 150, 422', 'CP • CPP • Antifacção • Lavagem • Drogas', 'Lei 6.123 • 8.112 (PAD) • Código de Ética PE'])),
 'pc-pe-delegado-de-policia-2026': dict(sim_t1='SIMULADOS', sigla='PC-PE', cobre='POLÍCIA CIVIL DE PERNAMBUCO', ed='EDITAL Nº 1 – PCPE/2026 • CEBRASPE', lomb=['PC-PE', 'DELEGADO', 'DE POLÍCIA'],
   completa=('DELEGADO', 'DE POLÍCIA', ['45 vagas • 1.281 questões comentadas • 5 alternativas', 'Constitucional • Penal • Processo Penal • Extravagante', 'Medicina Legal • Criminologia • Peça do Delegado']),
   simulados=['2 simulados de 100 questões • 5 alternativas', 'na distribuição exata da prova objetiva', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['CP • CPP • Lei 9.296 • LC 105 • Lei 12.830', 'Lavagem • Terrorismo • Drogas • Lei 12.850', 'CE-PE • Leis 6.425 e 6.123 • LC 137 e 317'])),
 'pc-pe-escrivao-de-policia-2026': dict(sim_t1='SIMULADOS', sigla='PC-PE', cobre='POLÍCIA CIVIL DE PERNAMBUCO', ed='EDITAL Nº 1 – PCPE/2026 • CEBRASPE', lomb=['PC-PE', 'ESCRIVÃO', 'DE POLÍCIA'],
   completa=('ESCRIVÃO', 'DE POLÍCIA', ['70 vagas • 1.819 questões comentadas • 5 alternativas', 'Arquivologia • Penal • Processo Penal • Legislação de PE', 'Português • Informática • RLM • Estatística • Digitação']),
   simulados=['2 simulados de 60 questões • 5 alternativas', '20 Noções de Direito + 40 Conhecimentos Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA COMPLETA', ['CE-PE • Leis 6.425 e 6.123 • LC 137 e 317', 'CP • CPP • Drogas • Hediondos • Desarmamento', 'ECA • Maria da Penha • Tortura • Lei 12.850'])),
 'pc-pe-agente-de-policia-2026': dict(sim_t1='SIMULADOS', sigla='PC-PE', cobre='POLÍCIA CIVIL DE PERNAMBUCO', ed='EDITAL Nº 1 – PCPE/2026 • CEBRASPE', lomb=['PC-PE', 'AGENTE', 'DE POLÍCIA'],
   completa=('AGENTE', 'DE POLÍCIA', ['1.200 vagas • 1.834 questões comentadas • 5 alternativas', 'Penal • Processo Penal • Leis Especiais • Legislação de PE', 'Contabilidade • Estatística • Português • Informática • RLM']),
   simulados=['2 simulados de 60 questões • 5 alternativas', '20 Noções de Direito + 40 Conhecimentos Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA COMPLETA', ['CE-PE • Leis 6.425 e 6.123 • LC 137 e 317', 'CP • CPP • Drogas • Hediondos • Desarmamento', 'ECA • Maria da Penha • Tortura • Lei 12.850'])),
 'guarda-municipal-campinas-2026': dict(sim_t1='SIMULADOS', sigla='GCM CAMPINAS', cobre='PREFEITURA MUNICIPAL DE CAMPINAS • SP', ed='EDITAL Nº 02/2026 • VUNESP', lomb=['GCM', 'CAMPINAS', 'GUARDA MUNICIPAL'],
   completa=('GUARDA', 'MUNICIPAL', ['3ª Classe • 1.594 questões comentadas • 5 alternativas', 'Estatuto das Guardas • Penal • CTB • ECA • Maria da Penha', 'Geografia de Campinas • Legislação Municipal • Português • RLM']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA COMPLETA', ['Lei 13.022 • Susp • Lei 13.060 • armas', 'CP • CPP • CTB • ECA • Pessoa Idosa', 'Lei 1.399/1955 e Decreto 21.019/2020'])),
 'cetesb-tecnico-administrativo-2026': dict(sim_t1='SIMULADOS', sigla='CETESB', cobre='COMPANHIA AMBIENTAL DO ESTADO DE SÃO PAULO', ed='EDITAL Nº 02/2026 • FCC', lomb=['CETESB', 'TÉCNICO', 'ADMINISTRATIVO'],
   completa=('TÉCNICO', 'ADMINISTRATIVO', ['Nível médio • 1.592 questões comentadas • 5 alternativas', 'Administração Geral • Pessoas • Materiais e Logística', 'Lei 13.303/2016 • Direito Administrativo • Português • RLM']),
   simulados=['2 simulados de 60 questões • 5 alternativas', '30 Conhecimentos Básicos + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI 13.303/2016', ['Arts. 28 a 90 em texto oficial', 'Licitações e contratos das estatais', 'Gestão e fiscalização de contratos'])),
 'coren-sp-assistente-administrativo-2027': dict(sim_t1='SIMULADOS', sigla='COREN-SP', cobre='CONSELHO REGIONAL DE ENFERMAGEM DE SÃO PAULO', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COREN-SP', 'ASSISTENTE', 'ADMINISTRATIVO'],
   completa=('ASSISTENTE', 'ADMINISTRATIVO', ['89 vagas • 1.892 itens Certo ou Errado comentados', 'Sistema Cofen/Coren • Res. 769, 721, 782 • Ética e assédio', 'LAI • LGPD • Lei 14.133 • Office e IA • Português e RLM']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 5.905 e Resoluções Cofen na íntegra', 'LAI • LGPD • LBI • Lei 14.133 (dispositivos do edital)', 'Estudo de caso com resposta-modelo'])),
 'cofen-advogado-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ADVOGADO', 'CARGO 400'],
   completa=('ADVOGADO', 'CARGO 400', ['R$ 18.950,52 • 3.504 itens Certo ou Errado comentados', 'Constitucional • Administrativo e Lei 14.133 • Civil e CPC', 'Trabalho e CLT • Conselhos e Lei 12.514 • Redação jurídica']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['CF, LINDB, Código Civil, CPC e CLT', 'Lei 5.905 • Lei 14.133 • LAI • LGPD • Lei 12.514', 'Discursiva com resposta-modelo'])),
 'cofen-analista-tecnico-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ANALISTA TÉCNICO', 'CARGO 406'],
   completa=('ANALISTA TÉCNICO', 'CARGO 406', ['R$ 18.950,52 • 2.669 itens Certo ou Errado comentados', 'Contratos e Decreto 11.246 • Gestão de projetos', 'Documentos e GED • Direitos humanos • Administração']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 14.133 • Decreto 11.246 • Lei 8.159', 'Lei 12.682 • Decreto 10.278 • LAI • LGPD', 'Discursiva com resposta-modelo'])),
 'cofen-analista-de-comunicacao-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ANALISTA DE COMUNICAÇÃO', 'CARGO 401'],
   completa=('ANALISTA DE COMUNICAÇÃO', 'CARGO 401', ['R$ 18.950,52 • 2.323 itens Certo ou Errado comentados', 'Revisão textual • Linguagem simples • Redação oficial', 'Comunicação institucional e digital • Gêneros • Acessibilidade']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 15.263 • Decreto 9.758 • LBI', 'CF arts. 220 a 224 • Lei 14.133 • LAI • LGPD', 'Discursiva com resposta-modelo'])),
 'cofen-analista-de-tic-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ANALISTA DE TIC', 'CARGO 407'],
   completa=('ANALISTA DE TIC', 'CARGO 407', ['R$ 18.950,52 • 2.302 itens Certo ou Errado comentados', 'Redes • Segurança • Banco de dados • Inglês', 'ITIL • COBIT • Auditoria • Contratos de TIC']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 14.133 • Lei 14.063 • LAI • LGPD', 'Lei 5.905 • Lei 9.784 • Lei 8.429', 'Discursiva com resposta-modelo'])),
 'cofen-analista-de-sistemas-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ANALISTA DE SISTEMAS', 'CARGO 404'],
   completa=('ANALISTA DE SISTEMAS', 'CARGO 404', ['R$ 18.950,52 • 2.375 itens Certo ou Errado comentados', 'Requisitos • BPMN • Programação • APIs', 'CI/CD • Git • PMBOK • Inglês']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 14.133 • LAI • LGPD', 'Lei 5.905 • Lei 9.784 • Lei 8.429', 'Discursiva com resposta-modelo'])),
 'cofen-contador-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'CONTADOR', 'CARGO 410'],
   completa=('CONTADOR', 'CARGO 410', ['R$ 18.950,52 • 2.962 itens Certo ou Errado comentados', 'Orçamento • Contabilidade pública e geral', 'Auditoria • Tributos e folha • Análise']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 4.320 • LRF • Lei 6.404', 'LC 123 • Lei 10.833 • Lei 12.514 • LAI', 'Discursiva com resposta-modelo'])),
 'cofen-arquivista-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ARQUIVISTA', 'CARGO 408'],
   completa=('ARQUIVISTA', 'CARGO 408', ['R$ 18.950,52 • 2.356 itens Certo ou Errado comentados', 'Legislação arquivística • Gestão e protocolo', 'Descrição • Documentos digitais • Preservação']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 8.159 • Decreto 4.073 • Decreto 12.939', 'Lei 6.546 • Decreto 1.799 • Decreto 10.278', 'Discursiva com resposta-modelo'])),
 'cofen-analista-de-gestao-de-pessoas-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'GESTÃO DE PESSOAS', 'CARGO 402'],
   completa=('ANALISTA DE GESTÃO DE PESSOAS', 'CARGO 402', ['R$ 18.950,52 • 2.568 itens Certo ou Errado comentados', 'Processos de RH • Administração de pessoal', 'CLT com EC 141 • QVT • Relações do trabalho']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['CLT • Lei 6.019 • Lei 14.611', 'Lei 14.457 • Lei 8.213 • LBI • Estágio', 'Discursiva com resposta-modelo'])),
 'cofen-analista-de-pessoal-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ANALISTA DE PESSOAL', 'CARGO 403'],
   completa=('ANALISTA DE PESSOAL', 'CARGO 403', ['R$ 18.950,52 • 2.752 itens Certo ou Errado comentados', 'Folha • Rescisões • eSocial • FGTS Digital', 'Jornada com EC 141 • Benefícios • Preposto']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['CLT • 13º salário • Vale-transporte', 'Aviso prévio • Lei 6.019 • Lei 14.611', 'Discursiva com resposta-modelo'])),
 'cofen-analista-de-suporte-tecnico-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ANALISTA DE SUPORTE TÉCNICO', 'CARGO 405'],
   completa=('ANALISTA DE SUPORTE TÉCNICO', 'CARGO 405', ['R$ 18.950,52 • 2.485 itens Certo ou Errado comentados', 'Service desk • ITIL • Troubleshooting', 'Windows e Linux • RAID • Backup de banco']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['LGPD • LAI • Lei 14.133/2021', 'Lei 5.905 • Normas do Cofen', 'Discursiva com resposta-modelo'])),
 'cofen-bibliotecario-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'BIBLIOTECÁRIO', 'CARGO 409'],
   completa=('BIBLIOTECÁRIO', 'CARGO 409', ['R$ 18.950,52 • 2.374 itens Certo ou Errado comentados', 'CDU • Catalogação • RDA • MARC 21', 'Normas ABNT • Pinakes • BrCris • BDTD']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['LAI • LGPD • Lei 14.133 • Lei 9.784', 'Lei 5.905 • Normas do Cofen', 'Discursiva com resposta-modelo'])),
 'dpdf-analista-de-apoio-a-assistencia-judiciaria-contabilidade-2027': dict(sim_t1='SIMULADOS', sigla='DPDF', cobre='DEFENSORIA PÚBLICA DO DISTRITO FEDERAL', ed='EDITAL Nº 1-DPDF • INSTITUTO ACCESS', lomb=['DPDF', 'CONTABILIDADE', 'CARGO 2'],
   completa=('ANALISTA DE APOIO', 'CONTABILIDADE', ['R$ 11.514,95 • 2.621 questões A–E comentadas', 'Geral • Custos e Análise • Pública • Orçamento', 'Auditoria • Perícia • LODF • LC 828 • LC 840']),
   simulados=['2 simulados de 70 questões A–E', '21 Básicos (peso 1) + 49 Específicos (peso 2)', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 4.320 • LRF • Decreto 32.598', 'Lei 6.404 • NBC TP 01 • NBC PP 01', 'Discursiva com respostas-modelo'])),
 'dpdf-analista-de-apoio-a-assistencia-judiciaria-informatica-banco-de-dados-2027': dict(sim_t1='SIMULADOS', sigla='DPDF', cobre='DEFENSORIA PÚBLICA DO DISTRITO FEDERAL', ed='EDITAL Nº 1-DPDF • INSTITUTO ACCESS', lomb=['DPDF', 'BANCO DE DADOS', 'CARGO 3'],
   completa=('ANALISTA DE APOIO', 'BANCO DE DADOS', ['R$ 11.514,95 • 2.384 questões A–E comentadas', 'SQL • Administração • Backup • Tuning', 'Nuvem • NoSQL • Governança • Contratos de TI']),
   simulados=['2 simulados de 70 questões A–E', '21 Básicos (peso 1) + 49 Específicos (peso 2)', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA E DISCURSIVA', ['LGPD • LAI • Lei distrital 4.990', 'Lei 14.133 • IN 94 • IN 65', 'Discursiva com respostas-modelo'])),
 'dpdf-analista-de-apoio-a-assistencia-judiciaria-informatica-desenvolvimento-de-sistemas-2027': dict(sim_t1='SIMULADOS', sigla='DPDF', cobre='DEFENSORIA PÚBLICA DO DISTRITO FEDERAL', ed='EDITAL Nº 1-DPDF • INSTITUTO ACCESS', lomb=['DPDF', 'DESENVOLVIMENTO', 'CARGO 4'],
   completa=('ANALISTA DE APOIO', 'DESENVOLVIMENTO DE SISTEMAS', ['R$ 11.514,95 • 2.343 questões A–E comentadas', 'Requisitos • Java • Web • APIs REST', 'Testes • DevOps • OWASP • Contratos de TI']),
   simulados=['2 simulados de 70 questões A–E', '21 Básicos (peso 1) + 49 Específicos (peso 2)', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA E DISCURSIVA', ['LGPD • LAI • Lei distrital 4.990', 'Lei 14.133 • IN 94 • IN 65', 'Discursiva com respostas-modelo'])),
 'dpdf-analista-de-apoio-a-assistencia-judiciaria-informatica-redes-2027': dict(sim_t1='SIMULADOS', sigla='DPDF', cobre='DEFENSORIA PÚBLICA DO DISTRITO FEDERAL', ed='EDITAL Nº 1-DPDF • INSTITUTO ACCESS', lomb=['DPDF', 'REDES', 'CARGO 5'],
   completa=('ANALISTA DE APOIO', 'INFORMÁTICA – REDES', ['R$ 11.514,95 • 2.479 questões A–E comentadas', 'TCP/IP • Sub-redes • Linux • Windows', 'Data center • Nuvem • Segurança • Contratos de TI']),
   simulados=['2 simulados de 70 questões A–E', '21 Básicos (peso 1) + 49 Específicos (peso 2)', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA E DISCURSIVA', ['LGPD • LAI • Lei distrital 4.990', 'Lei 14.133 • IN 94 • IN 65', 'Discursiva com respostas-modelo'])),
 'dpdf-analista-de-apoio-a-assistencia-judiciaria-2027': dict(sim_t1='SIMULADOS', sigla='DPDF', cobre='DEFENSORIA PÚBLICA DO DISTRITO FEDERAL', ed='EDITAL Nº 1-DPDF • INSTITUTO ACCESS', lomb=['DPDF', 'ANALISTA DIREITO', 'CARGO 1'],
   completa=('ANALISTA DE APOIO', 'DIREITO E LEGISLAÇÃO', ['R$ 11.514,95 • 3.909 questões A–E comentadas', 'LODF • LC 828 • LC 840 • Maria da Penha', 'Constitucional • Civil • Penal • Processos • ECA']),
   simulados=['2 simulados de 70 questões A–E', '21 Básicos (peso 1) + 49 Específicos (peso 2)', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA E DISCURSIVA', ['LODF • LC 828 • LC 840 • LC 80', 'Lei 4.516 • Resoluções do CS-DPDF', 'Discursiva com respostas-modelo'])),
 'coren-sp-analista-suporte-gestao-2027': dict(sim_t1='SIMULADOS', sigla='COREN-SP', cobre='CONSELHO REGIONAL DE ENFERMAGEM DE SÃO PAULO', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COREN-SP', 'ANALISTA', 'SUPORTE À GESTÃO'],
   completa=('ANALISTA', 'SUPORTE À GESTÃO', ['54 vagas • 2.167 itens Certo ou Errado comentados', 'Lei 14.133 • Governança e riscos • Processos e projetos', 'Dados e Excel • Orçamento • LAI • LGPD • Português e RLM']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 5.905 e Resoluções Cofen 507 e 768', 'LAI • LGPD • Lei 14.133 • Lei 4.320', 'Estudo de caso com resposta-modelo'])),
 'coren-sp-enfermeiro-apoio-2027': dict(sim_t1='SIMULADOS', sigla='COREN-SP', cobre='CONSELHO REGIONAL DE ENFERMAGEM DE SÃO PAULO', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COREN-SP', 'ENFERMEIRO', 'APOIO • 406'],
   completa=('ENFERMEIRO', 'APOIO', ['Atividades Finalísticas • 2.699 itens Certo ou Errado', 'Lei 7.498 • Código de Ética • Processo ético • Res. 725 e 810', 'Educação em saúde • Enfermagem assistencial • Português e RLM']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 7.498, Decreto 94.406 e Resoluções Cofen', 'Códigos de Ética e de Processo Ético na íntegra', 'Estudo de caso com resposta-modelo'])),
 'coren-sp-enfermeiro-fiscal-2027': dict(sim_t1='SIMULADOS', sigla='COREN-SP', cobre='CONSELHO REGIONAL DE ENFERMAGEM DE SÃO PAULO', ed='CONCURSO Nº 01/2026 • INSTITUTO QUADRIX', lomb=['COREN-SP', 'ENFERMEIRO', 'FISCAL'],
   completa=('ENFERMEIRO', 'FISCAL', ['90 vagas • 2.341 itens Certo ou Errado comentados', 'Lei 7.498 • Código de Ética • Res. 725 e 565 • PN 1/2024', 'Processo ético • Conciliação • RDC 36 • Registros • Português e RLM']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 7.498, Decreto 94.406 e Resoluções Cofen', 'Códigos de Ética e de Processo Ético na íntegra', 'Estudo de caso de fiscalização com resposta-modelo'])),
 'cofen-enfermeiro-fiscal-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 1/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ENFERMEIRO', 'FISCAL'],
   completa=('ENFERMEIRO', 'FISCAL', ['1.432 páginas • 3.103 itens Certo ou Errado comentados', 'Lei 7.498 • Código de Ética • Res. 725 e 565 • Força Nacional', 'Direito • SUS • Segurança do paciente • Português e RLM']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 7.498, Decreto 94.406 e Resoluções Cofen', 'Códigos de Ética e de Processo Ético na íntegra', 'Discursiva com resposta-modelo'])),
 'cofen-enfermeiro-2027': dict(sim_t1='SIMULADOS', sigla='COFEN', cobre='CONSELHO FEDERAL DE ENFERMAGEM', ed='CONCURSO Nº 1/2026 • INSTITUTO QUADRIX', lomb=['COFEN', 'ENFERMEIRO', 'CARGO 411'],
   completa=('ENFERMEIRO', 'CARGO 411', ['1.651 páginas • 3.039 itens Certo ou Errado comentados', 'Lei 7.498 • Código de Ética • Lei 12.514 • PN 1/2024', 'Educação permanente • SUS • Segurança do paciente']),
   simulados=['2 simulados de 120 itens Certo ou Errado', '40 Básicos + 30 Complementares + 50 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA E DISCURSIVA', ['Lei 7.498, Decreto 94.406 e Resoluções Cofen', 'Códigos de Ética e de Processo Ético na íntegra', 'Discursiva com resposta-modelo'])),
 'see-sp-professor-matematica-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'PROFESSOR', 'MATEMÁTICA'],
   completa=('PROFESSOR', 'MATEMÁTICA', ['1.262 vagas • 1.516 questões comentadas • 5 alternativas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Funções • Geometria • Probabilidade • Currículo Paulista']),
   simulados=['2 simulados de 30 questões • 5 alternativas', '10 Gestão de Sala de Aula + 20 Matemática', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E AULA EM VÍDEO', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de 5 a 7 minutos • rubrica comentada', 'Roteiro de aula: combinações simples'])),
 'see-sp-professor-fisica-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'PROFESSOR', 'FÍSICA'],
   completa=('PROFESSOR', 'FÍSICA', ['452 vagas • 1.736 questões comentadas • 5 alternativas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Mecânica • Eletricidade • Óptica • Física moderna']),
   simulados=['2 simulados de 30 questões • 5 alternativas', '10 Gestão de Sala de Aula + 20 Física', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E AULA EM VÍDEO', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de 5 a 7 minutos • rubrica comentada', 'Roteiros: atrito e associação de resistores'])),
 'see-sp-professor-ciencias-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'PROFESSOR', 'CIÊNCIAS'],
   completa=('PROFESSOR', 'CIÊNCIAS', ['449 vagas • 1.548 questões comentadas • 5 alternativas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Matéria • Energia • Corpo humano • Ecologia • Terra']),
   simulados=['2 simulados de 30 questões • 5 alternativas', '10 Gestão de Sala de Aula + 20 Ciências', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E AULA EM VÍDEO', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de 5 a 7 minutos • rubrica comentada', 'Roteiros: camada de ozônio e radiação na saúde'])),
 'see-sp-professor-ingles-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'PROFESSOR', 'INGLÊS'],
   completa=('PROFESSOR', 'INGLÊS', ['430 vagas • 1.503 questões comentadas • 5 alternativas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Gramática • Leitura • Língua franca • BNCC']),
   simulados=['2 simulados de 30 questões • 5 alternativas', '10 Gestão de Sala de Aula + 20 Língua Inglesa', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E AULA EM VÍDEO', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de 5 a 7 minutos • rubrica comentada', 'Roteiros: My place, LMK, IA e Learning English'])),
 'see-sp-professor-educacao-fisica-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'PROFESSOR', 'EDUCAÇÃO FÍSICA'],
   completa=('PROFESSOR', 'EDUCAÇÃO FÍSICA', ['415 vagas • 1.521 questões comentadas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Esportes • Lutas • Danças • Aventura • Saúde']),
   simulados=['2 simulados de 30 questões', '10 Gestão de Sala de Aula + 20 Educação Física', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E AULA EM VÍDEO', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de 5 a 7 minutos • rubrica comentada', 'Roteiros: handebol, vida ativa, DCNT e GPT'])),
 'see-sp-professor-geografia-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'PROFESSOR', 'GEOGRAFIA'],
   completa=('PROFESSOR', 'GEOGRAFIA', ['320 vagas • 1.632 questões comentadas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Cartografia • Natureza • Brasil • Globalização • Geopolítica']),
   simulados=['2 simulados de 30 questões', '10 Gestão de Sala de Aula + 20 Geografia', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E AULA EM VÍDEO', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de 5 a 7 minutos • rubrica comentada', 'Roteiros: espaço, coordenadas, clima e demografia'])),
 'see-sp-professor-quimica-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'PROFESSOR', 'QUÍMICA'],
   completa=('PROFESSOR', 'QUÍMICA', ['231 vagas • 2.036 questões comentadas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Átomo • Estequiometria • Equilíbrio • Eletroquímica • Orgânica']),
   simulados=['2 simulados de 30 questões', '10 Gestão de Sala de Aula + 20 Química', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E AULA EM VÍDEO', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de 5 a 7 minutos • rubrica comentada', 'Roteiros: partículas atômicas e hidrocarbonetos'])),
 'see-sp-professor-educacao-especial-di-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'EDUCAÇÃO ESPECIAL', 'DEFICIÊNCIA INTELECTUAL'],
   completa=('EDUCAÇÃO ESPECIAL', 'DEFICIÊNCIA INTELECTUAL', ['138 vagas • 1.546 questões comentadas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Resolução 129/2025 • DUA • Estudo de Caso • PAEE • PEI']),
   simulados=['2 simulados de 30 questões', '10 Gestão de Sala de Aula + 20 Educação Especial', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E VÍDEO DE AEE', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de AEE de 5 a 7 minutos • rubrica comentada', 'Roteiros: estudos de caso de Lucas e Isabela'])),
 'see-sp-professor-educacao-especial-tea-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'EDUCAÇÃO ESPECIAL', 'AUTISMO (TEA)'],
   completa=('EDUCAÇÃO ESPECIAL', 'AUTISMO (TEA)', ['106 vagas • 1.515 questões comentadas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Neurodiversidade • DUA • CAA e PECS • PAEE • PEI']),
   simulados=['2 simulados de 30 questões', '10 Gestão de Sala de Aula + 20 Educação Especial', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E VÍDEO DE AEE', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de AEE de 5 a 7 minutos • rubrica comentada', 'Roteiros: estudos de caso de Gabriel e Mariana'])),
 'see-sp-professor-lingua-portuguesa-2027': dict(sim_t1='SIMULADOS', sigla='SEE-SP', cobre='SECRETARIA DA EDUCAÇÃO DO ESTADO DE SÃO PAULO', ed='CONCURSO PEFM • EDITAL DE 19/11/2026 • FGV', lomb=['SEE-SP', 'PROFESSOR', 'LÍNGUA PORTUGUESA'],
   completa=('PROFESSOR', 'LÍNGUA PORTUGUESA', ['1.197 vagas • 1.521 questões comentadas • 5 alternativas', 'Gestão de sala de aula • Lemov • Willingham • Wiggins', 'Currículo Paulista • Leitura • Análise linguística • Literatura']),
   simulados=['2 simulados de 30 questões • 5 alternativas', '10 Gestão de Sala de Aula + 20 Língua Portuguesa', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E AULA EM VÍDEO', ['2 questões de 20 linhas • critérios do edital', 'Vídeo de 5 a 7 minutos • rubrica comentada', 'Roteiro de aula a partir do material da rede'])),
 'seduc-ma-professor-lingua-portuguesa-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'LÍNGUA PORTUGUESA'],
   completa=('PROFESSOR', 'LÍNGUA PORTUGUESA', ['Cargo 22 • 291 vagas • 1.764 questões comentadas', 'Literatura • Leitura • Produção • Análise linguística', 'Maranhão • Matemática e RLM • Informática • Redação FCC']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO FCC', ['Dissertativo-argumentativa • 20 a 30 linhas', 'Grade do edital: tema 7 + norma 3', 'Modelos comentados e temas para treinar'])),
 'banco-do-brasil-escriturario-agente-comercial-2027': dict(sim_t1='SIMULADOS', sigla='BB', cobre='BANCO DO BRASIL • PRÉ-EDITAL', ed='BASE: EDITAL Nº 01 – 2022/001 • CESGRANRIO', lomb=['BANCO DO BRASIL', 'ESCRITURÁRIO', 'PRÉ-EDITAL'],
   completa=('ESCRITURÁRIO', 'AGENTE COMERCIAL', ['Pré-edital • 1.817 questões comentadas • 5 alternativas', 'Vendas • Informática • Bancários • Pix • Open Finance', 'Português • Inglês • Matemática • Mat. Financeira']),
   simulados=['2 simulados de 70 questões • modelo Cesgranrio', '25 Conhecimentos Básicos + 45 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['Lei 9.613 • LC 105 • LGPD • Lei 12.846', 'Lei 12.865 • Lei 14.478 • CDC • LBI', 'Código de Ética do BB • texto oficial'])),
 'caixa-tecnico-bancario-novo-2027': dict(sim_t1='SIMULADOS', sigla='CAIXA', cobre='CAIXA ECONÔMICA FEDERAL • PRÉ-EDITAL', ed='BASE: EDITAL Nº 1/2024/NM • CESGRANRIO', lomb=['CAIXA', 'TÉC. BANCÁRIO', 'PRÉ-EDITAL'],
   completa=('TÉCNICO', 'BANCÁRIO NOVO', ['Pré-edital • 1.716 questões comentadas • 5 alternativas', 'Bancários • Pix • Open Finance • Drex • FGTS', 'Português • Inglês • Mat. Financeira • Estatística • Ética']),
   simulados=['2 simulados de 60 questões • modelo Cesgranrio', '25 Conhecimentos Básicos + 35 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['Lei 9.613 • LC 105 • LGPD • Lei 12.846', 'FGTS • PIS • Seguro-desemprego • Bolsa Família', 'CDC • Estatuto da Pessoa Idosa • LBI • texto oficial'])),
 'prf-policial-rodoviario-federal-2027': dict(sim_t1='SIMULADOS', sigla='PRF', cobre='POLÍCIA RODOVIÁRIA FEDERAL • PRÉ-EDITAL', ed='BASE: EDITAL Nº 1/2021 • CEBRASPE', lomb=['PRF', 'POLICIAL', 'PRÉ-EDITAL'],
   completa=('POLICIAL', 'RODOVIÁRIO FEDERAL', ['Pré-edital • 3.926 questões comentadas • Certo ou Errado', 'CTB • Resoluções do CONTRAN vigentes • Lei 5.970', 'Física • Geopolítica • Direito • Português • RLM']),
   simulados=['2 simulados de 120 itens Certo ou Errado • modelo Cebraspe', '55 Bloco I + 30 Trânsito + 35 Bloco III', 'gabarito comentado item a item'],
   terceiro=('LEI SECA', ['CTB completo + Anexo I (conceitos e definições)', 'Lei 5.970 • CF, arts. 5º e 144 • carreira de PRF', 'Leis 5.553 e 12.037 • Decreto 1.655 • texto oficial'])),
 'inss-tecnico-do-seguro-social-2026': dict(sim_t1='SIMULADOS', sigla='INSS', cobre='INSTITUTO NACIONAL DO SEGURO SOCIAL • PRÉ-EDITAL', ed='BASE: EDITAL Nº 1/2022 • CEBRASPE', lomb=['INSS', 'TÉCNICO', 'PRÉ-EDITAL'],
   completa=('INSS', 'TÉCNICO DO SEGURO SOCIAL', ['Pré-edital • 2.484 questões comentadas • Certo ou Errado', 'Seguridade • RGPS • Custeio • Benefícios • EC 103/2019', 'LOAS e BPC • Ética • Direito • Informática • Português']),
   simulados=['2 simulados de 120 itens Certo ou Errado • modelo Cebraspe', '50 Conhecimentos Básicos + 70 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEGISLAÇÃO', ['Leis 8.212 e 8.213/1991 • EC 103/2019 • LC 142/2013', 'LOAS (Lei 8.742/1993) • seguro-defeso', 'Código de Ética (Decreto 1.171/1994) • texto oficial'])),
 'camara-santa-helena-de-goias-analista-legislativo-2027': dict(sim_t1='SIMULADOS', sigla='ANALISTA LEGISLATIVO', cobre='CÂMARA DE SANTA HELENA DE GOIÁS • 2027', ed='CONCURSO Nº 01/2026 • ITAME', lomb=['CÂMARA DE', 'SANTA HELENA', 'ANALISTA • 2027'],
   completa=('ANALISTA', 'LEGISLATIVO', ['Nível superior • 1.787 questões comentadas', 'Constituição e Município • Técnica legislativa • LINDB', 'AFO e LRF • Licitações • Controle e TCM-GO • Legislação']),
   simulados=['2 simulados de 40 questões • 4 alternativas', 'Específicos e Legislação: 10 questões, peso 3', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Lei Orgânica e Regimento Interno', 'Estatuto (Lei 1.664/1992)', 'Leis 3.207 e 3.208/2023 da Câmara']))
,
 'camara-santa-helena-de-goias-tecnico-legislativo-2027': dict(sim_t1='SIMULADOS', sigla='TÉC. LEGISLATIVO', cobre='CÂMARA DE SANTA HELENA DE GOIÁS • 2027', ed='CONCURSO Nº 01/2026 • ITAME', lomb=['CÂMARA DE', 'SANTA HELENA', 'TÉC. LEGISLATIVO • 2027'],
   completa=('TÉCNICO', 'LEGISLATIVO', ['Agente Administrativo incluso • 1.204 questões comentadas', 'Português • Matemática • Informática • Santa Helena', 'Processo legislativo • Arquivo • Orçamento • LAI e LGPD']),
   simulados=['2 simulados de 35 questões • 4 alternativas', 'Específicos e Legislação: 10 questões, peso 3', 'gabarito comentado questão a questão'],
   terceiro=('LEGISLAÇÃO', ['Lei Orgânica e Regimento Interno', 'Estatuto (Lei 1.664/1992)', 'Leis 3.207 e 3.208/2023 da Câmara']))
,
 'conhecimentos-pedagogicos-professor': dict(sim_t1='SIMULADOS', sigla='PEDAGOGIA', cobre='CONCURSOS DE PROFESSOR • PEDAGOGO • COORDENADOR • DIRETOR', ed='LEGISLAÇÃO VIGENTE • NOVO PNE', lomb=['CONHECIMENTOS', 'PEDAGÓGICOS', 'PROFESSOR'],
   completa=('CONHECIMENTOS', 'PEDAGÓGICOS', ['702 páginas • 1.519 questões comentadas • lei vigente', 'LDB • ECA • Constituição • novo PNE • BNCC • Fundeb', 'teóricos • didática • avaliação • alfabetização • inclusão • casos']),
   simulados=['2 simulados de 40 questões com gabarito comentado', 'múltipla escolha e itens de Certo ou Errado', '1.519 questões em 13 módulos de treino'],
   terceiro=('LEGISLAÇÃO', ['LDB (Lei nº 9.394/1996) na íntegra, redação vigente', 'Constituição, arts. 205 a 214 • ECA: educação e Conselho Tutelar', 'Lei Brasileira de Inclusão • Lei do Bullying (13.185/2015)'])),
 'receita-federal-auditor-fiscal-2027': dict(sim_t1='SIMULADOS', sigla='RECEITA FEDERAL', cobre='SECRETARIA ESPECIAL DA RECEITA FEDERAL DO BRASIL • PRÉ-EDITAL', ed='PROGRAMA PROVISÓRIO 2026 • FGV', lomb=['RECEITA FEDERAL', 'AUDITOR-FISCAL', 'PRÉ-EDITAL'],
   completa=('AUDITOR', 'FISCAL', ['Pré-edital • 4.315 questões comentadas • 5 alternativas', 'CTN • LC 225 • Reforma tributária • CBS • Aduaneira', 'Contabilidade • Auditoria • Comércio Internacional • Dados']),
   simulados=['2 simulados de 140 questões • modelo FGV', '80 Conhecimentos Básicos + 60 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E LEI SECA', ['2 questões de 30 pontos • critérios FGV', 'Questões-modelo: tributário e aduaneiro', 'CTN • PAF • LC 225 • Lei 9.430 • Reg. Aduaneiro'])),
 'receita-federal-analista-tributario-2027': dict(sim_t1='SIMULADOS', sigla='RECEITA FEDERAL', cobre='SECRETARIA ESPECIAL DA RECEITA FEDERAL DO BRASIL • PRÉ-EDITAL', ed='PROGRAMA PROVISÓRIO 2026 • FGV', lomb=['RECEITA FEDERAL', 'ANALISTA-TRIBUTÁRIO', 'PRÉ-EDITAL'],
   completa=('ANALISTA', 'TRIBUTÁRIO', ['Pré-edital • 4.028 questões comentadas • 5 alternativas', 'CTN • PAF • LC 225 • Reforma tributária • CBS', 'Legislação Tributária e Aduaneira • Contabilidade • Dados']),
   simulados=['2 simulados de 140 questões • modelo FGV', '86 Conhecimentos Básicos + 54 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E LEI SECA', ['1 questão de 30 pontos • critérios do edital', 'Questões-modelo comentadas: CTN e aduaneiro', 'CF tributária • CTN • PAF • LC 225 • Reg. Aduaneiro'])),
 'tjsp-oficial-de-justica-2027': dict(sim_t1='SIMULADOS', sigla='TJ-SP', cobre='TRIBUNAL DE JUSTIÇA DO ESTADO DE SÃO PAULO', ed='EDITAL Nº 01/2026 • VUNESP', lomb=['TJ-SP', 'OFICIAL', 'DE JUSTIÇA'],
   completa=('OFICIAL', 'DE JUSTIÇA', ['132 vagas • 2.465 questões comentadas • 5 alternativas', 'O oficial no CPC • hora certa • penhora • avaliação', 'Normas da Corregedoria • CPP • CP • Civil • LEF']),
   simulados=['2 simulados de 70 questões • modelo Vunesp', '15 Português + 40 Específicos + 15 Gerais', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E LEI SECA', ['2 questões discursivas • 0 a 40 pontos', 'Questões-modelo: hora certa e arrombamento', 'Artigos exatos do Anexo VIII do edital'])),
 'seduc-ma-professor-matematica-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'MATEMÁTICA'],
   completa=('PROFESSOR', 'MATEMÁTICA', ['Cargo 23 • 277 vagas • 2.056 questões comentadas', 'Funções • Polinômios • Geometria analítica • Probabilidade', 'Didática • Português • Maranhão • Informática • Redação FCC']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO FCC', ['Dissertativo-argumentativa • 20 a 30 linhas', 'Grade do edital: tema 7 + norma 3', 'Modelos comentados e temas para treinar'])),
 'seduc-ma-especialista-supervisao-escolar-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'SUPERVISÃO', 'ESCOLAR'],
   completa=('SUPERVISÃO', 'ESCOLAR', ['Cargo 10 • 170 vagas • 1.753 questões comentadas', 'Socioeducativo • SINASE • PIA • CRAS e CREAS', 'Fundamentos • Currículo • Avaliação • EJA • Inclusão']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E LEI SECA', ['Redação FCC • 20 a 30 linhas', 'ECA • Lei do Sinase • LOAS • LDB', 'Leis 13.257 e 13.431 • LBI'])),
 'seduc-ma-professor-aee-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'AEE'],
   completa=('PROFESSOR', 'AEE', ['Cargo 12 • 188 vagas • 2.175 questões comentadas', 'Estudo de caso • PAEE • Decreto 12.686/2025', 'Tecnologia assistiva • CAA • Libras • Braille • DUA']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E LEI SECA', ['Redação FCC • 20 a 30 linhas', 'Res. CNE/CEB 4/2009 • Decreto 12.686/2025', 'LDB • LBI • Lei 12.764 • Libras • Convenção'])),
 'seduc-ma-professor-biologia-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'BIOLOGIA'],
   completa=('PROFESSOR DE', 'BIOLOGIA', ['Cargo 13 • 167 vagas • 2.236 questões comentadas', 'Citologia • Evolução • Reprodução • Genética', 'Doenças • Fisiologia • Ecologia • Biomas']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E GENÉTICA', ['Redação FCC • 20 a 30 linhas', 'contas de genética resolvidas', 'Mendel • ABO e Rh • Hardy-Weinberg'])),
 'seduc-ma-professor-historia-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'HISTÓRIA'],
   completa=('PROFESSOR DE', 'HISTÓRIA', ['Cargo 18 • 163 vagas • 1.648 questões comentadas', 'Antiguidade • Idade Média e Moderna • África', 'Brasil Colônia, Império e República • Maranhão']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E MARANHÃO', ['Redação FCC • 20 a 30 linhas', 'Balaiada • quilombos • Alcântara', 'Bumba meu boi • tambor de crioula'])),
 'seduc-ma-professor-quimica-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'QUÍMICA'],
   completa=('PROFESSOR DE', 'QUÍMICA', ['Cargo 24 • 142 vagas • 2.251 questões comentadas', 'Átomo • Ligações • Gases • Soluções', 'Cinética e equilíbrio • Orgânica • Ensino']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E CÁLCULOS', ['Redação FCC • 20 a 30 linhas', 'gases, soluções e pH resolvidos', 'Química Verde • CTS • experimentação'])),
 'seduc-ma-professor-geografia-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'GEOGRAFIA'],
   completa=('PROFESSOR DE', 'GEOGRAFIA', ['Cargo 17 • 141 vagas • 2.512 questões comentadas', 'Cartografia • Natureza • Espaço mundial', 'Brasil • Maranhão • Ensino de Geografia']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E MARANHÃO', ['Redação FCC • 20 a 30 linhas', 'Lençóis • babaçu • MATOPIBA', 'Carajás • Itaqui • Golfão Maranhense'])),
 'seduc-ma-professor-fisica-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'FÍSICA'],
   completa=('PROFESSOR DE', 'FÍSICA', ['Cargo 16 • 123 vagas • 2.317 questões comentadas', 'Mecânica • Ondas • Fluidos • Termologia', 'Eletromagnetismo • Óptica • Física Moderna']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E CÁLCULOS', ['Redação FCC • 20 a 30 linhas', 'MHS, circuitos e lentes resolvidos', 'Astronomia • HFC • ensino de Física'])),
 'seduc-ma-professor-educacao-fisica-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'EDUCAÇÃO FÍSICA'], lomb_completa='PROFESSOR DE EDUCAÇÃO FÍSICA',
   completa=('PROFESSOR DE', 'EDUCAÇÃO FÍSICA', ['Cargo 14 • 118 vagas • 2.645 questões comentadas', 'BNCC • Abordagens • Metodologias', 'Esportes • Lutas • Danças • Saúde']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E CULTURA CORPORAL', ['Redação FCC • 20 a 30 linhas', 'Cultura corporal do Maranhão', 'Bumba meu boi • Capoeira • Tambor de crioula'])),
 'seduc-ma-professor-filosofia-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'FILOSOFIA'],
   completa=('PROFESSOR DE', 'FILOSOFIA', ['Cargo 15 • 102 vagas • 2.428 questões comentadas', 'Mito e razão • Ciência • Linguagem', 'Ética • Política • Estética • Ensino']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E FILÓSOFOS', ['Redação FCC • 20 a 30 linhas', 'Quem disse o quê: teses e obras', 'Metodologia do ensino de Filosofia'])),
 'seduc-ma-professor-arte-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'ARTE'],
   completa=('PROFESSOR DE', 'ARTE', ['Cargo 11 • 79 vagas • 2.306 questões comentadas', 'BNCC • Arte-educação • Linguagens', 'Cultura popular do MA • Século XX']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E ARTE-EDUCAÇÃO', ['Redação FCC • 20 a 30 linhas', 'Abordagem Triangular • leitura de imagens', 'Leis 10.639, 11.645 e 13.278'])),
 'seplan-ma-analista-financas-controle-2027': dict(sim_t1='SIMULADOS', sigla='SEPLAN-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEPLAN-MA', 'ANALISTA', 'FINANÇAS E CONTROLE'],
   completa=('ANALISTA', 'FINANÇAS E CONTROLE', ['Cargo 30 • 6 vagas • 2.662 questões comentadas', 'Auditoria, Controle Interno e COSO', 'Contabilidade, LRF e Redação']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['CF, arts. 165 a 169', 'LRF e Lei nº 4.320/1964', 'Constituição do Maranhão'])),
 'seplan-ma-analista-planejamento-orcamento-2027': dict(sim_t1='SIMULADOS', sigla='SEPLAN-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEPLAN-MA', 'ANALISTA', 'PLANEJAMENTO E ORÇAMENTO'],
   completa=('ANALISTA', 'PLANEJAMENTO E ORÇAMENTO', ['Cargo 29 • 5 vagas • 1.979 questões comentadas', 'PPA, Orçamento, LRF e Maranhão 2050', 'Constituição do Maranhão e Redação']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['CF, arts. 165 a 169', 'LRF, Lei nº 4.320/1964 e LAI', 'Constituição do Maranhão'])),
 'seplan-ma-especialista-em-gestao-publica-2027': dict(sim_t1='SIMULADOS', sigla='SEPLAN-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEPLAN-MA', 'ESPECIALISTA', 'GESTÃO PÚBLICA'],
   completa=('ESPECIALISTA', 'GESTÃO PÚBLICA', ['Cargo 28 • 8 vagas • 1.807 questões comentadas', 'Políticas Públicas, Planejamento e Projetos', 'Orçamento, LRF e Redação']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['CF, arts. 165 a 169', 'LRF e Lei nº 4.320/1964', 'Decreto nº 39.336/2013'])),
 'stc-ma-auditor-area-geral-2027': dict(sim_t1='SIMULADOS', sigla='STC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['STC-MA', 'AUDITOR', 'ÁREA GERAL'],
   completa=('AUDITOR', 'ÁREA GERAL', ['Cargo 31 • 14 vagas • 2.549 questões comentadas', 'Auditoria, Contabilidade Pública e LRF', 'Controle, Transparência e Estudo de Caso']),
   simulados=['2 simulados de 80 questões • 5 alternativas', '30 Conhecimentos Gerais + 50 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['LRF e Lei nº 4.320/1964', 'Lei nº 14.133/2021 completa', 'Improbidade, Anticorrupção e LAI'])),
 'sead-ma-tecnico-em-contabilidade-2027': dict(sim_t1='SIMULADOS', sigla='SEAD-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEAD-MA', 'TÉCNICO EM', 'CONTABILIDADE'],
   completa=('TÉCNICO EM', 'CONTABILIDADE', ['Cargo 42 • 13 vagas • 2.034 questões comentadas', 'Contabilidade Geral e Pública', 'Orçamento Público e AFO']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['CF, arts. 163 a 169', 'LRF e Lei nº 4.320/1964', 'Constituição do Maranhão'])),
 'sead-ma-assistente-de-administracao-2027': dict(sim_t1='SIMULADOS', sigla='SEAD-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEAD-MA', 'ASSISTENTE', 'ADMINISTRAÇÃO'],
   completa=('ASSISTENTE DE', 'ADMINISTRAÇÃO', ['Cargo 35 • 30 vagas • 1.675 questões comentadas', 'Administração, LRF e Lei nº 4.320/1964', 'Materiais, Licitações e Gestão de Pessoas']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['Lei nº 14.133/2021 completa', 'Lei nº 4.320/1964 e LRF', 'LGPD em texto vigente'])),
 'detran-ma-analista-de-transito-2027': dict(sim_t1='SIMULADOS', sigla='DETRAN-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['DETRAN-MA', 'ANALISTA', 'TRÂNSITO'],
   completa=('ANALISTA DE', 'TRÂNSITO', ['Cargo 4 • 30 vagas • 2.403 questões comentadas', 'CTB e resoluções do CONTRAN vigentes', 'Lei nº 14.133/2021 • Redação FCC']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['Código de Trânsito Brasileiro e Anexo I', 'Lei nº 14.133/2021 completa', 'LGPD em texto vigente'])),
 'sema-ma-tecnico-ambiental-2027': dict(sim_t1='SIMULADOS', sigla='SEMA-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['SEMA-MA', 'TÉCNICO', 'AMBIENTAL'],
   completa=('TÉCNICO', 'AMBIENTAL', ['Cargo 39 • 35 vagas • 1.902 questões comentadas', 'Licenciamento (Lei 15.190) • Fiscalização', 'Água • Saneamento • Ar • Monitoramento']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA AMBIENTAL', ['20 normas em texto vigente', 'PNMA, LC 140, Lei 15.190, Lei 9.605', 'Conama 357, 430 e 506 • PNRS'])),
 'sema-ma-analista-ambiental-engenheiro-florestal-2027': dict(sim_t1='SIMULADOS', sigla='SEMA-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['SEMA-MA', 'ANALISTA', 'ENG. FLORESTAL'],
   completa=('ENGENHEIRO', 'FLORESTAL', ['Analista Ambiental • Cargo 13 • 14 vagas', 'Código Florestal • Manejo • Inventário', 'UCs • PRAD • PSA • Fogo • 2.018 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA FLORESTAL', ['20 normas em texto vigente', 'Código Florestal • Mata Atlântica • SNUC', 'Lei 15.190 • PSA • Lei 14.944 (fogo)'])),
 'sema-ma-analista-ambiental-engenheiro-agronomo-2027': dict(sim_t1='SIMULADOS', sigla='SEMA-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['SEMA-MA', 'ANALISTA', 'ENG. AGRÔNOMO'],
   completa=('ENGENHEIRO', 'AGRÔNOMO', ['Analista Ambiental • Cargo 9 • 9 vagas', 'Código Florestal e STJ • Solos • Agrotóxicos', 'Risco • UCs • Pecuária • 2.116 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA AMBIENTAL', ['20 normas em texto vigente', 'Código Florestal • Lei 15.190 • SNUC', 'Águas • Agrotóxicos • Portaria SEMA 380'])),
 'camara-dos-deputados-analista-legislativo-jornalismo-2027': dict(sim_t1='SIMULADOS', sigla='CÂMARA', cobre='CÂMARA DOS DEPUTADOS • ANALISTA LEGISLATIVO', ed='EDITAL Nº 1/2026 • CEBRASPE', lomb=['CÂMARA', 'ANALISTA', 'JORNALISMO'],
   completa=('ANALISTA LEGISLATIVO', 'JORNALISMO', ['Cargo 2 • 12 vagas • R$ 32.070,88', 'Comunicação Social • Jornalismo', 'Regimentos • Processo legislativo • 2.741 questões']),
   simulados=['2 simulados de 180 itens • Certo ou Errado', 'P1 com 90 Básicos + P2 com 90 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA', ['23 normas em texto vigente', 'Regimento Interno • Regimento Comum', 'Ato da Mesa 218 • DL 972 • LRF • Lei 4.320'])),
 'camara-dos-deputados-analista-legislativo-divulgacao-institucional-2027': dict(sim_t1='SIMULADOS', sigla='CÂMARA', cobre='CÂMARA DOS DEPUTADOS • ANALISTA LEGISLATIVO', ed='EDITAL Nº 1/2026 • CEBRASPE', lomb=['CÂMARA', 'DIVULGAÇÃO', 'INSTITUCIONAL'],
   completa=('DIVULGAÇÃO', 'INSTITUCIONAL', ['Cargo 1 • 4 vagas • R$ 32.070,88', 'Publicidade • Mídia • Marketing • Marca', 'Regimentos • Processo legislativo • 2.849 questões']),
   simulados=['2 simulados de 180 itens • Certo ou Errado', 'P1 com 90 Básicos + P2 com 90 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA', ['23 normas em texto vigente', 'Regimento Interno • Regimento Comum', 'Lei 12.232 • Lei 4.680 • CDC'])),
 'camara-dos-deputados-analista-legislativo-relacoes-publicas-2027': dict(sim_t1='SIMULADOS', sigla='CÂMARA', cobre='CÂMARA DOS DEPUTADOS • ANALISTA LEGISLATIVO', ed='EDITAL Nº 1/2026 • CEBRASPE', lomb=['CÂMARA', 'RELAÇÕES', 'PÚBLICAS'],
   completa=('RELAÇÕES', 'PÚBLICAS', ['Cargo 3 • 4 vagas • R$ 32.070,88', 'Cerimonial • Precedência • Eventos', 'Regimentos • Processo legislativo • 2.849 questões']),
   simulados=['2 simulados de 180 itens • Certo ou Errado', 'P1 com 90 Básicos + P2 com 90 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA', ['23 normas em texto vigente', 'Regimento Interno • Regimento Comum', 'Decreto 70.274 • Lei 5.700 • Atos da Mesa'])),
 'camara-dos-deputados-analista-legislativo-registro-e-redacao-2027': dict(sim_t1='SIMULADOS', sigla='CÂMARA', cobre='CÂMARA DOS DEPUTADOS • ANALISTA LEGISLATIVO', ed='EDITAL Nº 1/2026 • CEBRASPE', lomb=['CÂMARA', 'REGISTRO', 'E REDAÇÃO'],
   completa=('REGISTRO', 'E REDAÇÃO', ['Cargo 11 • 25 vagas • R$ 32.070,88', 'Regimentos • Processo legislativo', 'Linguística • Transcrição e IA • 2.669 questões']),
   simulados=['2 simulados de 180 itens • Certo ou Errado', 'P1 com 90 Básicos + P2 com 90 Específicos', 'gabarito comentado item a item'],
   terceiro=('LEI SECA', ['13 normas em texto vigente', 'Regimento Interno • Regimento Comum', 'Constituição • LC 95 • Lei 14.133 • LAI'])),
 'sema-ma-analista-ambiental-biologo-2027': dict(sim_t1='SIMULADOS', sigla='SEMA-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['SEMA-MA', 'ANALISTA', 'BIÓLOGO'],
   completa=('ANALISTA AMBIENTAL', 'BIÓLOGO', ['Cargo 7 • 9 vagas • R$ 6.046,56', 'Fauna • Ecologia • Ecotoxicologia', 'Limnologia • UCs • 2.219 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA AMBIENTAL', ['21 normas em texto vigente', 'Lei 5.197 • Lei 9.605 • Decreto 6.514', 'SNUC • Código Florestal • Conama 357/430'])),
 'iprev-ma-tecnico-previdenciario-2027': dict(sim_t1='SIMULADOS', sigla='IPREV-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['IPREV-MA', 'TÉCNICO', 'PREVIDENCIÁRIO'],
   completa=('TÉCNICO', 'PREVIDENCIÁRIO', ['Cargo 38 • Nível médio • FCC', 'RGPS • RPPS • EC nº 103', 'Estatuto MA • Orçamento • 2.391 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA PREVIDENCIÁRIA', ['11 normas em texto vigente', 'CF, EC nº 103, Lei nº 9.717', 'LCs 108 e 109 • Lei nº 6.107/MA'])),
 'fase-ma-especialista-socioeducativo-terapia-ocupacional-2027': dict(sim_t1='SIMULADOS', sigla='FASE-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['FASE-MA', 'ESPECIALISTA', 'TERAPIA OCUP.'],
   completa=('ESPECIALISTA', 'TERAPIA OCUPACIONAL', ['Socioeducativo • Cargo 34 • FCC', 'ECA • SINASE • TO Social • PIA', 'RAPS • COFFITO • 1.797 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA SOCIOEDUCATIVA', ['15 normas em texto vigente', 'ECA, SINASE, Lei nº 10.216', 'DL 938 • Lei nº 6.316 • COFFITO 425'])),
 'fase-ma-especialista-socioeducativo-pedagogia-2027': dict(sim_t1='SIMULADOS', sigla='FASE-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['FASE-MA', 'ESPECIALISTA', 'PEDAGOGIA'],
   completa=('ESPECIALISTA', 'PEDAGOGIA', ['Socioeducativo • Cargo 31 • 14 vagas', 'ECA • SINASE • Pedagogia social', 'Ações formativas • EaD • 2.090 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA SOCIOEDUCATIVA', ['17 normas em texto vigente', 'ECA, SINASE, LDB, PNE', 'CNE/CEB 3 • Lei nº 9.795 • Decreto nº 9.579'])),
 'fase-ma-especialista-socioeducativo-enfermagem-2027': dict(sim_t1='SIMULADOS', sigla='FASE-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['FASE-MA', 'ESPECIALISTA', 'ENFERMAGEM'],
   completa=('ESPECIALISTA', 'ENFERMAGEM', ['Socioeducativo • Cargo 28 • 15 vagas', 'ECA • SINASE • Ética • SUS', 'Farmacologia • Saúde mental • 1.945 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA SOCIOEDUCATIVA', ['19 normas em texto vigente', 'ECA, SINASE, Lei nº 7.498, Cofen', 'SUS • PNAISARI • Lei nº 10.216'])),
 'fase-ma-especialista-socioeducativo-direito-2027': dict(sim_t1='SIMULADOS', sigla='FASE-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['FASE-MA', 'ESPECIALISTA', 'DIREITO'],
   completa=('ESPECIALISTA', 'DIREITO', ['Socioeducativo • Cargo 25 • 15 vagas', 'ECA • SINASE • Constitucional', 'Administrativo • Processo Civil • 2.448 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA SOCIOEDUCATIVA', ['25 normas em texto vigente', 'ECA, SINASE, Estatuto do MA', 'Juizados • MS • ACP • Ação popular'])),
 'fase-ma-especialista-socioeducativo-servico-social-2027': dict(sim_t1='SIMULADOS', sigla='FASE-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['FASE-MA', 'ESPECIALISTA', 'SERVIÇO SOCIAL'],
   completa=('ESPECIALISTA', 'SERVIÇO SOCIAL', ['Socioeducativo • Cargo 33 • 21 vagas', 'ECA • SINASE • Lei 8.662 • CFESS', 'Direitos humanos • SUAS • 1.926 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA SOCIOEDUCATIVA', ['22 normas em texto vigente', 'ECA, SINASE, CONANDA 113 e 252', 'Lei 8.662 • CFESS • LOAS • SUS'])),
 'fase-ma-especialista-socioeducativo-psicologia-2027': dict(sim_t1='SIMULADOS', sigla='FASE-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['FASE-MA', 'ESPECIALISTA', 'PSICOLOGIA'],
   completa=('ESPECIALISTA', 'PSICOLOGIA', ['Socioeducativo • Cargo 32 • 21 vagas', 'ECA • SINASE • Documentos do CFP', 'Clínica • Saúde mental • 1.845 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA SOCIOEDUCATIVA', ['14 normas em texto vigente', 'ECA, SINASE, CONANDA 113 e 252', 'Código de Ética • CFP 06, 15 e 31'])),
 'aged-ma-engenheiro-florestal-2027': dict(sim_t1='SIMULADOS', sigla='AGED-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['AGED-MA', 'ENGENHEIRO', 'FLORESTAL'],
   completa=('ENGENHEIRO', 'FLORESTAL', ['Fiscal Estadual Agropecuário • Cargo 3', 'NIMF 15 • Pragas florestais • Viveiros', 'Código Florestal • 2.241 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA FLORESTAL E VEGETAL', ['37 normas em texto vigente', 'Lei 12.651, Decreto 24.114, Lei 10.711', 'Leis do MA • Portaria SEMA 380'])),
 'aged-ma-engenheiro-agronomo-2027': dict(sim_t1='SIMULADOS', sigla='AGED-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['AGED-MA', 'ENGENHEIRO', 'AGRÔNOMO'],
   completa=('ENGENHEIRO', 'AGRÔNOMO', ['Fiscal Estadual Agropecuário • Cargo 2 • 12 vagas', 'Defesa vegetal • Pragas • Sementes', 'Agrotóxicos • Leis do MA • 2.050 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA DA DEFESA VEGETAL', ['35 normas em texto vigente', 'Decreto 24.114, Lei 10.711, Lei 14.785', 'Leis 8.182 e 8.521 do MA • portarias AGED'])),
 'aged-ma-medico-veterinario-2027': dict(sim_t1='SIMULADOS', sigla='AGED-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['AGED-MA', 'MÉDICO', 'VETERINÁRIO'],
   completa=('MÉDICO', 'VETERINÁRIO', ['Fiscal Estadual Agropecuário • Cargo 1 • 32 vagas', 'Defesa sanitária • Programas • RIISPOA', 'Abate • Saúde pública • 2.024 questões']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA VETERINÁRIA', ['21 normas em texto vigente', 'RIISPOA, Leis 1.283 e 7.889, Lei 8.761', 'PNCEBT, PNEFA, raiva • Portaria 365'])),
 'aged-ma-tecnico-de-fiscalizacao-agropecuaria-2027': dict(sim_t1='SIMULADOS', sigla='AGED-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['AGED-MA', 'TÉCNICO', 'FISCALIZAÇÃO'],
   completa=('TÉCNICO DE FISCALIZAÇÃO', 'AGROPECUÁRIA', ['Cargo 35 • 50 vagas • 1.840 questões comentadas', 'Defesa animal e vegetal • GTA • PTV', 'Produção vegetal e animal • Agrotóxicos']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA DO ANEXO V', ['33 normas em texto vigente', 'Defesa animal, vegetal e agrotóxicos', 'GTA, PTV, CFO e Lei 14.785'])),
 'aged-ma-auxiliar-de-fiscalizacao-agropecuaria-2027': dict(sim_t1='SIMULADOS', sigla='AGED-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['AGED-MA', 'AUXILIAR', 'FISCALIZAÇÃO'],
   completa=('AUXILIAR DE FISCALIZAÇÃO', 'AGROPECUÁRIA', ['Cargo 36 • 37 vagas • 1.973 questões comentadas', 'Defesa animal • GTA e e-GTS • PTV', 'Gestão ambiental • Estatuto 6.107']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA DO ANEXO V', ['Defesa animal e vegetal em texto vigente', 'GTA, e-GTS e PTV', 'Estatuto dos Servidores (Lei 6.107)'])),
 'detran-ma-assistente-de-transito-2027': dict(sim_t1='SIMULADOS', sigla='DETRAN-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 02/2026 • FCC', lomb=['DETRAN-MA', 'ASSISTENTE', 'TRÂNSITO'],
   completa=('ASSISTENTE DE', 'TRÂNSITO', ['Cargo 37 • 55 vagas • 2.310 questões comentadas', 'CTB vigente • Tabela de infrações', 'Educação para o trânsito • Atendimento']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA DO CTB', ['Código de Trânsito Brasileiro completo', 'Anexo I: conceitos e definições', 'LGPD em texto vigente'])),
 'seduc-ma-professor-sociologia-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'SOCIOLOGIA'],
   completa=('PROFESSOR DE', 'SOCIOLOGIA', ['Cargo 26 • 76 vagas • 1.976 questões comentadas', 'Durkheim • Weber • Marx • Bourdieu', 'Antropologia • Desigualdades • Ensino']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E SOCIÓLOGOS', ['Redação FCC • 20 a 30 linhas', 'Quem disse o quê: conceitos e obras', 'Pensamento social brasileiro'])),
 'seduc-ma-professor-ingles-2026': dict(sim_t1='SIMULADOS', sigla='SEDUC-MA', cobre='CONCURSO UNIFICADO DO MARANHÃO • 2026', ed='EDITAL Nº 01/2026 • FCC', lomb=['SEDUC-MA', 'PROFESSOR', 'INGLÊS'],
   completa=('PROFESSOR DE', 'INGLÊS', ['Cargo 21 • 121 vagas • 2.937 questões comentadas', 'Leitura • Vocabulário • Tempos verbais', 'Modais • Voz passiva • Ensino de Inglês']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '20 Conhecimentos Gerais + 30 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E LEITURA', ['Redação FCC • 20 a 30 linhas', 'Textos originais em inglês no estilo FCC', 'Falsos cognatos • leitura crítica'])),
 'ministerio-saude-tecnico-analista-2026': dict(sim_t1='SIMULADOS', sigla='MINISTÉRIO DA SAÚDE', cobre='FUNDO NACIONAL DE SAÚDE • PROCESSO SELETIVO 2026', ed='EDITAL Nº 1/2026 • INSTITUTO AVALIA', lomb=['MINISTÉRIO', 'DA SAÚDE', 'TÉCNICO E ANALISTAS'],
   completa=('TÉCNICO E', 'ANALISTAS', ['Perfis 401 a 405 • mesma prova • 1.737 questões', 'Legislação do SUS: Lei 8.080 • Lei 8.142 • LC 141', 'Decretos 7.508 e 1.232 • Direito • Português • Lógica']),
   simulados=['2 simulados de 40 questões • 5 alternativas', '20 Conhecimentos Gerais + 20 Legislação do SUS', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA DO SUS', ['Lei 8.080 • Lei 8.142 • LC 141/2012', 'Decretos 7.508/2011 e 1.232/1994', 'Constituição • Leis 8.112, 8.745 e 13.460'])),
 'ministerio-saude-gestor-2026': dict(sim_t1='SIMULADOS', sigla='MINISTÉRIO DA SAÚDE', cobre='FUNDO NACIONAL DE SAÚDE • PROCESSO SELETIVO 2026', ed='EDITAL Nº 1/2026 • INSTITUTO AVALIA', lomb=['MINISTÉRIO', 'DA SAÚDE', 'GESTOR'],
   completa=('GESTOR', 'PERFIL 406', ['50 questões com pesos • 2.117 questões comentadas', 'Adm. Pública Federal • Finanças Públicas • LRF', 'Políticas Públicas • Legislação do SUS • Direito']),
   simulados=['2 simulados de 50 questões • 5 alternativas', 'ordem e pesos da Tabela 10.2 do edital', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['Lei 8.080 • Lei 8.142 • LC 141 • decretos', 'Decreto-Lei 200/1967 • LRF (LC 101/2000)', 'Constituição • Leis 8.112, 8.745 e 13.460'])),
 'pc-ac-oficial-investigador-2026': dict(sim_t1='SIMULADOS', sigla='PC-AC', cobre='POLÍCIA CIVIL DO ESTADO DO ACRE', ed='EDITAL Nº 001/2026 SEAD/PCAC • IDECAN', lomb=['PC-AC', 'OFICIAL', 'INVESTIGADOR'],
   completa=('OFICIAL', 'INVESTIGADOR', ['74 vagas • 2.650 questões comentadas', 'Análise de dados • Contabilidade • Estatística • TI', 'Arquivologia • Direito • Realidade do Acre']),
   simulados=['2 simulados de 100 questões • 5 alternativas', '24 Básicos + 16 Jurídicos + 60 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO E LEI SECA', ['Redação técnica • 20 a 30 linhas', 'Lei 14.735/2023 • LC 129/2004 (AC)', 'CP • CPP • Leis 9.455, 12.037 e 13.869'])),
 'sp-aguas-especialista-gestao-recursos-hidricos-2026': dict(sim_t1='SIMULADOS', sigla='SP ÁGUAS', cobre='AGÊNCIA DE ÁGUAS DO ESTADO DE SÃO PAULO', ed='EDITAL Nº 01/2026 • FGV', lomb=['SP ÁGUAS', 'ESPECIALISTA', 'REC. HÍDRICOS'],
   completa=('ESPECIALISTA', 'RECURSOS HÍDRICOS', ['77 vagas • 2.430 questões comentadas', 'Hidrologia • Hidráulica • Barragens • Aquíferos', 'Gestão integrada • Qualidade da água • Geoprocessamento']),
   simulados=['2 simulados de 70 questões • 5 alternativas', '20 Gerais + 50 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E LEI SECA', ['2 questões de 40 linhas • 6 modelos', 'Leis 9.433/1997 e 7.663/1991 • LC 1.413/2024', 'Lei 12.334/2010 • Res. CNRH 241/2024'])),
 'sp-aguas-especialista-gestao-ambiental-2026': dict(sim_t1='SIMULADOS', sigla='SP ÁGUAS', cobre='AGÊNCIA DE ÁGUAS DO ESTADO DE SÃO PAULO', ed='EDITAL Nº 01/2026 • FGV', lomb=['SP ÁGUAS', 'ESPECIALISTA', 'GESTÃO AMBIENTAL'],
   completa=('ESPECIALISTA', 'GESTÃO AMBIENTAL', ['59 vagas • 2.741 questões comentadas', 'Política ambiental • APP e mananciais • CONAMA 357', 'Crimes ambientais • Resíduos • Hidrologia e clima']),
   simulados=['2 simulados de 70 questões • 5 alternativas', '20 Gerais + 50 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('DISCURSIVA E LEI SECA', ['2 questões de 40 linhas • 7 modelos', 'Leis 6.938, 9.605, 12.305 e 12.651', 'LC 140/2011 • Lei 9.433 • leis paulistas'])),
 'jandira-professor-peb-i-2027': dict(sim_t1='SIMULADOS', sigla='JANDIRA', cobre='PREFEITURA DE JANDIRA • SP', ed='EDITAL Nº 4/2026 • VUNESP', lomb=['JANDIRA', 'PROFESSOR', 'PEB I'],
   completa=('PROFESSOR PEB I', 'EDUCAÇÃO INFANTIL E ANOS INICIAIS', ['175 vagas • 914 questões comentadas', 'Bibliografia do edital • BNCC • ODS', 'Relações étnico-raciais • Temática indígena']),
   simulados=['2 simulados de 50 questões • 5 alternativas', '10 Português + 10 Mat + 5 Étnico-raciais + 25 Pedagógicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['CF arts. 205 a 214 • ECA • LDB', 'Res. CNE/CEB nº 7/2010', 'Res. CNE/CP nº 1/2004'])),
 'jandira-monitor-educacao-basica-2027': dict(sim_t1='SIMULADOS', sigla='JANDIRA', cobre='PREFEITURA DE JANDIRA • SP', ed='EDITAL Nº 4/2026 • VUNESP', lomb=['JANDIRA', 'MONITOR', 'EDUCAÇÃO BÁSICA'],
   completa=('MONITOR', 'DE EDUCAÇÃO BÁSICA', ['200 vagas • 938 questões comentadas', 'Rotina, segurança e primeiros socorros', 'Inclusão • Bullying • Desenvolvimento infantil']),
   simulados=['2 simulados de 40 questões • 5 alternativas', '10 Português + 5 Mat + 5 Étnico-raciais + 20 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['CF • ECA • LDB', 'Estatuto da Pessoa com Deficiência', 'Lei do Bullying • CTB (escolares)'])),
 'jandira-atendente-desenvolvimento-educacional-2027': dict(sim_t1='SIMULADOS', sigla='JANDIRA', cobre='PREFEITURA DE JANDIRA • SP', ed='EDITAL Nº 4/2026 • VUNESP', lomb=['JANDIRA', 'ATENDENTE', 'DESENV. EDUCACIONAL'],
   completa=('ATENDENTE', 'DE DESENVOLVIMENTO EDUCACIONAL', ['100 vagas • 969 questões comentadas', 'Creche e rotina • Higiene e assepsia', 'Inclusão • Profissional de apoio escolar']),
   simulados=['2 simulados de 40 questões • 5 alternativas', '10 Português + 5 Mat + 5 Étnico-raciais + 20 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REVISÃO', ['revisão rápida de cada módulo', 'plano de 8 semanas até a prova', 'audiobook: 8 capítulos + resumo'])),
 'santa-luzia-mg-professor-peb-ii-2027': dict(sim_t1='SIMULADOS', sigla='SANTA LUZIA', cobre='PREFEITURA DE SANTA LUZIA • MG', ed='EDITAL Nº 01/2026 • COTEC/FADENOR', lomb=['SANTA LUZIA', 'PROFESSOR', 'PEB II'],
   completa=('PROFESSOR PEB II', 'EDUCAÇÃO INFANTIL E ANOS INICIAIS', ['156 vagas • 1.093 questões comentadas', 'Educação Infantil • Alfabetização • AEE', 'LDB • PNE • BNCC • leis de Santa Luzia']),
   simulados=['2 simulados de 40 questões • 5 alternativas', '20 Específicos + 5 Port + 5 RL + 5 Info + 5 Leg', 'gabarito comentado questão a questão'],
   terceiro=('REVISÃO', ['revisão rápida de cada módulo', 'roteiro de estudos semana a semana', 'audiobook: 8 capítulos + resumo'])),
 'sme-sao-joao-de-meriti-professor-ii-2026': dict(sim_t1='SIMULADOS', sigla='SÃO JOÃO DE MERITI', cobre='PREFEITURA DE SÃO JOÃO DE MERITI • RJ', ed='EDITAL Nº 01/2026 • IBAM', lomb=['SÃO JOÃO', 'DE MERITI', 'PROFESSOR II'],
   completa=('PROFESSOR II', 'EDUCAÇÃO INFANTIL E ANOS INICIAIS', ['400 vagas • 2.289 questões comentadas', 'Específicos completos • PNE 2026 • LDB e ECA', 'Lei Orgânica e Município • Redação IBAM']),
   simulados=['2 simulados de 40 questões • 4 alternativas', '20 Específicos + 10 Português + 10 Legislação', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO IBAM E LEI SECA', ['25 a 30 linhas • critérios do edital', 'redações-modelo comentadas', 'LDB, ECA, LBI, PNE 2026 e Lei Orgânica'])),
 'sme-sao-joao-de-meriti-professor-ii-mediador-2026': dict(sim_t1='SIMULADOS', sigla='SÃO JOÃO DE MERITI', cobre='PREFEITURA DE SÃO JOÃO DE MERITI • RJ', ed='EDITAL Nº 01/2026 • IBAM', lomb=['SÃO JOÃO', 'DE MERITI', 'MEDIADOR'],
   completa=('PROFESSOR II', 'MEDIADOR', ['100 vagas • 2.322 questões comentadas', 'Educação Especial • AEE • adaptações e DUA', 'Tecnologia assistiva • CAA, Libras e Braille']),
   simulados=['2 simulados de 40 questões • 4 alternativas', '20 Específicos + 10 Português + 10 Legislação', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO IBAM E LEI SECA', ['25 a 30 linhas • critérios do edital', 'Lei 12.764 • Lei 14.254 • Libras', 'Convenção da ONU • LBI • Decreto 12.686'])),
 'guarda-municipal-sao-goncalo-2026': dict(sim_t1='SIMULADOS', sigla='GCM SÃO GONÇALO', cobre='PREFEITURA DE SÃO GONÇALO • RJ', ed='EDITAL Nº 001/PMSG/2026 • SELECON', lomb=['GCM', 'SÃO GONÇALO', 'GUARDA MUNICIPAL'],
   completa=('GUARDA', 'MUNICIPAL', ['100 vagas • 2.359 questões comentadas • 4 alternativas', 'Lei 1.625/2026 • Lei 1.416/2022 • Estatuto das Guardas', 'Penal • Leg. Extravagante • Português • Informática']),
   simulados=['2 simulados de 80 questões • 4 alternativas', '60 questões gerais + 20 Específicos (peso 2)', 'gabarito comentado questão a questão'],
   terceiro=('LEI SECA', ['Leis 1.625/2026 e 1.416/2022 na íntegra', 'Lei 13.022 • Susp • Constituição do RJ', 'CF • CP • CPP • leis penais especiais • CTB'])),
 'guarda-civil-municipal-angra-dos-reis-2026': dict(sim_t1='SIMULADOS', sigla='GCM ANGRA DOS REIS', cobre='PREFEITURA DE ANGRA DOS REIS • RJ', ed='EDITAL Nº 01/2026 • IDIB', lomb=['GCM', 'ANGRA DOS REIS', 'GUARDA CIVIL'],
   completa=('GUARDA CIVIL', 'MUNICIPAL', ['200 vagas • 2.172 questões comentadas • 5 alternativas', 'Lei da GCMAR • Estatuto das Guardas • Setor nuclear', 'Direitos Humanos • Penal • CTB • ECA • Português • RLM']),
   simulados=['2 simulados de 60 questões • 5 alternativas', '40 Conhecimentos Gerais + 20 Específicos', 'gabarito comentado questão a questão'],
   terceiro=('REDAÇÃO IDIB E LEI SECA', ['20 a 30 linhas • critérios do edital', 'Lei 2.872/2012 • Lei 13.022 • Portaria 855', 'CF • CP • CPP • CTB • CONTRAN 996 • ECA'])),
}

# Produtos avulsos de simulados: UMA capa no mesmo molde (capa-<slug>-3d.png), com os números do próprio produto.
AVULSO = {
 'simulados-aparecida-de-goiania-pe1-pedagogia-2026': dict(t1='5 SIMULADOS', t2='PE-I', cobre='PREFEITURA DE APARECIDA DE GOIÂNIA • 2026',
   caixa='CADERNO DE SIMULADOS — INSTITUTO VERBENA/UFG',
   linhas=['5 provas completas e inéditas • 50 questões cada • 250 questões', 'distribuição e pesos do edital • cartão-resposta para marcar', 'gabarito rápido e resolução comentada de cada questão'],
   lomb='SIMULADOS • PE-I', lomb3=['APARECIDA', 'DE GOIÂNIA', 'PE-I • 2026']),
}

def main(slugs):
    out = ROOT / 'public/assets'
    for slug in slugs:
        if slug in AVULSO:
            a = AVULSO[slug]
            gerar(a['t1'], a['t2'], a['cobre'], a['caixa'], a['linhas'], a['lomb'], a['lomb3'], out / f'capa-{slug}-3d.png')
            continue
        s = SPEC[slug]
        if s['completa']:
            t1, t2, ln = s['completa']
            gerar(t1, t2, s['cobre'], 'EDIÇÃO COMPLETA — ' + s['ed'], ln, s.get('lomb_completa') or (f"{t1} • {t2}" if len(f"{t1} • {t2}") < 26 else t1), s['lomb'], out / f'capa-{slug}-completa-3d.png')
        st = s.get('sim_t1', 'SIMULADOS')
        gerar(st, s['sigla'], s['cobre'], f'CADERNO DE {st} — ' + s['ed'], s['simulados'], f'{st} • ' + s['sigla'], s['lomb'], out / f'capa-{slug}-simulados-3d.png')
        t3, ln3 = s['terceiro']
        gerar(t3, s['sigla'], s['cobre'], f'CADERNO DE {t3} — ' + s['ed'], ln3, f'{t3} • ' + s['sigla'], s['lomb'], out / f'capa-{slug}-terceiro-3d.png')

if __name__ == '__main__':
    main(sys.argv[1:] or list(SPEC) + list(AVULSO))
