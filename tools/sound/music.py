# Writes and plays the four songs of the game, from nothing: python tools/sound/music.py [song ...]
# Needs numpy, scipy and ffmpeg. You only need this to change the music; the .ogg files are in the repo.
#
# One tune runs through everything, the Fusebox theme: A D F, E F D, G# A.
#   menu     the box at night: the theme on little bells, plucked wires, relays ticking in swing
#   match    the power is on: the same theme, straight and fast, over a buzzing bass
#   sudden   overload: it gets faster, the bell rings, brass shouts the first notes
#   results  the lights come back: the theme in major
#
# The band is made of the same parts as the sound effects: bells, copper wire, mains hum, relays,
# porcelain and electric arcs. Notes that ring past the end are folded back to the start, so the
# loop has no seam.
import subprocess
import sys
import tempfile
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import fftconvolve

from synth import SR, arc, band, crackle, curve, decay, drive, glide, modes, noise, osc, saw, sweep_low, t, unit
from effects import clack

OUT = Path(__file__).resolve().parents[2] / 'client' / 'assets' / 'music'
STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def hz(name, up=0):
    """'F#4' -> 370 Hz"""
    n = STEP[name[0]] + name.count('#') - name[1:].count('b') + 12 * (int(name[-1]) + 1) + up
    return 440 * 2 ** ((n - 69) / 12)


# ---------- the instruments: frequency, seconds -> sound ----------
def env(sec, attack=0.004, release=0.05):
    x = t(sec)
    return np.minimum(1, x / attack) * np.minimum(1, (sec - x) / release)


@lru_cache(None)
def wire(f, sec, bright=1.0):
    """A plucked copper wire: high harmonics die first."""
    sec = max(sec, 0.25) + 0.25
    x = t(sec)
    out = sum(np.sin(2 * np.pi * f * k * np.sqrt(1 + 0.0002 * k * k) * x) * np.sin(k * 0.7) / k * bright ** (k / 6)
              * np.exp(-x * (2.2 + f / 160 + 0.55 * k * k ** 0.5)) for k in range(1, 22) if f * k < 15000)
    return unit(out) * env(sec, 0.002, 0.2)


@lru_cache(None)
def box(f, sec):
    """A small bell, like a music box."""
    sec = 1.5
    return unit(modes(sec, [f, f * 2.0, f * 3.01, f * 5.42, f * 8.1], [0.5, 0.3, 0.16, 0.07, 0.03], [1, 0.35, 0.3, 0.2, 0.1]))


@lru_cache(None)
def hum(f, sec):
    """Bass: mains hum, pushed until it growls."""
    x = t(sec)
    out = sum(np.sin(2 * np.pi * f * k * x) / k * np.exp(-x * k * 1.4) for k in range(1, 26) if f * k < 9000)
    return (0.75 * unit(drive(out, 2.2)) + 0.45 * np.sin(2 * np.pi * f * x)) * env(sec, 0.004, 0.03)


@lru_cache(None)
def spark(f, sec):
    """Lead: a thin square wave with the wobble of an arc in it."""
    x = t(sec)
    vib = f * (1 + 0.006 * np.sin(2 * np.pi * 5.6 * x) * np.clip((x - 0.14) / 0.2, 0, 1))
    out = 0
    for det in (0.9965, 1.0035):
        ph = 2 * np.pi * np.cumsum(vib * det) / SR
        out = out + sum(np.sin(k * ph) / k * np.cos(k * 0.55) * np.exp(-k * 0.05 - x * k * 0.16) for k in range(1, 24) if f * k < 12000)
    return unit(drive(unit(out), 1.5)) * env(sec, 0.006, 0.05) * (0.72 + 0.28 * np.exp(-x / 0.12))


@lru_cache(None)
def horn(f, sec):
    e = curve(sec, (0, 0), (0.02, 1), (0.1, 0.75), (max(sec * 0.8, 0.11), 0.6), (max(sec, 0.12), 0))
    return unit(drive(sweep_low(saw(f, sec) + saw(f * 1.006, sec), 450 + 3600 * e ** 2, 0.9), 1.5)) * e


