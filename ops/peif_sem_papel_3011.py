#!/usr/bin/env python3
"""SME-SP PEIF (30/11): tira 'curso no papel' dos capítulos 1 e 8 e do resumo.
Log só com contagens e tempos; trechos transcritos só no rascunho privado."""
import hashlib, json, os, re, subprocess, sys, wave
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import publish_peif_media as P
import generate_audiobook as base

SRC = Path(os.environ.get('RUNNER_TEMP', '.')) / 'peif-private-sources'
OUT = Path('saida').resolve(); OUT.mkdir(exist_ok=True)
SLUG = P.SLUG
W = lambda s: s.replace(' ', r'\s+')
REGRAS = [
    (W('Curso Preparatório Completo no Papel'), 'Curso Preparatório Completo em PDF'),
    (W('CURSO PREPARATÓRIO NO PAPEL'), 'APOSTILA DIGITAL EM PDF + AUDIOBOOK'),
    (W('cursinho completo em papel'), 'cursinho completo em PDF'),
    (W('Integração papel') + r'\s*\+\s*áudio', 'Integração PDF + áudio'),
    (W('Método do Curso no Papel'), 'Método do Curso em PDF'),
    (W('método do curso no papel'), 'método do curso em PDF'),
    (W('curso completo em papel'), 'curso completo em PDF'),
    (W('Curso completo em papel'), 'Curso completo em PDF'),
]
LEGIT = re.compile(r'papel\s+da\s+escola', re.I)
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()


def corrigir(text):
    n = 0
    for pat, new in REGRAS:
        text, k = re.subn(pat, new, text); n += k
    resto = [m for m in re.finditer(r'\bpapel\b', text, re.I) if not LEGIT.match(text, m.start())]
    return text, n, len(resto)


def modelo():
    from faster_whisper import WhisperModel
    return WhisperModel('small', device='cpu', compute_type='int8', cpu_threads=4)


def varrer(mp3, nome):
    segs, info = modelo().transcribe(str(mp3), language='pt', beam_size=1, condition_on_previous_text=False)
    ruins, legit, linhas = [], 0, []
    for s in segs:
        if re.search(r'papel|impress', s.text, re.I):
            linhas.append(f'[{s.start:.1f}-{s.end:.1f}] {s.text.strip()}')
            if re.search(r'papel\s+da\s+escola', s.text, re.I): legit += 1
            else: ruins.append(round(s.start))
    (OUT / f'peif3011_{nome}_trechos.txt').write_text('\n'.join(linhas) + '\n', encoding='utf-8')
    return ruins, legit


def capitulo(n):
    from piper import PiperVoice
    spec, product = P.configuration()
    pdf = SRC / spec['pdfFile']
    assert sha(pdf) == spec['pdfSha256'], 'PDF original diferente'
    tr = P.prepare_texts(pdf)[n - 1]
    text, trocas, resto = corrigir(tr['text'])
    print('CAPITULO', n, '| trocas', trocas, '| papel fora de "papel da escola":', resto, '| palavras', len(tr['text'].split()), '->', len(text.split()), flush=True)
    assert trocas > 0 and resto == 0
    work = Path('w').resolve(); work.mkdir(exist_ok=True)
    voice = PiperVoice.load(str(base.ensure_voice(work)))
    parts = []
    for i, c in enumerate(P.speech_chunks(text, base.chunk_text)):
        wav = work / f'{i:04d}.wav'
        with wave.open(str(wav), 'wb') as s: voice.synthesize_wav(c, s)
        parts.append(wav)
    mp3 = OUT / f'peif3011_cap{n}.mp3'; base.join_audio(parts, mp3)
    secs = P.audio_details(mp3)
    assert 0.5 <= len(text.split()) / secs <= 5
    store = P.Store(); old = Path('w/old.mp3')
    store.client.download_file(store.bucket, tr['key'], str(old)); old_secs = P.audio_details(old)
    ruins, legit = varrer(mp3, f'cap{n}')
    print('CAPITULO', n, '| duração', round(old_secs), '->', round(secs), 's | trechos ruins na transcrição:', ruins, '| "papel da escola":', legit, flush=True)
    assert not ruins and abs(secs - old_secs) < 60
    fp = hashlib.sha256((base.VOICE_NAME + '\n' + spec['pdfSha256'] + '\n' + text).encode()).hexdigest()
    (OUT / f'peif3011_cap{n}.json').write_text(json.dumps({'key': tr['key'], 'reckey': f'{SLUG}/audio/chapter-{n}-record.json', 'durationSeconds': secs, 'sha256': sha(mp3), 'sourceSha256': fp, 'words': len(text.split())}))


