#!/usr/bin/env python3
"""
Trilha Aprova — 6 anúncios do próprio portal (house ads), HyperFrames + GSAP, SEM SOM, 8 s em loop, 30 fps.
Cada anúncio sai em 2 formatos: wide 1280x720 (faixa entre seções) e vertical 720x1280 (coluna lateral).
Fundo com pessoas REAIS (Mixkit Stock Video Free License — uso comercial, sem atribuição obrigatória);
os clipes são baixados dentro do Kaggle (nada pesado no Mac). Fatos e preços conferidos no site em 04/12/2026.

Uso: python3 ops/house-ads/gerar.py → ads/<slug>-<variante>/index.html + ads_manifest.json
Render: workflow .github/workflows/render-house-ads.yml (GitHub Actions) → public/ads/
"""
from __future__ import annotations

import html
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT
SHARED_SRC = ROOT / "shared"   # InterDisplay, Roboto Flex, JetBrains Mono (OFL) e GSAP

C = {"navy": "#08284F", "deep": "#041A35", "gold": "#E1BD61", "gold2": "#F3D887", "cream": "#FBF8F1",
     "sand": "#F1E6CE", "teal": "#15756E", "terra": "#C8552E", "ink": "#0B1626", "grid": "#DED4BE"}

MIX = "https://assets.mixkit.co/videos/{i}/{i}-720.mp4"
ADS = [
    {
        "slug": "apostila-audiobook", "href": "/apostilas-para-concurso",
        "clip": {"id": 99899, "url": "https://assets.mixkit.co/active_storage/video_items/99899/1717706085/99899-video-720.mp4",
                 "page": "https://mixkit.co/free-stock-video/a-young-man-fits-his-sleek-modern-headphones-and-starts-99899/"},
        "pos": "50% 40%",
        "eyebrow": "APOSTILA COMPLETA + AUDIOBOOK",
        "h1": ["ESTUDE LENDO", "E OUVINDO", "NO CAMINHO."], "gold": 1,
        "sub": "PDF completo do seu concurso, feito pelo edital, com audiobook incluso.",
        "s2": "COMO FUNCIONA",
        "steps": [("01", "ESCOLHA O CONCURSO", "Apostilas para concursos de todo o Brasil"),
                  ("02", "CHECKOUT SEGURO", "Pagamento único, sem mensalidade"),
                  ("03", "ACESSO NA HORA", "PDF + audiobook na sua área do aluno")],
        "big": "A PARTIR DE R$\u00a015,90", "price": "PAGAMENTO ÚNICO · SEM MENSALIDADE",
        "bullets": ["PDF completo", "Audiobook incluso", "Simulados com gabarito"],
        "cta": "VER APOSTILAS →", "url": "concursotrilhaaprova.online/apostilas-para-concurso",
    },
    {
        "slug": "correcao-redacao", "href": "/apostilas/curso-redacao-concursos-2026",
        "clip": {"id": 42655, "url": MIX.format(i=42655), "page": "https://mixkit.co/free-stock-video/a-woman-writing-in-her-spiral-notebook-42655/"},
        "pos": "50% 50%",
        "eyebrow": "CURSO DE REDAÇÃO + CORREÇÃO COM IA",
        "h1": ["MANDE A FOTO", "DA REDAÇÃO.", "RECEBA A NOTA."], "gold": 2,
        "sub": "Nota por critério, erros com a correção e versão reescrita em menos de um minuto.",
        "s2": "COMO A CORREÇÃO FUNCIONA",
        "steps": [("01", "FOTO, PDF OU TEXTO", "Redação escrita à mão também vale"),
                  ("02", "NOTA POR CRITÉRIO", "Cada erro apontado com a correção"),
                  ("03", "VERSÃO REESCRITA", "Baixe em Word e treine de novo")],
        "big": "R$\u00a045,99", "price": "CURSO + AUDIOBOOK + 60 CORREÇÕES",
        "bullets": ["Curso completo", "Audiobook", "60 correções com IA"],
        "cta": "QUERO CORRIGIR →", "url": "concursotrilhaaprova.online/apostilas/curso-redacao-concursos-2026",
    },
    {
        "slug": "caderno-de-erros", "href": "/ferramentas/caderno-de-erros",
        "clip": {"id": 50126, "url": MIX.format(i=50126), "page": "https://mixkit.co/free-stock-video/a-young-student-wearing-a-hoodie-hilight-texts-on-a-50126/"},
        "pos": "50% 50%",
        "eyebrow": "CADERNO DE ERROS · GRÁTIS",
        "h1": ["O QUE VOCÊ ERROU", "VOLTA ANTES", "DE VOCÊ ESQUECER."], "gold": 1,
        "sub": "Registre a questão e o motivo do erro: a revisão fica agendada para você.",
        "s2": "COMO O CADERNO FUNCIONA",
        "steps": [("01", "REGISTRE O ERRO", "Questão, matéria e o motivo"),
                  ("02", "REVISÃO AGENDADA", "A questão volta no dia certo"),
                  ("03", "ACHE O PADRÃO", "Conteúdo ou leitura do enunciado?")],
        "big": "GRÁTIS NO SEU APARELHO", "price": "EM TODOS OS APARELHOS NO TRILHA PLUS · R$\u00a024,90/MÊS",
        "bullets": ["Revisão agendada", "Funciona no celular", "Salvo no navegador"],
        "cta": "ABRIR O CADERNO →", "url": "concursotrilhaaprova.online/ferramentas/caderno-de-erros",
    },
    {
        "slug": "cronograma-edital", "href": "/ferramentas/cronograma-de-estudos",
        "clip": {"id": 50109, "url": MIX.format(i=50109), "page": "https://mixkit.co/free-stock-video/a-student-making-notes-and-mathematical-charts-on-the-notebook-50109/"},
        "pos": "50% 50%",
        "eyebrow": "CRONOGRAMA + EDITAL VERTICALIZADO",
        "h1": ["SEU TEMPO", "DIVIDIDO PELO", "PESO DO EDITAL."], "gold": 2,
        "sub": "Diga suas horas da semana e receba a divisão; cole o edital e ele vira checklist.",
        "s2": "EM 3 PASSOS",
        "steps": [("01", "MATÉRIAS E PESOS", "Questões e peso de cada disciplina"),
                  ("02", "HORAS DA SEMANA", "Mais tempo para o que vale mais ponto"),
                  ("03", "EDITAL EM CHECKLIST", "Marque o que já estudou")],
        "big": "GRÁTIS E SEM CADASTRO", "price": "CRONOGRAMA · EDITAL VERTICALIZADO",
        "bullets": ["Pelo peso do edital", "Checklist numerado", "Barra de progresso"],
        "cta": "MONTAR MEU CRONOGRAMA →", "url": "concursotrilhaaprova.online/ferramentas/cronograma-de-estudos",
    },
    {
        "slug": "trilha-do-dia", "href": "/ferramentas/trilha-do-dia",
        "clip": {"id": 50133, "url": MIX.format(i=50133), "page": "https://mixkit.co/free-stock-video/a-young-man-wearing-a-hoodie-studying-at-night-in-50133/"},
        "pos": "50% 45%",
        "eyebrow": "TRILHA DO DIA + CALCULADORA DE ACERTOS",
        "h1": ["TEM 40 MINUTOS?", "A TRILHA MONTA", "SEU ESTUDO."], "gold": 0,
        "sub": "Blocos pelo tempo que você tem hoje, começando pela matéria que você mais erra.",
        "s2": "O QUE ESTUDAR HOJE",
        "steps": [("01", "DIGA SEU TEMPO", "A ferramenta monta os blocos do dia"),
                  ("02", "COMECE PELO ERRO", "Usa os erros do seu caderno"),
                  ("03", "QUANTO FALTA?", "Questões que faltam para a sua meta")],
        "big": "GRÁTIS", "price": "TRILHA DO DIA · CALCULADORA DE ACERTOS",
        "bullets": ["Blocos de minutos", "Meta por disciplina", "Onde o acerto rende mais"],
        "cta": "MONTAR MINHA TRILHA →", "url": "concursotrilhaaprova.online/ferramentas/trilha-do-dia",
    },
    {
        "slug": "trilha-plus", "href": "/plus",
        "clip": {"id": 42741, "url": MIX.format(i=42741), "page": "https://mixkit.co/free-stock-video/girl-reading-a-book-sitting-near-a-window-42741/"},
        "pos": "50% 45%",
        "eyebrow": "TRILHA PLUS · ASSINATURA MENSAL",
        "h1": ["ERROU?", "A IA EXPLICA", "NA HORA."], "gold": 1,
        "sub": "Redação corrigida por critério, questão explicada e caderno de erros em todos os aparelhos.",
        "s2": "O QUE VEM NO PLUS",
        "steps": [("01", "20 CORREÇÕES DE REDAÇÃO", "Nota por critério, todo mês"),
                  ("02", "60 EXPLICAÇÕES COM IA", "Cole a questão e entenda o erro"),
                  ("03", "CADERNO SINCRONIZADO", "Celular e computador juntos")],
        "big": "R$\u00a024,90/MÊS", "price": "CANCELE QUANDO QUISER · SEM FIDELIDADE",
        "bullets": ["Redação com IA", "Questões explicadas", "Caderno sincronizado"],
        "cta": "ASSINAR O PLUS →", "url": "concursotrilhaaprova.online/plus",
    },
    {
        "slug": "clube", "href": "/membros",
        "clip": {"id": 51612, "url": MIX.format(i=51612), "page": "https://mixkit.co/free-stock-video/a-young-man-in-front-of-the-computer-screen-celebrates-51612/"},
        "pos": "50% 40%",
        "eyebrow": "CLUBE TRILHA APROVA · CADASTRO GRÁTIS",
        "h1": ["15% OFF", "NA PRIMEIRA", "APOSTILA."], "gold": 0,
        "sub": "Entre grátis no Clube: 10% nas compras seguintes e aviso de cada apostila nova.",
        "s2": "VANTAGENS DO CLUBE",
        "steps": [("01", "ENTRE NO CLUBE", "Cadastro grátis"),
                  ("02", "15% NA PRIMEIRA", "Desconto na primeira apostila"),
                  ("03", "10% NAS SEGUINTES", "E aviso de cada apostila nova")],
        "big": "15% OFF", "price": "CADASTRO GRÁTIS · 10% NAS COMPRAS SEGUINTES",
        "bullets": ["15% na 1ª apostila", "10% nas seguintes", "Aviso de lançamentos"],
        "cta": "ENTRAR NO CLUBE →", "url": "concursotrilhaaprova.online/membros",
    },
]

