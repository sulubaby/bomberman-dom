# The big pictures: title / match / results backgrounds, the waiting-room shelf, the logo and the interface plates.
# The town is drawn once at full brightness, layer by layer; each layer is then dimmed by swapping palette
# colours, and the bright version shows through (dithered) wherever a lamp shines. Three moods, one town.
import math, random, sys
import numpy as np
from PIL import Image, ImageDraw
from common import PAL, rgb, new, save, preview

W, H = 480, 270
STREET = 246
BAYER = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) + 0.5) / 16

# ---------------------------------------------------------------- helpers

class Pen:
    """ImageDraw with palette names and (x, y, w, h) rectangles."""
    def __init__(self, im):
        self.im, self.d = im, ImageDraw.Draw(im)
    def r(self, x, y, w, h, c):
        if w > 0 and h > 0:
            self.d.rectangle((x, y, x + w - 1, y + h - 1), fill=rgb(c))
    def p(self, x, y, c):
        if 0 <= x < self.im.width and 0 <= y < self.im.height:
            self.im.putpixel((int(x), int(y)), rgb(c))
    def l(self, x0, y0, x1, y1, c, w=1):
        self.d.line((x0, y0, x1, y1), fill=rgb(c), width=w)
    def o(self, cx, cy, rx, ry, c):
        self.d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=rgb(c))
    def poly(self, pts, c):
        self.d.polygon(pts, fill=rgb(c))
    def box(self, x, y, w, h, c, cut=1):
        """A filled box with its corners nibbled off."""
        for i in range(h):
            e = max(0, cut - min(i, h - 1 - i))
            self.r(x + e, y + i, w - 2 * e, 1, c)

def tile(h, w):
    return np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w]

def bands(v, ramp, soft=0.5):
    """A smooth field to flat bands of `ramp`, with a narrow dithered seam between them."""
    h, w = v.shape
    i = np.clip(np.floor(v + (tile(h, w) - 0.5) * soft), 0, len(ramp) - 1).astype(int)
    return np.array([rgb(c) for c in ramp], np.uint8)[i]

def halo(shape, lights):
    h, w = shape
    yy, xx = np.mgrid[0:h, 0:w]
    f = np.zeros(shape)
    for x, y, r, s in lights:
        f = np.maximum(f, s * np.clip(1 - np.hypot(xx - x, yy - y) / r, 0, 1))
    return f

def remap(im, table):
    a = np.array(im); out = a.copy()
    for k, v in table.items():
        m = (a[..., :3] == rgb(k)[:3]).all(-1) & (a[..., 3] > 0)
        out[m] = rgb(v)
    return Image.fromarray(out)

def lit(im, table, light):
    """Dim a layer with `table`; keep the bright original where the light field beats the dither."""
    a, b = np.array(remap(im, table)), np.array(im)
    m = light > 0.42 + 0.14 * tile(*light.shape)
    a[m] = b[m]
    return Image.fromarray(a)