@lru_cache(None)
def lamp(f, sec):
    """Pad: warm filament glow."""
    out = sum(saw(f * d, sec, 10) for d in (0.994, 1, 1.007))
    return unit(band(out, None, 1300)) * env(sec, min(0.25, sec / 3), min(0.3, sec / 3))


INSTRUMENTS = {'wire': wire, 'box': box, 'hum': hum, 'spark': spark, 'horn': horn, 'lamp': lamp}


def drums(rng):
    kick = drive(osc(glide(0.32, 210, 49, 0.028)) * decay(0.32, 0.11, 0.001), 2.4) + 0.4 * band(noise(rng, 0.32), 1500) * decay(0.32, 0.003, 0.0001)
    zap = arc(rng, 0.2, 1.1) * decay(0.2, 0.05, 0.0005)
    snare = drive(unit(0.8 * unit(zap) + 0.9 * band(noise(rng, 0.2), 700, 9000) * decay(0.2, 0.055, 0.0003)) + 0.7 * osc(glide(0.2, 330, 185, 0.012)) * decay(0.2, 0.05), 1.7)
    metal = sum(np.sign(osc(f, 0.35)) for f in (3170, 4410, 5230, 6710, 8020))
    return {
        'k': kick, 's': snare,
        'h': unit(band(metal + 2 * noise(rng, 0.35), 7000)) * decay(0.35, 0.018, 0.0003),
        'o': unit(band(metal + 2 * noise(rng, 0.35), 6500)) * decay(0.35, 0.09, 0.0005),
        'r': clack(rng, 0.9), 'c': clack(rng, 1.7),
        't': unit(modes(0.3, (196, 431, 960, 1750), (0.09, 0.05, 0.02, 0.01), (1, 0.6, 0.4, 0.3), rng)),
        'T': unit(modes(0.35, (131, 290, 640, 1200), (0.12, 0.06, 0.025, 0.01), (1, 0.6, 0.4, 0.3), rng)),
        'X': unit(band(metal + 5 * noise(rng, 0.35), 3500)) * decay(0.35, 0.12, 0.0005),
        'z': unit(arc(rng, 0.35, 0.8)) * curve(0.35, (0, 0), (0.3, 1), (0.35, 0)),
    }


