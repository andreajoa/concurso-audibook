#!/usr/bin/env python3
"""Read-only audit of private study media. Never publish source files or signed URLs."""
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

import boto3
import requests
from botocore.config import Config
from pypdf import PdfReader


PRODUCT_EXPECTATIONS = {
    # Páginas = PDF entregue ao comprador (conferido no R2 em 18/11/2026) = páginas anunciadas no catálogo.
    'redacao-nivel-fundamental-2026': {
        # Edição 3.0 (15/11/2026), áudio pt-br-v3.
        'pages': 325,
        'topics': ['redação', 'dissertação', 'gabarito'],
    },
    'curso-redacao-concursos-2026': {
        'pages': 728,
        'topics': ['redação', 'gabarito', 'dissertação'],
    },
    'professor-adjunto-i-ibam-santos-2026': {
        'pages': 650,
        'topics': ['professor adjunto i', 'ibam', 'língua portuguesa', 'educação infantil', 'simulado'],
    },
    'sme-sp-peif-pre-edital-2026': {
        # Edição ampliada; o arquivo de origem de 220 páginas foi substituído.
        'pages': 770,
        'topics': ['sme-sp', 'peif', 'currículo da cidade', 'gabarito'],
    },
    'matao-sp-assistente-administrativo-2026': {
        # 469 páginas de estudo + anexo de legislação na íntegra (Leis 8.159 e 14.133).
        'pages': 595,
        # Páginas 349–407: reprodução oficial digitalizada (imagem, sem camada de texto).
        'imagePages': list(range(349, 408)),
        'topics': ['assistente administrativo', 'matão', 'ibam', 'gabarito', 'simulado'],
    },
    'matao-sp-fiscal-de-obras-ed02-2026': {
        'pages': 443,
        # Páginas 226–284: reprodução oficial digitalizada (imagem, sem camada de texto).
        'imagePages': list(range(226, 285)),
        'topics': ['fiscal de obras', 'matão', 'ibam', 'gabarito', 'simulado'],
    },
    'tjsp-oficial-de-justica-2027': {
        'pages': 1944,
        'topics': ['oficial de justiça', 'tj-sp', 'corregedoria', 'gabarito', 'simulado'],
    },
    'tjsp-escrevente-tecnico-judiciario-2026': {
        'pages': 1060,
        'topics': ['escrevente técnico judiciário', 'tjsp', 'vunesp', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-pedagogia-2026': {
        'pages': 673,
        'topics': ['aparecida de goiânia', 'pedagogia', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-auxiliar-de-secretaria-2026': {
        'pages': 653,
        'topics': ['auxiliar de secretaria', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-lingua-portuguesa-2026': {
        'pages': 815,
        'topics': ['língua portuguesa', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-matematica-2026': {
        'pages': 1092,
        'topics': ['matemática', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-geografia-2026': {
        'pages': 1130,
        'topics': ['geografia', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-historia-2026': {
        'pages': 916,
        'topics': ['história', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-artes-2026': {
        'pages': 841,
        'topics': ['arte', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-ciencias-2026': {
        'pages': 1096,
        'topics': ['ciências', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-ingles-2026': {
        'pages': 810,
        'topics': ['inglês', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-pe1-educacao-fisica-2026': {
        'pages': 307,
        'topics': ['educação física', 'aparecida', 'verbena', 'gabarito', 'simulado'],
    },
    'camara-santa-helena-de-goias-tecnico-legislativo-2027': {
        'pages': 638,
        'topics': ['técnico legislativo', 'santa helena', 'regimento', 'gabarito', 'simulado'],
    },
    'pc-pe-delegado-de-policia-2026': {
        'pages': 1140,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 16, 522],
        'topics': ['delegado de polícia', 'pernambuco', 'cebraspe', 'medicina legal', 'gabarito', 'simulado'],
    },
    'pc-pe-escrivao-de-policia-2026': {
        'pages': 966,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 14, 354],
        'topics': ['escrivão de polícia', 'pernambuco', 'cebraspe', 'arquivologia', 'gabarito', 'simulado'],
    },
    'pc-pe-agente-de-policia-2026': {
        'pages': 934,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 12, 324],
        'topics': ['agente de polícia', 'pernambuco', 'cebraspe', 'gabarito', 'simulado'],
    },
    'cofen-advogado-2027': {
        'pages': 1666,
        'topics': ['cofen', 'advogado', 'gabarito', 'simulado', 'lei 14.133'],
    },
    'cofen-analista-tecnico-2027': {
        'pages': 1280,
        'topics': ['cofen', 'analista técnico', 'gabarito', 'simulado', 'decreto nº 11.246'],
    },
    'cofen-analista-de-comunicacao-2027': {
        'pages': 1153,
        'topics': ['cofen', 'analista de comunicação', 'gabarito', 'simulado', 'lei nº 15.263'],
    },
    'cofen-analista-de-tic-2027': {
        'pages': 1170,
        'topics': ['cofen', 'analista de tic', 'gabarito', 'simulado', 'in sgd/me nº 94/2022'],
    },
    'cofen-analista-de-sistemas-2027': {
        'pages': 1205,
        'topics': ['cofen', 'analista de sistemas', 'gabarito', 'simulado', 'bpmn'],
    },
    'cofen-contador-2027': {
        'pages': 1534,
        'topics': ['cofen', 'contador', 'gabarito', 'simulado', 'lei nº 4.320/1964'],
    },
    'cofen-arquivista-2027': {
        'pages': 1207,
        'topics': ['cofen', 'arquivista', 'gabarito', 'simulado', 'lei nº 8.159/1991'],
    },
    'cofen-analista-de-gestao-de-pessoas-2027': {
        'pages': 1351,
        'topics': ['cofen', 'gestão de pessoas', 'gabarito', 'simulado', 'lei nº 6.019/1974'],
    },
    'cofen-analista-de-pessoal-2027': {
        'pages': 1418,
        'topics': ['cofen', 'analista de pessoal', 'gabarito', 'simulado', 'lei nº 7.418/1985'],
    },
    'cofen-analista-de-suporte-tecnico-2027': {
        'pages': 1193,
        'topics': ['cofen', 'analista de suporte técnico', 'gabarito', 'simulado', 'service desk'],
    },
    'cofen-bibliotecario-2027': {
        'pages': 1161,
        'topics': ['cofen', 'bibliotecário', 'gabarito', 'simulado', 'cdu'],
    },
    'dpdf-analista-de-apoio-a-assistencia-judiciaria-contabilidade-2027': {
        'pages': 2896,
        'topics': ['dpdf', 'contabilidade', 'gabarito', 'simulado', 'lei nº 4.320'],
    },
    'dpdf-analista-de-apoio-a-assistencia-judiciaria-informatica-banco-de-dados-2027': {
        'pages': 2718,
        'topics': ['dpdf', 'banco de dados', 'gabarito', 'simulado', 'lei nº 14.133'],
    },
    'dpdf-analista-de-apoio-a-assistencia-judiciaria-informatica-desenvolvimento-de-sistemas-2027': {
        'pages': 2778,
        'topics': ['dpdf', 'desenvolvimento de sistemas', 'gabarito', 'simulado', 'lei nº 14.133'],
    },
    'dpdf-analista-de-apoio-a-assistencia-judiciaria-informatica-redes-2027': {
        'pages': 2361,
        'topics': ['dpdf', 'redes de computadores', 'gabarito', 'simulado', 'lei nº 14.133'],
    },
    'dpdf-analista-de-apoio-a-assistencia-judiciaria-2027': {
        'pages': 4192,
        'topics': ['dpdf', 'defensoria', 'gabarito', 'simulado', 'lodf'],
    },
    'coren-sp-contador-2027': {
        'pages': 1052,
        'topics': ['coren-sp', 'cofen', 'gabarito', 'simulado', 'mcasp', '1.234/2012'],
    },
    'coren-sp-auditor-2027': {
        'pages': 1073,
        'topics': ['coren-sp', 'cofen', 'gabarito', 'simulado', 'raint', '8.443/1992'],
    },
    'coren-sp-analista-suporte-gestao-2027': {
        'pages': 826,
        'topics': ['coren-sp', 'cofen', 'gabarito', 'simulado', 'lei 14.133'],
    },
    'coren-sp-assistente-administrativo-2027': {
        'pages': 794,
        'topics': ['coren-sp', 'cofen', 'gabarito', 'simulado', 'lgpd'],
    },
    'banco-do-brasil-escriturario-agente-comercial-2027': {
        'pages': 1299,
        'topics': ['escriturário', 'cesgranrio', 'banco do brasil', 'gabarito', 'simulado'],
    },
    'receita-federal-auditor-fiscal-2027': {
        'pages': 3966,
        'topics': ['auditor-fiscal', 'fgv', 'receita federal', 'gabarito', 'simulado'],
    },
    'caixa-tecnico-bancario-novo-2027': {
        'pages': 1419,
        'topics': ['técnico bancário', 'cesgranrio', 'caixa', 'gabarito', 'simulado'],
    },
    'prf-policial-rodoviario-federal-2027': {
        'pages': 1863,
        'topics': ['policial rodoviário federal', 'cebraspe', 'contran', 'gabarito', 'simulado'],
    },
    'cofen-enfermeiro-2027': {
        'pages': 1651,
        'topics': ['enfermeiro', 'cofen', 'quadrix', 'gabarito', 'simulado'],
    },
    'cofen-enfermeiro-fiscal-2027': {
        'pages': 1430,
        'topics': ['enfermeiro fiscal', 'cofen', 'quadrix', 'gabarito', 'simulado'],
    },
    'coren-sp-enfermeiro-apoio-2027': {
        'pages': 1143,
        'topics': ['coren-sp', 'enfermeiro apoio', 'gabarito', 'simulado', 'escala de braden'],
    },
    'coren-sp-enfermeiro-fiscal-2027': {
        'pages': 1038,
        'topics': ['coren-sp', 'interdição ética', 'dimensionamento', 'gabarito', 'simulado'],
    },
    'see-sp-professor-educacao-especial-tea-2027': {
        'pages': 861,
        'topics': ['gestão de sala de aula', 'lemov', 'neurodiversidade', 'gabarito', 'simulado'],
    },
    'see-sp-professor-educacao-especial-di-2027': {
        'pages': 869,
        'topics': ['gestão de sala de aula', 'lemov', 'estudo de caso', 'gabarito', 'simulado'],
    },
    'see-sp-professor-quimica-2027': {
        'pages': 858,
        'topics': ['gestão de sala de aula', 'lemov', 'estequiometria', 'gabarito', 'simulado'],
    },
    'see-sp-professor-geografia-2027': {
        'pages': 682,
        'topics': ['gestão de sala de aula', 'lemov', 'fusos horários', 'gabarito', 'simulado'],
    },
    'see-sp-professor-educacao-fisica-2027': {
        'pages': 497,
        'topics': ['gestão de sala de aula', 'lemov', 'lógica interna', 'gabarito', 'simulado'],
    },
    'see-sp-professor-ingles-2027': {
        'pages': 673,
        'topics': ['gestão de sala de aula', 'lemov', 'simple past', 'gabarito', 'simulado'],
    },
    'see-sp-professor-ciencias-2027': {
        'pages': 671,
        'topics': ['gestão de sala de aula', 'lemov', 'fotossíntese', 'gabarito', 'simulado'],
    },
    'see-sp-professor-fisica-2027': {
        'pages': 756,
        'topics': ['gestão de sala de aula', 'lemov', 'mecânica', 'gabarito', 'simulado'],
    },
    'see-sp-professor-matematica-2027': {
        'pages': 672,
        'topics': ['gestão de sala de aula', 'lemov', 'currículo paulista', 'gabarito', 'simulado'],
    },
    'santana-de-parnaiba-alfabetizado-2027': {
        'pages': 685,
        'topics': ['santana de parnaíba', 'separação silábica', 'raciocínio lógico', 'gabarito', 'simulado'],
    },
    'see-sp-professor-lingua-portuguesa-2027': {
        'pages': 834,
        'topics': ['gestão de sala de aula', 'lemov', 'currículo paulista', 'gabarito', 'simulado'],
    },
    'policia-penal-pe-2026': {
        'pages': 1783,
        'topics': ['policial penal', 'pernambuco', 'execução penal', 'cebraspe', 'gabarito', 'simulado'],
    },
    'guarda-municipal-campinas-2026': {
        'pages': 1421,
        'topics': ['guarda municipal', 'campinas', '13.022', 'gabarito', 'simulado'],
    },
    'cetesb-tecnico-administrativo-2026': {
        'pages': 1022,
        'topics': ['técnico administrativo', 'cetesb', '13.303', 'gabarito', 'simulado'],
    },
    'ministerio-saude-gestor-2026': {
        'pages': 2123,
        'topics': ['ministério da saúde', 'gestor', 'lei nº 8.080', 'gabarito', 'simulado'],
    },
    'sp-aguas-especialista-gestao-ambiental-2026': {
        'pages': 2213,
        'topics': ['sp águas', 'gestão ambiental', 'mananciais', 'gabarito', 'simulado'],
    },
    'sp-aguas-especialista-gestao-recursos-hidricos-2026': {
        'pages': 1696,
        'topics': ['sp águas', 'recursos hídricos', 'outorga', 'gabarito', 'simulado'],
    },
    'cdhu-advogado-2027': {
        'pages': 2954,
        'topics': ['cdhu', 'advogado', 'direito', 'habitação', 'gabarito', 'simulado'],
    },
    'cdhu-desenvolvimento-social-2027': {
        'pages': 1842,
        'topics': ['cdhu', 'trabalho social', 'habitação', 'reassentamento', 'gabarito', 'simulado'],
    },
    'cdhu-arquiteto-2027': {
        'pages': 1992,
        'topics': ['cdhu', 'arquiteto', 'habitação', 'urbanismo', 'gabarito', 'simulado'],
    },
    'seec-df-tecnico-topografia-2027': {
        'pages': 1510,
        'topics': ['distrito federal', 'topografia', 'poligonal', 'nivelamento', 'gabarito', 'simulado'],
    },
    'seduc-am-professor-matematica-2027': {
        'pages': 880,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 20, 280, 464, 624],
        'topics': ['amazonas', 'matemática', 'cesgranrio', 'etnomatemática', 'gabarito', 'simulado'],
    },
    'banco-central-tecnico-2027': {
        'pages': 684,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 16, 204, 432],
        'topics': ['banco central', 'técnico', 'fgv', 'autoridade monetária', 'gabarito', 'simulado'],
    },
    'seduc-am-professor-lingua-portuguesa-2027': {
        'pages': 928,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 20, 282, 468, 672],
        'topics': ['amazonas', 'língua portuguesa', 'cesgranrio', 'hatoum', 'gabarito', 'simulado'],
    },
    'anpd-especialista-qualquer-formacao-2027': {
        'pages': 592,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 16, 244],
        'topics': ['proteção de dados', 'anpd', 'cebraspe', 'regulação', 'gabarito', 'simulado'],
    },
    'seduc-am-merendeiro-2027': {
        'pages': 226,
        # Versos em branco (livro frente e verso).
        'blankPages': [2],
        'topics': ['amazonas', 'merendeiro', 'cesgranrio', 'higiene', 'gabarito', 'simulado'],
    },
    'seduc-am-assistente-tecnico-2027': {
        'pages': 614,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 16, 264, 442],
        'topics': ['amazonas', 'assistente técnico', 'cesgranrio', 'protocolo', 'gabarito', 'simulado'],
    },
    'seduc-am-pedagogo-2027': {
        'pages': 748,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 16, 286, 492],
        'topics': ['amazonas', 'pedagogo', 'cesgranrio', 'sadeam', 'gabarito', 'simulado'],
    },
    'seec-df-tecnico-estradas-2027': {
        'pages': 874,
        # Versos em branco (livro frente e verso).
        'blankPages': [2, 20, 360, 784],
        'topics': ['distrito federal', 'terraplenagem', 'pavimentação', 'sicro', 'gabarito', 'simulado'],
    },
    'seec-df-tecnico-agrimensura-2027': {
        'pages': 1660,
        'topics': ['distrito federal', 'agrimensura', 'fotointerpretação', 'parcelamento', 'gabarito', 'simulado'],
    },
    'seec-df-tecnico-agropecuaria-2027': {
        'pages': 2968,
        'topics': ['distrito federal', 'agropecuária', 'brucelose', 'agrotóxico', 'gabarito', 'simulado'],
    },
    'seec-df-tecnico-desenho-2027': {
        'pages': 1700,
        'topics': ['distrito federal', 'desenho', 'escala', 'escada', 'gabarito', 'simulado'],
    },
    'seec-df-tecnico-edificacao-2027': {
        'pages': 2042,
        'topics': ['distrito federal', 'edificação', 'topografia', 'concreto', 'gabarito', 'simulado'],
    },
    'seec-df-tecnico-seguranca-do-trabalho-2027': {
        'pages': 1470,
        'topics': ['distrito federal', 'segurança do trabalho', 'insalubridade', 'ergonomia', 'gabarito', 'simulado'],
    },
    'seec-df-arquitetura-2027': {
        'pages': 2191,
        'topics': ['distrito federal', 'arquitetura', 'paisagismo', 'patrimônio', 'gabarito', 'simulado'],
    },
    'seec-df-engenharia-civil-2027': {
        'pages': 1913,
        'topics': ['distrito federal', 'engenharia', 'saneamento', 'geotecnia', 'gabarito', 'simulado'],
    },
    'cdhu-engenheiro-civil-2027': {
        'pages': 1717,
        'topics': ['cdhu', 'engenheiro', 'habitação', 'geotecnia', 'gabarito', 'simulado'],
    },
    'pge-ba-analista-apoio-administrativo-2027': {
        'pages': 2205,
        'topics': ['pge-ba', 'procuradoria', 'apoio administrativo', 'bahia', 'gabarito', 'simulado'],
    },
    'pge-ba-analista-apoio-calculista-2027': {
        'pages': 1891,
        'topics': ['pge-ba', 'procuradoria', 'apoio calculista', 'bahia', 'gabarito', 'simulado'],
    },
    'pge-ba-analista-apoio-juridico-2027': {
        'pages': 3773,
        'topics': ['pge-ba', 'procuradoria', 'apoio jurídico', 'bahia', 'gabarito', 'simulado'],
    },
    'pge-ba-assistente-procuradoria-2027': {
        'pages': 1828,
        'topics': ['pge-ba', 'procuradoria', 'assistente', 'bahia', 'gabarito', 'simulado'],
    },
    'pc-to-oficial-investigador-2027': {
        'pages': 1998,
        'topics': ['pc-to', 'investigador', 'cebraspe', 'tocantins', 'gabarito', 'simulado'],
    },
    'pc-ac-oficial-investigador-2026': {
        'pages': 1969,
        'topics': ['pc-ac', 'oficial investigador', 'acre', 'gabarito', 'simulado'],
    },
    'ministerio-saude-tecnico-analista-2026': {
        'pages': 1715,
        'topics': ['ministério da saúde', 'sus', 'lei nº 8.080', 'gabarito', 'simulado'],
    },
    'sme-sao-joao-de-meriti-professor-ii-mediador-2026': {
        'pages': 1782,
        'topics': ['são joão de meriti', 'mediador', 'tecnologia assistiva', 'gabarito', 'simulado'],
    },
    'guarda-municipal-sao-goncalo-2026': {
        'pages': 1756,
        'topics': ['são gonçalo', 'guarda municipal', 'lei nº 1.625', 'gabarito', 'simulado'],
    },
    'guarda-civil-municipal-angra-dos-reis-2026': {
        'pages': 1695,
        'topics': ['angra dos reis', 'guarda civil municipal', 'gcmar', 'gabarito', 'simulado'],
    },
    'jandira-professor-peb-i-2027': {
        'pages': 657,
        'topics': ['jandira', 'peb i', 'vunesp', 'magda soares', 'gabarito', 'simulado'],
    },
    'ses-df-farmaceutico-2027': {
        'pages': 1327,
        'topics': ['ses-df', 'farmacêutico', 'cebraspe', '344/1998', 'gabarito', 'simulado'],
    },
    'osasco-tecnico-em-farmacia-2027': {
        'pages': 957,
        'topics': ['osasco', 'técnico em farmácia', 'vunesp', '344/1998', 'gabarito', 'simulado'],
    },
    'osasco-inspetor-de-alunos-2027': {
        'pages': 964,
        'topics': ['osasco', 'inspetor de alunos', 'vunesp', '13.185/2015', 'gabarito', 'simulado'],
    },
    'marinha-aprendiz-marinheiro-2027': {
        'pages': 1441,
        'topics': ['aprendiz-marinheiro', 'cpaeam', 'stevin', 'sarrus', 'gabarito', 'simulado'],
    },
    'jandira-monitor-educacao-basica-2027': {
        'pages': 629,
        'topics': ['jandira', 'monitor de educação básica', 'vunesp', 'primeiros socorros', 'gabarito', 'simulado'],
    },
    'jandira-atendente-desenvolvimento-educacional-2027': {
        'pages': 619,
        'topics': ['jandira', 'atendente de desenvolvimento educacional', 'vunesp', 'assepsia', 'gabarito', 'simulado'],
    },
    'santa-luzia-mg-professor-peb-ii-2027': {
        'pages': 960,
        'topics': ['santa luzia', 'peb ii', 'cotec', 'fadenor', 'gabarito', 'simulado'],
    },
    'sme-sao-joao-de-meriti-professor-ii-2026': {
        'pages': 1742,
        'topics': ['são joão de meriti', 'professor ii', 'lei orgânica', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-educacao-fisica-2026': {
        'pages': 1052,
        'topics': ['educação física', 'seduc-ma', 'capoeira', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-arte-2026': {
        'pages': 1225,
        'topics': ['arte', 'seduc-ma', 'abordagem triangular', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-sociologia-2026': {
        'pages': 1149,
        'topics': ['sociologia', 'seduc-ma', 'durkheim', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-filosofia-2026': {
        'pages': 1403,
        'topics': ['filosofia', 'seduc-ma', 'maquiavel', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-ingles-2026': {
        'pages': 1187,
        'topics': ['inglês', 'seduc-ma', 'present perfect', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-fisica-2026': {
        'pages': 1335,
        'topics': ['física', 'seduc-ma', 'mecânica', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-geografia-2026': {
        'pages': 1257,
        'topics': ['geografia', 'seduc-ma', 'cartografia', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-quimica-2026': {
        'pages': 1117,
        'topics': ['química', 'seduc-ma', 'orgânica', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-historia-2026': {
        'pages': 1020,
        'topics': ['história', 'seduc-ma', 'maranhão', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-biologia-2026': {
        'pages': 1150,
        'topics': ['biologia', 'seduc-ma', 'genética', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-aee-2026': {
        'pages': 1499,
        'topics': ['atendimento educacional especializado', 'seduc-ma', 'tecnologia assistiva', 'gabarito', 'simulado'],
    },
    'seduc-ma-especialista-supervisao-escolar-2026': {
        'pages': 1153,
        'topics': ['supervisão escolar', 'seduc-ma', 'socioeducativo', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-matematica-2026': {
        'pages': 1102,
        'topics': ['professor de matemática', 'seduc-ma', 'maranhão', 'gabarito', 'simulado'],
    },
    'seduc-ma-professor-lingua-portuguesa-2026': {
        'pages': 1062,
        'topics': ['língua portuguesa', 'literatura', 'maranhão', 'gabarito', 'simulado'],
    },
    'receita-federal-analista-tributario-2027': {
        'pages': 3640,
        'topics': ['analista-tributário', 'receita federal', 'código tributário nacional', 'gabarito', 'simulado'],
    },
    'inss-tecnico-do-seguro-social-2026': {
        'pages': 1254,
        'topics': ['técnico do seguro social', 'inss', 'seguridade social', 'gabarito', 'simulado'],
    },
    'camara-santa-helena-de-goias-analista-legislativo-2027': {
        'pages': 973,
        'topics': ['analista legislativo', 'santa helena', 'técnica legislativa', 'gabarito', 'simulado'],
    },
    'aparecida-de-goiania-agente-educativo-2026': {
        'pages': 651,
        'topics': ['agente educativo', 'aparecida', 'gabarito', 'simulado'],
    },
    'simulados-aparecida-de-goiania-pe1-pedagogia-2026': {
        'pages': 73,
        'topics': ['aparecida', 'simulado', 'gabarito'],
    },
    'banestes-tecnico-bancario-2026': {
        'pages': 578,
        'topics': ['banestes', 'técnico bancário', 'fundação carlos chagas', 'gabarito', 'simulado'],
    },
    'ibge-recenseador-censo-agro-2026': {
        'pages': 600,
        'topics': ['ibge', 'recenseador', 'cesgranrio', 'gabarito', 'simulado'],
    },
    'pm-sp-aluno-soldado-2027': {
        'pages': 518,
        # Página 2: verso da capa, em branco (livro frente e verso).
        'blankPages': [2],
        'topics': ['soldado', 'vunesp', 'gabarito', 'simulado'],
    },
    'portugues-completo-concursos': {
        'pages': 752,
        'topics': ['português', 'gabarito', 'simulado', 'crase'],
    },
    'conhecimentos-pedagogicos-professor': {
        'pages': 693,
        'topics': ['pedagógicos', 'ldb', 'simulado'],
    },
    'matematica-raciocinio-logico-concursos': {
        'pages': 643,
        'topics': ['matemática', 'raciocínio lógico', 'gabarito', 'simulado'],
    },
    'direito-constitucional-administrativo-concursos': {
        'pages': 808,
        'topics': ['direito constitucional', 'administrativo', 'gabarito', 'simulado'],
    },
    'cadernos-questoes-por-banca': {
        'pages': 887,
        'topics': ['vunesp', 'fgv', 'cebraspe', 'gabarito', 'simulado'],
    },
    'kit-base-plano-de-estudos': {
        # PDF próprio do kit = Plano de Estudos (60 págs); as páginas anunciadas somam as 4 apostilas incluídas.
        'pages': 60,
        'topics': ['plano de estudos', 'ciclo', 'revisão', 'simulado'],
    },
    'sao-luis-montes-belos-professor-pedagogia-2027': {
        'pages': 782,
        'topics': ['montes belos', 'pedagogia', 'verbena', 'gabarito', 'simulado'],
    },
    'petrolina-de-goias-professor-pedagogo-2027': {
        'pages': 660,
        'topics': ['petrolina', 'pedagogo', 'ganzaroli', 'gabarito', 'simulado'],
    },
    'faina-professor-pedagogo-2027': {
        'pages': 826,
        'topics': ['faina', 'pedagogo', 'itame', 'gabarito', 'simulado'],
    },
    'uirapuru-professor-pedagogo-2027': {
        'pages': 658,
        'topics': ['uirapuru', 'pedagogo', 'ganzaroli', 'gabarito', 'simulado'],
    },
    'sao-francisco-de-goias-professor-2027': {
        'pages': 874,
        'topics': ['são francisco', 'professor', 'versátil', 'gabarito', 'simulado'],
    },
    'campo-limpo-de-goias-professor-2027': {
        'pages': 748,
        'topics': ['campo limpo', 'professor', 'itame', 'gabarito', 'simulado'],
    },
    'ifg-assistente-administracao-2027': {
        'pages': 916,
        'topics': ['ifg', 'arquivologia', 'aocp', 'gabarito', 'simulado'],
    },
    'tce-go-tecnico-controle-externo-2027': {
        'pages': 2106,
        'topics': ['tce-go', 'controle externo', 'fcc', 'gabarito', 'simulado', 'lei seca'],
    },
    'informatica-para-concursos': {
        'pages': 616,
        'topics': ['informática', 'excel', 'gabarito', 'simulado'],
    },
    'seplan-ma-analista-financas-controle-2027': {
        'pages': 2183,
        'topics': ['seplan-ma', 'auditoria', 'gabarito', 'simulado', 'controle interno', 'redação'],
    },
    'seplan-ma-analista-planejamento-orcamento-2027': {
        'pages': 1591,
        'topics': ['seplan-ma', 'plano plurianual', 'gabarito', 'simulado', 'responsabilidade fiscal', 'redação'],
    },
    'seplan-ma-especialista-em-gestao-publica-2027': {
        'pages': 1392,
        'topics': ['seplan-ma', 'políticas públicas', 'gabarito', 'simulado', 'responsabilidade fiscal', 'redação'],
    },
    'stc-ma-auditor-area-geral-2027': {
        'pages': 2326,
        'topics': ['stc-ma', 'auditoria', 'gabarito', 'simulado', 'responsabilidade fiscal', 'estudo de caso'],
    },
    'sead-ma-tecnico-em-contabilidade-2027': {
        'pages': 1450,
        'topics': ['sead-ma', 'contabilidade', 'gabarito', 'simulado', 'nbc tsp', 'orçamento'],
    },
    'sead-ma-assistente-de-administracao-2027': {
        'pages': 1432,
        'topics': ['sead-ma', 'administração', 'gabarito', 'simulado', 'responsabilidade fiscal', 'lei nº 14.133'],
    },
    'detran-ma-analista-de-transito-2027': {
        'pages': 2361,
        'topics': ['detran-ma', 'código de trânsito', 'gabarito', 'simulado', 'contran', 'lei nº 14.133'],
    },
    'sema-ma-tecnico-ambiental-2027': {
        'pages': 1743,
        'topics': ['sema-ma', 'técnico ambiental', 'fcc', 'licenciamento', 'gabarito', 'simulado', 'lei seca'],
    },
    'sema-ma-analista-ambiental-engenheiro-florestal-2027': {
        'pages': 1859,
        'topics': ['sema-ma', 'engenheiro florestal', 'fcc', 'código florestal', 'gabarito', 'simulado', 'lei seca'],
    },
    'sema-ma-analista-ambiental-engenheiro-agronomo-2027': {
        'pages': 1988,
        'topics': ['sema-ma', 'engenheiro agrônomo', 'fcc', 'código florestal', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-jornalismo-2027': {
        'pages': 1286,
        'topics': ['câmara dos deputados', 'jornalismo', 'cebraspe', 'regimento interno', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-arquivologia-2027': {
        'pages': 1101,
        'topics': ['câmara dos deputados', 'arquivologia', 'cebraspe', 'regimento interno', 'lei nº 8.159', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-engenharia-civil-2027': {
        'pages': 976,
        'topics': ['câmara dos deputados', 'engenharia civil', 'cebraspe', 'regimento interno', 'lei nº 5.194', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-engenharia-eletrica-2027': {
        'pages': 994,
        'topics': ['câmara dos deputados', 'engenharia elétrica', 'cebraspe', 'regimento interno', 'nr 10', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-engenharia-eletronica-telecomunicacoes-2027': {
        'pages': 937,
        'topics': ['câmara dos deputados', 'engenharia eletrônica', 'cebraspe', 'regimento interno', 'tv 3.0', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-engenharia-mecanica-2027': {
        'pages': 941,
        'topics': ['câmara dos deputados', 'engenharia mecânica', 'cebraspe', 'regimento interno', 'pmoc', 'gabarito', 'simulado', 'lei seca'],
    },
    'eags-2028-administracao': {
        'pages': 1672,
        'topics': ['eags 2028', 'sargento da', 'administração (sad)', 'chiavenato', 'lei nº 4.320', 'lei nº 14.133', 'libreoffice writer', 'gabarito comentado — simulado 2', 'lei seca'],
    },
    'eags-2028-informatica': {
        'pages': 941,
        'topics': ['eags 2028', 'sargento da', 'informática (sin)', 'manzano', 'php', 'java', 'mysql', 'tanenbaum', 'cartilha', 'gabarito comentado — simulado 2', 'lei seca'],
    },
    'eags-2028-eletricidade': {
        'pages': 853,
        'topics': ['eags 2028', 'sargento da', 'eletricidade (sel)', 'kirchhoff', 'gussow', 'mamede', 'nbr 5410', 'nbr 14039', 'gabarito comentado — simulado 2'],
    },
    'eags-2028-topografia': {
        'pages': 1066,
        'topics': ['eags 2028', 'sargento da', 'topografia (stp)', 'nbr 13133', 'sirgas2000', 'bowditch', 'mccormac', 'georreferenciamento', 'gabarito comentado — simulado 2'],
    },
    'eags-2028-pavimentacao': {
        'pages': 947,
        'topics': ['eags 2028', 'sargento da', 'pavimentação (spv)', 'atterberg', 'marshall', 'dnit 031/2024', 'los angeles', 'petrucci', 'gabarito comentado — simulado 2'],
    },
    'eags-2028-obras': {
        'pages': 959,
        'topics': ['eags 2028', 'sargento da', 'obras (sob)', 'atterberg', 'sirgas', 'nbr 6118', 'nbr 5626', '18.7.2.23', 'gabarito comentado — simulado 2'],
    },
    'prefeitura-contagem-assistente-administrativo-2027': {
        'pages': 1698,
        'topics': ['prefeitura de contagem', 'assistente administrativo', 'ibgp', 'lei orgânica do município de contagem', 'lei nº 2.160/1990', 'lei complementar nº 105/2011', 'lei nº 14.133/2021', 'gabarito comentado — simulado 2'],
    },
    'eags-2028-musica': {
        'pages': 1117,
        'topics': ['eags 2028', 'sargento da', 'música (smu)', 'clarinete', 'priolli', 'bennett', 'superdominante', 'dodecafonismo', 'gabarito comentado — simulado 2'],
    },
    'eags-2028-enfermagem': {
        'pages': 899,
        'topics': ['eags 2028', 'sargento da', 'enfermagem (sef)', 'apgar', 'gotejamento', 'naegele', 'volpato e passos', 'gabarito comentado — simulado 2'],
    },
    'eags-2028-eletronica': {
        'pages': 672,
        'topics': ['eags 2028', 'sargento da', 'eletrônica (bet)', 'thévenin', 'kirchhoff', 'flip-flop', 'gussow', 'malvino', 'gabarito comentado — simulado 2'],
    },
    'seedf-monitor-gestao-educacional-2027': {
        'pages': 1418,
        'topics': ['seedf', 'monitor em gestão educacional', 'instituto quadrix', 'lei nº 9.394', 'lei nº 8.069', 'lei nº 14.344', 'educação especial', 'gabarito comentado — simulado 2'],
    },
    'seedf-analista-apoio-administrativo-2027': {
        'pages': 1415,
        'topics': ['seedf', 'apoio administrativo', 'instituto quadrix', 'lei nº 14.133', 'lei nº 4.320', 'redação oficial', 'patrimônio', 'gabarito comentado — simulado 2'],
    },
    'seedf-professor-matematica-2027': {
        'pages': 1384,
        'topics': ['seedf', 'instituto quadrix', 'lei nº 5.105', 'lei nº 15.388', 'gabarito comentado — simulado 2', 'matemática', 'de moivre', 'currículo em movimento'],
    },
    'seedf-professor-lingua-portuguesa-2027': {
        'pages': 1426,
        'topics': ['seedf', 'instituto quadrix', 'lei nº 5.105', 'lei nº 15.388', 'gabarito comentado — simulado 2', 'multiletramentos', 'conceição evaristo', 'currículo em movimento'],
    },
    'seedf-professor-educacao-fisica-2027': {
        'pages': 1119,
        'topics': ['seedf', 'instituto quadrix', 'lei nº 5.105', 'lei nº 15.388', 'gabarito comentado — simulado 2', 'cultura corporal', 'goalball', 'currículo em movimento'],
    },
    'seedf-professor-pedagogia-2027': {
        'pages': 1324,
        'topics': ['seedf', 'pedagogia', 'instituto quadrix', 'lei nº 5.105', 'lei nº 15.388', 'currículo em movimento', 'estratégia de matrícula', 'gabarito comentado — simulado 2'],
    },
    'confef-assistente-administrativo-2027': {
        'pages': 907,
        'topics': ['confef', 'assistente administrativo', 'lei nº 9.696', 'regimento interno do confef', 'gabarito comentado — simulado 2', 'caderno de legislação'],
    },
    'camara-dos-deputados-analista-legislativo-museologo-2027': {
        'pages': 1042,
        'topics': ['câmara dos deputados', 'museólogo', 'cebraspe', 'regimento interno', 'estatuto de museus', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-biblioteconomia-2027': {
        'pages': 1073,
        'topics': ['câmara dos deputados', 'biblioteconomia', 'cebraspe', 'regimento interno', 'lei nº 9.674', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-divulgacao-institucional-2027': {
        'pages': 1320,
        'topics': ['câmara dos deputados', 'divulgação institucional', 'cebraspe', 'regimento interno', 'publicidade', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-relacoes-publicas-2027': {
        'pages': 1340,
        'topics': ['câmara dos deputados', 'relações públicas', 'cebraspe', 'regimento interno', 'cerimonial', 'gabarito', 'simulado', 'lei seca'],
    },
    'camara-dos-deputados-analista-legislativo-registro-e-redacao-2027': {
        'pages': 1183,
        'topics': ['câmara dos deputados', 'registro e redação', 'cebraspe', 'regimento interno', 'gabarito', 'simulado', 'lei seca'],
    },
    'sema-ma-analista-ambiental-biologo-2027': {
        'pages': 1987,
        'topics': ['sema-ma', 'biólogo', 'fcc', 'fauna', 'gabarito', 'simulado', 'lei seca'],
    },
    'iprev-ma-tecnico-previdenciario-2027': {
        'pages': 2187,
        'topics': ['iprev', 'previdenciário', 'fcc', 'rpps', 'gabarito', 'simulado', 'lei seca'],
    },
    'fase-ma-especialista-socioeducativo-terapia-ocupacional-2027': {
        'pages': 1535,
        'topics': ['fase-ma', 'terapia ocupacional', 'fcc', 'sinase', 'gabarito', 'simulado', 'lei seca'],
    },
    'fase-ma-especialista-socioeducativo-pedagogia-2027': {
        'pages': 1969,
        'topics': ['fase-ma', 'pedagogia', 'fcc', 'sinase', 'gabarito', 'simulado', 'lei seca'],
    },
    'fase-ma-especialista-socioeducativo-enfermagem-2027': {
        'pages': 1795,
        'topics': ['fase-ma', 'enfermagem', 'fcc', 'sinase', 'gabarito', 'simulado', 'lei seca'],
    },
    'fase-ma-especialista-socioeducativo-direito-2027': {
        'pages': 2464,
        'topics': ['fase-ma', 'direito', 'fcc', 'sinase', 'gabarito', 'simulado', 'lei seca'],
    },
    'fase-ma-especialista-socioeducativo-servico-social-2027': {
        'pages': 1824,
        'topics': ['fase-ma', 'serviço social', 'fcc', 'sinase', 'gabarito', 'simulado', 'lei seca'],
    },
    'fase-ma-especialista-socioeducativo-psicologia-2027': {
        'pages': 1590,
        'topics': ['fase-ma', 'psicologia', 'fcc', 'sinase', 'gabarito', 'simulado', 'lei seca'],
    },
    'aged-ma-engenheiro-florestal-2027': {
        'pages': 2290,
        'topics': ['aged-ma', 'engenheiro florestal', 'fcc', 'código florestal', 'gabarito', 'simulado', 'lei seca'],
    },
    'aged-ma-engenheiro-agronomo-2027': {
        'pages': 2050,
        'topics': ['aged-ma', 'engenheiro agrônomo', 'fcc', 'defesa sanitária vegetal', 'gabarito', 'simulado', 'lei seca'],
    },
    'aged-ma-medico-veterinario-2027': {
        'pages': 1928,
        'topics': ['aged-ma', 'médico veterinário', 'fcc', 'riispoa', 'brucelose', 'gabarito', 'simulado'],
    },
    'aged-ma-tecnico-de-fiscalizacao-agropecuaria-2027': {
        'pages': 1629,
        'topics': ['aged-ma', 'fiscalização agropecuária', 'fcc', 'agrotóxicos', 'gabarito', 'simulado'],
    },
    'aged-ma-auxiliar-de-fiscalizacao-agropecuaria-2027': {
        'pages': 1522,
        'topics': ['aged-ma', 'fiscalização agropecuária', 'fcc', 'defesa sanitária', 'gabarito', 'simulado'],
    },
    'detran-ma-assistente-de-transito-2027': {
        'pages': 1984,
        'topics': ['detran-ma', 'código de trânsito', 'gabarito', 'simulado', 'lei nº 13.709'],
    },
    'detran-sp-agente-de-transito-2026': {
        'pages': 49,
        'topics': ['detran-sp', 'agente estadual de trânsito', 'instituto avalia', 'contran', 'gabarito'],
    },
    'autores-ibam-2026': {
        'pages': 34,
        'topics': ['autores', 'ibam', 'gabarito'],
    },
    'secretario-de-unidade-escolar-ibam-santos-2026': {
        'pages': 84,
        'topics': ['secretário', 'ibam', 'língua portuguesa', 'raciocínio lógico', 'eca', 'simulado'],
    },
}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    catalog = json.loads(Path('products/catalog.json').read_text())
    santos_sources = json.loads(Path('products/santos-media-sources.json').read_text())
    peif_source = json.loads(Path('products/sme-sp-peif-source.json').read_text())
    bucket = os.environ.get('R2_BUCKET', 'apostila')
    account = os.environ['R2_ACCOUNT_ID']
    s3 = boto3.client('s3', endpoint_url=f'https://{account}.r2.cloudflarestorage.com',
        region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],
        aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'],
        config=Config(signature_version='s3v4', retries={'max_attempts': 3}))
    fingerprints = {}
    report = []
    with tempfile.TemporaryDirectory(prefix='study-media-audit-') as directory:
        work = Path(directory)
        only = {x.strip() for x in os.environ.get('AUDIT_ONLY', '').split(',') if x.strip()}  # auditoria só da apostila em preparo
        if only: require(only <= set(catalog), f'AUDIT_ONLY fora do catálogo: {sorted(only - set(catalog))}')
        for slug, product in catalog.items():
            if only and slug not in only:
                continue
            if not product.get('active'):
                continue
            assets = product['assets']
            if product.get('kind') == 'simulados':  # caderno avulso de simulados: só PDF, sem áudio
                tracks = []
            else:
                tracks = [assets['summary'], *assets['chapters']]
            if product.get('kind') == 'simulados':
                require(not assets.get('chapters'), f'{slug}: simulados product should not list audio')
            elif product.get('kind') == 'curso':  # curso em aulas: resumo + pelo menos 8 aulas
                require(len(tracks) >= 9, f'{slug}: expected summary and at least eight lessons')
            else:
                require(len(tracks) >= 9, f'{slug}: expected summary and at least eight chapters')  # TCE-GO Técnico: 9 capítulos (11/12/2026)
            require(len({t['key'] for t in tracks}) == len(tracks), f'{slug}: repeated audio keys')
            pdf = work / 'source.pdf'
            s3.download_file(bucket, assets['pdfKey'], str(pdf))
            pages = [page.extract_text() or '' for page in PdfReader(pdf).pages]
            source = santos_sources.get(slug)
            pdf_sha = hashlib.sha256(pdf.read_bytes()).hexdigest()
            peif = peif_source if slug == peif_source['slug'] and pdf_sha == peif_source['pdfSha256'] else None
            if slug == peif_source['slug'] and not peif:
                print(f'NOTE {slug}: edição ampliada à venda; manifesto de origem descreve a edição anterior', flush=True)
            expectation = PRODUCT_EXPECTATIONS.get(slug)
            require(source or expectation, f'{slug}: missing media audit expectations')

            # Supplied Santos editions for portaria/inspetor have an image-only first page.
            readable_pages = pages[1:] if source else pages
            if expectation and expectation.get('blankPages'):
                allowed_blank = set(expectation['blankPages'])
                require(all(not pages[n - 1].strip() for n in allowed_blank), f'{slug}: expected blank verso changed')
                readable_pages = [text for n, text in enumerate(pages, 1) if n not in allowed_blank]
            if expectation and expectation.get('imagePages'):
                image_pages = set(expectation['imagePages'])
                require(all(not pages[n - 1].strip() for n in image_pages), f'{slug}: expected image-only pages changed')
                readable_pages = [text for n, text in enumerate(pages, 1) if n not in image_pages and n not in set(expectation.get('blankPages', []))]
            require(all(p.strip() for p in readable_pages), f'{slug}: unreadable PDF content pages')
            expected = source['pageCount'] if source else expectation['pages']
            require(len(pages) == expected, f'{slug}: unexpected PDF page count: {len(pages)} != {expected}')
            announced = (product.get('storefront') or {}).get('concurso', {}).get('paginas')
            if announced and not product.get('includes'):
                require(int(str(announced).replace('.', '')) == len(pages), f'{slug}: storefront announces {announced} pages but PDF has {len(pages)}')
            body = '\n'.join(pages).lower()
            if source:
                topics = ['agente de portaria' if slug.startswith('agente-') else 'inspetor de alunos', 'ibam', 'gabarito']
                require(hashlib.sha256(pdf.read_bytes()).hexdigest() == source['pdfSha256'], f'{slug}: PDF differs from supplied source')
                cover = work / 'cover.png'
                s3.download_file(bucket, assets['coverKey'], str(cover))
                require(hashlib.sha256(cover.read_bytes()).hexdigest() == source['coverSha256'], f'{slug}: cover differs from supplied source')
            else:
                topics = expectation['topics']
            require(all(word in body for word in topics), f'{slug}: PDF subject does not match product')

            manifest = None
            santos_tracks = {}
            if peif:
                require(hashlib.sha256(pdf.read_bytes()).hexdigest() == peif['pdfSha256'], f'{slug}: standardized PDF checksum mismatch')
                cover = work / 'cover.png'
                s3.download_file(bucket, assets['coverKey'], str(cover))
                require(hashlib.sha256(cover.read_bytes()).hexdigest() == peif['coverSha256'], f'{slug}: standardized cover checksum mismatch')
                record = json.loads(s3.get_object(Bucket=bucket, Key=f'{slug}/audio/manifest.json')['Body'].read())
                require(record['slug'] == slug and record['pdfSha256'] == peif['pdfSha256'], f'{slug}: manifest source mismatch')
                require(record['summary']['originalSha256'] == peif['summarySourceSha256'], f'{slug}: supplied summary source mismatch')
                completed = [record['summary'], *record['chapters']]
                santos_tracks = {track['key']: track for track in completed}
                require(len(completed) == 9 and set(santos_tracks) == {track['key'] for track in tracks}, f'{slug}: manifest track mapping mismatch')
                require(all(santos_tracks[track['key']]['id'] == track['id'] for track in tracks), f'{slug}: manifest track IDs differ from catalog')
                ranges = [santos_tracks[chapter['key']]['pages'] for chapter in assets['chapters']]
                require(ranges == peif['chapters'], f'{slug}: manifest chapter pages differ from PDF')
                covered = [page for first, last in ranges for page in range(first, last + 1)]
                require(covered == list(range(1, expected + 1)), f'{slug}: missing, repeated or unordered source pages')
            if source:
                record = json.loads(s3.get_object(Bucket=bucket, Key=f'{slug}/audio/manifest.json')['Body'].read())
                require(record['slug'] == slug and record['pdfSha256'] == source['pdfSha256'], f'{slug}: manifest source mismatch')
                santos_tracks = {track['key']: track for track in record['chapters']}
                require(len(record['chapters']) == 9 and set(santos_tracks) == {track['key'] for track in tracks}, f'{slug}: manifest track mapping mismatch')
                require(santos_tracks[assets['summary']['key']]['pages'] == source['summaryPages'], f'{slug}: manifest summary pages differ from source')
                require(all(santos_tracks[track['key']]['id'] == track['id'] for track in tracks), f'{slug}: manifest track IDs differ from catalog')
                ranges = [santos_tracks[chapter['key']]['pages'] for chapter in assets['chapters']]
                require(ranges == source['chapters'], f'{slug}: manifest chapter pages differ from source')
                covered = [page for first, last in ranges for page in range(first, last + 1)]
                require(covered == list(range(2, expected + 1)), f'{slug}: missing, repeated or unordered source pages')
            matao_meta = json.loads(Path('products/matao-2026-final-media.json').read_text())
            if slug == 'matao-sp-assistente-administrativo-2026' and pdf_sha != matao_meta['files']['pdf']['sha256']:
                print(f'NOTE {slug}: edição ampliada à venda; manifesto de origem descreve a edição anterior', flush=True)
            elif slug == 'matao-sp-assistente-administrativo-2026':
                metadata = matao_meta
                require(hashlib.sha256(pdf.read_bytes()).hexdigest() == metadata['files']['pdf']['sha256'],
                    'Matão: complete PDF differs from the audited publication')
                cover = work / 'cover-original.png'
                s3.download_file(bucket, assets['coverKey'], str(cover))
                require(hashlib.sha256(cover.read_bytes()).hexdigest() == metadata['files']['cover']['sha256'],
                    'Matão: original user cover checksum mismatch')
                completion = json.loads(s3.get_object(
                    Bucket=bucket, Key=f'{slug}/audio/manifest.json')['Body'].read())
                require(completion.get('readyForCheckout') is True, 'Matão: delivery release not finalized')
                require(completion.get('PDF') == assets['pdfKey']
                    and completion.get('cover') == assets['coverKey'],
                    'Matão: completion manifest delivery keys mismatch')
                require(completion.get('pages') == 49 and completion.get('questions') == 160 and completion.get('chapters') == 8,
                    'Matão: completion manifest curriculum mismatch')
                require(completion.get('language') == 'pt-BR',
                    'Matão: expected audiobook in Brazilian Portuguese')
                require(completion.get('summary') == assets['summary']['key']
                    and completion.get('chapterKeys') == [ch['key'] for ch in assets['chapters']],
                    'Matão: source manifest does not match buyer playback and download keys')
            if slug == 'redacao-nivel-fundamental-2026' and not assets['pdfKey'].endswith('-v3.pdf'):
                manifest = json.loads(s3.get_object(Bucket=bucket,
                    Key=f'{slug}/audio/manifest.json')['Body'].read())
                require(manifest['pdfKey'] == assets['pdfKey'], 'Redacao manifest: wrong PDF')
                require(manifest['summaryKey'] == assets['summary']['key'], 'Redacao manifest: wrong summary')
                require([c['key'] for c in manifest['chapters']] == [c['key'] for c in assets['chapters']],
                    'Redacao manifest: chapter mapping mismatch')
                covered = [p for c in manifest['chapters'] for p in range(c['pages'][0], c['pages'][1]+1)]
                require(covered == list(range(1, 20)), 'Redacao: missing, repeated or unordered source pages')

            durations = []
            for index, track in enumerate(tracks):
                media = work / 'track.mp3'
                s3.download_file(bucket, track['key'], str(media))
                digest = hashlib.sha256(media.read_bytes()).hexdigest()
                if source or peif:
                    require(digest == santos_tracks[track['key']]['sha256'], f'{slug}/{track["id"]}: audio differs from completion manifest')
                if slug == 'matao-sp-assistente-administrativo-2026' and pdf_sha == matao_meta['files']['pdf']['sha256']:
                    actual = s3.head_object(Bucket=bucket, Key=track['key'])
                    require(actual.get('Metadata', {}).get('sha256') == digest,
                        f'{slug}/{track["id"]}: recording checksum differs from private upload')
                require(digest not in fingerprints, f'{slug}/{track["id"]}: duplicate audio content')
                fingerprints[digest] = (slug, track['id'])
                probe = subprocess.run(['ffprobe', '-v', 'error', '-show_entries',
                    'format=duration:stream=codec_name', '-of', 'json', str(media)],
                    check=True, capture_output=True, text=True, timeout=60)
                info = json.loads(probe.stdout)
                seconds = float(info['format']['duration'])
                require(seconds > 10, f'{slug}/{track["id"]}: audio too short')
                if source or peif:
                    require(abs(seconds - santos_tracks[track['key']]['durationSeconds']) < 0.1,
                        f'{slug}/{track["id"]}: duration differs from completion manifest')
                require(any(s.get('codec_name') == 'mp3' for s in info['streams']),
                    f'{slug}/{track["id"]}: expected MP3 audio')
                decoded = subprocess.run(['ffmpeg', '-v', 'error', '-xerror', '-i', str(media),
                    '-f', 'null', '-'], capture_output=True, timeout=180)
                require(decoded.returncode == 0, f'{slug}/{track["id"]}: audio decoding failed')
                if manifest and index:
                    require(media.stat().st_size == manifest['chapters'][index-1]['bytes'],
                        f'{slug}/{track["id"]}: generated file size differs from manifest')
                url = s3.generate_presigned_url('get_object', Params={'Bucket': bucket,
                    'Key': track['key']}, ExpiresIn=120)
                with requests.get(url, headers={'Range': 'bytes=0-31'}, timeout=30) as response:
                    with media.open('rb') as audio_file:
                        expected_prefix = audio_file.read(32)
                    require(response.status_code == 206 and response.content == expected_prefix,
                        f'{slug}/{track["id"]}: signed streaming range failed')
                durations.append(round(seconds, 2))
                print(f'PASS {slug}/{track["id"]}: MP3 decoded; signed streaming; {seconds:.1f}s', flush=True)
            report.append({'slug': slug, 'pdf_pages': len(pages), 'summary_seconds': durations[0] if durations else None,
                'chapter_seconds': durations[1:], 'total_seconds': round(sum(durations), 2)})
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print('PASS: distinct product audio; all files decoded; summary and chapters available privately.')


if __name__ == '__main__':
    main()
