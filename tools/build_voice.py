#!/usr/bin/env python3
"""Records every coach line that has no recording yet, in the same voice as the others, and rewrites voice-clips.ts.

  VoiceStudio must be open on this Mac (it runs locally and costs nothing). Then:
    python3 tools/build_voice.py            record what is missing
    python3 tools/build_voice.py --check    only list what is missing (exit 1 if anything is)
    python3 tools/build_voice.py --only "Legs straight." ...   record just these
    python3 tools/build_voice.py --redo "Sitting." ...         record these again, over the old take

Needs numpy, librosa, mlx_whisper, Node 22.18+ and an ffmpeg with mp3 support (on PATH, or in $FFMPEG).
"""
import argparse, io, json, os, re, subprocess, sys, urllib.request, uuid, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TS = ROOT / 'app/src/lib/voice-clips.ts'
OUT = ROOT / 'app/assets/voice'
API = 'http://127.0.0.1:3900'
VOICE = '9a2ae6ce'  # "PT Advisor Coach" in VoiceStudio
SEED = 42
WHISPER = 'mlx-community/whisper-large-v3-mlx'
# A few words on their own come out rushed or odd, so short lines are recorded with one of these after them, then cut.
TAILS = [
    'And then we carry on with the rest of the exercise, slowly and gently, all the way through today.',
    'Now we carry on with the rest of the exercise, slowly and gently, all the way through today.',
    'After that, we carry on with the rest of the exercise, slowly and gently, all the way through today.',
    'Today we carry on with the rest of the exercise, slowly and gently, all the way through.',
]
RATE = 24000
PACE = 19  # letters a second; faster than this sounds rushed next to the first recordings
PITCH = (145, 240)  # Hz; the first recordings are nearly all in here
SLOW = 8  # slower than this on a line of a few words means an odd pause

ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = '_ _ twenty thirty forty fifty sixty seventy eighty ninety'.split()

def words(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + ('-' + ONES[n % 10] if n % 10 else '')
    return 'one hundred' if n == 100 else str(n)

def spoken(line):
    t = re.sub(r'\d+', lambda m: words(int(m.group())), line).replace('Next:', 'Next up.')
    t = t[0].upper() + t[1:]
    return t if t[-1] in '.!?' else t + '.'

def say(text, speed=1.0, steps=16, seed=SEED):
    b = uuid.uuid4().hex
    f = {'text': text, 'language': 'en', 'profile_id': VOICE, 'seed': seed, 'num_step': steps, 'speed': speed}
    body = ''.join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in f.items()) + f'--{b}--\r\n'
    r = urllib.request.Request(API + '/generate', body.encode(), {'Content-Type': f'multipart/form-data; boundary={b}'})
    return urllib.request.urlopen(r, timeout=180).read()

def samples(raw):
    import numpy as np
    w = wave.open(io.BytesIO(raw))
    assert w.getframerate() == RATE and w.getsampwidth() == 2, 'unexpected audio format'
    return np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').reshape(-1, w.getnchannels()).mean(axis=1)

def hear(x, **kw):
    """What a listener hears in x (Whisper, on this Mac)."""
    import mlx_whisper, numpy as np
    y = np.interp(np.arange(0, len(x), RATE / 16000), np.arange(len(x)), x).astype('float32') / 32768
    y = np.concatenate([np.zeros(4800, 'float32'), y, np.zeros(8000, 'float32')])
    return mlx_whisper.transcribe(y, path_or_hf_repo=WHISPER, language='en', temperature=0, condition_on_previous_text=False, **kw)

def plain(t):
    t = re.sub(r'\d+', lambda m: ' ' + words(int(m.group())) + ' ', t.lower().replace('\u2019', "'"))
    return re.sub(r'[^a-z]', '', t.replace('towards', 'toward'))

