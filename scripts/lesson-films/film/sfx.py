"""Procedural sound effects for the lesson films (no provider, no cost).

    python3 scripts/lesson-films/film/sfx.py artifacts/lesson-films/sfx

Whoosh, pop, click, ding, boom, tap, sparkle, tick — 48 kHz stereo 16-bit.
"""
import sys, os, wave, numpy as np
SR = 48000
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)

def env(n, attack, decay, curve=6.0):
    t = np.arange(n) / SR
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    d = np.exp(-np.maximum(t - attack, 0) * (curve / max(decay, 1e-4)))
    return a * d

def onepole(x, cutoff):
    """time-varying one-pole lowpass; cutoff is an array in Hz"""
    y = np.zeros_like(x); acc = 0.0
    a = 1 - np.exp(-2 * np.pi * cutoff / SR)
    for i in range(len(x)):
        acc += a[i] * (x[i] - acc); y[i] = acc
    return y

def save(name, mono):
    mono = mono / (np.max(np.abs(mono)) + 1e-9) * 0.9
    st = np.stack([mono, mono], 1)
    with wave.open(os.path.join(out, name + '.wav'), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st * 32767).astype('<i2').tobytes())

def sine(f, n, phase=0):
    return np.sin(2 * np.pi * f * np.arange(n) / SR + phase)

# whoosh: filtered noise with a rising-then-falling band
n = int(0.42 * SR); t = np.arange(n) / SR
noise = rng.standard_normal(n)
cut = 300 + 3500 * np.sin(np.pi * np.clip(t / 0.42, 0, 1)) ** 1.5
lp = onepole(noise, cut); lp2 = onepole(noise, cut * 0.35)
save('whoosh', (lp - lp2) * env(n, 0.16, 0.26, 5))

# pop: quick downward chirp
n = int(0.12 * SR); t = np.arange(n) / SR
f = 900 * np.exp(-t * 18) + 220
save('pop', np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.004, 0.09, 6))

# click: tiny bright burst (LEGO brick)
n = int(0.05 * SR)
b = rng.standard_normal(n) * env(n, 0.001, 0.012, 7)
save('click', onepole(b, np.full(n, 6000.0)) - onepole(b, np.full(n, 1500.0)) + 0.3 * sine(2400, n) * env(n, 0.001, 0.02))

# ding: bright bell
n = int(0.9 * SR)
save('ding', sine(1046.5, n) * env(n, 0.003, 0.5) + 0.5 * sine(1568, n) * env(n, 0.003, 0.35) + 0.25 * sine(2093, n) * env(n, 0.003, 0.25))

# boom: heavy footstep
n = int(0.7 * SR); t = np.arange(n) / SR
f = 95 * np.exp(-t * 9) + 42
body = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.006, 0.42, 5)
thud = onepole(rng.standard_normal(n), np.full(n, 400.0)) * env(n, 0.002, 0.07, 7)
save('boom', body + 0.6 * thud)

# tap: button press
n = int(0.09 * SR)
save('tap', sine(190, n) * env(n, 0.002, 0.05, 7) + 0.5 * onepole(rng.standard_normal(n), np.full(n, 3000.0)) * env(n, 0.001, 0.012, 8))

# sparkle: rising arpeggio
n = int(0.75 * SR); s = np.zeros(n)
for i, f in enumerate([1318, 1568, 1976, 2349, 2794, 3136]):
    st = int(i * 0.07 * SR); m = n - st
    s[st:] += sine(f, m) * env(m, 0.003, 0.3) * 0.8
save('sparkle', s)

# tick: soft metronome
n = int(0.06 * SR)
save('tick', sine(1200, n) * env(n, 0.001, 0.03, 8) * 0.8 + 0.2 * onepole(rng.standard_normal(n), np.full(n, 2500.0)) * env(n, 0.001, 0.008))
print('sfx written to', out)
