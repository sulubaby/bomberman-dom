# Board tiles (24x24, shown at 2x) and the bomb. Run: python tools/art/tiles.py
from common import grid, new, rgb, save, outline

N = 24


def paint(im, x, y, c):
    if 0 <= x < im.width and 0 <= y < im.height:
        im.putpixel((x, y), rgb(c))


def rect(im, x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            paint(im, x, y, c)


def disc(im, cx, cy, rx, ry, c):
    for y in range(im.height):
        for x in range(im.width):
            if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                paint(im, x, y, c)


def stamp(im, rows, legend, x, y):
    im.alpha_composite(grid(rows, legend), (x, y))


# ---------- floor: circuit board, two tones for the checker ----------
def floor(base, mark, detail=None):
    im = new(N, N, base)
    # the seam between two boards: only the top-left corner is ticked, so the tiles join quietly
    for i in range(3):
        paint(im, i, 0, mark); paint(im, 0, i, mark)
    # four printed pads
    for x, y in ((6, 17), (7, 17), (17, 6), (17, 7)):
        paint(im, x, y, mark)
    if detail == "track":  # a dim copper track with a solder dot at each end
        for i in range(4, 12):
            paint(im, i, 8, "bark")
        for i in range(4):
            paint(im, 12 + i, 9 + i, "bark")
        for i in range(13, 18):
            paint(im, 15, i, "bark")
        for cx, cy in ((4, 8), (15, 18)):
            rect(im, cx - 1, cy - 1, cx + 1, cy + 1, "bark")
            paint(im, cx, cy, "copper"); paint(im, cx - 1, cy - 1, "rust")
            paint(im, cx, cy - 1, "rust"); paint(im, cx - 1, cy, "rust")
    if detail == "print":  # a printed part outline: a resistor and its two leads
        rect(im, 4, 12, 19, 12, "moss")
        rect(im, 7, 10, 16, 14, "moss"); rect(im, 8, 11, 15, 13, base)
        rect(im, 10, 11, 10, 13, "moss"); rect(im, 13, 11, 13, 13, "moss")
    return im


# ---------- wall: a porcelain insulator block with a steel screw ----------
SCREW = [
    "..ooooo..",
    ".ollllmo.",
    "olllmmkmo",
    "ollmmkmdo",
    "ollmkmddo",
    "olmkmmddo",
    "omkmmdddo",
    ".omddddo.",
    "..ooooo..",
]


def wall():
    im = new(N, N, "ink")
    # top face
    rect(im, 1, 1, 22, 15, "cream")
    rect(im, 1, 1, 22, 1, "white"); rect(im, 1, 1, 1, 15, "white")
    rect(im, 22, 2, 22, 15, "bone"); rect(im, 2, 15, 22, 15, "white")
    # the dished seat of the screw
    disc(im, 11.5, 8, 6.4, 6.4, "white"); disc(im, 11, 7.5, 6, 6, "bone")
    stamp(im, SCREW, {"o": "steel3", "l": "steel1", "m": "steel", "d": "steel2", "k": "ink"}, 7, 3)
    # front face: two rounded porcelain ribs
    rect(im, 1, 16, 22, 22, "clay")
    rect(im, 1, 16, 22, 16, "umber")
    rect(im, 1, 17, 22, 17, "bone"); rect(im, 1, 19, 22, 19, "umber")
    rect(im, 1, 20, 22, 20, "bone"); rect(im, 1, 22, 22, 22, "umber")
    for x, y in ((1, 1), (22, 1), (1, 22), (22, 22), (1, 19), (22, 19)):  # rounded corners
        paint(im, x, y, "ink")
    return im


# ---------- crates: copper wire on a wooden spool ----------
def crate_a():
    """The spool lies on its side: a wooden disc at each end, the wire wound between them."""
    im = new(N, N, "ink")
    for i in range(5):  # five fat turns of wire, 3 px each
        x = 5 + i * 3 - (1 if i > 4 else 0)
        for dx, tones in enumerate((("peach", "copper", "rust"), ("copper", "copper", "rust"), ("rust", "rust", "bark"))):
            rect(im, x + dx, 2, x + dx, 7, tones[0]); rect(im, x + dx, 8, x + dx, 15, tones[1])
            rect(im, x + dx, 16, x + dx, 21, tones[2])
    rect(im, 4, 2, 4, 21, "maroon")
    for x in (1, 19):  # discs
        rect(im, x, 1, x + 3, 15, "clay"); rect(im, x, 1, x + 3, 1, "bone"); rect(im, x, 1, x, 15, "bone")
        rect(im, x, 16, x + 3, 22, "umber"); rect(im, x + 3, 2, x + 3, 15, "umber")
    return im


def crate_b():
    """The spool stands up: a round wooden disc on top, the wire bulging below it, a disc at the foot."""
    im = new(N, N, "ink")
    # foot disc: its front edge
    rect(im, 1, 18, 22, 20, "clay"); rect(im, 1, 20, 22, 21, "umber"); rect(im, 3, 22, 20, 22, "umber")
    # four turns of wire, each sagging a pixel in the middle
    for y in (17, 14, 11, 8):
        for x in range(2, 22):
            d = y + (1 if 5 <= x <= 18 else 0)
            t = ("peach", "copper", "rust") if x < 13 else ("copper", "copper", "rust") if x < 18 else ("rust", "rust", "bark")
            for k in range(3):
                paint(im, x, d + k, t[k])
    # top disc
    rect(im, 1, 4, 22, 7, "umber"); rect(im, 2, 8, 21, 8, "umber"); rect(im, 5, 9, 18, 9, "umber")
    rect(im, 5, 1, 18, 1, "bone"); rect(im, 2, 2, 21, 6, "clay"); rect(im, 1, 3, 22, 5, "clay"); rect(im, 5, 7, 18, 7, "clay")
    for x, y in ((2, 2), (3, 2), (4, 2), (1, 3), (1, 4)):
        paint(im, x, y, "bone")
    rect(im, 3, 6, 7, 6, "umber"); rect(im, 16, 2, 20, 2, "umber")  # wood grain
    # the hole
    rect(im, 9, 3, 14, 5, "maroon"); rect(im, 10, 2, 13, 2, "umber"); rect(im, 10, 6, 13, 6, "maroon")
    return im


# ---------- cabinet rim ----------
def rim():
    im = new(N, N, "steel3")
    rect(im, 0, 0, 23, 0, "steel2"); rect(im, 0, 0, 0, 23, "steel2")
    rect(im, 0, 23, 23, 23, "ink"); rect(im, 23, 0, 23, 23, "ink")
    stamp(im, [".kkkk.", "kllmmk", "klmmdk", "kmmddk", "kmdddk", ".kkkk."],
          {"k": "ink", "l": "steel", "m": "steel2", "d": "steel3"}, 9, 9)
    return im


# ---------- overlays ----------
BOLT = [
    "...###",
    "..###.",
    ".###..",
    "######",
    "..###.",
    ".###..",
    ".##...",
    "##....",
]


def bolt(c):
    return outline(pad(grid(BOLT, {"#": c})))


def pad(im, n=1):
    out = new(im.width + 2 * n, im.height + 2 * n)
    out.alpha_composite(im, (n, n))
    return out


def brackets(im, inset, length, thick, c):
    for sx in (0, 1):
        for sy in (0, 1):
            for a in range(length):
                for t in range(thick):
                    for x, y in ((inset + a, inset + t), (inset + t, inset + a)):
                        paint(im, N - 1 - x if sx else x, N - 1 - y if sy else y, c)


def danger():
    im = new(N, N)
    brackets(im, 2, 7, 2, "amber")
    im = outline(im)
    im.alpha_composite(bolt("amber"), (8, 7))
    return im


def danger_crate():
    im = new(N, N)
    for i, c in ((0, "ink"), (1, "amber"), (2, "amber"), (3, "ink")):
        rect(im, i, i, 23 - i, i, c); rect(im, i, 23 - i, 23 - i, 23 - i, c)
        rect(im, i, i, i, 23 - i, c); rect(im, 23 - i, i, 23 - i, 23 - i, c)
    im.alpha_composite(outline(pad(bolt("amber"))), (7, 6))
    return im


def danger_soon():
    im = new(N, N)
    for y in range(3, 21):  # a loose red mesh: the floor still shows
        for x in range(3, 21):
            if (x + y) % 4 == 0:
                paint(im, x, y, "red2")
    for i, c in ((0, "ink"), (1, "red"), (2, "red"), (3, "ink")):
        rect(im, i, i, 23 - i, i, c); rect(im, i, 23 - i, 23 - i, 23 - i, c)
        rect(im, i, i, i, 23 - i, c); rect(im, 23 - i, i, 23 - i, 23 - i, c)
    brackets(im, 1, 6, 2, "red1")
    im.alpha_composite(bolt("red1"), (8, 7))
    return im


def closing():
    im = new(N, N)
    for y in range(N):
        for x in range(N):
            k = (x + y) % 12
            if k < 5:
                paint(im, x, y, "red1" if k == 0 else "red")
            elif k < 8:
                paint(im, x, y, "ink")
    return im


# ---------- the bomb: an overcharged capacitor ----------
SPARKS = [
    ["..w..", ".wgw.", "wgggw", ".wgw.", "..w.."],
    ["w...w", ".wgw.", ".ggg.", ".wgw.", "w...w"],
    ["g..w..g", ".g.w.g.", "..www..", "wwwwwww", "..www..", ".g.w.g.", "g..w..g"],
    ["...w...", ".wgwgw.", ".gwwwg.", "wwwwwww", ".gwwwg.", ".wgwgw.", "...w..."],
]


def bomb(frame):
    im = new(N, N)
    tones = [  # rim light, light, base, dark
        ("steel2", "steel2", "steel3", "night"), ("steel2", "steel2", "steel3", "night"),
        ("honey", "red1", "red", "red2"), ("honey", "glow", "amber", "red"),
    ][frame]
    cx, cy, r = 10.5, 13.5, 9
    for y in range(N):
        for x in range(N):
            dx, dy = x - cx, y - cy
            if dx * dx + dy * dy <= r * r:
                lit = (dx + 2.6) ** 2 + (dy + 2.6) ** 2
                c = tones[1] if lit < 14 else tones[2] if lit < 58 else tones[3]
                if dx + dy > 5 and 54 < dx * dx + dy * dy <= 68:
                    c = tones[0]  # light bouncing back off the floor
                paint(im, x, y, c)
    # copper cap
    rect(im, 7, 4, 14, 6, "copper"); rect(im, 7, 4, 9, 4, "peach"); rect(im, 7, 5, 7, 6, "peach")
    rect(im, 13, 4, 14, 6, "rust"); rect(im, 8, 6, 14, 6, "rust")
    # fuse wire
    for x, y in ((10, 3), (10, 2), (11, 1), (12, 1), (13, 2), (14, 3), (15, 4), (16, 4), (17, 4), (18, 3), (19, 3)):
        paint(im, x, y, "peach")
    im = outline(im)
    # highlight and gauge
    rect(im, 5, 9, 6, 11, "white" if frame > 1 else "steel1"); rect(im, 6, 8, 7, 9, "white" if frame > 1 else "steel1")
    stamp(im, ["..kkk..", ".kwwak.", "kwaarak", "kaaraak", "kbbrbbk", ".kbbbk.", "..kkk.."],
          {"k": "ink", "a": "arc2", "w": "arc1", "r": "ink", "b": "arc3"}, 9, 12)
    s = grid(SPARKS[frame], {"w": "white" if frame % 2 == 0 else "glow", "g": "amber"})
    im.alpha_composite(s, (24 - s.width, 1 if frame < 2 else 0))
    return im


def bombs():
    im = new(N * 4, N)
    for f in range(4):
        im.alpha_composite(bomb(f), (f * N, 0))
    return im


def build():
    return {
        "tiles/floor-a": floor("board", "board2"), "tiles/floor-b": floor("board2", "board"),
        "tiles/floor-c": floor("board", "board2", "track"), "tiles/floor-d": floor("board2", "board", "print"),
        "tiles/wall": wall(), "tiles/rim": rim(), "tiles/crate-a": crate_a(), "tiles/crate-b": crate_b(),
        "tiles/danger": danger(), "tiles/danger-crate": danger_crate(), "tiles/danger-soon": danger_soon(),
        "tiles/closing": closing(), "fx/bomb": bombs(),
    }


if __name__ == "__main__":
    for name, im in build().items():
        save(im, name + ".png")