class Song:
    def __init__(self, bpm, bars, seed, swing=0.0):
        self.beat = 60 / bpm
        self.n = int(round(bars * 4 * self.beat * SR))
        self.bars, self.swing, self.rng = bars, swing, np.random.default_rng(seed)
        self.kit = drums(self.rng)
        self.bus = {}
        self.kicks = []

    def at(self, beat):
        """Beat -> sample. Swing makes every off-beat eighth a little late."""
        half = beat % 1
        late = self.swing * (half if half <= 0.5 else 1 - half) * 2
        return int((beat + late * 0.5) * self.beat * SR)

    def put(self, bus, beat, x, gain, pan=0.0):
        out = self.bus.setdefault(bus, np.zeros((self.n, 2)))
        i = (self.at(beat) + np.arange(len(x))) % self.n  # past the end = back at the start
        a = (pan + 1) * np.pi / 4
        np.add.at(out, i, np.outer(x, (np.cos(a), np.sin(a))) * gain * self.rng.uniform(0.93, 1.05))

    def tune(self, bar, text, inst, gain, pan=0.0, up=0, bus=None, length=0.95):
        """'A4:.5 D5:.5 -:1' = notes and rests with their length in beats."""
        beat = bar * 4
        for word in text.replace('|', ' ').split():
            name, long = word.split(':')
            long = float(long)
            if name != '-':
                self.put(bus or inst, beat, INSTRUMENTS[inst](hz(name, up), round(long * length * self.beat, 4)), gain, pan)
            beat += long
        assert (beat / 4) % 1 == 0, f'bar {bar}: {beat - bar * 4} beats in "{text[:40]}"'

    def chords(self, bar, names, inst, gain, hits=((0, 4),), low=57, width=0.5):
        """One chord per bar, played at (beat, length) hits."""
        for i, name in enumerate(names.split()):
            notes = chord(name, low)
            for b, long in hits:
                for j, f in enumerate(notes):
                    self.put(inst, (bar + i) * 4 + b, INSTRUMENTS[inst](f, round(long * self.beat * 0.96, 4)), gain / len(notes) ** 0.5, width * (j / (len(notes) - 1) * 2 - 1))

    def beatbox(self, bar, bars, pattern, gain=1.0):
        """{'k': 'x...x...'} : sixteen steps a bar, X loud, x normal, o soft"""
        for key, steps in pattern.items():
            assert len(steps) % 16 == 0, (key, steps)
            for s in range(bars * 16):
                c = steps[s % len(steps)]
                if c == '.':
                    continue
                beat = bar * 4 + s / 4
                if key == 'k':
                    self.kicks.append(beat)
                g = {'X': 1.0, 'x': 0.75, 'o': 0.36}[c] * LEVEL[key] * gain
                self.put('drums', beat, self.kit[key], g, PAN.get(key, 0))

    def master(self, mix, echo=0.0, room=0.12, pump=0.35, loud=1.6):
        """Balance the buses, add echo and the steel box around them, duck under the kick."""
        n = self.n
        duck = np.ones(n)
        shape = 1 - pump * np.exp(-t(0.4) / 0.09)
        for b in set(self.kicks):
            i = (self.at(b) + np.arange(len(shape))) % n
            duck[i] = np.minimum(duck[i], shape)
        out, send = np.zeros((n, 2)), np.zeros((n, 2))
        for name, x in self.bus.items():
            g, wet, ec = mix[name]
            x = x * g
            if name != 'drums':
                x = x * duck[:, None]
            if ec and echo:
                d = int(0.75 * self.beat * SR)
                for k in range(1, 4):
                    x = x + np.roll(x, d * k, 0)[:, ::(-1) ** k] * ec * echo ** k
            out += x
            send += x * wet
        irt = t(1.1)
        for c in (0, 1):
            ir = band(self.rng.standard_normal(len(irt)) * np.exp(-irt / 0.22), 250, 6000)
            ir /= np.sqrt(np.sum(ir ** 2))
            wet = np.concatenate([send[-len(ir):, c], send[:, c]])
            out[:, c] += room * fftconvolve(wet, ir)[len(ir):len(ir) + n]
        # filter in a circle too, so the seam stays silent
        lap = np.concatenate([out[-SR:], out])
        out = np.stack([band(lap[:, c], 32)[SR:] for c in (0, 1)], 1)
        out = out / np.sqrt(np.mean(out ** 2)) * 0.13 * loud
        return np.tanh(out * 1.05) * 0.89


LEVEL = {'k': 1.0, 's': 0.62, 'h': 0.2, 'o': 0.22, 'r': 0.3, 'c': 0.2, 't': 0.5, 'T': 0.6, 'X': 0.4, 'z': 0.3}
PAN = {'h': 0.25, 'o': 0.25, 'r': -0.35, 'c': 0.4, 't': 0.3, 'T': -0.3, 'X': -0.15}
CHORDS = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'o': (0, 3, 6, 10), 'M7': (0, 4, 7, 11), '5': (0, 7, 12)}


def split(name):
    root = name[:2] if name[1:2] in ('#', 'b') else name[:1]
    return root, name[len(root):]


def chord(name, low):
    """The notes of a chord, each moved to the first place above `low`."""
    root, kind = split(name)
    base = STEP[root[0]] + root.count('#') - root[1:].count('b')
    return [440 * 2 ** ((low + (base + x - low) % 12 - 69) / 12) for x in sorted(CHORDS[kind], key=lambda x: (base + x - low) % 12)]


def bass(song, bar, names, pattern, gain=0.8, inst='hum'):
    """pattern: (beat, length, semitones above the root) for one bar"""
    for i, name in enumerate(names.split()):
        root, _ = split(name)
        f = hz(root + '1')
        f *= 2 if f < 41 else 1
        for b, long, up in pattern:
            song.put(inst, (bar + i) * 4 + b, INSTRUMENTS[inst](f * 2 ** (up / 12), round(long * song.beat * 0.92, 4)), gain)


