"""Grava um capítulo em Faber com a mesma configuração do audiobook aprovado da Soldado PM-SP e guarda na área de espera. Não troca o que está no ar."""
import sys, re, os, json, wave, glob, subprocess, hashlib, difflib
import numpy as np
S, N = os.environ['SLUG'], os.environ['N']
ENV = dict(length_scale=1.1, noise_scale=.667, noise_w_scale=.8)
def partes(l, mx=420):
    if len(l) <= mx: return [l]
    P = []; a = ''
    for f in re.split(r'(?<=[.;:!?]) ', l):
        if a and len(a) + len(f) > mx: P.append(a); a = ''
        a = (a + ' ' + f).strip()
    return P + [a]
def letras(t):  # siglas soletradas: "A E E" sai "a é é", não "a i i"
    t = re.sub(r'\bpê é í\b', 'P é I', t)
    return re.sub(r'(?<=\b[A-Zé] )E\b|(?<![.!?:;] )(?<!^)\bE(?= [A-Z]\b)', 'é', t)
def lista(t):
    L = []
    for l in t.split('\n'):
        l = l.strip()
        if not re.search(r'\w', l): continue
        p = partes(l); L += [(x, i == len(p) - 1) for i, x in enumerate(p) if re.search(r'\w', x)]
    return L