def cable(pen, pts, r, c, ink="ink"):
    """A round cable through points: outline, body, a sheen on the upper left. c = (light, base, dark)."""
    P = []
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(1, int(max(abs(x1 - x0), abs(y1 - y0)) * 2))
        P += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n + 1)]
    P = [(int(round(x)), int(round(y))) for x, y in P]
    def stamp(q, col, o):
        for x, y in P:
            pen.r(x + o, y + o, q, q, col)
    a = -(r // 2)
    if ink: stamp(r + 2, ink, a - 1)
    stamp(r, c[2], a)
    if r > 1: stamp(r - 1, c[1], a)
    if r > 2: stamp(1, c[0], a + (1 if r > 3 else 0))

def sag(x0, y0, x1, y1, drop, n=40):
    return [(x0 + (x1 - x0) * t / n, y0 + (y1 - y0) * t / n + drop * 4 * (t / n) * (1 - t / n)) for t in range(n + 1)]

WIN = {"on": ("glow", "amber", "honey"), "off": ("board", "deep", "deep")}

def window(p, x, y, w, h, on=True):
    a, b, c = WIN["on" if on else "off"]
    p.r(x - 1, y - 1, w + 2, h + 2, "bark" if on else "night")
    p.r(x, y, w, h, b)
    p.r(x, y, w, max(1, h // 3), a)
    p.r(x, y + h - 1, w, 1, c)

# ---------------------------------------------------------------- the buildings (all stand on y = b)

def cap(p, x, y, w, h):
    """A ribbed copper ferrule."""
    p.r(x, y, w, h, "ink")
    p.r(x + 1, y + 1, w - 2, h - 2, "copper")
    p.r(x + 1, y + 1, max(1, w // 5), h - 2, "peach")
    s = max(2, w // 4)
    p.r(x + w - 1 - s, y + 1, s, h - 2, "rust")
    for i in range(y + 3, y + h - 2, 3):
        p.r(x + 1, i, w - 2, 1, "rust"); p.r(x + w - 1 - s, i, s, 1, "bark")

def fuse(p, x, b, w, h, rng, on=0.7):
    """A glass cartridge fuse: copper ends, a glass tower with lit rooms."""
    c = 9 if w > 15 else 6
    y = b - h
    p.r(x + w // 2 - 2, y - 3, 5, 4, "ink"); p.r(x + w // 2 - 1, y - 2, 3, 3, "copper"); p.p(x + w // 2 - 1, y - 2, "peach")
    gx, gy, gw, gh = x + 1, y + c, w - 2, h - 2 * c
    p.r(gx, gy, gw, gh, "ink")
    p.r(gx + 1, gy, gw - 2, gh, "board")
    p.r(gx + gw - 4, gy, 3, gh, "deep")
    ww = 3 if w < 22 else 4
    cols = max(1, (gw - 6) // (ww + 3))
    ox = gx + (gw - (cols * (ww + 3) - 3)) // 2 + (1 if w % 2 else 0)
    for j in range((gh - 3) // 7):
        for i in range(cols):
            window(p, ox + i * (ww + 3), gy + 3 + j * 7, ww, 4, rng.random() < on)
    p.r(gx + 1, gy, 1, gh, "sage"); p.r(gx + 2, gy + 2, 1, gh // 2, "mist")        # the glass shine
    p.r(gx + 2, gy + gh // 2 + 4, 1, 3, "mist")
    p.r(gx + gw - 2, gy, 1, gh, "moss")
    cap(p, x, y, w, c); cap(p, x, b - c, w, c)

def discs(p, cx, b, w, n, top=6, step=6):
    """A stack of porcelain insulator skirts, a little pagoda."""
    y = b
    for i in range(n):
        q = max(top, int(w - (w - top) * i / max(1, n - 1))) | 1
        x = cx - q // 2
        y -= step
        p.r(x + 2, y + 3, q - 4, step - 3, "ink"); p.r(x + 3, y + 3, q - 6, step - 3, "clay")
        p.r(x + 3, y + 3, max(1, q // 4), step - 3, "bone")
        p.box(x, y - 1, q, 5, "ink", 1)
        p.r(x + 1, y, q - 2, 3, "cream"); p.r(x + 2, y, q // 2, 1, "white")
        p.r(x + q - 2 - q // 4, y, q // 4 + 1, 3, "bone"); p.r(x + 1, y + 2, q - 2, 1, "clay")
    p.r(cx - 1, y - 6, 3, 6, "ink"); p.r(cx, y - 5, 1, 5, "copper")
    p.box(cx - 2, y - 10, 5, 5, "ink", 1); p.r(cx - 1, y - 9, 3, 3, "copper"); p.p(cx - 1, y - 9, "peach")

def porcelain(p, x, y, w, h):
    p.box(x, y, w, h, "ink", 2)
    p.box(x + 1, y + 1, w - 2, h - 1, "cream", 1)
    p.r(x + 2, y + 1, w - 4, 1, "white"); p.r(x + 1, y + 2, 2, h - 3, "white")
    s = max(3, w // 5)
    p.r(x + w - 1 - s, y + 2, s, h - 2, "bone"); p.r(x + w - 3, y + 2, 2, h - 2, "clay")

def screw(p, cx, cy, r=3, c=("steel1", "steel", "steel2")):
    p.o(cx, cy, r, r, "ink"); p.o(cx, cy, r - 1, r - 1, c[1]); p.p(cx - 1, cy - 1, c[0])
    p.l(cx - r + 2, cy + r - 2, cx + r - 2, cy - r + 2, "steel3")

def house(p, x, b, w, h, rng, on=0.75, roof="discs"):
    """A porcelain fuse holder: a glazed block with rooms, an arched door and an insulator roof."""
    y = b - h
    porcelain(p, x, y, w, h)
    cx = x + w // 2
    p.r(x - 1, y + 5, w + 2, 3, "ink"); p.r(x, y + 5, w, 2, "copper"); p.r(x, y + 5, w // 3, 1, "peach"); p.r(x + w - w // 4, y + 5, w // 4, 2, "rust")
    cols = max(1, (w - 6) // 8)
    ox = x + (w - (cols * 8 - 4)) // 2
    for j in range(max(0, (h - 24) // 9)):
        for i in range(cols):
            window(p, ox + i * 8, y + 11 + j * 9, 4, 5, rng.random() < on)
    p.box(cx - 4, b - 12, 9, 12, "ink", 2); p.box(cx - 3, b - 11, 7, 11, "rust", 2); p.r(cx - 3, b - 7, 3, 7, "copper"); p.p(cx + 2, b - 5, "glow")
    if h >= 28:
        for q in (x + 5, x + w - 9): window(p, q, b - 11, 4, 5, rng.random() < on)
    if roof == "discs": discs(p, cx, y + 1, int(w * .8), 3)
    else:
        p.box(cx - 7, y - 5, 15, 6, "ink", 2); p.box(cx - 6, y - 4, 13, 5, "steel", 1); p.r(cx - 5, y - 4, 5, 1, "steel1"); p.r(cx - 1, y - 4, 3, 2, "steel3"); p.r(cx + 4, y - 3, 2, 4, "steel2")

def dial(p, cx, cy, r, a=-40):
    """A meter face used as a clock."""
    p.o(cx, cy, r, r, "ink"); p.o(cx, cy, r - 1, r - 1, "rust"); p.o(cx - 1, cy - 1, r - 2, r - 2, "copper")
    p.d.arc((cx - r + 1, cy - r + 1, cx + r - 1, cy + r - 1), 170, 280, fill=rgb("peach"))
    q = r - 3
    p.o(cx, cy, q, q, "bark"); p.o(cx, cy, q - 1, q - 1, "glow")
    p.d.chord((cx - q + 1, cy - q + 1, cx + q - 1, cy + q - 1), 20, 160, fill=rgb("amber"))
    for t in range(-60, 61, 30 if r < 14 else 20):
        s, c = math.sin(math.radians(t)), -math.cos(math.radians(t))
        k = 2 if r < 14 else 3
        p.l(round(cx + s * (q - 2)), round(cy + c * (q - 2)), round(cx + s * (q - 1 - k)), round(cy + c * (q - 1 - k)), "red2" if t > 30 else "bark")
    s, c = math.sin(math.radians(a)), -math.cos(math.radians(a))
    p.l(cx, cy + 1, round(cx + s * (q - 3)), round(cy + 1 + c * (q - 3)), "red")
    p.r(cx - 1, cy, 3, 3, "ink")

def clock(p, x, b, w, h, rng, a=-35):
    """The voltmeter clock tower."""
    y, cx = b - h, x + w // 2
    p.r(x, y, w, h, "ink"); p.r(x + 1, y + 1, w - 2, h - 1, "steel2"); p.r(x + 1, y + 1, w // 4, h - 1, "steel"); p.r(x + 1, y + 1, 1, h - 1, "steel1")
    p.r(x + w - w // 4, y + 1, w // 4 - 1, h - 1, "steel3")
    r = w // 2 + 3
    for yy in range(y + 2 * r + 4, b - 14, 12):
        p.r(x + 1, yy - 3, w - 2, 1, "ink"); p.r(x + 1, yy - 2, w - 6, 1, "steel1")
        window(p, cx - 5, yy + 1, 3, 5, rng.random() < .8); window(p, cx + 3, yy + 1, 3, 5, rng.random() < .8)
    p.r(x - 2, b - 6, w + 4, 6, "ink"); p.r(x - 1, b - 5, w + 2, 5, "steel2"); p.r(x - 1, b - 5, w, 1, "steel1")
    p.box(cx - w // 2 - 1, y - 6, w + 3, 9, "ink", 4); p.box(cx - w // 2, y - 5, w + 1, 7, "copper", 3)     # copper dome
    p.r(cx - w // 2 + 3, y - 5, w // 3, 1, "peach"); p.r(cx + w // 4, y - 3, w // 4, 4, "rust")
    discs(p, cx, y - 5, w // 2 + 2, 2, 5, 5)
    dial(p, cx, y + r, r, a)

def coil(p, x, b, w, h):
    """A copper coil on a wooden spool: the town's water tanks."""
    y = b - h
    for yy in (y, b - 5):
        p.box(x - 2, yy, w + 4, 5, "ink", 1); p.r(x - 1, yy + 1, w + 2, 3, "umber"); p.r(x - 1, yy + 1, w - 2, 1, "clay"); p.r(x + w - 4, yy + 2, 4, 2, "bark")
    p.r(x, y + 5, w, h - 10, "ink")
    for i, yy in enumerate(range(y + 5, b - 5, 3)):
        k = min(3, b - 5 - yy)
        p.r(x + 1, yy, w - 2, k, "rust"); p.r(x + 1, yy, w - 2, max(1, k - 1), "copper"); p.r(x + 2, yy, w // 3, 1, "peach")
        p.r(x + w - 1 - w // 5, yy, w // 5, k, "bark" if i % 2 else "rust")

def breaker(p, x, b, w, h, rng):
    """A block of circuit breakers: rows of rocker switches with pilot lamps."""
    y = b - h
    p.box(x, y, w, h, "ink", 1); p.r(x + 1, y + 1, w - 2, h - 1, "steel3"); p.r(x + 1, y + 1, w - 2, 1, "steel"); p.r(x + 1, y + 1, 1, h - 1, "steel2")
    n = max(1, (w - 4) // 9); ox = x + (w - n * 9 + 1) // 2
    for j in range((h - 6) // 14):
        for i in range(n):
            q, r = ox + i * 9, y + 4 + j * 14
            p.r(q, r, 8, 12, "ink"); p.r(q + 1, r + 1, 6, 10, "steel2")
            up = rng.random() < .7
            p.r(q + 2, r + (4 if up else 7), 4, 4, "ink"); p.r(q + 2, r + (4 if up else 7), 4, 2, "bone")
            p.r(q + 3, r + 2, 2, 1, "amber" if up else "red")

def knife(p, x, b, h=44):
    """A knife switch standing open like a crane."""
    p.r(x, b - 7, 34, 7, "ink"); p.r(x + 1, b - 6, 32, 6, "steel3"); p.r(x + 1, b - 6, 31, 1, "steel")
    for q in (x + 4, x + 24):
        p.r(q, b - 16, 6, 10, "ink"); p.r(q + 1, b - 15, 4, 9, "copper"); p.r(q + 1, b - 15, 1, 9, "peach"); p.r(q + 4, b - 15, 1, 9, "rust")
    x0, y0, x1, y1 = x + 7, b - 13, x + 7 + int(h * .42), b - 13 - h
    for c, k in (("ink", 6), ("copper", 4)): p.l(x0, y0, x1, y1, c, k)
    p.l(x0 - 1, y0, x1 - 1, y1, "peach")
    n = math.hypot(x1 - x0, y1 - y0); dx, dy = (x1 - x0) / n, (y1 - y0) / n
    for c, k, e in (("ink", 8, 13), ("red2", 6, 12), ("red", 3, 11)): p.l(x1, y1, round(x1 + dx * e), round(y1 + dy * e), c, k)
    p.o(x0, y0, 3, 3, "ink"); p.o(x0, y0, 2, 2, "steel"); p.p(x0 - 1, y0 - 1, "steel1")

def bulb(p, cx, y, c="amber"):
    """A small hanging bulb, 5 wide and 8 tall."""
    light = {"amber": "glow", "red": "red1", "blue": "blue1", "lime": "lime1", "off": "board2"}[c]
    base = "deep" if c == "off" else c
    p.box(cx - 3, y + 2, 7, 7, "ink", 2); p.r(cx - 2, y - 1, 5, 4, "ink")
    p.r(cx - 1, y, 3, 2, "copper"); p.p(cx + 1, y + 1, "rust")
    p.box(cx - 2, y + 2, 5, 6, base, 1); p.r(cx - 1, y + 3, 2, 2, light)

def lamp(p, x, b, h=24, side=1):
    """A street lamp: a bulb on a bent wire. Returns the light position."""
    p.r(x - 1, b - h, 3, h, "ink"); p.r(x, b - h, 1, h, "copper")
    p.r(x - 2, b - 3, 5, 3, "ink"); p.r(x - 1, b - 2, 3, 2, "rust")
    ex = x + 6 * side
    p.r(min(x, ex) - 1, b - h - 1, 9, 3, "ink"); p.r(min(x, ex), b - h, 7, 1, "copper")
    bulb(p, ex, b - h + 1, "amber")
    return ex, b - h + 6

def tram(p, x, b):
    """The night tram is a resistor on wheels."""
    y = b - 17
    p.r(x + 18, y - 7, 1, 7, "ink"); p.l(x + 14, y - 8, x + 23, y - 8, "ink")
    p.r(x - 6, y + 7, 50, 3, "ink"); p.r(x - 5, y + 8, 48, 1, "steel")
    p.box(x, y - 1, 38, 15, "ink", 3); p.box(x + 1, y, 36, 13, "bone", 2)
    p.r(x + 3, y, 32, 1, "cream"); p.r(x + 2, y + 9, 34, 2, "clay"); p.r(x + 3, y + 11, 32, 2, "umber")
    for q, c, d in ((x + 5, "red", "red2"), (x + 13, "blue", "blue2"), (x + 21, "lime", "lime2"), (x + 30, "gold", "gold2")):
        p.r(q, y, 3, 13, c); p.r(q, y + 9, 3, 4, d)
    for q in (x + 9, x + 17, x + 25): window(p, q, y + 3, 3, 4)
    for q in (x + 9, x + 28): p.o(q, b - 3, 3, 3, "ink"); p.o(q, b - 3, 1, 1, "copper")
    p.r(x + 36, y + 4, 2, 3, "glow")

# ---------------------------------------------------------------- the town

def street(p):
    """The copper bus bar and what holds it up."""
    b = STREET
    p.r(0, b, W, H - b, "ink")
    p.r(0, b + 1, W, 6, "copper"); p.r(0, b + 1, W, 1, "peach"); p.r(0, b + 7, W, 4, "rust"); p.r(0, b + 11, W, 2, "bark")
    for x in range(11, W, 36):       # slots and hex bolts, turn by turn
        if (x // 36) % 2:
            p.box(x - 8, b + 5, 17, 5, "bark", 2); p.box(x - 7, b + 6, 15, 3, "ink", 1)
        else:
            p.box(x - 5, b + 2, 11, 10, "ink", 3); p.box(x - 4, b + 3, 9, 8, "steel2", 2); p.box(x - 4, b + 3, 8, 6, "steel", 2); p.r(x - 2, b + 3, 4, 1, "steel1"); p.r(x - 1, b + 6, 3, 2, "steel3")
    for x in range(-7, W, 72):       # cables looping behind the stand-offs
        cable(p, sag(x + 42, b + 18, x + 102, b + 18, 4), 3, ("sage", "moss", "board2"))
        cable(p, sag(x + 42, b + 13, x + 102, b + 13, 4), 3, ("red1", "red", "red2"))
    for x in range(29, W, 72):       # porcelain stand-offs under it
        p.r(x - 8, b + 13, 17, 14, "ink"); p.r(x - 7, b + 13, 15, 4, "bone"); p.r(x - 7, b + 13, 5, 4, "cream"); p.r(x + 4, b + 13, 4, 4, "clay")
        p.r(x - 10, b + 17, 21, 7, "ink"); p.r(x - 9, b + 18, 19, 5, "bone"); p.r(x - 9, b + 18, 7, 2, "cream"); p.r(x + 5, b + 18, 5, 5, "clay")

def skyline_far(rng):
    im = new(W, H); p = Pen(im); x = -6
    while x < W:
        w = rng.choice((14, 18, 22, 26)); edge = abs(x + w / 2 - W / 2) / (W / 2)
        h = int(rng.randint(48, 62) + 42 * max(0, edge - .72) / .28)
        k = rng.random()
        if k < .45: fuse(p, x, STREET, w, h, rng, .3)
        elif k < .75: house(p, x, STREET, w + 4, h - 16, rng, .35)
        else: breaker(p, x, STREET, w + 8, h - 6, rng); w += 8
        x += w + rng.randint(1, 5)
    return im

def skyline_mid(rng):
    im = new(W, H); p = Pen(im)
    for x, kind, w, h in ((36, "fuse", 20, 92), (62, "house", 28, 50), (96, "coil", 22, 48), (124, "fuse", 18, 66), (146, "breaker", 30, 50),
                          (182, "fuse", 16, 58), (202, "house", 24, 40), (232, "fuse", 18, 62), (256, "breaker", 30, 46), (290, "house", 26, 42),
                          (320, "fuse", 18, 65), (342, "coil", 24, 50), (372, "house", 28, 48), (404, "fuse", 18, 82), (424, "breaker", 32, 88)):
        if kind == "fuse": fuse(p, x, STREET, w, h, rng, .55)
        elif kind == "house": house(p, x, STREET, w, h, rng, .6)
        elif kind == "coil": coil(p, x, STREET, w, h)
        else: breaker(p, x, STREET, w, h, rng)
    return im

def town_near(rng):
    """The front row; returns the picture and its lamps."""
    im = new(W, H); p = Pen(im); b = STREET
    clock(p, 7, b, 26, 128, rng)
    fuse(p, 40, b, 24, 64, rng, .8)
    house(p, 68, b, 34, 34, rng, .9)
    knife(p, 108, b, 28)
    house(p, 160, b, 28, 28, rng, 1, "screw")
    coil(p, 193, b, 20, 26)
    fuse(p, 266, b, 20, 46, rng, .8)
    house(p, 289, b, 34, 32, rng, .9)
    breaker(p, 330, b, 30, 36, rng)
    fuse(p, 364, b, 22, 56, rng, .8)
    coil(p, 392, b, 26, 34)
    house(p, 423, b, 36, 74, rng, .8)
    fuse(p, 458, b, 28, 148, rng, .75)
    tram(p, 221, b)
    return im, [lamp(p, x, b, h, s) for x, h, s in ((36, 26, -1), (105, 26, 1), (154, 24, -1), (216, 30, 1), (262, 26, -1), (326, 26, 1), (389, 24, -1), (420, 28, 1))]

GARLANDS = ((-8, 14, 92, 6, 26), (92, 6, 196, 3, 20), (196, 3, 300, 5, 17), (300, 5, 392, 4, 20), (392, 4, 488, 18, 24))

def garlands(p, colours):
    """Bulbs on sagging wires along the top edge. Returns the lights."""
    n, L = 0, []
    for x0, y0, x1, y1, d in GARLANDS:
        pts = sag(x0, y0, x1, y1, d)
        cable(p, pts, 2, ("clay", "umber", "bark"))
        for i in range(5, 40, 6):
            x, y = map(round, pts[i]); c = colours[n % len(colours)]; n += 1
            bulb(p, x, y + 2, c); L.append((x, y + 7))
    for x0, y0, *_ in GARLANDS[1:]:           # porcelain hooks
        p.r(x0 - 4, 0, 9, y0 + 2, "ink"); p.r(x0 - 3, 0, 7, y0 + 1, "cream"); p.r(x0 - 3, 0, 2, y0 + 1, "white"); p.r(x0 + 2, 0, 2, y0 + 1, "clay")
        p.box(x0 - 6, y0 - 1, 13, 5, "ink", 1); p.r(x0 - 5, y0, 11, 3, "bone"); p.r(x0 - 5, y0, 5, 1, "white"); p.r(x0 + 3, y0, 3, 3, "clay")
    return L

def trunks(p):
    """Fat cables dropping down both sides."""
    cable(p, [(3, -4), (4, 40), (2, 80), (6, 130), (3, 170)], 6, ("sage", "moss", "board2"))
    cable(p, [(12, -4), (13, 30), (11, 70), (13, 150)], 4, ("red1", "red", "red2"))
    cable(p, [(24, -4), (22, 26), (26, 48), (20, 74), (20, 90)], 3, ("peach", "copper", "rust"))
    cable(p, [(452, -4), (453, 30), (449, 60), (446, 100), (443, 145)], 4, ("blue1", "blue", "blue2"))
    cable(p, [(461, -4), (460, 34), (464, 70), (471, 94)], 5, ("sage", "moss", "board2"))
    for x, y, w in ((-2, 24, 32), (444, 20, 25)):
        p.r(x, y, w, 7, "ink"); p.r(x + 1, y + 1, w - 2, 5, "steel2"); p.r(x + 1, y + 1, w - 2, 1, "steel1"); p.r(x + 1, y + 5, w - 2, 1, "steel3")
        screw(p, x + w - 5, y + 3, 2)

# how each depth looks with the lights low
MID = {"white": "mist", "cream": "sage", "bone": "moss", "clay": "board2", "umber": "board", "peach": "clay", "copper": "umber", "rust": "bark", "bark": "maroon",
       "steel1": "sage", "steel": "moss", "steel2": "board2", "steel3": "board", "mist": "sage", "sage": "moss", "moss": "board2", "board2": "board", "board": "deep", "deep": "night",
       "glow": "amber", "amber": "honey", "honey": "rust", "red": "rust", "red2": "bark"}
FAR = {"white": "moss", "cream": "board2", "bone": "board", "clay": "deep", "umber": "deep", "peach": "board2", "copper": "board", "rust": "deep", "bark": "night", "maroon": "night",
       "steel1": "board2", "steel": "board2", "steel2": "board", "steel3": "deep", "mist": "board2", "sage": "board", "moss": "board", "board2": "board", "board": "deep", "deep": "night",
       "glow": "honey", "amber": "rust", "honey": "bark", "red": "bark", "red2": "maroon", "ink": "night"}
NEAR = {"white": "bone", "cream": "clay", "bone": "umber", "clay": "steel3", "umber": "bark", "peach": "copper", "copper": "rust", "rust": "bark", "bark": "maroon",
        "steel1": "steel", "steel": "steel2", "steel2": "steel3", "steel3": "deep", "mist": "sage", "sage": "moss", "moss": "board2",
        "red1": "red", "red": "red2", "red2": "maroon", "blue1": "blue", "blue": "blue2", "blue2": "arc4", "lime1": "lime", "lime": "lime2", "gold": "gold2"}
DARK = {**{k: "night" for k in PAL}, "ink": "ink", "night": "ink", "maroon": "ink", "white": "board", "steel1": "board", "peach": "board",
        "cream": "deep", "bone": "deep", "copper": "deep", "steel": "deep", "mist": "deep", "red": "deep", "blue": "deep", "lime": "deep", "gold": "deep",
        "glow": "deep", "amber": "deep", "honey": "deep", "red1": "board", "blue1": "board", "lime1": "board"}

def wall(mood, lamps, garland):
    """The cabinet's back plate, as a light field."""
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    if mood == "game":
        im = Image.fromarray(bands(1.4 + .6 * np.clip((yy - 150) / 90, 0, 1) - .9 * np.clip(1 - yy / 50, 0, 1), ("ink", "night", "deep")))
    else:
        v = 1.35 + .25 * np.abs(xx - W / 2) / (W / 2) + 1.9 * np.clip((yy - 165) / 70, 0, 1) - .9 * np.clip(1 - yy / 30, 0, 1)
        if mood == "home":           # the shaft from the door, falling to the left
            top, bot = 30 + (W - xx) * .30, 96 + (W - xx) * .62
            v += .85 * ((yy > top) & (yy < bot)) * np.clip(1.9 - (W - xx) / 130, 0, 1)
        v += 1.7 * halo((H, W), [(x, y, 30, 1) for x, y in garland]) + 1.5 * halo((H, W), [(x, y, 34, 1) for x, y in lamps])
        im = Image.fromarray(bands(v, ("ink", "night", "deep", "board", "board2", "moss"), .45))
        if mood == "results":        # warm bands rising from the street, one arc over another
            d = np.hypot((xx - W / 2) / 1.75, yy - 300)
            a = bands(np.clip((190 - d) / 26, 0, 4.4), ("ink", "maroon", "bark", "rust", "copper"), .35)
            base = np.array(im); m = d < 164; base[m] = a[m]; im = Image.fromarray(base)
    p = Pen(im)
    if mood != "results":            # pressed seams, vents and mounting holes
        lo, hi = "ink", "night" if mood == "game" else "deep"
        for x in (118, 361):
            p.r(x, 0, 1, 200, lo); p.r(x + 1, 0, 1, 200, hi)
            for y in range(40, 200, 40): p.r(x - 7, y, 2, 2, lo); p.p(x - 6, y + 2, hi)
        for x in range(150, 340, 24):
            p.r(x, 44, 12, 2, lo); p.r(x, 46, 12, 1, hi)
    return im

def moon(im, mood):
    """A great dead voltmeter on the back wall: the moon of this town."""
    l = new(W, H); p = Pen(l); cx, cy, r = 400, 78, 30
    p.o(cx, cy, r, r, "deep"); p.o(cx, cy, r - 2, r - 2, "board2"); p.o(cx + 1, cy + 1, r - 4, r - 4, "board")
    p.d.arc((cx - r + 2, cy - r + 2, cx + r - 2, cy + r - 2), 170, 290, fill=rgb("sage"))
    p.o(cx, cy, r - 6, r - 6, "moss")
    p.d.chord((cx - r + 6, cy - r + 6, cx + r - 6, cy + r - 6), 25, 155, fill=rgb("board2"))
    for t in range(-60, 61, 15):
        s, c = math.sin(math.radians(t)), -math.cos(math.radians(t)); k = 6 if t % 30 == 0 else 3
        p.l(round(cx + s * 21), round(cy + 5 + c * 21), round(cx + s * (21 - k)), round(cy + 5 + c * (21 - k)), "mist" if t < 40 else "rust")
    p.l(cx, cy + 7, cx + (15 if mood == "results" else -12), cy - (5 if mood == "results" else 9), "honey"); p.o(cx, cy + 7, 3, 3, "deep"); p.p(cx - 1, cy + 6, "sage")
    warm = {"moss": "rust", "board2": "bark", "board": "maroon", "sage": "copper", "mist": "peach", "honey": "glow", "rust": "amber", "deep": "ink"}
    im.alpha_composite(remap(l, DARK) if mood == "game" else remap(l, warm) if mood == "results" else l)

def door(im, mood):
    """The cabinet door, ajar on the right: a blade of lamplight."""
    a = np.array(im); yy, xx = np.mgrid[0:H, 0:W]
    if mood == "home":
        near = np.clip(1 - (474 - xx) / 26, 0, 1) * np.clip(1.1 - np.abs(yy - 110) / 260, 0, 1)
        for t, c in ((.3, "bark"), (.62, "rust"), (.86, "honey")):
            a[near > t + .22 * (tile(H, W) - .5)] = rgb(c)
    im = Image.fromarray(a); p = Pen(im)
    if mood == "home":
        p.r(472, 0, 8, H, "amber"); p.r(474, 0, 4, H, "glow"); p.r(475, 0, 2, H, "white"); p.r(479, 0, 1, H, "ink")
    else:
        p.r(474, 0, 6, H, "ink"); p.r(476, 0, 1, H, "night" if mood == "game" else "amber")
    return im

def scene(mood):
    rng = random.Random(7)
    far, mid = skyline_far(rng), skyline_mid(rng)
    near, L = town_near(rng)
    road = new(W, H); street(Pen(road))
    top, back = new(W, H), new(W, H); trunks(Pen(back))
    gl = garlands(Pen(top), {"home": ("amber",), "game": ("off",), "results": ("red", "amber", "blue", "lime")}[mood])
    im = wall(mood, L, gl)
    moon(im, mood)
    im = door(im, mood)
    if mood == "game":
        for l in (far, mid, back, near, road, top):
            im.alpha_composite(remap(l, {**DARK, **({"glow": "bark", "amber": "maroon", "honey": "maroon"} if l is near else {})}))
        a = np.array(im)[:150, :40]                # the clock is nearly out too
        for k, v in (("maroon", "night"), ("bark", "maroon")): a[(a[..., :3] == rgb(k)[:3]).all(-1)] = rgb(v)
        im.paste(Image.fromarray(a), (0, 0))
        return im
    party = mood == "results"
    yy, xx = np.mgrid[0:H, 0:W]
    full = np.full((H, W), .95)
    im.alpha_composite(remap(far, {**FAR, "glow": "amber", "amber": "honey", "honey": "rust"} if party else FAR))
    im.alpha_composite(remap(mid, {**MID, "white": "cream", "cream": "bone", "bone": "clay", "clay": "umber", "copper": "rust", "peach": "copper", "glow": "glow", "amber": "amber", "honey": "honey"} if party else MID))
    im.alpha_composite(lit(back, NEAR, 1.2 * halo((H, W), [(x, y, 26, 1) for x, y in gl])))
    im.alpha_composite(lit(near, NEAR, full if party else np.maximum(halo((H, W), [(x, y, 46, 1.25) for x, y in L]), .9 * np.clip(1 - (480 - xx) / 60, 0, 1))))
    im.alpha_composite(lit(road, NEAR, full if party else (yy < STREET + 13) * halo((H, W), [(x, STREET + 2, 46, 1.1) for x, y in L])))
    im.alpha_composite(lit(top, NEAR, 1.2 * halo((H, W), [(x, y, 16, 1) for x, y in gl])))
    p = Pen(im); rng = random.Random(21)
    if party:                        # confetti: snips of coloured wire
        for _ in range(110):
            x, y = rng.randrange(W), rng.randrange(28, 236)
            c, d = rng.choice((("red1", "red"), ("glow", "amber"), ("blue1", "blue"), ("lime1", "lime"), ("white", "bone")))
            k = rng.randrange(3)
            if 60 < x < 420 and 56 < y < 178 and rng.random() < .85: continue
            if k == 0: p.r(x, y, 3, 1, c); p.r(x, y + 1, 3, 1, d)
            elif k == 1: p.p(x, y, c); p.p(x + 1, y + 1, d); p.p(x + 2, y + 1, d)
            else: p.r(x, y, 2, 2, d); p.p(x, y, c)
    else:                            # dust in the light
        for _ in range(80):
            x, y = rng.randrange(20, 470), rng.randrange(34, 225)
            shaft = 30 + (W - x) * .30 < y < 96 + (W - x) * .62
            if 40 < x < 440 and 50 < y < 180 and not (shaft and x > 230): continue
            p.p(x, y, "amber" if shaft and rng.random() < .5 else "sage")
    return im

# ---------------------------------------------------------------- the waiting room

def stage():
    w, h = 360, 130
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    C = (45, 135, 225, 315)
    v = 1.5 + .9 * np.clip((yy - 30) / 90, 0, 1)
    for c in C: v += .75 * np.clip(1 - np.hypot((xx - c) / 38, (yy - 78) / 46), 0, 1) ** .7
    im = Image.fromarray(bands(v, ("ink", "night", "deep", "board"), .4)); p = Pen(im)
    for x in (0, 90, 180, 270): p.r(x, 0, 1, 98, "ink"); p.r(x + 1, 0, 1, 98, "board")
    dim = new(w, h); q = Pen(dim); rng = random.Random(3)     # sleeping fittings between the places
    breaker(q, 70, 62, 14, 34, rng); breaker(q, 277, 62, 14, 34, rng); dial(q, 180, 46, 17, -50)
    im.alpha_composite(remap(dim, {**FAR, "glow": "board2", "amber": "board", "honey": "board", "red": "moss", "ink": "ink", "bark": "deep"}))
    # a porcelain rail along the top, where the lamps hang
    p.r(0, 0, w, 8, "ink"); p.r(0, 0, w, 6, "umber"); p.r(0, 1, w, 2, "clay"); p.r(0, 6, w, 1, "steel3")
    for x in range(0, w, 30): p.r(x, 0, 1, 7, "ink"); p.r(x + 1, 1, 1, 4, "bone")
    wires = (("red1", "red", "red2"), ("blue1", "blue", "blue2"), ("lime1", "lime", "lime2"), ("gold1", "gold", "gold2"))
    shelf(p, w)
    for i, c in enumerate(C):
        d = -1 if i < 2 else 1                     # the feed wire, kept off the calm column
        x = c + 36 * d
        cable(p, [(x, 6), (x, 30), (x, 96)] + sag(x, 96, c + 22 * d, 111, 3, 12), 3, wires[i])
        for y in (24, 64):
            p.box(x - 5, y, 11, 8, "ink", 1); p.r(x - 4, y + 1, 9, 6, "bone"); p.r(x - 4, y + 1, 9, 1, "white"); p.r(x + 3, y + 2, 2, 5, "clay"); p.r(x - 1, y + 3, 3, 2, "umber")
        # the lamp, not lit yet
        p.r(c - 1, 6, 3, 5, "ink"); p.r(c, 6, 1, 5, "copper")
        p.poly([(c - 4, 9), (c + 4, 9), (c + 11, 16), (c - 11, 16)], "ink"); p.poly([(c - 3, 10), (c + 3, 10), (c + 8, 15), (c - 8, 15)], "moss")
        p.l(c - 3, 10, c - 8, 15, "sage"); p.r(c - 9, 15, 19, 1, "board2")
        p.box(c - 4, 16, 9, 7, "ink", 2); p.box(c - 3, 16, 7, 6, "umber", 2); p.r(c - 2, 17, 2, 2, "clay")
        plinth(p, c, 108, wires[i])
    return im

def shelf(p, w):
    p.r(0, 97, w, 1, "ink"); p.r(0, 98, w, 18, "bark"); p.r(0, 98, w, 3, "maroon")
    rng = random.Random(5)
    for y in (103, 108, 113): p.r(0, y, w, 1, "maroon")
    for _ in range(26): p.r(rng.randrange(w), rng.randrange(101, 116), rng.randint(5, 16), 1, "maroon")
    p.r(0, 116, w, 14, "ink"); p.r(0, 116, w, 1, "copper"); p.r(0, 117, w, 10, "rust"); p.r(0, 126, w, 3, "bark")
    for x0 in range(0, w, 90):                     # four planks, a few long grain lines, screws at the ends
        p.r(x0, 117, 1, 12, "ink"); p.r(x0 + 1, 117, 1, 9, "copper")
        for y, a, b in ((119, 14, 50), (121, 30, 76), (123, 14, 42), (124, 54, 76)): p.r(x0 + a, y, b - a, 1, "bark")
        for q in (7, 83): screw(p, x0 + q, 121, 3)

def plinth(p, c, y, col):
    """A round porcelain socket; feet go on its top at y."""
    p.o(c, y + 9, 29, 6, "maroon")
    for x in range(c - 27, c + 28):                # the drum, shaded round, with a ring in the player's colour
        t = (x - c) / 26; e = min(6, int(7 * math.sqrt(max(0, 1 - t * t))))
        if abs(t) > 1: p.r(x, y, 1, 8, "ink"); continue
        tone = "white" if -.72 < t < -.55 else "cream" if t < -.1 else "bone" if t < .5 else "clay" if t < .85 else "umber"
        p.r(x, y + e, 1, 8, tone)
        p.r(x, y + e + 3, 1, 2, col[0] if t < -.5 else col[1] if t < .45 else col[2])
        p.r(x, y + e + 7, 1, 1, "clay" if t < .5 else "umber"); p.r(x, y + e + 8, 1, 1, "ink")
    p.o(c, y + 1, 26, 7, "clay"); p.d.arc((c - 27, y - 8, c + 27, y + 8), 180, 360, fill=rgb("ink")); p.o(c, y, 26, 7, "white"); p.o(c, y + 1, 25, 6, "cream")
    p.o(c, y, 20, 5, "clay"); p.o(c, y + 1, 19, 4, "umber"); p.o(c, y + 1, 17, 3, "rust"); p.o(c, y + 1, 12, 2, "copper")
    p.r(c - 9, y, 7, 1, "peach")

# ---------------------------------------------------------------- the logo and the plates

LETTERS = {   # filled rounded boxes (+) and holes (-) on a 24 x 34 body: sign, x, y, w, h, corner radius
    "F": [("+", 0, 0, 23, 10, 3), ("+", 0, 0, 11, 34, 3), ("+", 0, 13, 19, 9, 3)],
    "U": [("+", 0, 0, 25, 34, 7), ("+", 0, 0, 10, 16, 3), ("+", 15, 0, 10, 16, 3), ("-", 10, -3, 5, 27, 2)],
    "S": [("+", 0, 0, 24, 21, 6), ("+", 0, 13, 24, 21, 6), ("-", 10, 9, 20, 4, 1), ("-", -6, 21, 20, 4, 1), ("+", 15, 5, 9, 5, 2), ("+", 0, 24, 9, 5, 2)],
    "E": [("+", 0, 0, 23, 10, 3), ("+", 0, 0, 11, 34, 3), ("+", 0, 12, 19, 9, 2), ("+", 0, 24, 23, 10, 3)],
    "B": [("+", 0, 0, 24, 19, 5), ("+", 0, 14, 26, 20, 6), ("+", 0, 0, 10, 34, 2), ("-", 10, 9, 5, 4, 1), ("-", 10, 21, 6, 5, 1)],
}

def mask(ch, pad=6):
    m = Image.new("L", (40, 46), 0); d = ImageDraw.Draw(m)
    if ch == "X":
        for i in range(34):
            c = round(i * 15 / 33)
            for a in (c, 15 - c): d.rectangle((pad + a, pad + i, pad + a + 10, pad + i), fill=255)
        return np.array(m) > 0
    for s, x, y, bw, bh, cut in LETTERS[ch]:
        for i in range(bh):
            k = min(i, bh - 1 - i)
            e = 0 if k >= cut else round(cut - math.sqrt(max(0, cut * cut - (cut - k - .5) ** 2)))
            if pad + y + i >= 0 and pad + x + bw - 1 - e >= 0:
                d.rectangle((max(0, pad + x + e), pad + y + i, pad + x + bw - 1 - e, pad + y + i), fill=255 if s == "+" else 0)
    return np.array(m) > 0

def shift(m, dx, dy):
    o = np.zeros_like(m); h, w = m.shape
    o[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] = m[max(0, -dy):h - max(0, dy), max(0, -dx):w - max(0, dx)]
    return o

def letter(full, m, ox, oy):
    """A glazed cream letter turning amber in bands, with copper sides and an ink outline."""
    big = np.zeros((full.height, full.width), bool)
    ys, xs = np.nonzero(m); ys, xs = ys + oy - 6, xs + ox - 6
    ok = (ys >= 0) & (ys < big.shape[0]) & (xs >= 0) & (xs < big.shape[1]); big[ys[ok], xs[ok]] = True
    solid = big.copy()
    for i in range(1, 6): solid |= shift(big, 0, i)
    ink = solid.copy()
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1), (2, 0), (-2, 0), (0, 2), (0, -2)): ink |= shift(solid, dx, dy)
    a = np.array(full)
    a[ink] = rgb("ink")
    for i, c in ((5, "bark"), (4, "rust"), (3, "rust"), (2, "copper"), (1, "copper")): a[shift(big, 0, i)] = rgb(c)
    yy = np.arange(big.shape[0])[:, None] - oy + np.zeros(big.shape, int)
    xx = np.arange(big.shape[1])[None, :] + np.zeros(big.shape, int)
    for lo, c in ((-9, "cream"), (17, "glow"), (22, "amber"), (30, "honey")): a[big & (yy >= lo)] = rgb(c)
    for at, c in ((16, "glow"), (21, "amber"), (29, "honey")): a[big & (yy == at) & (xx % 2 == 0)] = rgb(c)
    top, left, right = big & ~shift(big, 0, 1), big & ~shift(big, 1, 0), big & ~shift(big, -1, 0)
    a[right & (yy < 17)] = rgb("bone"); a[right & (yy >= 17)] = rgb("honey")
    a[(top | left) & (yy < 22)] = rgb("white"); a[left & (yy >= 22)] = rgb("glow")
    return Image.fromarray(a)

def bomb(p, cx, cy, r):
    """The overcharged capacitor, the game's emblem."""
    p.o(cx, cy, r + 1, r + 1, "ink"); p.o(cx, cy, r - 1, r - 1, "steel3")
    k = max(1, r // 6)
    p.o(cx - k, cy - k, r - 1 - 2 * k, r - 1 - 2 * k, "steel2"); p.o(cx + k // 2, cy + k // 2, r - 1 - 2 * k, r - 1 - 2 * k, "steel3")
    p.r(round(cx - r * .66), round(cy - r * .46), k + 1, k * 2, "steel1"); p.r(round(cx - r * .42), round(cy - r * .7), k * 2, k, "steel1")
    p.d.arc((cx - r + 1, cy - r + 1, cx + r - 1, cy + r - 1), 10, 80, fill=rgb("rust"))      # copper bounce light

def spark(p, x, y, r):
    for q, c in ((r, "arc3"), (r - 1, "arc2")):
        p.r(x - q, y, 2 * q + 1, 1, c); p.r(x, y - q, 1, 2 * q + 1, c)
    k = max(1, r // 2)
    for dx, dy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        for i in range(1, k + 1): p.p(x + dx * i, y + dy * i, "arc2")
    p.r(x - k, y, 2 * k + 1, 1, "arc1"); p.r(x, y - k, 1, 2 * k + 1, "arc1"); p.r(x - 1, y - 1, 3, 3, "arc0")

def logo():
    im = new(204, 54); p = Pen(im)
    cable(p, [(0, 40), (10, 41)] + sag(10, 41, 130, 41, 2) + sag(130, 41, 180, 33, 3) + [(192, 34), (203, 39)], 3, ("red1", "red", "red2"))
    x = 6
    for ch, dy, step in (("F", 11, 25), ("U", 9, 28), ("S", 11, 27), ("E", 9, 25), ("B", 11, 28)):
        im = letter(im, mask(ch), x, dy); x += step
    im = letter(im, mask("X"), 173, 10)
    p = Pen(im); cx, cy, r = 155, 30, 16
    cable(p, [(cx, 11), (cx + 1, 7), (cx + 5, 5), (cx + 10, 6), (cx + 14, 7)], 2, ("peach", "copper", "rust"))
    bomb(p, cx, cy, r)
    p.r(cx - 6, cy - r - 4, 13, 7, "ink"); p.r(cx - 5, cy - r - 3, 11, 5, "copper"); p.r(cx - 5, cy - r - 3, 3, 5, "peach"); p.r(cx + 3, cy - r - 3, 3, 5, "rust"); p.r(cx - 5, cy - r - 1, 11, 1, "rust")
    dial(p, cx + 1, cy + 3, 9, 38)
    spark(p, cx + 15, 7, 6)
    return im

def mark():
    im = new(24, 24); p = Pen(im)
    bomb(p, 10, 14, 8)
    p.r(6, 3, 9, 5, "ink"); p.r(7, 4, 7, 3, "copper"); p.r(7, 4, 2, 3, "peach"); p.r(12, 4, 2, 3, "rust")
    p.r(10, 1, 7, 3, "ink"); p.r(11, 2, 6, 1, "copper"); p.p(10, 3, "copper")
    p.o(11, 15, 4, 4, "ink"); p.o(11, 15, 3, 3, "amber"); p.r(9, 13, 4, 2, "glow"); p.l(11, 16, 13, 14, "red")
    spark(p, 18, 4, 4)
    return im

def panel():
    im = new(24, 24); p = Pen(im)
    p.box(0, 0, 24, 24, "ink", 2); p.box(1, 1, 22, 22, "moss", 1)
    p.r(2, 1, 20, 1, "sage"); p.r(1, 2, 1, 20, "sage"); p.r(2, 22, 20, 1, "board"); p.r(22, 2, 1, 20, "board")
    p.box(3, 3, 18, 18, "ink", 1); p.r(4, 4, 16, 16, "deep"); p.r(4, 19, 16, 1, "board"); p.r(19, 4, 1, 16, "board")
    for x in (3, 18):
        for y in (3, 18):
            p.box(x - 1, y - 1, 5, 5, "ink", 1); p.r(x, y, 3, 3, "sage"); p.p(x, y, "mist"); p.p(x + 1, y + 1, "ink"); p.p(x + 2, y, "ink"); p.p(x, y + 2, "ink")
    return im

KEY = ("white", "glow", "amber", "honey", "rust", "bark")                 # glint, edge, face, shade, lip, foot
DARK_KEY = ("mist", "sage", "moss", "board2", "board", "deep")

def button(k=KEY, down=False):
    """A chunky rocker key, 8 px nine-slice; pressed, it sinks and loses its lip."""
    im = new(24, 24); p = Pen(im); glint, edge, face, shade, lip, foot = k
    p.box(0, 0, 24, 24, "ink", 2)
    if down:
        p.box(1, 1, 22, 22, foot, 1); p.box(1, 4, 22, 19, shade, 1); p.r(2, 4, 20, 1, lip); p.r(1, 5, 1, 17, lip); p.r(2, 22, 20, 1, face); p.r(22, 6, 1, 16, face)
    else:
        p.box(1, 1, 22, 22, foot, 1); p.box(1, 1, 22, 20, lip, 1)
        p.box(1, 1, 22, 18, shade, 1); p.box(2, 2, 20, 15, face, 1); p.r(2, 1, 20, 1, edge); p.r(1, 2, 1, 15, edge)
        p.r(3, 3, 3, 1, glint); p.r(3, 4, 1, 2, glint)
    return im

def socket():
    im = new(32, 32); p = Pen(im)
    p.box(1, 1, 30, 30, "ink", 4); p.box(2, 2, 28, 28, "moss", 3); p.r(5, 2, 22, 1, "sage"); p.r(2, 5, 1, 22, "sage"); p.r(5, 29, 22, 1, "board"); p.r(29, 5, 1, 22, "board")
    p.d.ellipse((4, 4, 27, 27), fill=rgb("ink")); p.d.ellipse((5, 5, 26, 26), fill=rgb("board")); p.d.arc((5, 5, 26, 26), 20, 100, fill=rgb("moss"))
    for x in (9, 18):
        p.box(x, 11, 5, 8, "ink", 1); p.r(x + 1, 12, 1, 2, "mist")           # wide eyes
        p.r(x + (0 if x < 12 else 1), 8, 4, 1, "sage")                       # raised brows
    p.box(14, 21, 4, 4, "ink", 1); p.r(15, 22, 2, 2, "night")                # a small "o"
    return im

if __name__ == "__main__":
    out = {"scenes/home.png": scene("home"), "scenes/game.png": scene("game"), "scenes/results.png": scene("results"), "scenes/stage.png": stage(),
           "ui/logo.png": logo(), "ui/mark.png": mark(), "ui/panel.png": panel(), "ui/button.png": button(), "ui/button-down.png": button(down=True),
           "ui/button-dark.png": button(DARK_KEY), "ui/socket.png": socket()}
    ok = {rgb(c)[:3] for c in PAL}
    for path, im in out.items():
        used = {c[:3] for _, c in im.getcolors(1 << 20) if c[3]}
        assert used <= ok, (path, used - ok)
        save(im, path)
    if len(sys.argv) > 1:                          # python scenes.py <folder>: enlarged previews
        for n in ("home", "game", "results", "stage"): preview(out[f"scenes/{n}.png"], f"{sys.argv[1]}/{n}.png", 4, "deep")
        s = new(900, 420, "deep"); x = 10
        for n in ("mark", "panel", "button", "button-down", "button-dark", "socket"):
            q = out[f"ui/{n}.png"]; s.alpha_composite(q.resize((q.width * 5, q.height * 5), Image.NEAREST), (x, 10)); s.alpha_composite(q, (x, 172)); x += q.width * 5 + 12
        q = out["ui/logo.png"]; s.alpha_composite(q, (10, 220)); s.alpha_composite(q.resize((q.width * 3, q.height * 3), Image.NEAREST), (230, 220))
        s.save(f"{sys.argv[1]}/ui-sheet.png")