# ---------- the Fusebox theme ----------
THEME = '''A4:.5 D5:.5 F5:1 E5:.5 F5:.5 D5:1 | G#4:.5 A4:1.5 -:2 |
Bb4:.5 D5:.5 G5:1 F5:.5 G5:.5 D5:1 | C#5:.5 E5:1.5 -:1 A4:.5 C#5:.5 |
D5:.5 F5:.5 A5:1 G#5:.5 A5:.5 F5:1 | Bb5:1 A5:.5 G5:.5 F5:1 D5:1 |
E5:.5 G5:.5 Bb5:.5 G5:.5 C#5:.5 E5:.5 G5:.5 E5:.5 | D5:2 -:2'''
THEME_CHORDS = 'Dm Dm Gm A7 Dm Bb Eo Dm'
BRIDGE = '''C5:1 F5:1 A5:1.5 G5:.5 | G5:1 E5:1 C5:2 | Bb4:1 D5:1 G5:1.5 F5:.5 | F5:1 D5:1 A4:2 |
D5:.5 F5:.5 Bb5:1 A5:.5 F5:.5 D5:1 | C5:.5 F5:.5 A5:1 G5:.5 F5:.5 C5:1 |
E5:.5 G5:.5 Bb5:1 A5:.5 G5:.5 E5:1 | C#5:1 E5:1 G5:1 A5:1'''
BRIDGE_CHORDS = 'F C Gm Dm Bb F Eo A7'


def menu():
    s = Song(108, 40, 11, swing=0.32)
    walk = [(0, 0.9, 0), (1, 0.9, 7), (2, 0.9, 12), (3, 0.9, 7)]
    ticks = {'r': 'x.....o.x.....o.', 'c': '....x..o....x.o.', 'h': 'o...o...o...o...'}
    parts = [(0, THEME_CHORDS), (8, THEME_CHORDS), (16, BRIDGE_CHORDS), (24, THEME_CHORDS), (32, 'Gm Dm Eo A7 Gm Dm A7 A7')]
    for bar, ch in parts:
        bass(s, bar, ch, walk, 0.9)
        s.chords(bar, ch, 'wire', 0.55, ((1, 0.4), (3, 0.4)), 60)
        s.chords(bar, ch, 'lamp', 0.32, ((0, 4),), 53, 0.8)
    s.beatbox(0, 40, ticks)
    s.beatbox(8, 24, {'k': 'x.........x.....', 's': '....o.......o...'}, 0.75)
    s.beatbox(39, 1, {'t': '........x.x.x...', 'T': '..............x.'}, 0.8)
    s.tune(0, THEME, 'box', 0.7, 0.15)
    s.tune(8, THEME, 'box', 0.6, 0.2)
    s.tune(8, THEME, 'wire', 0.55, -0.25, up=-12)
    s.tune(16, BRIDGE, 'horn', 0.4, -0.1, up=-12)
    s.tune(16, '-:2 F6:.5 C6:.5 A5:1 | -:2 E6:.5 C6:.5 G5:1 | -:2 D6:.5 Bb5:.5 G5:1 | -:2 D6:.5 A5:.5 F5:1 |'
           + '-:3 F6:.5 D6:.5 | -:3 F6:.5 C6:.5 | -:3 G6:.5 E6:.5 | -:4', 'box', 0.35, 0.4)
    s.tune(24, THEME, 'box', 0.7, 0.15)
    s.tune(24, THEME, 'spark', 0.22, -0.2)
    # the theme's first notes, passed round the box while everyone catches their breath
    s.tune(32, 'D5:.5 G5:.5 Bb5:1 -:2 | -:2 A4:.5 D5:.5 F5:1 | E5:.5 G5:.5 Bb5:1 -:2 | -:2 G#4:.5 A4:1.5 |'
           'G5:.5 Bb5:.5 D6:1 -:2 | -:2 D5:.5 F5:.5 A5:1 | G#5:.5 A5:1.5 G#5:.5 A5:1.5 | C#5:1 E5:1 G5:1 -:1', 'box', 0.6, 0.1)
    return s.master({'hum': (0.34, 0, 0), 'wire': (1.7, 0.45, 0), 'lamp': (1.0, 0.4, 0), 'box': (0.75, 0.9, 1), 'horn': (1.15, 0.6, 0),
                     'spark': (1.1, 0.6, 1), 'drums': (1.2, 0.25, 0)}, echo=0.32, room=0.4, pump=0.15, loud=1.0)