def loud(x):
    import numpy as np
    h = RATE // 100
    return np.sqrt((x[: len(x) // h * h].reshape(-1, h) ** 2).mean(axis=1))

def cut(x, tail):
    """Trims silence, and the added sentence when there is one: at the quietest moment just before its first word."""
    e = loud(x)
    floor = max(60, e.max() * 0.02)
    end = len(e)
    if tail:
        ws = [w for g in hear(x, word_timestamps=True)['segments'] for w in g['words']]
        first = plain(tail.split()[0])
        at = [i for i, w in enumerate(ws) if plain(w['word']) == first and ws[-1]['end'] - w['start'] > 2.5]
        if not at: return None
        t = int((ws[at[-1]]['start'] - 0.3) * 100)
        lo, hi = max(10, t - 45), min(len(e), t + 25)
        # Middle of the quietest 60 ms around there.
        end = min(range(lo, hi - 6), key=lambda i: e[i: i + 6].sum()) + 3
    on = [i for i in range(end) if e[i] > floor]
    if not on: return None
    a, b = max(0, on[0] - 3), min(end, on[-1] + 12)
    return x[a * RATE // 100: b * RATE // 100]

def pitch(x):
    """Typical pitch in Hz. The same settings now and then come out as a man or a child."""
    import librosa, numpy as np
    f, voiced, _ = librosa.pyin(x.astype('float32') / 32768, fmin=65, fmax=450, sr=RATE)
    return float(np.median(f[voiced])) if voiced.any() else 0

def record(line):
    """Tries other endings, a slower reading, then higher quality, until the clip is heard as exactly the line at the pace of the
    first recordings (about 15 letters a second). Returns (clip, what was heard, match 0-1, letters a second, pitch)."""
    import difflib
    text, best = spoken(line), None
    off = lambda g: max(0, g[3] - PACE, SLOW - g[3] if len(plain(text)) >= 12 else 0) + max(0, PITCH[0] - g[4], g[4] - PITCH[1]) / 5
    tails = TAILS if len(text) < 60 else ['', *TAILS[:2]]
    # Another seed is the last resort: it is the same voice, a little further from the other clips.
    for speed, steps, seed in ((1.0, 16, SEED), (0.85, 16, SEED), (0.75, 16, SEED), (1.0, 32, SEED), (0.9, 32, SEED), (0.8, 32, SEED), (1.0, 16, 7), (1.0, 16, 11), (1.0, 16, 23)):
        for tail in tails if speed == 1 else tails[:2]:
            x = cut(samples(say(text + (tail and '\n\n' + tail), speed, steps, seed)), tail)
            if x is None: continue
            heard = hear(x)['text'].strip()
            score = difflib.SequenceMatcher(None, plain(text), plain(heard)).ratio()
            pace = len(plain(text)) / max(0.1, len(x) / RATE - 0.15)
            hz = pitch(x)
            got = (x, heard, score, pace, hz)
            if best is None or (score, -off(got)) > (best[2], -off(best)): best = got
            if best[2] == 1 and off(best) == 0: return best
    return best

def write_mp3(x, path):
    import numpy as np
    x = x.astype('float64')
    x *= 10 ** (-2.5 / 20) * 32767 / max(1, abs(x).max())  # same peak as the first recordings
    n = int(RATE * 0.02)
    x[-n:] *= np.linspace(1, 0, n)
    ff = os.environ.get('FFMPEG', 'ffmpeg')
    subprocess.run([ff, '-v', 'error', '-y', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-b:a', '56k', str(path)],
                   input=x.astype('<i2').tobytes(), check=True)
    return round(len(x) / RATE, 2)

def main():
    p = argparse.ArgumentParser()
    p.add_argument('--check', action='store_true')
    p.add_argument('--only', nargs='+')
    p.add_argument('--redo', nargs='+', default=[])
    a = p.parse_args()
    lines = json.loads(subprocess.run(['node', '--no-warnings', str(ROOT / 'tools/voice_lines.mjs')], check=True, capture_output=True, text=True).stdout)
    src = TS.read_text()
    row = re.compile(r'^  ("(?:[^"\\]|\\.)*"): \{ file: require\(\'../../assets/voice/(\d+)\.mp3\'\), secs: ([\d.]+) \},$', re.M)
    clips = {json.loads(k): (int(n), float(s)) for k, n, s in row.findall(src)}
    missing = [l for l in lines if l not in clips]
    if a.check:
        print(f'{len(lines)} lines, {len(missing)} without a recording')
        for l in missing: print(' ', l)
        sys.exit(1 if missing else 0)
    todo = a.redo or [l for l in a.only or missing if l not in clips]
    n = max(i for i, _ in clips.values()) + 1
    head = src[: src.index('export const CLIPS')]
    check = []
    for i, l in enumerate(todo, 1):
        got = record(l)
        if not got:
            check.append(l); print('FAILED', l); continue
        x, heard, score, pace, hz = got
        if score < 1 or pace > PACE or not PITCH[0] <= hz <= PITCH[1]:
            check.append(l); print(f'CHECK match {score:.2f}, pace {pace:.0f}, pitch {hz:.0f}, heard: {heard}')
        num = clips[l][0] if l in clips else n
        if num == n: n += 1
        clips[l] = (num, write_mp3(x, OUT / f'{num:03}.mp3'))
        print(f'{i}/{len(todo)} {num:03}.mp3 {clips[l][1]}s  {l}', flush=True)
        body = ''.join(f"  {json.dumps(k, ensure_ascii=False)}: {{ file: require('../../assets/voice/{v:03}.mp3'), secs: {s} }},\n" for k, (v, s) in clips.items())
        TS.write_text(head + 'export const CLIPS: Record<string, { file: number; secs: number }> = {\n' + body + '};\n')
    if check: print(f'{len(check)} to listen to:', *check, sep='\n  ')

main()