def pedaco(k, K):
    try: from piper_tts import PiperVoice, SynthesisConfig
    except ImportError: from piper import PiperVoice, SynthesisConfig
    v = PiperVoice.load('v.onnx'); sr = v.config.sample_rate; _p = v.phonemize
    v.phonemize = lambda t: [[c for c in re.sub('(?<=[pbtdkɡgfvʃʒ])r', 'ɾ', ''.join(x))] for x in _p(letras(t))]
    cfg = SynthesisConfig(**ENV); L = lista(open(f'tts/{N}.txt', encoding='utf-8').read()); q = -(-len(L) // K); M = []; pos = 0
    w = wave.open(f'w/{k:02d}.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    for x, fim in L[k*q:(k+1)*q]:
        X = list(v.synthesize(x, cfg)); assert X, 'VAZIO ' + x[:40]
        a = np.concatenate([np.concatenate([c.audio_float_array, np.zeros(int(.16 * sr), dtype=np.float32)]) for c in X])
        act = a[np.abs(a) > .01]; r = np.sqrt((act ** 2).mean()) if len(act) else 1
        a = np.clip(a * min(3, .11 / r), -.97, .97); ini = pos
        if fim: a = np.concatenate([a, np.zeros(int(.38 * sr), dtype=np.float32)])
        w.writeframes((a * 32767).astype('<i2').tobytes()); pos += len(a); M.append([x, ini / sr, pos / sr])
    w.close(); json.dump(M, open(f'w/{k:02d}.json', 'w'), ensure_ascii=False)
def fecha():
    C = json.load(open('catalogo.json'))[S]; A = C['assets']; T = next(x for x in [A['summary'], *A['chapters']] if x['key'].endswith(f'/{N}.mp3'))
    F = sorted(glob.glob('w/*.wav')); open('l', 'w').write(''.join(f"file '{os.path.abspath(f)}'\n" for f in F))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'l', '-af', 'adelay=600,loudnorm=I=-18:TP=-2:LRA=9', '-ar', '44100', '-ac', '1', '-b:a', '64k',
                    '-metadata', 'title=' + T['title'], '-metadata', 'album=' + C['shortName'], '-metadata', 'artist=Trilha Aprova', 'o.mp3'], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-xerror', '-i', 'o.mp3', '-f', 'null', '-'], check=True)
    seg = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'o.mp3'], text=True)); t = open(f'tts/{N}.txt', encoding='utf-8').read()
    sil = re.findall(r'silence_duration: ([\d.]+)', subprocess.run(['ffmpeg', '-i', 'o.mp3', '-af', 'silencedetect=n=-45dB:d=2.5', '-f', 'null', '-'], capture_output=True, text=True).stderr)
    esp = sum(json.load(open(f[:-3] + 'json'))[-1][2] for f in F); pal = len(t.split())
    assert abs(seg - esp - .6) < 3 and 1.2 < pal / seg < 3.6 and len(sil) < 3, (seg, esp, pal, sil)
    from faster_whisper import WhisperModel
    m = WhisperModel('large-v3-turbo', compute_type='int8'); from num2words import num2words
    def ext(x):  # algarismos viram palavras dos dois lados: o Whisper escreve 14.967 onde o roteiro diz por extenso
        x = re.sub(r'(?<=\d)\.(?=\d{3}\b)', '', x); x = re.sub(r'(\d+) ?%', r'\1 por cento', x)
        x = re.sub(r'\b(\d{1,2})[ºª°]', lambda m: num2words(int(m[1]), lang='pt_BR', to='ordinal') if int(m[1]) else m[0], x)
        return re.sub(r'\d+', lambda m: ' ' + num2words(int(m[0]), lang='pt_BR') + ' ', x)
    norma = lambda x: re.sub(r'[^a-zà-ú]', '', ext(x).lower().replace('quatorze', 'catorze'))
    P = [(f, *x) for f in F for x in json.load(open(f[:-3] + 'json'))]; novo = set(json.load(open('novo.json'))) if os.path.exists('novo.json') else set()
    alvo = [p for p in P if any(y in p[1] or p[1] in y for y in novo)]
    B = [p for p in P if p not in alvo and 60 < len(p[1]) < 420 and re.search(r'(?i)[pbtdcgfv]r', p[1]) and len(re.findall(r'\d|\b[A-Z]\b', p[1])) < 4]
    if len(B) < 8: B = [p for p in P if p not in alvo and 40 < len(p[1])]
    n = 10; B = [B[int(i * len(B) / n)] for i in range(min(n, len(B)))]
    def ouve(p):
        f, x, a, z = p; w = wave.open(f); sr = w.getframerate(); w.setpos(int(a * sr)); au = np.frombuffer(w.readframes(int((z - a) * sr)), '<i2').astype(np.float32) / 32768
        au = np.interp(np.arange(0, len(au), sr / 16000), np.arange(len(au)), au).astype(np.float32)
        r = ' '.join(k.text for k in m.transcribe(au, language='pt', beam_size=5, condition_on_previous_text=False)[0]); a, c = norma(x), norma(r)
        return sum(b.size for b in difflib.SequenceMatcher(None, a, c, autojunk=False).get_matching_blocks()) / max(1, len(a)), r
    R = [ouve(p) for p in B]; Q = [ouve(p) for p in alvo]
    # só notas no log: o texto pago não aparece
    print('ESCUTA', [round(g, 2) for g, _ in R], 'TRECHO_NOVO', [round(g, 2) for g, _ in Q], flush=True)
    assert sum(g >= .8 for g, _ in R) >= .8 * len(R) and all(g >= .6 for g, _ in Q) and (bool(novo) <= bool(alvo)), 'voz não confere com o texto'
    import boto3
    T0 = os.environ['T']; C2 = ' '.join(r for _, r in Q)
    certo = re.search(r'(?i)tod[ao] *a? *parte', C2) if T0 == 'rosa' else re.search(r'(?i)basta a suspeita', C2) if T0 == 'aged' else re.search(r'(?i)14[. ]?967|14[. ]?960 e (?:7|sete)|[cq]u?atorze mil novecentos e sessenta e sete', C2)
    errado = re.search(r'(?i)sert[aã]o [eé] o mundo|nunca ocorreu|15[. ]?358|quinze mil', C2)
    print('TRECHO_CERTO', bool(certo), 'ERRADO', bool(errado), (C2[max(0, certo.start() - 90):certo.end() + 60] if certo else C2[-260:]), flush=True); assert certo and not errado
    s3 = boto3.client('s3', endpoint_url='https://dbad4dc0550693a69d5956df7344e001.r2.cloudflarestorage.com', region_name='auto', aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])
    K = T['key']; s3.download_file('apostila', K, 'velho.mp3')
    vs = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'velho.mp3'], text=True))
    # o áudio no ar tem de ser a leitura deste mesmo roteiro: 6 janelas de 75 s comparadas com o texto antigo
    W = lambda x: re.findall(r'[a-zà-ú]{3,}', x.lower()); a = W(open('tts0/' + N + '.txt', encoding='utf-8').read()); G = set(zip(a, a[1:])); nota = []
    for q in (.03, .2, .38, .57, .76, .94):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(vs * q), '-t', '75', '-i', 'velho.mp3', '-ac', '1', '-ar', '16000', 'c.wav'], check=True); w = wave.open('c.wav')
        b = W(' '.join(k.text for k in m.transcribe(np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32) / 32768, language='pt', beam_size=1)[0])); g = list(zip(b, b[1:]))
        nota.append(round(sum(x in G for x in g) / max(1, len(g)), 2))
    print('NO_AR', round(vs), 's NOVO', round(seg), 's MESMO_ROTEIRO', nota, flush=True); assert .62 < seg / vs < 1.45 and sorted(nota)[1] > .55, 'o áudio no ar não é deste roteiro'
    sha = lambda f: hashlib.sha256(open(f, 'rb').read()).hexdigest(); c = K.split('/audio/')[0] + '/audio/_antes_troca4b/' + K.split('/audio/')[1]
    if not s3.list_objects_v2(Bucket='apostila', Prefix=c).get('KeyCount'): s3.copy_object(Bucket='apostila', Key=c, CopySource={'Bucket': 'apostila', 'Key': K}); s3.download_file('apostila', c, 'copia.mp3'); assert os.path.getsize('copia.mp3') > 1e6
    s3.upload_file('o.mp3', 'apostila', K, ExtraArgs={'ContentType': 'audio/mpeg', 'CacheControl': 'private, no-store'}); s3.download_file('apostila', K, 'volta.mp3'); assert sha('volta.mp3') == sha('o.mp3')
    print('AUDIO_TROCADO', S, N, round(seg), flush=True)
    s3.delete_object(Bucket='apostila', Key=c); assert not s3.list_objects_v2(Bucket='apostila', Prefix=c).get('KeyCount'); print('ANTIGO_APAGADO', c, flush=True)
if __name__ == '__main__':
    fecha() if sys.argv[1] == 'fecha' else pedaco(int(sys.argv[1]), int(sys.argv[2]))