E = lambda s: html.escape(str(s), quote=True)
T1, T2, END = 3.2, 5.7, 8.0   # cenas: gancho com a pessoa · como funciona · chamada


def page(ad: dict, w: int, h: int) -> str:
    v = h > w
    hl = 64 if v else 60
    h1 = "\n".join(
        f'<div class="mask"><div class="hl{" g" if i == ad["gold"] else ""}" id="hl{i}">{E(t)}</div></div>'
        for i, t in enumerate(ad["h1"]))
    steps = "\n".join(
        f'<div class="step" id="st{i}"><div class="badge mono">{E(c)}</div><div><div class="st-t grav">{E(t)}</div>'
        f'<div class="st-d">{E(d)}</div></div></div>' for i, (c, t, d) in enumerate(ad["steps"]))
    bullets = "".join(f'<span class="pill mono" id="bp{i}">✓ {E(b)}</span>' for i, b in enumerate(ad["bullets"]))
    big_size = (60 if len(ad["big"]) > 10 else 92) if v else (54 if len(ad["big"]) > 14 else 84)
    # geometria por formato
    if v:
        hook_box = "left:44px;right:44px;bottom:70px"
        shade = f"linear-gradient(180deg,{C['deep']}10 0%,{C['deep']}30 35%,{C['deep']}E6 66%,{C['deep']} 100%)"
        panel = "left:0;right:0;bottom:0;height:780px;border-radius:34px 34px 0 0;padding:52px 44px"
        panel_from = "{y: 820}"
        panel_to = "{y: 0"
        card = "left:40px;right:40px;top:150px;bottom:150px;padding:56px 36px"
    else:
        hook_box = "left:64px;top:0;bottom:0;width:640px;display:flex;flex-direction:column;justify-content:center"
        shade = f"linear-gradient(90deg,{C['deep']} 0%,{C['deep']}EE 38%,{C['deep']}70 62%,{C['deep']}00 85%)"
        panel = "top:0;right:0;bottom:0;width:700px;border-radius:34px 0 0 34px;padding:56px 54px;display:flex;flex-direction:column;justify-content:center"
        panel_from = "{x: 760}"
        panel_to = "{x: 0"
        card = "left:150px;right:150px;top:70px;bottom:70px;padding:40px 60px"
    hl_js = "\n".join(
        f'  tl.fromTo("#hl{i}",{{yPercent:110,opacity:0}},{{yPercent:0,opacity:1,duration:.46,ease:"expo.out"}},{.18 + i * .13:.2f});'
        for i in range(len(ad["h1"])))
    st_js = "\n".join(
        f'  tl.fromTo("#st{i}",{{x:60,opacity:0}},{{x:0,opacity:1,duration:.44,ease:"expo.out"}},{T1 + .45 + i * .3:.2f});'
        for i in range(3))
    bp_js = "\n".join(
        f'  tl.fromTo("#bp{i}",{{y:20,opacity:0}},{{y:0,opacity:1,duration:.32,ease:"back.out(1.6)"}},{T2 + .55 + i * .12:.2f});'
        for i in range(len(ad["bullets"])))
    return f"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>trilha-{E(ad['slug'])}-{'vertical' if v else 'wide'}</title>
