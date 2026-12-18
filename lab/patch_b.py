import json, re, sys
def rd(p): return open(p, encoding="utf-8").read()
def wr(p, s): open(p, "w", encoding="utf-8").write(s)
def rep(s, old, new, n=1):
    c = s.count(old)
    if c != n: sys.exit(f"PATCH B FALHOU: esperado {n}x, achei {c}x: {old[:90]!r}")
    return s.replace(old, new)
def span(t, eid):
    i = t.index(f'"id": "{eid}"'); a = t.rindex("\n {", 0, i); b = t.index("\n }", i) + 3
    return a, b
def setf(block, campo, novo_json):
    pat = re.compile(r'("' + campo + r'": )("(?:[^"\\]|\\.)*"|null|true|false|[\d.]+)')
    if len(pat.findall(block)) != 1: sys.exit(f"campo {campo} ambíguo")
    return pat.sub(lambda m: m.group(1) + novo_json, block)
J = lambda v: json.dumps(v, ensure_ascii=False)
C = "content/concursos.json"; t = rd(C)
# Aparecida: Edital Complementar nº 02/2026 (08/12/2026) prorrogou as inscrições até 15/12/2026; prova segue em 31/01/2027
a, b = span(t, "go-aparecida-de-goiania-educacao-01-2026"); blk = t[a:b]
blk = setf(blk, "inscricaoFim", J("2026-12-15"))
blk = setf(blk, "edital", J("Concurso Público – Edital nº 01/2026 (Educação), consolidado pelo Edital Complementar nº 02/2026"))
blk = setf(blk, "editalUrl", J("https://sistemas.institutoverbena.ufg.br/2026/concurso-prefeitura-aparecida-de-goiania-educacao/sistema/arquivos/editais/Edital_Consolidado_Concurso_P%C3%BAblico_da_Secretaria_de_Educa%C3%A7%C3%A3o_da_Prefeitura_Municipal_de_Aparecida_de_Goi%C3%A2nia-GO_2.pdf"))
blk = rep(blk, "(Edital nº 01/2026, consolidado pelo Complementar nº 01/2026)", "(Edital nº 01/2026, consolidado pelo Complementar nº 02/2026)")
blk = rep(blk, "Inscrições de 09/11/2026 a 09/12/2026 no site do Instituto Verbena, com taxa de R$ 150,00 para o PE-I.",
          "As inscrições foram de 09/11/2026 a 15/12/2026 (prazo prorrogado pelo Edital Complementar nº 02/2026), no site do Instituto Verbena, com taxa de R$ 150,00 para o PE-I.")
