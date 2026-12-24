# Makes every sound effect of the game, from nothing: python tools/sound/effects.py [name ...]
# Needs numpy and scipy. You only need this to change the sounds; the .wav files are in the repo.
#
# The idea is the same as the pictures (see tools/art/STYLE.md): everything you hear is something
# in an old steel fusebox. Bombs are capacitors, so a blast is an electric arc, not a gunpowder
# boom. Each sound has its own seed, so the same script always gives the same files.
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile

from synth import (SR, add, arc, band, cabinet, crackle, curve, decay, drive, finish, glide, modes,
                   noise, osc, saw, sweep_low, t, unit)

OUT = Path(__file__).resolve().parents[2] / 'client' / 'assets' / 'sfx'

STEEL = [143, 227, 391, 548, 811, 1167, 1693, 2411]   # the cabinet door
GLASS = [2130, 3470, 4890, 6620, 8350]
BELL = [1, 2.0, 2.41, 3.0, 4.18, 5.43, 6.8]


def steel(rng, sec, tune=1.0, ring=0.16):
    f = [x * tune * rng.uniform(0.97, 1.03) for x in STEEL]
    return modes(sec, f, [ring * (1 - i * 0.09) for i in range(8)], [1, 0.9, 0.8, 0.6, 0.5, 0.35, 0.25, 0.15], rng)


def glass(rng, pieces, spread):
    parts = []
    for _ in range(pieces):
        k = rng.uniform(0.8, 1.5)
        parts.append((rng.uniform(0, 1) ** 1.6 * spread,
                      modes(0.22, [f * k for f in GLASS], [0.05, 0.04, 0.03, 0.02, 0.012], [1, 0.7, 0.5, 0.3, 0.2], rng),
                      rng.uniform(0.2, 1)))
    return unit(add(*parts))


def clack(rng, tune=1.0, sec=0.09):
    """A switch or relay snapping over: a tiny click, then the body it is screwed to."""
    snap = band(noise(rng, sec), 1800, 9000) * decay(sec, 0.0022, 0.0001)
    body = modes(sec, [f * tune for f in (310, 742, 1380, 2650, 4100)], [0.022, 0.016, 0.01, 0.007, 0.004], [0.8, 1, 0.8, 0.6, 0.4], rng)
    return unit(snap * 0.9 + body * 0.5)


def bell(freq, sec, ring, rng=None):
    return modes(sec, [freq * r for r in BELL], [ring / (1 + i * 0.55) for i in range(7)], [1, 0.6, 0.5, 0.35, 0.3, 0.18, 0.1], rng)


def brass(freq, sec, bright=1.0):
    """A dirty horn made of detuned mains hum."""
    raw = saw(freq, sec) + saw(freq * 1.006, sec) + saw(freq * 0.5, sec) * 0.8
    env = curve(sec, (0, 0), (0.018, 1), (0.09, 0.75), (sec * 0.8, 0.6), (sec, 0))
    return drive(sweep_low(raw, 500 + 3800 * bright * env ** 2, 0.9), 1.6) * env