<script src="assets/gsap.min.js"></script>
<style>
@font-face{{font-family:"Grav";src:url("assets/InterDisplay-Black.ttf");font-weight:900}}
@font-face{{font-family:"Flex";src:url("assets/RobotoFlex.ttf");font-weight:100 1000;font-stretch:25% 151%}}
@font-face{{font-family:"Mono";src:url("assets/JetBrainsMono.ttf");font-weight:100 800}}
*{{box-sizing:border-box;margin:0;padding:0}}
html,body{{background:{C['deep']};overflow:hidden}}
#root{{width:{w}px;height:{h}px;position:relative;overflow:hidden;background:{C['deep']};color:#fff;font-family:"Flex",sans-serif}}
.a{{position:absolute}}
.scene{{position:absolute;left:0;top:0;width:{w}px;height:{h}px;overflow:hidden}}
.mask{{overflow:hidden;padding:3px 0}}
.mono{{font-family:"Mono",monospace;font-weight:800;text-transform:uppercase;letter-spacing:.08em}}
.grav{{font-family:"Grav",sans-serif;font-weight:900;font-feature-settings:"cv11","cv10","ss07";letter-spacing:-.02em}}
#bg{{position:absolute;left:0;top:0;width:{w}px;height:{h}px;object-fit:cover;object-position:{ad['pos']}}}
.hl{{font-family:"Grav",sans-serif;font-weight:900;font-feature-settings:"cv11","cv10","ss07";letter-spacing:-.025em;font-size:{hl}px;line-height:1.02;color:#fff}}
.hl.g{{color:{C['gold']}}}
.step{{display:flex;align-items:center;gap:20px;background:rgba(255,255,255,.07);border:2px solid rgba(255,255,255,.14);border-left:8px solid {C['gold']};border-radius:16px;padding:{22 if v else 18}px 22px}}
.badge{{min-width:66px;height:66px;border-radius:14px;background:{C['gold']};color:{C['ink']};display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0}}
.st-t{{font-size:{27 if v else 25}px;line-height:1.1;margin-bottom:5px}}
.st-d{{font-size:{21 if v else 19}px;line-height:1.3;color:rgba(255,255,255,.84)}}
.pill{{display:inline-block;background:{C['navy']};color:#fff;font-size:{15 if v else 14}px;padding:11px 16px;border-radius:999px}}
.grid{{position:absolute;inset:-80px;background-image:linear-gradient(to right,{C['grid']}88 1.5px,transparent 1.5px),linear-gradient(to bottom,{C['grid']}88 1.5px,transparent 1.5px);background-size:72px 72px}}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-width="{w}" data-height="{h}" data-fps="30" data-duration="{END:.3f}" data-start="0">

  <!-- pessoa real: Mixkit #{ad['clip']['id']} (Mixkit Stock Video Free License) -->
  <video id="bg" class="clip" src="assets/clip.mp4" muted playsinline data-start="0" data-duration="{T2:.3f}" data-track-index="0" style="z-index:1"></video>

  <!-- CENA 1 — gancho sobre a pessoa (0 – {T1}s) -->
  <div id="s1" class="clip scene" data-start="0" data-duration="{T1:.3f}" data-track-index="1" style="z-index:10" data-layout-allow-overlap>
    <div id="shade" class="a" style="inset:0;background:{shade}"></div>
    <div class="a" style="left:{44 if v else 64}px;top:{46 if v else 44}px;display:flex;gap:12px;align-items:center">
      <div id="logo" class="grav" style="font-size:{28 if v else 26}px;color:#fff;letter-spacing:.01em">TRILHA <span style="color:{C['gold']}">APROVA</span></div>
    </div>
    <div class="a" style="{hook_box}">
      <div id="eb" class="mono" style="display:inline-block;align-self:flex-start;background:{C['gold']};color:{C['ink']};font-size:{16 if v else 15}px;padding:9px 14px;border-radius:6px;margin-bottom:22px">{E(ad['eyebrow'])}</div>
      <div>{h1}</div>
      <div id="rule" style="width:{'100%' if v else '420px'};height:6px;background:{C['gold']};margin:24px 0 20px;transform-origin:0 50%"></div>
      <div id="sub" style="font-size:{27 if v else 24}px;line-height:1.38;color:rgba(255,255,255,.92);max-width:{620 if v else 560}px">{E(ad['sub'])}</div>
    </div>
  </div>

  <!-- CENA 2 — como funciona ({T1} – {T2}s), a pessoa continua ao fundo -->
  <div id="s2" class="clip scene" data-start="{T1:.3f}" data-duration="{T2 - T1:.3f}" data-track-index="2" style="z-index:20" data-layout-allow-overlap>
    <div id="dim" class="a" style="inset:0;background:{C['deep']}66"></div>
    <div id="panel" class="a" style="{panel};background:{C['navy']};box-shadow:0 -10px 60px rgba(0,0,0,.35)">
      <div id="s2t" class="grav" style="font-size:{42 if v else 38}px;line-height:1.08;margin-bottom:14px">{E(ad['s2'])}</div>
      <div id="s2bar" style="width:180px;height:6px;background:{C['gold']};margin-bottom:{30 if v else 24}px;transform-origin:0 50%"></div>
      <div style="display:flex;flex-direction:column;gap:{20 if v else 14}px">
{steps}
      </div>
    </div>
  </div>

  <!-- CENA 3 — chamada clara, fundo creme ({T2} – {END}s) -->
  <div id="s3" class="clip scene" data-start="{T2:.3f}" data-duration="{END - T2:.3f}" data-track-index="3" style="z-index:30;background:{C['cream']};color:{C['ink']}" data-layout-allow-overlap>
    <div id="g3" class="grid"></div>
    <div id="s3top" class="a" style="left:0;top:0;width:{w}px;height:16px;background:{C['gold']};transform-origin:0 50%"></div>
    <div id="card" class="a" style="{card};background:#fff;border:4px solid {C['ink']};border-radius:26px;text-align:center;display:flex;flex-direction:column;justify-content:center;align-items:center;box-shadow:0 24px 60px rgba(11,22,38,.14)">
      <div class="mono" style="background:{C['navy']};color:{C['gold']};font-size:{16 if v else 15}px;padding:9px 18px;border-radius:8px;margin-bottom:{24 if v else 16}px">TRILHA APROVA</div>
      <div id="big" class="grav" style="font-size:{big_size}px;line-height:1.0;color:{C['navy']};margin-bottom:{18 if v else 12}px">{E(ad['big'])}</div>
      <div class="mono" style="font-size:{19 if v else 17}px;color:{C['teal']};line-height:1.35;margin-bottom:{26 if v else 18}px">{E(ad['price'])}</div>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-bottom:{34 if v else 22}px">{bullets}</div>
      <div id="cta" class="grav" style="background:{C['gold']};color:{C['ink']};font-size:{30 if v else 28}px;padding:{24 if v else 18}px 34px;border-radius:16px;border:3px solid {C['ink']}">{E(ad['cta'])}</div>
      <div class="mono" style="margin-top:{20 if v else 14}px;font-size:{13 if v else 13}px;color:{C['ink']};opacity:.75;letter-spacing:.03em;text-transform:none">{E(ad['url'])}</div>
    </div>
  </div>
</div>
<script>
(function(){{
  var tl = gsap.timeline({{paused:true}});
  tl.fromTo("#bg",{{scale:1.12}},{{scale:1.0,duration:{T2},ease:"none"}},0);
  tl.fromTo("#shade",{{opacity:.55}},{{opacity:1,duration:.6,ease:"power2.out"}},0);
  tl.fromTo("#logo",{{y:-20,opacity:0}},{{y:0,opacity:1,duration:.4,ease:"expo.out"}},.05);
  tl.fromTo("#eb",{{x:-30,opacity:0}},{{x:0,opacity:1,duration:.36,ease:"expo.out"}},.08);
{hl_js}
  tl.fromTo("#rule",{{scaleX:0}},{{scaleX:1,duration:.5,ease:"expo.out"}},.66);
  tl.fromTo("#sub",{{y:24,opacity:0}},{{y:0,opacity:1,duration:.44,ease:"expo.out"}},.8);
  tl.to("#hl{ad['gold']}",{{scale:1.04,transformOrigin:"0% 50%",duration:.3,ease:"sine.inOut"}},1.9);
  tl.to("#hl{ad['gold']}",{{scale:1.0,duration:.3,ease:"sine.inOut"}},2.2);

  tl.fromTo("#dim",{{opacity:0}},{{opacity:1,duration:.3}},{T1});
  tl.fromTo("#panel",{panel_from},{panel_to},duration:.55,ease:"expo.out"}},{T1});
  tl.fromTo("#s2t",{{y:24,opacity:0}},{{y:0,opacity:1,duration:.4,ease:"expo.out"}},{T1 + .2:.2f});
  tl.fromTo("#s2bar",{{scaleX:0}},{{scaleX:1,duration:.4,ease:"expo.out"}},{T1 + .3:.2f});
{st_js}

  tl.fromTo("#g3",{{x:0,y:0}},{{x:-36,y:-36,duration:{END - T2:.2f},ease:"none"}},{T2});
  tl.fromTo("#s3top",{{scaleX:0}},{{scaleX:1,duration:.35,ease:"expo.out"}},{T2});
  tl.fromTo("#card",{{y:50,opacity:0,scale:.95}},{{y:0,opacity:1,scale:1,duration:.48,ease:"expo.out"}},{T2 + .03:.2f});
  tl.fromTo("#big",{{scale:.86,opacity:0}},{{scale:1,opacity:1,duration:.42,ease:"back.out(1.6)"}},{T2 + .18:.2f});
{bp_js}
  tl.fromTo("#cta",{{scale:.86,opacity:0}},{{scale:1,opacity:1,duration:.42,ease:"back.out(1.7)"}},{T2 + .8:.2f});
  tl.to("#cta",{{scale:1.05,duration:.28,ease:"sine.inOut"}},{T2 + 1.45:.2f});
  tl.to("#cta",{{scale:1.0,duration:.28,ease:"sine.inOut"}},{T2 + 1.73:.2f});

  window.__timelines = window.__timelines || {{}};
  window.__timelines["main"] = tl;
}})();
</script>
</body>
</html>"""


def main():
    if (OUT / "ads").exists():
        shutil.rmtree(OUT / "ads")
    (OUT / "ads").mkdir(parents=True)
    manifest, licencas = [], []
    for ad in ADS:
        for variant, w, h in (("wide", 1280, 720), ("vertical", 720, 1280)):
            slug = f"{ad['slug']}-{variant}"
            d = OUT / "ads" / slug
            d.mkdir(parents=True)
            (d / "index.html").write_text(page(ad, w, h), encoding="utf-8")
            (d / "hyperframes.json").write_text(json.dumps({"name": f"trilha-{slug}", "width": w, "height": h, "fps": 30}), encoding="utf-8")
            manifest.append({"slug": slug, "ad": ad["slug"], "variant": variant, "width": w, "height": h,
                             "clip_url": ad["clip"]["url"], "href": ad["href"]})
        licencas.append({"ad": ad["slug"], "mixkit_id": ad["clip"]["id"], "page": ad["clip"]["page"],
                         "license": "Mixkit Stock Video Free License (uso comercial, sem atribuição obrigatória)",
                         "verified": "2026-12-04"})
    (OUT / "ads_manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    (ROOT / "LICENCAS.json").write_text(json.dumps(licencas, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"{len(manifest)} projetos em {OUT / 'ads'}")


if __name__ == "__main__":
    main()