blk = setf(blk, "capturedAt", J("2026-12-18"))
t = t[:a] + blk + t[b:]
# Santos 73: classificação preliminar parcial no Diário Oficial de Santos de 04/12/2026; sem homologação
a, b = span(t, "sp-santos-prefeitura-73-2026"); blk = t[a:b]
blk = setf(blk, "resumo", J("Concurso para cargos de nível fundamental e médio, com inscrições encerradas em 20/08/2026. As provas objetivas ocorreram em 11/10/2026. Em 04/12/2026, o Diário Oficial de Santos publicou a classificação preliminar parcial do Edital nº 73/2026 para vários cargos, entre eles Agente de Portaria, Inspetor de Alunos e Secretário de Unidade Escolar. A classificação ainda é preliminar: o resultado final e a homologação dependem das próximas publicações."))
blk = setf(blk, "sourceUrl", J("https://diariooficial.santos.sp.gov.br/edicoes/inicio/download/2026-12-04#page=69"))
blk = setf(blk, "capturedAt", J("2026-12-18"))
t = t[:a] + blk + t[b:]
# PM-SP Aluno-Soldado: edital DP-4/321/26 + Comunicado DP-34/321/26 (DOE 27/11/2026)
assert '"pm-sp-aluno-soldado-2027"' not in t
nova = ''',
 {
  "id": "sp-pm-aluno-soldado-dp-4-321-26",
  "orgao": "Polícia Militar do Estado de São Paulo — Diretoria de Pessoal",
  "municipio": "São Paulo",
  "uf": "SP",
  "banca": "Fundação VUNESP",
  "edital": "Edital nº DP-4/321/26, alterado pelo Comunicado nº DP-34/321/26",
  "status": "inscricoes_abertas",
  "inscricaoInicio": "2026-11-09",
  "inscricaoFim": "2027-01-07",
  "dataProva": "2027-02-28",
  "dataProvaConfirmada": false,
  "vagas": 2000,
  "salarioMin": 5482.51,
  "salarioMax": 5482.51,
  "escolaridade": ["medio"],
  "cargos": ["Aluno-Soldado PM"],
  "taxaInscricao": 110.0,
  "sourceUrl": "https://doe.sp.gov.br/executivo/secretaria-da-seguranca-publica/comunicado-n-dp-34-321-26-20261126133616191662315606",
  "editalUrl": "https://concursos.policiamilitar.sp.gov.br/concursos/edital-dp-4-321-26-concurso-para-aluno-soldado-pm/",
  "produtos": ["pm-sp-aluno-soldado-2027"],
  "resumo": "Concurso da Polícia Militar do Estado de São Paulo para 2.000 vagas de Aluno-Soldado PM, nível médio, organizado pela Fundação VUNESP, com taxa de R$ 110,00. As inscrições abriram em 09/11/2026 no site da VUNESP e foram prorrogadas até 07/01/2027, às 23h59, com pagamento da taxa até 08/01/2027, pelo Comunicado nº DP-34/321/26 (Diário Oficial do Estado de 27/11/2026), que também passou a permitir a participação de pessoas com deficiência. O edital previa os exames de conhecimentos para 28/02/2027; a data ainda não foi confirmada.",
  "capturedAt": "2026-12-18"
 }
]
'''
assert t.endswith("\n }\n]\n"); t = t[:-len("\n]\n")] + nova
json.loads(t); wr(C, t)
# catálogo: mesmas datas nas páginas de produto (só texto informativo; preço, links e variantes intactos)
P = "products/catalog.json"; c = rd(P); antes = json.loads(c)
n1 = c.count('"inscricoes": "09/11 a 09/12/2026"') + c.count('"inscricoes": "09/11/2026 a 09/12/2026"')
c = c.replace('"inscricoes": "09/11 a 09/12/2026"', '"inscricoes": "09/11 a 15/12/2026"').replace('"inscricoes": "09/11/2026 a 09/12/2026"', '"inscricoes": "09/11/2026 a 15/12/2026"')
n2 = c.count("Edital 01/2026 Aparecida de Goiânia (Educação) — inscrições até 09/12/2026")
c = c.replace("Edital 01/2026 Aparecida de Goiânia (Educação) — inscrições até 09/12/2026", "Edital 01/2026 Aparecida de Goiânia (Educação), consolidado pelo Complementar nº 02/2026 — inscrições até 15/12/2026")
c = rep(c, '"inscricoes": "09/11 a 22/12/2026"', '"inscricoes": "09/11/2026 a 07/01/2027"')
c = rep(c, "Edital DP-4/321/26 (PM-SP/VUNESP): inscrições de 09/11 a 22/12/2026;", "Edital DP-4/321/26 (PM-SP/VUNESP) e Comunicado DP-34/321/26 (DOE 27/11/2026): inscrições de 09/11/2026 a 07/01/2027;")
depois = json.loads(c)
lst = lambda d: [p for p in (d.values() if isinstance(d, dict) else d) if isinstance(p, dict)]
for p in lst(depois):
    s = json.dumps(p, ensure_ascii=False)
    if p.get("slug", "").startswith(("aparecida", "simulados-aparecida")) and "09/12/2026" in s: sys.exit("sobrou 09/12/2026 em " + p["slug"])
    if p.get("slug") == "pm-sp-aluno-soldado-2027" and "22/12/2026" in s: sys.exit("sobrou 22/12/2026 na PM-SP")
chave = lambda p: json.dumps({k: p.get(k) for k in ("slug", "price", "priceCents", "active", "variants", "checkout", "stripe", "links", "sample")}, sort_keys=True, ensure_ascii=False)
assert [chave(p) for p in lst(antes)] == [chave(p) for p in lst(depois)], "campo comercial mudou"
wr(P, c)
print(f"patch B aplicado: aparecida inscricoes={n1} fontes={n2}")
