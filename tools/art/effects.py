# The electric arc (explosions), the power-up badges, the one-shot effects and the life fuse.
# Run: python tools/art/effects.py        (add a folder to also get enlarged previews in it)
import math
import os
import random
import sys
from PIL import Image, ImageChops, ImageDraw
from common import grid, new, outline, preview, rgb, save

# ---------------------------------------------------------------- layered shapes

def grow(mask, square=False):
    """The mask one pixel bigger (4 neighbours, or 8 with square)."""
    out = mask.copy()
    steps = [(1, 0), (-1, 0), (0, 1), (0, -1)] + ([(1, 1), (1, -1), (-1, 1), (-1, -1)] if square else [])
    for dx, dy in steps:
        moved = Image.new("L", mask.size, 0)
        moved.paste(mask, (dx, dy))
        out = ImageChops.lighter(out, moved)
    return out

def paint(im, mask, colour):
    im.paste(rgb(colour), (0, 0), mask)

# ---------------------------------------------------------------- the arc, 24x24 pieces
# Each piece is a thick white-hot zigzag (4 px tall) with a thin strand twisting round it and
# sharp forks. arc1, arc2 and arc3 are grown around the core. At a joining edge the core is always px 10-13 and
# the whole band px 6-17, so any two pieces and any two frames meet without a step.
C, PAD = 24, 8

def edge_at(pts, x):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x0 <= x < x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return pts[-1][1]

# mid = top of the 4 px core along x (10 = centred); wisp = the thin strand; forks = (root, tip) spikes
ARM = [
    dict(mid=[(0, 10), (2, 10), (8, 6), (10, 14), (16, 7), (18, 13), (22, 10), (24, 10)],
         wisp=[(2, 13), (5, 17), (9, 16)],
         forks=[((8, 6), (13, 0)), ((10, 17), (5, 23)), ((18, 16), (21, 22))], sparks=[(3, 4), (18, 2), (14, 20)]),
    dict(mid=[(0, 10), (2, 10), (6, 14), (8, 6), (14, 13), (16, 6), (22, 10), (24, 10)],
         wisp=[(14, 16), (18, 17), (22, 13)],
         forks=[((16, 6), (20, 0)), ((6, 17), (3, 23)), ((8, 7), (4, 1))], sparks=[(12, 3), (11, 21), (21, 20)]),
    dict(mid=[(0, 10), (2, 10), (5, 6), (7, 13), (13, 6), (15, 14), (22, 10), (24, 10)],
         wisp=[(15, 9), (18, 5), (22, 10)],
         forks=[((13, 7), (9, 0)), ((15, 17), (20, 23)), ((7, 16), (4, 22))], sparks=[(3, 2), (15, 2), (11, 21)]),
]
# a tip that joins on its left edge and strikes right
TIP = [
    dict(mid=[(0, 10), (2, 10), (7, 6), (9, 13), (14, 9)], end=(23, 13), wisp=[(2, 13), (5, 17), (9, 16)],
         forks=[((7, 6), (13, 0)), ((9, 16), (14, 23)), ((14, 10), (21, 4))], sparks=[(4, 2), (20, 19), (5, 21)]),
    dict(mid=[(0, 10), (2, 10), (5, 14), (7, 6), (13, 11)], end=(23, 9), wisp=[(7, 7), (12, 6), (15, 11)],
         forks=[((5, 17), (2, 22)), ((13, 14), (20, 20)), ((7, 6), (10, 0))], sparks=[(18, 4), (10, 21), (3, 3)]),
    dict(mid=[(0, 10), (2, 10), (4, 6), (6, 13), (12, 8)], end=(23, 13), wisp=[(6, 16), (10, 17), (14, 12)],
         forks=[((12, 8), (18, 1)), ((6, 16), (10, 23)), ((4, 7), (7, 0))], sparks=[(21, 7), (17, 20), (13, 2)]),
]
# the joint: a burst with forks shooting out of its inner corners
JOINT = [
    dict(r=11, turn=0.2, forks=[((7, 7), (1, 2)), ((16, 16), (22, 21)), ((16, 7), (19, 1))], sparks=[(22, 4), (3, 20)]),
    dict(r=10, turn=0.6, forks=[((16, 7), (22, 1)), ((7, 16), (2, 22)), ((16, 16), (21, 18))], sparks=[(3, 3), (19, 21)]),
    dict(r=11, turn=1.0, forks=[((7, 7), (4, 1)), ((16, 16), (18, 22)), ((7, 16), (1, 19))], sparks=[(20, 3), (21, 18)]),
]

