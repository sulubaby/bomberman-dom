# The building blocks for our sounds. Everything starts from noise, sine waves and struck-metal
# "modes": there is not a single recording in here. Signals are numpy arrays, 44.1 kHz.
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100
MAINS = 50  # the hum of the house; an arc flares twice per cycle, so it buzzes at 100 Hz


def t(sec):
    return np.arange(int(sec * SR)) / SR


def noise(rng, sec):
    return rng.standard_normal(int(sec * SR))


def decay(sec, tau, attack=0.0008):
    x = t(sec)
    return np.exp(-x / tau) * np.minimum(1, x / attack)


def curve(sec, *points):
    """Straight lines through (seconds, value) points."""
    return np.interp(t(sec), [p[0] for p in points], [p[1] for p in points])


def glide(sec, a, b, tau):
    """A frequency that falls (or rises) from a towards b."""
    return b + (a - b) * np.exp(-t(sec) / tau)


def osc(freq, sec=None):
    f = np.full(int(sec * SR), float(freq)) if np.isscalar(freq) else freq
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def saw(freq, sec=None, n=24):
    """Saw wave from its harmonics, so it never aliases."""
    f = np.full(int(sec * SR), float(freq)) if np.isscalar(freq) else freq
    ph = 2 * np.pi * np.cumsum(f) / SR
    return sum(np.sin(k * ph) / k * (k * f < SR * 0.45) for k in range(1, n + 1)) * 0.6


def band(x, lo=None, hi=None, order=2):
    if lo and hi:
        return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)
    return sosfilt(butter(order, lo or hi, 'high' if lo else 'low', fs=SR, output='sos'), x)


def sweep_low(x, cutoff, res=0.7):
    """Low-pass filter whose cutoff moves (an array, one value per sample)."""
    out = np.empty(len(x))
    low = bnd = 0.0
    g = np.tan(np.pi * np.minimum(cutoff, 18000) / SR)
    k = 1 / res
    for i, v in enumerate(x):
        a = 1 / (1 + g[i] * (g[i] + k))
        v1 = a * (bnd + g[i] * (v - low))
        v2 = low + g[i] * v1
        bnd, low = 2 * v1 - bnd, 2 * v2 - low
        out[i] = v2
    return out


def drive(x, amount):
    """Overload: louder in the middle, rounder at the top."""
    return np.tanh(x * amount) / np.tanh(amount)


def unit(x):
    return x / (np.max(np.abs(x)) + 1e-9)


def modes(sec, freqs, taus, amps, rng=None, bend=0.0):
    """Something solid being struck: each mode is a sine that dies out at its own speed."""
    x = t(sec)
    out = np.zeros(len(x))
    for f, tau, a in zip(freqs, taus, amps):
        ph = rng.uniform(0, 6.28) if rng is not None else 0
        out += a * np.sin(2 * np.pi * f * (x + bend * 0.01 * (1 - np.exp(-x / 0.01))) + ph) * np.exp(-x / tau)
    return out * np.minimum(1, x / 0.0004) * np.minimum(1, (sec - x) / (sec * 0.25))  # never cut off mid-ring


def crackle(rng, rate, sharp=0.0012):
    """Sparks: random pops, `rate` per second (an array), a few of them much louder than the rest."""
    hits = (rng.random(len(rate)) < rate / SR) * rng.pareto(1.8, len(rate)).clip(0.1, 9)
    kern = np.exp(-t(sharp * 8) / sharp) * rng.standard_normal(len(t(sharp * 8)))
    return fftconvolve(hits * rng.choice([-1, 1], len(rate)), kern)[:len(rate)]


def arc(rng, sec, bright=1.0, hz=2 * MAINS, wobble=0.12):
    """An electric arc, BZZZT: noise that flares up twice per mains cycle, never quite evenly."""
    n = int(sec * SR)
    jitter = np.interp(np.arange(n), np.arange(0, n + 400, 400), rng.normal(1, wobble, len(np.arange(0, n + 400, 400))))
    ph = (np.cumsum(hz * jitter) / SR) % 1
    flare = np.exp(-ph * 5)
    hiss = band(noise(rng, sec), 900 * bright, 9000)
    tone = band(drive(flare * 2 - 0.6, 3), 80, 5000)
    return hiss * flare * 1.4 + tone * 0.5 + crackle(rng, np.full(n, 180.0)) * 0.5


def add(*parts):
    """Mix (start seconds, signal, gain) parts of any length."""
    n = max(int(s * SR) + len(x) for s, x, _ in parts)
    out = np.zeros(n)
    for s, x, g in parts:
        i = int(s * SR)
        out[i:i + len(x)] += x * g
    return out


def cabinet(x, rng, size=0.25, wet=0.25, tail=0.35):
    """Put a sound inside the fusebox: a small steel cupboard. Returns stereo."""
    x = np.concatenate([x, np.zeros(int(tail * SR))])
    ir_t = t(size * 2.5)
    out = []
    for _ in range(2):
        ir = rng.standard_normal(len(ir_t)) * np.exp(-ir_t / (size * 0.4))
        ir = band(ir, 140, 6500)
        for _ in range(7):  # the first bounces off the steel walls
            ir[rng.integers(80, 1400)] += rng.uniform(-14, 14)
        ir /= np.sqrt(np.sum(ir ** 2))
        out.append(x + wet * fftconvolve(x, ir)[:len(x)])
    return np.stack(out, 1)


def finish(x, loud, ceiling=0.94):
    """Even out: no rumble you can't hear, a set loudness, soft peaks, no click at either end."""
    if x.ndim == 1:
        x = x[:, None]
    x = np.stack([band(c, 28) for c in x.T], 1)
    env = np.max(np.abs(x), 1)
    last = np.nonzero(env > env.max() * 0.0025)[0][-1] + 1
    x = x[:last]
    win = min(len(x), int(0.2 * SR))
    for _ in range(4):
        # loudness = the loudest 200 ms, as the ear weighs it (less bass)
        heard = band(x.mean(1), 110)
        p = np.convolve(heard ** 2, np.ones(win) / win, 'full').max()
        x = x * (10 ** (loud / 20) / np.sqrt(p))
        x = np.where(np.abs(x) > 0.6, np.sign(x) * (0.6 + (ceiling - 0.6) * np.tanh((np.abs(x) - 0.6) / (ceiling - 0.6))), x)
    n = min(int(0.03 * SR), len(x) // 4)
    x[-n:] *= np.linspace(1, 0, n)[:, None] ** 2
    x[:20] *= np.linspace(0, 1, 20)[:, None]
    return x