FAST = {'k': 'x...x...x...x.x.', 's': '....X.......X...', 'h': 'x.o.x.o.x.o.x.o.', 'o': '..x...x...x...x.', 'r': '...o..o....o..o.'}
DRIVE = [(i / 2, 0.42, 12 if i in (3, 6) else 0) for i in range(8)]
LEAD = '''A4:.5 D5:.5 F5:1 E5:.5 F5:.5 D5:1 | G#4:.5 A4:1 D5:.5 -:.5 A4:.5 D5:.5 E5:.5 |
F5:.5 D5:.5 Bb5:1 A5:.5 F5:.5 D5:1 | E5:.5 G5:1 E5:.5 C5:1 E5:1 |
A4:.5 D5:.5 F5:1 E5:.5 F5:.5 D5:1 | G#5:.5 A5:1 F5:.5 D5:1 F5:1 |
G5:.5 Bb5:.5 D6:1 C6:.5 Bb5:.5 G5:1 | A5:.5 G#5:.5 A5:.5 E5:.5 C#5:.5 E5:.5 A5:1'''
LEAD_CHORDS = 'Dm Dm Bb C Dm Dm Gm A'


def match():
    s = Song(150, 48, 22)
    riff = 'D3:.5 D3:.5 F3:.5 D3:.5 G#3:.5 A3:.5 F3:.5 D3:.5 | D3:.5 D3:.5 F3:.5 D3:.5 C4:.5 A3:.5 G#3:.5 F3:.5 |'
    for bar, ch in ((0, LEAD_CHORDS), (8, LEAD_CHORDS), (16, 'Bb C Dm Dm Bb C A A'), (32, LEAD_CHORDS), (40, 'Bb C Dm F Gm Bb A A')):
        bass(s, bar, ch, DRIVE, 0.9)
        s.chords(bar, ch, 'wire', 0.55, ((0.5, 0.3), (1.5, 0.3), (2.5, 0.3), (3.5, 0.3)), 62, 0.7)
    s.beatbox(0, 24, FAST)
    s.beatbox(32, 16, FAST)
    for bar in (7, 15, 23, 39, 47):
        s.beatbox(bar, 1, {'s': '........o.x.xxXX', 't': '....x.x.........', 'T': '......x.x.......'}, 0.8)
    for bar in (0, 8, 16, 32, 40):
        s.beatbox(bar, 1, {'X': 'X...............'})
    s.tune(0, LEAD, 'spark', 0.6, -0.1)
    s.tune(8, LEAD, 'spark', 0.55, -0.15)
    s.tune(8, LEAD, 'box', 0.4, 0.3, up=12)
    s.chords(8, LEAD_CHORDS, 'horn', 0.5, ((0, 0.4), (1.5, 0.4)), 57)
    # second tune: brass calls, the lead answers
    s.tune(16, 'D4:1.5 F4:.5 Bb4:2 | E4:1.5 G4:.5 C5:2 | F4:1 A4:1 D5:2 | -:4 | D4:1.5 F4:.5 Bb4:2 | E4:1.5 G4:.5 C5:2 | C#5:2 E5:2 | A5:3 -:1', 'horn', 0.6, 0.05)
    s.tune(16, '-:2 F5:.5 D5:.5 F5:.5 Bb5:.5 | -:2 G5:.5 E5:.5 G5:.5 C6:.5 | -:2 A5:.5 F5:.5 D5:.5 F5:.5 | G#5:.5 A5:.5 F5:.5 D5:.5 G#4:.5 A4:.5 D5:1 |'
           '-:2 F5:.5 D5:.5 F5:.5 Bb5:.5 | -:2 G5:.5 E5:.5 G5:.5 C6:.5 | -:4 | A4:.5 C#5:.5 E5:.5 G5:.5 A5:.5 G5:.5 E5:.5 C#5:.5', 'spark', 0.45, -0.2)
    # the power dips: only wires and relays, then it climbs back
    s.tune(24, riff * 4, 'wire', 1.0, -0.2, bus='riff')
    s.tune(28, riff * 2, 'wire', 0.7, 0.3, up=12, bus='riff')
    s.beatbox(24, 8, {'r': 'x..x..x.x..x..x.', 'c': '..x...x...x...xo'})
    s.beatbox(24, 4, {'k': 'x...............', 'T': '..........o.x...'})
    s.beatbox(28, 3, {'k': 'x...x...x...x...', 'h': 'o.o.o.o.o.o.o.o.'}, 0.9)
    s.beatbox(31, 1, {'k': 'x.x.x.x.x.......', 's': 'o.o.o.x.xxxxXXXX'})
    s.chords(24, 'Dm Dm Bb Bb Gm Gm A A', 'lamp', 0.5, ((0, 4),), 55, 0.9)
    bass(s, 28, 'Gm Gm A A', [(0, 3.8, 0)], 0.7)
    s.tune(32, LEAD, 'spark', 0.55, -0.15)
    s.tune(32, LEAD, 'horn', 0.35, 0.2, up=-12)
    s.tune(40, 'F5:1.5 D5:.5 Bb5:2 | G5:1.5 E5:.5 C6:2 | A5:.5 D6:.5 F6:1 E6:.5 F6:.5 D6:1 | C6:1 A5:1 F5:2 |'
           'G5:.5 Bb5:.5 D6:1 C6:.5 D6:.5 Bb5:1 | D6:1 Bb5:.5 A5:.5 F5:2 | E5:.5 A5:.5 C#6:1 B5:.5 C#6:.5 A5:1 | G#5:.5 A5:1.5 -:2', 'spark', 0.55, -0.1)
    s.chords(40, 'Bb C Dm F Gm Bb A A', 'horn', 0.5, ((0, 0.9), (1.5, 0.4), (3, 0.4)), 57)
    return s.master({'hum': (0.46, 0, 0), 'wire': (0.95, 0.3, 0), 'riff': (1.05, 0.45, 0.6), 'lamp': (1.0, 0.4, 0), 'box': (0.8, 0.6, 1), 'horn': (0.75, 0.45, 0),
                     'spark': (0.72, 0.35, 0.8), 'drums': (0.85, 0.12, 0)}, echo=0.28, room=0.3, pump=0.4, loud=1.35)