def star(cx, cy, points, r_long, r_short, turn=0.0, longs=None):
    """The corners of a star. longs = a list of multipliers for the long points, for uneven bursts."""
    out = []
    for i in range(points * 2):
        r = r_long * (longs[(i // 2) % len(longs)] if longs else 1) if i % 2 == 0 else r_short
        a = turn + math.pi * i / points
        out.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return out

def blank():
    return Image.new("L", (C + PAD * 2, C + PAD * 2), 0)

def finish(core, wisp, forks, sparks):
    """Grow the coloured layers around the core, add forks and sparks, cut the cell out."""
    hot, warm, cool = blank(), blank(), blank()
    ImageDraw.Draw(hot).line([(x + PAD, y + PAD) for x, y in wisp], fill=255)
    for (x0, y0), (x1, y1) in forks:                # spikes: wide at the root, one pixel at the tip
        n = max(abs(x1 - x0), abs(y1 - y0))
        flat = abs(x1 - x0) > abs(y1 - y0)
        for i in range(n + 1):
            t = i / n
            x, y = round(x0 + (x1 - x0) * t) + PAD, round(y0 + (y1 - y0) * t) + PAD
            (hot if t < .6 else warm).putpixel((x, y), 255)
            if t < .75:
                for s in (-1, 1):
                    cool.putpixel((x, y + s) if flat else (x + s, y), 255)
    a1 = grow(core)
    a2 = ImageChops.lighter(grow(grow(a1)), grow(hot))
    a3 = ImageChops.lighter(ImageChops.lighter(grow(a2), cool), warm)
    im = new(C + PAD * 2, C + PAD * 2)
    # deep blue in the notches of the outline
    rim = ImageChops.subtract(grow(a3, True), a3).load()
    a3p, px = a3.load(), im.load()
    for y in range(PAD + 1, PAD + C - 1):
        for x in range(PAD + 1, PAD + C - 1):
            near = sum(a3p[x + dx, y + dy] > 0 for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            if rim[x, y] and near >= 2:
                px[x, y] = rgb("arc4")
    paint(im, a3, "arc3"); paint(im, a2, "arc2"); paint(im, warm, "arc2"); paint(im, a1, "arc1")
    paint(im, hot, "arc0"); paint(im, core, "arc0")
    for x, y in sparks:
        im.putpixel((x + PAD, y + PAD), rgb("arc1"))
        im.putpixel((x + PAD + 1, y + PAD), rgb("arc2"))
        im.putpixel((x + PAD, y + PAD + 1), rgb("arc3"))
    return im.crop((PAD, PAD, PAD + C, PAD + C))

def band(spec, tip=False):
    core = blank()
    d = ImageDraw.Draw(core)
    forks = spec["forks"]
    stop = spec["mid"][-1][0] if tip else C + PAD
    for x in range(-PAD, stop):
        t = round(edge_at(spec["mid"], max(0, x)))
        d.line([(x + PAD, t + PAD), (x + PAD, t + 3 + PAD)], fill=255)
    if tip:
        t = spec["mid"][-1][1]
        ex, ey = spec["end"]
        d.polygon([(stop - 1 + PAD, t + PAD), (stop - 1 + PAD, t + 3 + PAD), (ex - 7 + PAD, ey + PAD)], fill=255)
        forks = forks + [((ex - 8, ey), (ex, ey))]      # ends in a needle
    return finish(core, spec["wisp"], forks, spec["sparks"])

def joint(spec):
    core = blank()
    d = ImageDraw.Draw(core)
    d.rectangle((0, 10 + PAD, C + PAD * 2, 13 + PAD), fill=255)
    d.rectangle((10 + PAD, 0, 13 + PAD, C + PAD * 2), fill=255)
    d.polygon(star(11.5 + PAD, 11.5 + PAD, 7, spec["r"], 4.5, spec["turn"]), fill=255)
    # the star must not touch the cell edge outside the band
    for box in ((0, 0, C + 15, PAD + 4), (0, PAD + 19, C + 15, C + 15), (0, 0, PAD + 4, C + 15), (PAD + 19, 0, C + 15, C + 15)):
        d.rectangle(box, fill=0)
    d.rectangle((0, 10 + PAD, C + PAD * 2, 13 + PAD), fill=255)
    d.rectangle((10 + PAD, 0, 13 + PAD, C + PAD * 2), fill=255)
    return finish(core, [(11, 11), (12, 12)], spec["forks"], spec["sparks"])

def tidy(cell):
    """Only the band may touch the cell edge, so nothing is cut off or steps at a seam."""
    for i in range(C):
        for x, y in ((i, 0), (i, C - 1), (0, i), (C - 1, i)):
            if not 6 <= i <= 17:
                cell.putpixel((x, y), (0, 0, 0, 0))

def arc():
    sheet = new(7 * C, 3 * C)
    for f in range(3):
        right = band(TIP[f], True)
        cells = [joint(JOINT[f]), band(ARM[f]), band(ARM[(f + 1) % 3]).transpose(Image.TRANSPOSE),
                 right.transpose(Image.FLIP_LEFT_RIGHT), right,
                 right.transpose(Image.TRANSPOSE), right.transpose(Image.ROTATE_90)]
        for i, c in enumerate(cells):
            tidy(c)
            sheet.paste(c, (i * C, f * C))
    return sheet

def blasts(sheet):
    """Whole explosions put together the way the game does it, only for looking at."""
    out = new(24 * 24, 7 * 24 + 9 * 24, "board")
    def put(col, f, x, y):
        out.alpha_composite(sheet.crop((col * C, f * C, col * C + C, f * C + C)), (x * C, y * C))
    def blast(f, n, cx, cy):
        put(0, f, cx, cy)
        for i in range(1, n + 1):
            end = i == n
            put(3 if end else 1, f, cx - i, cy); put(4 if end else 1, f, cx + i, cy)
            put(5 if end else 2, f, cx, cy + i); put(6 if end else 2, f, cx, cy - i)
    for f in range(3):
        blast(f, 3, 3 + f * 8, 3)
        blast(f, 2, 2 + f * 8, 9)
        blast(f, 1, 6 + f * 8, 9)
    return out.crop((0, 0, 24 * 24, 12 * 24))

# ---------------------------------------------------------------- power-up badges, 20x20

INK = {"k": "ink", "W": "white", "c": "cream", "b": "bone", "s": "steel1", "e": "steel", "d": "steel2", "D": "steel3",
       "p": "peach", "o": "copper", "r": "rust", "m": "bark", "g": "glow", "a": "amber", "h": "honey",
       "1": "red1", "2": "red", "3": "red2", "u": "blue1", "U": "blue", "v": "blue2", "l": "lime1", "L": "lime"}

BOMBS = """
...........kkk..
....kk.....kWk..
...kgakk.kkkWkkk
....kakk.kWWWWWk
...kpook.kkkWkkk
..kkpork...kWk..
.kkkkkkkkk.kkk..
.kdeeddddk......
kdesedddddk.....
kdeedkkkkdk.....
kdddkgaakDk.....
kdddkaahkDk.....
kdddkkkkDDk.....
.kdddddDDk......
.kkDDDDDkk......
...kkkkk........
"""
SPEED = """
................
.....kkkkkk.....
.....kcccbk.....
.WWW.kkkkkk.....
.....k1223k.....
.....k1223k.....
WWWW.k1223k.....
.....k1222kkk...
.....k1222222kk.
WWW..k122222223k
.....k222222223k
.WWW.k333333333k
.....kkkkkkkkkkk
.....kccccccccbk
.....kkkkkkkkkkk
................
"""
ONEUP = """
..kkkkkk........
..kpoork........
..kpoork........
.kkkkkkkk..kkk..
.kWggaahk..kWk..
.kWghaahkkkkWkkk
.kWgghahkkWWWWWk
.kggghahkkkkWkkk
.kgghaahk..kWk..
.kghgaahk..kkk..
.kggghahk.......
.kkkkkkkk.......
..kpoork........
..kpoork........
..kkkkkk........
................
"""
BOMBPASS = """
......WW........
......WUW.......
....WWWWW.......
....WUUUW.......
..WWWWWWWWW.k...
.WUuuUUUUUUWkk..
.WUuUUUUUUUWkgk.
kkkkkkkkkkkkkggk
kgggggggggggggak
kaaaaaaaaaaaaahk
khhhhhhhhhhhhhk.
kkkkkkkkkkkkkhk.
.WUUUUUUUUUWkk..
..WUUUUUUUW.k...
...WWUUUWW......
.....WWW........
"""
BLOCKPASS = """
.pppppppppppp...
.pcccccccccop...
.pppppppppppp...
..poorpoorpo....
..poorpoorpok...
..poorpoorpokk..
..poorpoorpokgk.
kkkkkkkkkkkkkggk
kgggggggggggggak
kaaaaaaaaaaaaahk
khhhhhhhhhhhhhk.
kkkkkkkkkkkkkhk.
..poorpoorpokk..
.ppppppppppppk..
.pcccccccccop...
.pppppppppppp...
"""
BOMBPUSH = """
...........kk...
..........kgak..
...........kkk..
..........kpork.
...k.....kkkkkkk
...kk...kdeedddk
...kWk.kdesedddd
kkkkWWkkdeeddddd
kWWWWWWkdddkkkkd
kccccccckddkgakd
kbbbbbbkdddkahkD
kkkkbbkkddDkkkkD
...kbk.kddddddDD
...kk...kdddDDDk
...k.....kDDDDk.
..........kkkk..
"""

def pic(text, w=16):
    return grid([r.ljust(w, ".")[:w] for r in text.strip("\n").split("\n")], INK)

def detonator():
    im = new(16, 16)
    d = ImageDraw.Draw(im)
    for x, y in ((7, 0), (8, 0), (7, 1), (8, 1), (2, 2), (3, 3), (13, 2), (12, 3)):
        im.putpixel((x, y), rgb("glow"))
    d.ellipse((3, 3, 12, 12), fill=rgb("ink"))
    d.ellipse((4, 4, 11, 11), fill=rgb("red"))
    d.line((10, 6, 10, 9), fill=rgb("red2")); d.line((11, 6, 11, 9), fill=rgb("red2"))
    d.line((5, 6, 5, 8), fill=rgb("red1")); d.line((6, 5, 8, 5), fill=rgb("red1"))
    d.rectangle((6, 6, 7, 6), fill=rgb("white"))
    d.rectangle((1, 9, 14, 15), fill=rgb("ink"))
    d.rectangle((2, 10, 13, 14), fill=rgb("steel"))
    d.line((2, 10, 13, 10), fill=rgb("steel1")); d.line((2, 14, 13, 14), fill=rgb("steel2"))
    for x in (3, 12):
        im.putpixel((x, 12), rgb("ink"))
    d.rectangle((6, 12, 9, 12), fill=rgb("amber"))
    return im

def starburst():
    im = new(16, 16)
    for colour, l, s in (("arc3", 8.6, 4.4), ("arc2", 7.6, 3.4), ("arc0", 5.6, 2.2)):
        ImageDraw.Draw(im).polygon(star(7.5, 7.5, 4, l, s), fill=rgb(colour))
    for x, y in ((2, 2), (3, 3), (13, 2), (12, 3), (2, 13), (3, 12), (13, 13), (12, 12)):
        im.putpixel((x, y), rgb("arc1"))
    return im

def badge(field, shade, picture):
    """A cream label plate with an ink rim and a coloured field, 20x20."""
    im = new(20, 20)
    d = ImageDraw.Draw(im)
    d.rectangle((1, 0, 18, 19), fill=rgb("ink")); d.rectangle((0, 1, 19, 18), fill=rgb("ink"))
    d.rectangle((1, 1, 18, 18), fill=rgb("cream"))
    d.line((2, 18, 18, 18), fill=rgb("clay")); d.line((18, 2, 18, 18), fill=rgb("clay"))
    d.rectangle((2, 2, 17, 17), fill=rgb(field))
    d.line((2, 2, 17, 2), fill=rgb(shade)); d.line((2, 2, 2, 17), fill=rgb(shade))
    im.alpha_composite(picture, (2, 2))
    return im

def powerups():
    icons = [badge("red", "red2", pic(BOMBS)), badge("arc4", "ink", starburst()),
             badge("gold", "gold2", pic(SPEED)), badge("lime2", "moss", pic(ONEUP)),
             badge("blue2", "arc4", pic(BOMBPASS)), badge("bark", "maroon", pic(BLOCKPASS)),
             badge("mist", "sage", detonator()), badge("pink", "red2", pic(BOMBPUSH))]
    sheet = new(160, 20)
    for i, b in enumerate(icons):
        sheet.paste(b, (i * 20, 0))
    return sheet

# ---------------------------------------------------------------- one-shot effects, 48x48

def flash():
    im = new(48, 48)
    d = ImageDraw.Draw(im)
    longs = [1, .72, .92, .66, 1, .75, .88, .7]
    for colour, l, s in (("arc4", 24, 11), ("arc3", 23, 10), ("arc2", 20, 8.5), ("arc1", 16.5, 7), ("arc0", 13, 5.5)):
        d.polygon(star(23.5, 23.5, 8, l, s, 0.12, longs), fill=rgb(colour))
    return im

def ring():
    rnd = random.Random(5)
    im = new(48, 48)
    d = ImageDraw.Draw(im)
    n = 26
    pts = []
    for i in range(n):
        r = 19.5 + (2.3 if i % 2 else -2.3) + rnd.uniform(-.8, .8)
        a = 2 * math.pi * i / n
        pts.append((23.5 + math.cos(a) * r, 23.5 + math.sin(a) * r))
    gaps = {4, 11, 12, 19}
    for colour, w in (("arc3", 5), ("arc2", 3), ("arc0", 1)):
        for i in range(n):
            if i not in gaps:
                d.line([pts[i], pts[(i + 1) % n]], fill=rgb(colour), width=w)
    return im

def puffs(balls, light, base, dark, rim):
    """Overlapping balls lit from the top left, in three flat tones."""
    im = new(48, 48)
    d = ImageDraw.Draw(im)
    def ball(x, y, r, c):
        d.ellipse((x - r, y - r, x + r, y + r), fill=rgb(c))
    for x, y, r in balls:
        ball(x, y, r + 1, rim)
    for x, y, r in balls:
        ball(x, y, r, dark)
        ball(x - 1, y - 1, r - 1, base)
        ball(x - r * .3, y - r * .35, r * .5, light)
    return im

def smoke():
    return puffs([(33, 14, 8), (13, 18, 8), (23, 12, 8), (37, 26, 8), (10, 30, 7), (33, 36, 8), (18, 37, 8), (24, 26, 11)],
                 "steel", "steel2", "steel3", "umber")

def poof():
    balls = []
    for i in range(9):
        a = 2 * math.pi * i / 9 + .2
        balls.append((23.5 + math.cos(a) * 16, 23.5 + math.sin(a) * 16, 6 if i % 2 else 4))
    return puffs(balls, "white", "cream", "bone", "clay")

def sparkle():
    im = new(48, 48)
    d = ImageDraw.Draw(im)
    for x, y, r in ((15, 17, 11), (34, 11, 7), (33, 33, 9), (12, 37, 5)):
        for i in range(r + 1):                      # four thin points, thick near the middle
            w = 2 if i <= r * .2 else 1 if i <= r * .5 else 0
            c = "amber" if i > r * .6 else "glow"
            d.line((x - w, y - i, x + w, y - i), fill=rgb(c)); d.line((x - w, y + i, x + w, y + i), fill=rgb(c))
            d.line((x - i, y - w, x - i, y + w), fill=rgb(c)); d.line((x + i, y - w, x + i, y + w), fill=rgb(c))
        d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=rgb("white"))
    return im

# ---------------------------------------------------------------- a life = a glass fuse, 12x16 each

LIFE = """
...kkkkkk......kkkkkk...
..kspoorrk....kseeddDk..
..kpooorrk....keedddDk..
..kkkkkkkk....kkkkkkkk..
..kWghhgak....ksDkkDdk..
..kWghgggk....ksDkDDdk..
..kWgghggk....ksDkkDdk..
..kWggghgk....ksDDDDdk..
..kWgghggk....ksDDssdk..
..kgghgggk....ksDsDDdk..
..kggghgak....kdDDkDdk..
..kgghhaak....kdDkkDdk..
..kkkkkkkk....kkkkkkkk..
..kpooorrk....keedddDk..
..kooorrmk....kedddDDk..
...kkkkkk......kkkkkk...
"""

def main():
    a, p, life = arc(), powerups(), pic(LIFE, 24)
    save(a, "fx/arc.png"); save(p, "fx/powerups.png"); save(life, "ui/life.png")
    fx = [(n, f()) for n, f in (("flash", flash), ("ring", ring), ("smoke", smoke), ("sparkle", sparkle), ("poof", poof))]
    for n, im in fx:
        save(im, f"fx/{n}.png")
    if len(sys.argv) > 1:
        out = sys.argv[1]
        os.makedirs(out, exist_ok=True)
        preview(blasts(a), os.path.join(out, "blasts.png"), 3)
        small = new(272, 84)
        small.paste(p, (4, 2)); small.paste(life, (180, 4))
        for i, (_, im) in enumerate(fx):
            small.paste(im, (4 + i * 52, 30))
        preview(small, os.path.join(out, "rest.png"), 6)

if __name__ == "__main__":
    main()
