# (Copied from Bank_RuptTheHackathon docs/video/src/sfx.py; adds wheel notches and map drags.)
# Synthesizes the SFX track from events.json (times relative to the trimmed video start). No stock audio.
# usage: python3 sfx.py events.json out.wav [duration_s]
import json, sys, wave
import numpy as np

SR = 48000
DUR = float(sys.argv[3]) if len(sys.argv) > 3 else 60.0
rng = np.random.default_rng(7)
N = int(SR * DUR)
mix = np.zeros(N)

def t(n): return np.arange(n) / SR

def lowpass(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x); acc = 0.0
    for i, v in enumerate(x):
        acc = (1 - a) * v + a * acc; y[i] = acc
    return y

def bandpass(x, lo, hi): return lowpass(x, hi) - lowpass(x, lo)

def click():  # subtle mouse click: bright tick + tiny body, softer release ~70 ms later
    n = int(0.03 * SR); tt = t(n)
    tick = bandpass(rng.standard_normal(n), 1800, 7000) * np.exp(-tt / 0.0025)
    body = np.sin(2 * np.pi * 1150 * tt) * np.exp(-tt / 0.006) * 0.5
    k2 = bandpass(rng.standard_normal(n), 2500, 8000) * np.exp(-tt / 0.0018) * 0.45
    out = np.zeros(int(0.1 * SR))
    out[:n] += tick + body
    out[int(0.07 * SR):int(0.07 * SR) + n] += k2
    return out * 0.55

def key():  # soft mechanical key tap, slightly varied
    n = int(0.045 * SR); tt = t(n)
    f = rng.uniform(0.9, 1.1)
    clack = bandpass(rng.standard_normal(n), 1200 * f, 5200 * f) * np.exp(-tt / 0.004)
    thump = np.sin(2 * np.pi * 190 * f * tt) * np.exp(-tt / 0.012) * 0.6
    return (clack + thump) * rng.uniform(0.26, 0.34)

def whoosh(d):  # light air whoosh over the scroll duration
    n = int((d + 0.15) * SR); tt = t(n) / (n / SR)
    noise = rng.standard_normal(n)
    env = np.sin(np.pi * np.clip(tt, 0, 1)) ** 2
    a = bandpass(noise, 250, 1400); b = bandpass(noise, 900, 3800)
    sweep = np.clip(tt * 1.6, 0, 1)
    return (a * (1 - sweep) + b * sweep) * env * 0.33

def chime():  # clean two-note chime for the Plus checkout opening
    n = int(1.1 * SR); out = np.zeros(n)
    for start, f0, g in [(0.0, 1318.5, 0.32), (0.09, 1975.5, 0.26)]:
        s = int(start * SR); u = t(n - s)
        tone = sum(np.sin(2 * np.pi * f0 * h * u) * w for h, w in [(1, 1), (2.01, 0.25), (3.02, 0.08)])
        out[s:] += tone * np.exp(-u / 0.35) * (1 - np.exp(-u / 0.003)) * g
    return out

def pop():  # soft pop for each Plus feature beat
    n = int(0.12 * SR); tt = t(n)
    freq = 520 + 600 * np.exp(-tt / 0.018)
    ph = 2 * np.pi * np.cumsum(freq) / SR
    return np.sin(ph) * np.exp(-tt / 0.03) * (1 - np.exp(-tt / 0.002)) * 0.33

def place(sig, at):
    i = int(round(at * SR))
    if i >= N or i + len(sig) <= 0: return
    j = min(N, i + len(sig)); mix[max(0, i):j] += sig[max(0, -i):j - i]

ev = json.load(open(sys.argv[1]))['events']
for e in ev:
    at = e['t']
    if at < 0 or at >= DUR: continue
    k = e['type']
    if k == 'click': place(click(), at)
    elif k == 'key': place(key(), at)
    elif k == 'scroll' and e.get('dist', 0) >= 400: place(whoosh(e.get('dur', 600) / 1000) * 0.7, at)  # only long scrolls
    elif k == 'chime': place(chime(), at)
    elif k == 'pop': place(pop(), at)
    elif k == 'wheel': place(key() * 0.45, at)  # scroll-wheel notch: a quieter tap
    elif k == 'zoom': place(whoosh(e.get('dur', 2000) / 1000) * 0.45, at)
    elif k == 'drag': place(whoosh(e.get('dur', 900) / 1000) * 0.6, at)

peak = np.max(np.abs(mix)) or 1
mix = mix / peak * 10 ** (-3 / 20)  # -3 dBFS peak
fade = int(0.02 * SR); mix[-fade:] *= np.linspace(1, 0, fade)
pcm = (np.clip(mix, -1, 1) * 32767).astype('<i2')
with wave.open(sys.argv[2], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(np.repeat(pcm[:, None], 2, axis=1).tobytes())
print('events', len(ev), 'whooshes', sum(1 for e in ev if e['type'] == 'scroll' and e.get('dist', 0) >= 400))