def blast(rng, size):
    """size 1 = one bomb, 2 = a chain going off."""
    sec = 0.55 + 0.45 * size
    snap = band(noise(rng, 0.03), 1200) * decay(0.03, 0.004, 0.0001)
    zap = drive(osc(glide(0.14, 5200 * rng.uniform(0.85, 1.15), 140, 0.018) * (1 + 0.5 * osc(230, 0.14))), 3) * decay(0.14, 0.035, 0.0003)
    sub = drive(osc(glide(sec, 200, 54 - 7 * size, 0.045 + 0.02 * size)) * decay(sec, 0.12 + 0.09 * size, 0.002), 2.6)
    punch = drive(osc(glide(0.25, 420, 88, 0.022)) * decay(0.25, 0.06, 0.0005), 3)
    body = sweep_low(noise(rng, sec), glide(sec, 9500, 380, 0.05 + 0.035 * size), 0.8) * decay(sec, 0.1 + 0.08 * size, 0.0005)
    body = drive(body * 1.6, 2.5)
    # small speakers can't play the sub, so the weight has to be in the middle as well
    crunch = drive(band(noise(rng, sec), 220, 1300) * decay(sec, 0.05 + 0.05 * size, 0.001) * 2.5, 3)
    buzz = arc(rng, sec, 1.0) * curve(sec, (0, 0.2), (0.05, 1), (0.16 * size, 0.6), (sec * 0.8, 0.05), (sec, 0))
    # the arc stutters as it dies
    chop = np.repeat(rng.random(len(buzz) // 900 + 1) > 0.22, 900)[:len(buzz)]
    buzz *= band(chop.astype(float), None, 300)
    sparks = crackle(rng, curve(sec, (0, 900), (0.2, 320 * size), (sec, 12))) * curve(sec, (0, 1), (sec, 0.35))
    parts = [(0, snap, 1.1), (0, zap, 0.55), (0, sub, 0.62), (0.002, punch, 0.7), (0.002, body, 1.0), (0.003, crunch, 0.6),
             (0.01, unit(buzz), 0.5), (0.03, unit(sparks), 0.45), (0.004, unit(steel(rng, sec, 0.8 / size ** 0.3)), 0.42)]
    if size > 1:
        # the next bombs in the chain, and the glass that doesn't survive it
        for at in (0.085, 0.19):
            at *= rng.uniform(0.85, 1.15)
            parts += [(at, drive(osc(glide(0.4, 240, 38, 0.05)) * decay(0.4, 0.15, 0.001), 3), 0.5),
                      (at, drive(sweep_low(noise(rng, 0.5), glide(0.5, 7000, 400, 0.06)) * decay(0.5, 0.12), 3), 0.7),
                      (at, snap, 0.9)]
        parts.append((0.25, glass(rng, 12, 0.7), 0.16))
    return cabinet(drive(add(*parts), 1.5), rng, 0.3 * size, 0.32, 0.5 * size)


def place(rng):
    whine = osc(curve(0.2, (0, 420), (0.2, 1900))) * curve(0.2, (0, 0), (0.06, 0.6), (0.17, 1), (0.2, 0))
    thud = osc(glide(0.12, 260, 95, 0.015)) * decay(0.12, 0.035)
    return cabinet(add((0, clack(rng, 0.7), 1), (0, thud, 0.9), (0.03, whine + 0.4 * band(arc(rng, 0.2), 2000) * curve(0.2, (0, 0), (0.2, 0.4)), 0.17)), rng, 0.08, 0.2, 0.1)


def crate(rng):
    """A copper coil bursting off its wooden spool."""
    crack = add(*[(rng.uniform(0, 0.05), modes(0.08, [k * rng.uniform(0.8, 1.2) for k in (420, 960, 1730)], [0.014, 0.01, 0.006], [1, 0.8, 0.6], rng) + band(noise(rng, 0.08), 700, 5000) * decay(0.08, 0.005, 0.0002), rng.uniform(0.5, 1)) for _ in range(6)])
    wob = 1 + 0.10 * osc(glide(0.42, 46, 15, 0.12)) * np.exp(-t(0.42) / 0.16)
    spring = sum(a * osc(f * wob * rng.uniform(0.98, 1.02)) for f, a in ((523, 1), (1187, 0.7), (1931, 0.5), (3010, 0.3))) * decay(0.42, 0.085)
    return cabinet(drive(add((0, unit(crack), 1), (0.012, unit(spring), 0.34), (0, osc(glide(0.1, 220, 80, 0.02)) * decay(0.1, 0.03), 0.7)), 1.5), rng, 0.1, 0.22, 0.12)


def shock(rng, sec, deep):
    """Somebody touched the wire."""
    gate = band((np.sin(2 * np.pi * np.cumsum(curve(sec, (0, 34), (sec, 17))) / SR) > -0.35).astype(float), None, 400)
    zz = drive(arc(rng, sec, 0.8) * 0.9, 2) * gate * curve(sec, (0, 1), (sec * 0.6, 0.8), (sec, 0))
    growl = drive(saw(glide(sec, 330 * deep, 70 * deep, sec * 0.35)) * (1 + 0.6 * osc(61, sec)), 2.5) * curve(sec, (0, 1), (sec * 0.7, 0.5), (sec, 0))
    hit = drive(osc(glide(0.18, 300 * deep, 58, 0.025)) * decay(0.18, 0.06), 2.5)
    return add((0, band(noise(rng, 0.02), 1500) * decay(0.02, 0.003, 0.0001), 0.8), (0, hit, 1), (0.004, unit(zz), 0.7), (0.004, band(growl, 120, 3200), 0.38))


def hurt(rng):
    return cabinet(shock(rng, 0.42, 1.0), rng, 0.14, 0.2, 0.15)


def hurt_other(rng):
    return cabinet(band(shock(rng, 0.24, 1.35), 160, 5500), rng, 0.2, 0.35, 0.15)


def power_down(rng, sec, top):
    f = glide(sec, top, top * 0.09, sec * 0.36)
    motor = saw(f) + 0.7 * saw(f * 1.503) + 0.4 * osc(f * 4.02)
    return sweep_low(motor * (1 + 0.35 * osc(f / 9 + 3)), glide(sec, 4200, 180, sec * 0.35), 1.2) * curve(sec, (0, 0.8), (0.1, 1), (sec * 0.7, 0.6), (sec, 0))


def out(rng):
    """The last fuse blows: bang, glass, and the whole box winds down."""
    return cabinet(add((0, blast(rng, 1).mean(1), 0.95), (0.05, glass(rng, 9, 0.45), 0.25), (0.12, unit(power_down(rng, 1.45, 620)), 0.55),
                       (1.35, clack(rng, 0.5), 0.45), (1.36, osc(glide(0.3, 120, 45, 0.03)) * decay(0.3, 0.08), 0.6)), rng, 0.35, 0.22, 0.3)


def revive(rng):
    f = curve(0.6, (0, 90), (0.5, 720), (0.6, 740))
    up = sweep_low(saw(f) + 0.6 * saw(f * 1.5), curve(0.6, (0, 300), (0.55, 5200), (0.6, 5200)), 1.3) * curve(0.6, (0, 0), (0.45, 1), (0.58, 0.9), (0.6, 0))
    return cabinet(add((0, clack(rng, 0.8), 0.6), (0, unit(up), 0.42), (0.05, arc(rng, 0.5) * curve(0.5, (0, 0), (0.5, 0.3)), 0.3), (0.58, clack(rng, 1.2), 0.8),
                       (0.58, unit(bell(880, 0.8, 0.3) + bell(1318.5, 0.8, 0.3) * 0.8 + bell(1760, 0.8, 0.25) * 0.5), 0.6)), rng, 0.25, 0.28, 0.25)


def pickup(rng):
    notes = [(0, 659.3), (0.055, 987.8), (0.11, 1318.5), (0.165, 1975.5)]
    parts = [(at, unit(bell(f, 0.45, 0.13 + i * 0.03)), 0.6 + 0.1 * i) for i, (at, f) in enumerate(notes)]
    surge = osc(curve(0.2, (0, 180), (0.2, 720))) + 0.5 * saw(curve(0.2, (0, 180), (0.2, 720)))
    parts += [(0, surge * curve(0.2, (0, 0), (0.03, 1), (0.2, 0)), 0.45), (0, clack(rng, 1.3), 0.5), (0.16, unit(crackle(rng, curve(0.25, (0, 700), (0.25, 30)))), 0.2)]
    return cabinet(add(*parts), rng, 0.15, 0.22, 0.15)


def pickup_other(rng):
    return cabinet(add((0, unit(bell(987.8, 0.25, 0.07)), 0.7), (0.05, unit(bell(1318.5, 0.25, 0.08)), 0.7), (0, clack(rng, 1.4), 0.3)), rng, 0.15, 0.3, 0.1)


def tick(rng):
    return cabinet(add((0, clack(rng, 0.9), 1), (0, osc(glide(0.09, 420, 190, 0.012)) * decay(0.09, 0.022), 0.7), (0, bell(1244.5, 0.16, 0.035), 0.12)), rng, 0.08, 0.2, 0.06)


def go(rng):
    """The big lever goes up and the power comes on."""
    chord = sum(brass(f, 0.75, 1.1) for f in (146.8, 220, 293.7, 440))
    lever = add((0, clack(rng, 0.45), 1), (0.03, clack(rng, 0.6), 0.8), (0, unit(steel(rng, 0.5, 0.7)), 0.6), (0, drive(osc(glide(0.5, 210, 42, 0.04)) * decay(0.5, 0.16), 2.5), 1))
    return cabinet(drive(add((0, lever, 1), (0.03, unit(chord), 0.75), (0.03, unit(arc(rng, 0.45)) * curve(0.45, (0, 1), (0.45, 0)), 0.32)), 1.4), rng, 0.3, 0.28, 0.35)


def alarm(rng):
    """A trembler bell, like the one Ding is made of: a little hammer hitting brass 23 times a second."""
    one = [unit(bell(f, 0.5, 0.16, rng) + 0.5 * band(noise(rng, 0.5), 2500, 8000) * decay(0.5, 0.004, 0.0001)) for f in (1046.5, 1244.5)]
    parts = []
    for burst in (0, 0.62):
        parts += [(burst + i / 23 + rng.uniform(0, 0.003), one[i % 2], rng.uniform(0.75, 1)) for i in range(10)]
    hum = drive(saw(100, 1.15), 2) * curve(1.15, (0, 1), (0.42, 1), (0.47, 0), (0.62, 0), (0.63, 1), (1.05, 1), (1.15, 0))
    return cabinet(drive(add(*parts, (0, hum, 0.35)), 1.2), rng, 0.2, 0.2, 0.3)


def siren(rng):
    """Overload: everything in the box runs too fast, then the walls start to move."""
    f = np.concatenate([curve(0.62, (0, 140), (0.5, 560), (0.62, 590)), curve(0.98, (0, 330), (0.75, 760), (0.98, 700))])
    env = curve(1.6, (0, 0), (0.05, 1), (0.57, 1), (0.62, 0.15), (0.66, 1), (1.4, 1), (1.6, 0))
    horn = drive(sweep_low(saw(f) + saw(f * 1.012) + 0.8 * saw(f * 0.5), 700 + f * 5, 1.4), 2.8) * env
    shake = arc(rng, 1.6, 0.7) * env
    hit = blast(rng, 1).mean(1)
    return cabinet(add((0, hit, 0.75), (0, unit(horn), 0.62), (0, unit(shake), 0.3), (0, drive(osc(48, 1.6) * env, 2), 0.35)), rng, 0.4, 0.3, 0.4)


def slam(rng):
    """A porcelain block dropping into place."""
    clay = modes(0.25, [k * rng.uniform(0.97, 1.03) for k in (207, 468, 1090, 1875, 2960)], [0.05, 0.035, 0.02, 0.012, 0.008], [1, 0.8, 0.6, 0.45, 0.3], rng)
    return cabinet(drive(add((0, drive(osc(glide(0.3, 190, 58, 0.03)) * decay(0.3, 0.07), 2.5), 0.6), (0, unit(clay), 1.1),
                             (0, band(noise(rng, 0.12), 200, 3500) * decay(0.12, 0.018, 0.0003), 0.4), (0.03, unit(crackle(rng, curve(0.2, (0, 500), (0.2, 20)), 0.002)), 0.18)), 1.5), rng, 0.18, 0.3, 0.2)


def crushed(rng):
    crunch = add(*[(rng.uniform(0, 1) ** 1.3 * 0.2, band(noise(rng, 0.05), rng.uniform(300, 900), rng.uniform(2000, 6000)) * decay(0.05, rng.uniform(0.004, 0.014), 0.0002), rng.uniform(0.4, 1)) for _ in range(26)])
    return cabinet(drive(add((0, slam(rng).mean(1), 1), (0.03, unit(crunch), 0.75), (0.07, unit(steel(rng, 0.4, 0.6)), 0.4), (0.1, glass(rng, 8, 0.3), 0.3),
                             (0.12, unit(power_down(rng, 0.45, 400)), 0.35)), 1.5), rng, 0.2, 0.25, 0.25)


def win(rng):
    """Every lamp in the box comes on."""
    d, g, a, fs, hi = 293.7, 392.0, 440.0, 370.0, 587.3
    line = [(0, 0.16, (d, a)), (0.17, 0.16, (d, a)), (0.34, 0.16, (d, a)), (0.51, 0.36, (g, 493.9, hi)), (0.89, 0.16, (a, 554.4, 659.3)), (1.06, 1.15, (d, fs, a, hi, 740.0))]
    parts = []
    for at, sec, chord in line:
        parts.append((at, unit(sum(brass(f, sec, 1.1) for f in chord)), 0.62))
        parts.append((at, drive(osc(glide(0.3, 200, 73.4, 0.03)) * decay(0.3, 0.1), 2), 0.6))
        parts.append((at, clack(rng, 0.8), 0.3))
    parts += [(1.06 + i * 0.06, unit(bell(f, 0.9, 0.28)), 0.2) for i, f in enumerate((1174.7, 1480, 1760, 2349.3, 2960))]
    parts += [(1.06, unit(steel(rng, 0.9, 1.6, 0.3)), 0.2), (1.06, unit(crackle(rng, curve(1.0, (0, 500), (1.0, 20)))), 0.16)]
    return cabinet(drive(add(*parts), 1.2), rng, 0.35, 0.28, 0.4)


def lose(rng):
    """The lights go out one by one."""
    parts = []
    for i, (at, sec, chord) in enumerate([(0, 0.32, (293.7, 349.2)), (0.36, 0.32, (277.2, 329.6)), (0.72, 0.32, (261.6, 311.1)), (1.08, 1.05, (116.5, 233.1, 277.2))]):
        fall = brass(chord[0], sec, 0.5) + sum(brass(f, sec, 0.45) for f in chord[1:])
        parts += [(at, unit(fall), 0.65), (at, clack(rng, 0.6), 0.5)]
    parts += [(1.08, unit(power_down(rng, 1.1, 300)), 0.45), (1.1, unit(arc(rng, 0.7)) * curve(0.7, (0, 0.6), (0.7, 0)), 0.2), (2.1, clack(rng, 0.45), 0.5)]
    return cabinet(drive(add(*parts), 1.2), rng, 0.4, 0.3, 0.3)


def chat(rng):
    return cabinet(add((0, unit(bell(1174.7, 0.18, 0.04)), 0.7), (0.07, unit(bell(1568, 0.22, 0.05)), 0.8), (0, clack(rng, 1.6), 0.25)), rng, 0.08, 0.2, 0.08)


def join(rng):
    """Plugged in: the pins go into the socket, the hum comes up, ding."""
    hum = drive(saw(100, 0.4) + osc(200, 0.4), 1.5) * curve(0.4, (0, 0), (0.06, 1), (0.2, 0.7), (0.4, 0))
    return cabinet(add((0, clack(rng, 0.6), 0.8), (0.07, clack(rng, 0.8), 1), (0.08, unit(arc(rng, 0.08)) * decay(0.08, 0.03), 0.35), (0.09, hum, 0.28),
                       (0.17, unit(bell(784, 0.5, 0.16)), 0.45), (0.26, unit(bell(1174.7, 0.6, 0.2)), 0.55)), rng, 0.15, 0.22, 0.2)


def click(rng):
    return cabinet(add((0, clack(rng, 1.25, 0.06), 0.6), (0.028, clack(rng, 0.95, 0.06), 1)), rng, 0.05, 0.12, 0.04)


def deny(rng):
    x = [drive(saw(f, 0.13) + saw(f * 1.03, 0.13) + 0.3 * arc(rng, 0.13), 2.2) * curve(0.13, (0, 0), (0.006, 1), (0.11, 1), (0.13, 0)) for f in (147, 104)]
    return cabinet(band(add((0, x[0], 1), (0.16, x[1], 1)), 90, 3800), rng, 0.08, 0.15, 0.08)


# file -> (recipe, loudness in dB, stereo)
SOUNDS = {
    'boom': (lambda r: blast(r, 1), -10, True), 'boom2': (lambda r: blast(r, 1), -10, True), 'boom3': (lambda r: blast(r, 1), -10, True),
    'bigBoom': (lambda r: blast(r, 2), -8.5, True), 'bigBoom2': (lambda r: blast(r, 2), -8.5, True),
    'place': (place, -17, False), 'crate': (crate, -15, False), 'crate2': (crate, -15, False),
    'slam': (slam, -14, False), 'crushed': (crushed, -11, True), 'alarm': (alarm, -14, True), 'siren': (siren, -11, True),
    'pickup': (pickup, -14, True), 'pickupOther': (pickup_other, -17, False), 'hurt': (hurt, -11, True), 'hurtOther': (hurt_other, -15, False),
    'out': (out, -11, True), 'revive': (revive, -14, True), 'tick': (tick, -17, False), 'go': (go, -11, True),
    'win': (win, -12, True), 'lose': (lose, -14, True), 'chat': (chat, -19, False), 'join': (join, -16, False),
    'click': (click, -20, False), 'deny': (deny, -17, False),
}

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for i, (name, (make, loud, stereo)) in enumerate(SOUNDS.items()):
        if sys.argv[1:] and name not in sys.argv[1:]:
            continue
        x = finish(make(np.random.default_rng(1000 + i)), loud)
        if not stereo:
            x = x.mean(1)
        wavfile.write(OUT / f'{name}.wav', SR, (x * 32767).astype(np.int16))
        print(f'{name:12s} {len(x) / SR:5.2f} s   peak {np.abs(x).max():.2f}')