def sudden():
    s = Song(176, 48, 33)
    run = [(i / 4, 0.23, u) for i, u in enumerate((0, 0, 12, 0, 0, 1, 0, 0, 12, 0, 0, 6, 0, 5, 1, 0))]
    hard = {'k': 'x..x..x.x..x..x.', 's': '....X.......X..o', 'h': 'x.x.x.x.x.x.x.x.', 'r': 'o.oo.oo.o.oo.oo.'}
    a, b = 'Dm Dm Eb Eb Dm Dm Bb A', 'Gm Gm Dm Dm Eb Eb A A'
    for bar, ch in ((0, a), (8, a), (16, b), (32, a), (40, b)):
        bass(s, bar, ch, run, 0.85)
        s.beatbox(bar, 8, hard)
        s.beatbox(bar, 1, {'X': 'X...............'})
        s.beatbox(bar + 7, 1, {'s': 'o.o.x.x.xxxxXXXX', 'T': 'x..x..x.........'}, 0.85)
    # the alarm bell never stops, it only moves
    for bar in range(48):
        if not 24 <= bar < 28:
            f = ('D6:.25 A5:.25 ' if (bar // 8) % 2 == 0 else 'D6:.25 G#5:.25 ') * 8
            s.tune(bar, f, 'box', 0.17, 0.45 if bar % 2 else -0.45, bus='alarm')
    shout = 'A3:.5 D4:.5 F4:1.5 -:1.5 | G#3:.5 A3:1.5 -:2 | Bb3:.5 Eb4:.5 G4:1.5 -:1.5 | A3:.5 Bb3:1.5 -:2 |' \
            'A3:.5 D4:.5 F4:1.5 -:1.5 | G#4:.5 A4:1.5 -:2 | Bb4:1 A4:1 F4:1 D4:1 | C#4:1 E4:1 A4:2'
    for bar in (0, 8, 32):
        s.tune(bar, shout, 'horn', 0.7, -0.1)
        s.tune(bar, shout, 'horn', 0.4, 0.25, up=-12)
    s.tune(8, '-:2.5 F5:.25 E5:.25 F5:.25 D5:.25 A4:.5 | -:2 A5:.25 G#5:.25 A5:.25 F5:.25 D5:1 | -:2.5 G5:.25 F5:.25 G5:.25 Eb5:.25 Bb4:.5 | -:2 Bb5:.25 A5:.25 Bb5:.25 G5:.25 Eb5:1 |'
              '-:2.5 F5:.25 E5:.25 F5:.25 D5:.25 A4:.5 | -:2 A5:.25 G#5:.25 A5:.25 F5:.25 D5:1 | D5:.5 F5:.5 Bb5:.5 F5:.5 D6:.5 Bb5:.5 F5:.5 D5:.5 | C#5:.5 E5:.5 A5:.5 E5:.5 C#6:.5 A5:.5 E5:.5 C#5:.5', 'spark', 0.5, 0.15)
    high = '''D5:.5 G5:.5 Bb5:1 A5:.5 Bb5:.5 G5:1 | D6:1.5 C6:.5 Bb5:1 G5:1 | A4:.5 D5:.5 F5:1 E5:.5 F5:.5 D5:1 | A5:1.5 G5:.5 F5:1 D5:1 |
    Eb5:.5 G5:.5 Bb5:1 A5:.5 Bb5:.5 G5:1 | Eb6:1.5 D6:.5 Bb5:1 G5:1 | A5:.5 G#5:.5 A5:.5 E5:.5 C#5:.5 E5:.5 A5:.5 C#6:.5 | E6:1 C#6:1 A5:2'''
    for bar in (16, 40):
        s.tune(bar, high, 'spark', 0.58, -0.1)
        s.chords(bar, b, 'horn', 0.5, ((0, 0.4), (0.75, 0.4), (1.5, 0.4), (3, 0.4)), 55)
    s.tune(40, high, 'horn', 0.35, 0.2, up=-12)
    # half speed: the walls are moving, then everything at once
    s.chords(24, 'Dm Eb Dm Eb', 'horn', 0.7, ((0, 2.4),), 50)
    bass(s, 24, 'Dm Eb Dm Eb', [(0, 3.8, 0)], 1.0)
    s.beatbox(24, 4, {'k': 'X.........x.....', 'T': '......x...x.x.x.', 's': '........X.......', 'z': '............x...'})
    bass(s, 28, 'Bb Bb A A', run, 0.85)
    s.chords(28, 'Bb Bb A A', 'lamp', 0.6, ((0, 4),), 58, 0.9)
    s.tune(28, 'D5:.25 F5:.25 Bb5:.25 F5:.25 ' * 4 + 'F5:.25 Bb5:.25 D6:.25 Bb5:.25 ' * 4 + 'E5:.25 A5:.25 C#6:.25 A5:.25 ' * 4 + 'A5:.25 C#6:.25 E6:.25 C#6:.25 ' * 4, 'spark', 0.42, 0.1)
    s.beatbox(28, 4, {'k': 'x...x...x...x...', 'h': 'x.x.x.x.x.x.x.x.'})
    s.beatbox(30, 2, {'s': 'o.o.o.o.x.x.x.x.xxxxxxxxXXXXXXXX'}, 0.8)
    return s.master({'hum': (0.47, 0, 0), 'lamp': (1.3, 0.4, 0), 'alarm': (0.8, 0.4, 0), 'horn': (0.68, 0.4, 0),
                     'spark': (0.85, 0.3, 0.7), 'drums': (0.85, 0.12, 0)}, echo=0.22, room=0.3, pump=0.35, loud=1.5)


def results():
    s = Song(104, 32, 44, swing=0.22)
    glad = '''A4:.5 D5:.5 F#5:1 E5:.5 F#5:.5 D5:1 | G#4:.5 A4:1.5 -:1 A4:.5 B4:.5 | B4:.5 D5:.5 G5:1 F#5:.5 G5:.5 D5:1 | C#5:.5 E5:1.5 -:1 A4:.5 C#5:.5 |
    D5:.5 F#5:.5 A5:1 G#5:.5 A5:.5 F#5:1 | B5:1 A5:.5 G5:.5 F#5:1 D5:1 | E5:.5 G5:.5 B5:.5 G5:.5 C#5:.5 E5:.5 G5:.5 E5:.5 | D5:2 -:2'''
    ch = 'D Bm7 G A7 D GM7 Em7 D'
    mid = '''B4:1 D5:1 G5:1.5 F#5:.5 | A5:1 F#5:1 D5:2 | E5:.5 G5:.5 B5:1 A5:.5 G5:.5 E5:1 | F#5:1 D5:1 A4:2 |
    G5:1 B5:1 D6:1.5 B5:.5 | A5:1 F#5:1 D5:1 F#5:1 | E5:1 G5:1 B5:1 G5:1 | A5:2 C#5:1 E5:1'''
    mch = 'G D Em7 D G D Em7 A7'
    bounce = [(0, 0.9, 0), (1.5, 0.4, 0), (2, 0.9, 7), (3, 0.45, 12), (3.5, 0.4, 7)]
    for bar, names in ((0, ch), (8, ch), (16, mch), (24, ch)):
        bass(s, bar, names, bounce, 0.85)
        s.chords(bar, names, 'lamp', 0.4, ((0, 4),), 54, 0.8)
        s.chords(bar, names, 'wire', 0.6, ((0.5, 0.4), (1.5, 0.4), (2.5, 0.4), (3.5, 0.4)), 62, 0.6)
    s.beatbox(0, 32, {'k': 'x.....x.x.......', 's': '....x.......x...', 'r': 'o...o...o...o...', 'h': 'x.o.x.o.x.o.x.o.'}, 0.85)
    for bar in (7, 15, 23, 31):
        s.beatbox(bar, 1, {'t': '........x.x.....', 'T': '............x.x.'}, 0.8)
    s.tune(0, glad, 'box', 0.7, 0.15)
    s.tune(0, glad, 'wire', 0.5, -0.25, up=-12, bus='second')
    s.tune(8, glad, 'spark', 0.4, -0.1)
    s.tune(8, glad, 'box', 0.4, 0.3, up=12)
    s.chords(8, ch, 'horn', 0.45, ((0, 0.8), (2.5, 0.4)), 57)
    s.tune(16, mid, 'horn', 0.55, 0, up=-12)
    s.tune(16, mid, 'box', 0.4, 0.3)
    s.tune(24, glad, 'horn', 0.45, -0.15, up=-12)
    s.tune(24, glad, 'box', 0.65, 0.15)
    s.tune(24, glad, 'spark', 0.28, 0.2)
    return s.master({'hum': (0.38, 0, 0), 'wire': (1.15, 0.35, 0), 'second': (1.9, 0.45, 0), 'lamp': (0.75, 0.4, 0), 'box': (0.7, 0.7, 1), 'horn': (0.65, 0.5, 0),
                     'spark': (1.0, 0.4, 0.8), 'drums': (0.85, 0.2, 0)}, echo=0.28, room=0.35, pump=0.2, loud=1.15)


SONGS = {'menu': menu, 'match': match, 'sudden': sudden, 'results': results}

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or SONGS:
        x = SONGS[name]()
        with tempfile.TemporaryDirectory() as tmp:
            wav = f'{tmp}/{name}.wav'
            wavfile.write(wav, SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-c:a', 'libvorbis', '-q:a', '4', '-map_metadata', '-1', str(OUT / f'{name}.ogg')], check=True)
        print(f'{name:8s} {len(x) / SR:5.1f} s   peak {np.abs(x).max():.2f}   first/last sample {x[0].round(3)} {x[-1].round(3)}')