def resumo():
    from faster_whisper import WhisperModel
    spec, product = P.configuration()
    src = SRC / spec['summaryFile']
    assert sha(src) == spec['summarySourceSha256'], 'resumo original diferente'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-t', '120', '-ac', '1', '-ar', '16000', 'head.wav'], check=True)
    segs, _ = modelo().transcribe('head.wav', language='pt', beam_size=5, word_timestamps=True, condition_on_previous_text=False)
    words = [w for s in segs for w in s.words]
    norm = lambda w: re.sub(r'[^\wà-ú]', '', w.word.lower())
    alvo = [i for i in range(len(words) - 1) if norm(words[i]) == 'no' and norm(words[i + 1]) == 'papel' and 30 < words[i].start < 80]
    assert len(alvo) == 1, ('alvos', len(alvo))
    a, b = words[alvo[0]].start, words[alvo[0] + 1].end
    print('RESUMO palavras "no papel" segundo o Whisper:', round(a, 2), '->', round(b, 2), flush=True)
    import numpy as np
    with wave.open('head.wav') as w: x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float)
    def emin(t0, t1):
        f = 160; s0, s1 = int(t0 * 16000), int(t1 * 16000)
        rms = [np.sqrt(np.mean(x[k:k + f] ** 2)) for k in range(s0, s1 - f, f // 2)]
        return (s0 + int(np.argmin(rms)) * (f // 2) + f // 2) / 16000
    cands = []
    for ca in [emin(a - 0.06, a + 0.16), a + 0.06, a + 0.10, a + 0.14]:
        for cb in [emin(b - 0.14, b + 0.08), b, b - 0.04]:
            if cb - ca > 0.25: cands.append((round(ca, 3), round(cb, 3)))
    mp3 = OUT / 'peif3011_resumo.mp3'; m = modelo(); ok = None
    for ca, cb in cands:
        fc = f'[0:a]atrim=0:{ca:.3f},asetpts=N/SR/TB[x];[0:a]atrim={cb:.3f},asetpts=N/SR/TB[y];[x][y]acrossfade=d=0.015:c1=tri:c2=tri[o]'
        subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-y', '-i', str(src), '-filter_complex', fc, '-map', '[o]', '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '2', str(mp3)], check=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', '44', '-t', '16', '-i', str(mp3), '-ac', '1', '-ar', '16000', 'trecho.wav'], check=True)
        txt = ' '.join(s.text for s in m.transcribe('trecho.wav', language='pt', beam_size=5, condition_on_previous_text=False)[0])
        bom = bool(re.search(r'\bcompleto\b', txt, re.I)) and not re.search(r'papel|complel', txt, re.I)
        print('RESUMO tentativa corte', ca, '->', cb, '| completo inteiro e sem papel:', bom, flush=True)
        if bom: ok = (ca, cb); break
    assert ok, 'nenhum corte limpo'
    a, b = ok
    print('RESUMO corte escolhido', a, '->', b, 's (', round(b - a, 3), 's)', flush=True)
    secs = P.audio_details(mp3)
    print('RESUMO duração', round(spec['summaryDurationSeconds'], 2), '->', round(secs, 2), flush=True)
    assert abs((spec['summaryDurationSeconds'] - secs) - (b - a)) < 0.3
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(mp3), '-t', '120', '-ac', '1', '-ar', '16000', 'novo.wav'], check=True)
    linhas = []
    for nome in ('head.wav', 'novo.wav'):
        segs, _ = modelo().transcribe(nome, language='pt', beam_size=5, condition_on_previous_text=False)
        segs = [s for s in segs if s.end > 30 and s.start < 80]
        linhas.append(f'### {nome}\n' + '\n'.join(f'[{s.start:.1f}-{s.end:.1f}] {s.text.strip()}' for s in segs))
        if nome == 'novo.wav':
            fica = sum(1 for s in segs if re.search(r'no\s+papel', s.text, re.I))
            print('RESUMO "no papel" restante entre 30 e 80 s:', fica, flush=True)
            assert fica == 0
    (OUT / 'peif3011_resumo_trechos.txt').write_text('\n\n'.join(linhas) + '\n', encoding='utf-8')
    ruins, legit = varrer(mp3, 'resumo_completo')
    print('RESUMO completo | trechos com papel/impress fora de "papel da escola":', ruins, flush=True)
    fp = hashlib.sha256((spec['summarySourceSha256'] + f'\nmp3-128k-stereo-44100-v1\ncorte-3011:{a:.3f}-{b:.3f}').encode()).hexdigest()
    (OUT / 'peif3011_resumo.json').write_text(json.dumps({'key': product['assets']['summary']['key'], 'reckey': f'{SLUG}/audio/summary-record.json', 'durationSeconds': secs, 'sha256': sha(mp3), 'sourceSha256': fp}))


if __name__ == '__main__':
    acao = sys.argv[1]
    capitulo(int(acao[3:])) if acao.startswith('cap') else resumo()
