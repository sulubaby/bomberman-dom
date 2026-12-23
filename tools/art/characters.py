# The FUSEBOX cast: Fizz (bulb), Prong (plug), Cell (battery), Ding (bell) and Breaker (the bot).
# For each one: chars/<name>.png, a 128x160 sheet of 32x32 frames, and chars/<name>-face.png, a 32x32 portrait.
#   columns = facing down, up, left, right
#   rows 0-3 = walk (0 stand, 1 left foot forward + 1 px up, 2 stand, 3 right foot forward + 1 px up)
#   row 4 = cheer A, cheer B (jump), hurt, knocked out
# A picture here is a dict {(x, y): colour name}. Parts are layered with put(), which draws a coloured line
# between parts; the ink outline goes round the finished figure. The lowest outline row is y = 30.
import sys
from common import new, outline, save, preview, rgb


# ---------- pixel helpers ----------
def spans(y0, rows):
    """A mask from a list of (first x, last x), one per line."""
    return {(x, y0 + i) for i, (a, b) in enumerate(rows) for x in range(a, b + 1)}

def box(x0, y0, x1, y1, cut=0):
    """A filled rectangle with its corners cut."""
    return {(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)
            if min(x - x0, x1 - x) + min(y - y0, y1 - y) >= cut}

def shade(mask, light, base, dark, lt=1, dk=2):
    """Three tones, lit from the top left: a light rim lt px thick, a dark one dk px thick."""
    out = {}
    for x, y in mask:
        if any((x + k, y + k) not in mask for k in range(1, dk + 1)):
            out[x, y] = dark
        elif any((x - k, y - k) not in mask for k in range(1, lt + 1)):
            out[x, y] = light
        else:
            out[x, y] = base
    return out

def flat(mask, colour):
    return {p: colour for p in mask}

def stamp(x, y, rows, legend):
    return {(x + i, y + j): legend[c] for j, r in enumerate(rows) for i, c in enumerate(r) if c not in " ."}

def move(part, dx=0, dy=0):
    return {(x + dx, y + dy): c for (x, y), c in part.items()}

def mirror(part):
    return {(31 - x, y): c for (x, y), c in part.items()}

def put(fig, part, line=None):
    """Lay a part over the figure; where they overlap, draw a line of the given colour round the part."""
    if line:
        for x, y in part:
            for p in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if p in fig and p not in part:
                    fig[p] = line
    fig.update(part)

def picture(fig, extra=None, bg=None):
    im = new(32, 32)
    for (x, y), c in fig.items():
        if 0 <= x < 32 and 0 <= y < 32:
            im.putpixel((x, y), rgb(c))
    im = outline(im)
    for (x, y), c in (extra or {}).items():
        if 0 <= x < 32 and 0 <= y < 32:
            im.putpixel((x, y), rgb(c))
    if bg:
        bg.alpha_composite(im)
        im = bg
    return im


# ---------- eyes and mouths ----------
E = {"w": "white", "k": "ink", "r": "red", "R": "red2", "p": "pink", "g": "glow", "a": "amber", "m": "maroon", "o": "red1"}
BIG = [".www.", "wwwww", "wwkgw", "wwkkw", "wwkkw", ".www."]        # Fizz: huge and excited
OVAL = [".kk.", "kwwk", "kwkk", "kkkk", "kkkk", ".kk."]              # Prong, Cell, Ding: shiny dark ovals
HAPPY = [".kkk.", "kk.kk", "k...k"]
CROSS = ["k...k", ".k.k.", "..k..", ".k.k.", "k...k"]
GRIN = ["kkkkkk", "kwwwwk", "krrppk", ".kkkk."]
SMILE = ["k....k", ".kkkk."]
OUCH = [".kkkk.", "kwkwkk", ".kkkk."]
WOBBLE = [".kk..k", "k..kk."]

def face(cx, ey, my, mood, eye, gap, mouth, colour="ink"):
    """Two eyes `gap` px either side of the middle (cx = the pixel just right of it), and a mouth."""
    leg = dict(E, k=colour)
    rows = {"happy": HAPPY, "hurt": CROSS, "ko": CROSS}.get(mood, eye)
    w = len(rows[0])
    y = ey + (2 if mood == "happy" else 0)
    out = stamp(cx - gap - w, y, rows, leg)
    out.update(stamp(cx + gap, y, [q[::-1] for q in rows] if eye is BIG else rows, leg))
    m = {"happy": GRIN, "cheer": GRIN, "hurt": OUCH, "ko": WOBBLE}.get(mood, mouth)
    out.update(stamp(cx - len(m[0]) // 2, my, m, leg))
    return out


# ---------- arms and legs, shared by all ----------
def arm(x0, y0, x1, y1, c, dim=False):
    """A stubby 3 px arm from the shoulder to a glove."""
    n = max(abs(x1 - x0), abs(y1 - y0), 1)
    sleeve = set()
    for i in range(n + 1):
        x, y = round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n)
        sleeve |= {(x + a, y + b) for a in (-1, 0, 1) for b in (0, 1)}
    part = flat(sleeve, c["dark"] if dim else c["base"])
    if not dim:
        for x, y in sleeve:
            if (x - 1, y) not in sleeve:
                part[x, y] = c["light"]
    part.update(stamp(x1 - 1, y1, ["www", "wwb", "wbb"], {"w": "bone" if dim else "white", "b": "clay" if dim else "bone"}))
    return part

BOOT = [".lbb.", "lbbbd", "bbddd"]
BOOT_UP = [".lbb.", "bbbdd"]
SHOE = [".lbb..", "lbbbb.", "bbbddd"]
SHOE_BACK = ["lbb..", "bbbb.", ".bbdd"]

def legs(view, step, c, top):
    """Both legs for one walk frame. step 0 = standing, 1 = left foot forward, -1 = right foot forward."""
    b = {"l": c["boot"][0], "b": c["boot"][1], "d": c["boot"][2]}
    far = {"l": c["boot"][1], "b": c["boot"][2], "d": c["boot"][2]}
    parts = []
    if view == "side":                       # facing right: the near leg is the right one
        for near in (False, True):
            f = 0 if not step else (step if not near else -step)
            x = {0: 13 if near else 14, 1: 17, -1: 9}[f]
            tone = b if near else far
            leg = set()
            for i, y in enumerate(range(top, 28)):
                lx = x + 1 if not f else round(14 + (x + 1 - 14) * min(1, (i + 1) / (28 - top)))
                leg |= {(lx, y), (lx + 1, y), (lx + 2, y)}
            part = flat(leg, c["leg"] if near else c["boot"][2])
            part.update(stamp(x, 27 if f >= 0 else 26, SHOE if f >= 0 else SHOE_BACK, tone))
            parts.append(part)
        return parts
    for side in (-1, 1):                     # -1 = left on the screen
        mine = side if view == "front" else -side          # +1 = the character's left foot
        x = 10 if side < 0 else 17
        lifted = step and mine != step if view == "front" else step and mine == step
        part = flat(box(x + 1, top, x + 3, 27), c["leg"])
        if lifted:
            part = flat(box(x + 1, top, x + 3, 26), c["leg"])
            part.update(stamp(x, 26, BOOT_UP, b))
        else:
            part.update(stamp(x, 27, BOOT, b))
        parts.append(part)
    return parts


# ---------- the cast ----------
class Fizz:
    light, base, dark, line = "red1", "red", "red2", "maroon"
    leg, boot, top = "red2", ("cream", "bone", "clay"), 25
    shoulder = (10, 21, 21)
    HEAD = [(12, 19), (10, 21), (8, 23), (7, 24)] + [(6, 25)] * 7 + [(7, 24), (8, 23), (10, 21), (11, 20)]

    def body(s, view):
        a, b = (12, 19) if view == "side" else (11, 20)
        t = shade(box(a, 20, b, 25, 1), "red1", "red", "red2")
        if view == "front":
            t.update(stamp(14, 22, ["..gg", ".gg.", "gg..", "g..."], {"g": "glow"}))
        return t

    def head(s, view, mood):
        ko = mood == "ko"
        g = shade(spans(4, s.HEAD), *(("red", "red2", "maroon") if ko else ("red1", "red", "red2")), lt=1, dk=2)
        coil = {"g": "umber" if ko else "glow", "a": "umber" if ko else "amber", "h": "red2" if ko else "copper"}
        if view == "back":                                      # the whole filament shows from behind
            g.update(flat(spans(6, [(13, 18), (11, 20), (10, 21), (10, 21), (11, 20), (13, 18)]), coil["h"]))
            g.update(stamp(11, 7, [".gg..gg...", "g..gg..gg.", "g..gg..g.g", "g........g", ".a......a.", ".a......a.",
                                   "..a....a..", "..a....a..", "..a....a..", "..a....a.."], coil))
        else:
            g.update(flat(spans(4, [(13, 18), (11, 20), (11, 20), (11, 20), (13, 18)]), coil["h"]))
            g.update(stamp(12, 5, [".gg..gg.", "g..gg..g", "a..gg..a"] if not ko else [".gg...g.", "g..g.g.g", "a......a"], coil))
        g.update(stamp(8, 7, [".w", "w.", "w."], {"w": "red1" if ko else "white"}))
        if ko:
            g.update(stamp(20, 5, ["w..", ".w.", "w..", ".ww"], {"w": "peach"}))
        if view == "front":
            g.update(face(16, 8, 14, mood, BIG, 2, GRIN[1:], "peach" if ko else "ink"))
        elif view == "side":
            g.update(stamp(18, 9, BIG, E))
            g.update(stamp(20, 15, ["kkkk", "kwwk", ".kk."], E))
        cap = stamp(10, 18, ["lbbbbbbbbbbd", ".sssssssssd.", ".lbbbbbbbbd."],
                    {"l": "white", "b": "steel1", "s": "steel2", "d": "steel2"})
        return [g, cap]


class Prong:
    light, base, dark, line = "blue1", "blue", "blue2", "arc4"
    leg, boot, top = "arc4", ("cream", "bone", "clay"), 25
    shoulder = (10, 21, 21)

    def body(s, view):
        b = shade(box(12, 20, 19, 25, 1) if view == "side" else box(11, 20, 20, 25, 1), "blue1", "blue", "blue2")
        if view == "front":
            b.update(stamp(13, 22, ["wwwwww", "w.ww.w", ".wwww."], {"w": "cream"}))
            b.update({(14, 23): "ink", (17, 23): "ink"})
        return b

    PIN = ["wll", "wls", "wks", "wls", "lls", "lss", "lss"]
    BENT = ["wl....", "wks...", ".wls..", "..wls.", "...lss", "...lss"]

    def head(s, view, mood):
        pin = {"w": "white", "l": "steel1", "s": "steel2", "k": "ink"}
        dim = {"w": "steel", "l": "steel2", "s": "steel3", "k": "ink"}
        parts = []
        if mood == "ko":
            parts += [stamp(6, 4, s.BENT, pin), stamp(20, 5, ["..wll.", ".wlks.", "wls...", "lls...", "lss..."], pin)]
        elif view == "side":
            parts += [stamp(17, 4, s.PIN, dim), stamp(13, 4, s.PIN, pin)]
        else:
            parts += [stamp(9, 4, s.PIN, pin), stamp(20, 4, s.PIN, pin)]
        x0, x1 = (8, 23) if view == "side" else (6, 25)
        h = shade(box(x0, 9, x1, 19, 2), "blue1", "blue", "blue2")
        h.update(flat(box(x0 + 2, 9, x1 - 2, 9), "blue1"))
        if view == "front":
            h.update(face(16, 11, 17, mood, OVAL, 3, SMILE))
            if mood not in ("hurt", "ko"):
                h.update(stamp(8, 17, ["pp"], E)); h.update(stamp(22, 17, ["pp"], E))
        elif view == "side":
            h.update(stamp(18, 11, OVAL, E))
            h.update(stamp(21, 17, ["kk"], E)); h.update(stamp(17, 17, ["pp"], E))
            h.update(stamp(10, 12, ["d.d", "d.d", "d.d", "d.d"], {"d": "blue2"}))
        else:
            for y in (12, 14, 16):                              # grip ridges
                h.update(flat(box(11, y, 20, y), "blue2"))
        parts.append(h)
        return parts

    def tail(s, view):
        t = {"l": "blue1", "b": "blue2"}
        if view == "side":
            return stamp(3, 20, ["bbb.....", "b..b....", "...bb...", "....bbbb", ".....bbb"], t)
        if view == "back":
            return stamp(15, 21, ["ll...........", "ll.........ll", "ll........ll.", ".ll......ll..", "..llllllll..."], t)
        return stamp(22, 21, ["...bb.", "..b..b", ".....b", "bbbbb."], t)


class Cell:
    light, base, dark, line = "lime1", "lime", "lime2", "deep"
    leg, boot, top = "steel3", ("steel1", "steel", "steel2"), 25
    shoulder = (7, 18, 24)

    def body(s, view):
        return {}

    def head(s, view, mood):
        cap = {"w": "white", "l": "steel1", "b": "steel", "d": "steel2"}
        parts = []
        if mood == "ko":
            parts.append(stamp(21, 3, [".lbb..", "wllbd.", ".wlbbd", "..lbd."], cap))
        else:
            parts.append(stamp(12, 4, [".wllbbd.", "wlllbbdd", "wlllbbdd", "wlllbbdd"], cap))
        can = {}
        for y in range(7, 26):
            a, b = (9, 22) if y in (7, 25) else (8, 23)
            for x in range(a, b + 1):
                k = x - 8
                metal = y <= 8 or y >= 24
                band = 18 <= y <= 23
                if metal:
                    c = "steel1" if k < 5 else "steel" if k < 12 else "steel2"
                    if k in (2, 3): c = "white"
                elif band:
                    c = "steel3" if k in (1, 2) else "deep" if k < 13 else "ink"
                else:
                    c = "lime1" if k in (1, 2) else "lime" if k < 13 else "lime2"
                can[x, y] = c
        x = {"front": 13, "side": 20, "back": None}[view]
        if x:                                                   # the + on the label, charge bars on the back
            plus = ["..ll..", "..ll..", "llllll", "llllll", "..ll..", "..ll.."] if view == "front" else [".l.", ".l.", "lll", "lll", ".l.", ".l."]
            can.update(stamp(x, 18, plus, {"l": "lime2" if mood == "ko" else "lime1"}))
        else:
            can.update(stamp(11, 19, ["ll.ll.ll", "ll.ll.ll", "ll.ll.ll", "ll.ll.ll"], {"l": "lime"}))
        if view == "front":
            can.update(face(16, 9, 15, mood, OVAL, 2, SMILE))
        elif view == "side":
            can.update(stamp(17, 9, OVAL, E)); can.update(stamp(20, 15, ["kk"], E))
        parts.append(can)
        return parts


class Ding:
    light, base, dark, line = "gold1", "gold", "gold2", "bark"
    leg, boot, top = "bark", ("copper", "rust", "bark"), 25
    shoulder = (10, 22, 21)
    DOME = [(11, 20), (9, 22), (8, 23), (7, 24), (6, 25), (6, 25), (5, 26), (5, 26), (5, 26), (5, 26)]

    def body(s, view):
        b = shade(box(12, 20, 19, 25, 1) if view == "side" else box(10, 20, 21, 25, 1), "copper", "rust", "bark")
        if view == "front":
            b.update(stamp(15, 22, ["gg", "gg"], {"g": "gold"}))
        return b

    def head(s, view, mood):
        bell = [".lll.", "lwbbd", "lbbbd", "bbbdd"]
        t = {"w": "white", "l": "gold1", "b": "gold", "d": "gold2"}
        ham = {"w": "white", "l": "steel1", "d": "steel2"}
        ham_side = [".wl.", "wlld", ".ld."]
        parts = []
        if mood == "ko":
            parts += [stamp(15, 6, ["...ll", "..lld", ".ld..", "ld..."], ham),
                      stamp(4, 8, bell, t), stamp(24, 7, bell, t)]
        elif view == "side":
            parts += [stamp(18, 5, ham_side, ham), stamp(13, 4, bell[:3] + bell[2:], t)]
        else:
            parts += [stamp(14, 4, [".wl.", "wlld", ".ld.", ".ld.", ".ld."], ham), stamp(7, 5, bell, t), stamp(20, 5, bell, t)]
        d = shade(spans(8, s.DOME), "gold1", "gold", "gold2")
        if view == "side":
            d = {p: c for p, c in d.items() if 6 <= p[0] <= 25}
        a, b = (5, 26) if view == "side" else (4, 27)
        rim = flat(box(a, 18, b, 19), "gold")
        for x in range(a, b + 1):
            rim[x, 19] = "gold2"
            rim[x, 18] = "gold1" if x < b - 6 else "gold"
        d.update(stamp(9, 10, [".ww", "w..", "w.."], {"w": "white"}))
        if view == "front":
            d.update(face(16, 10, 15 if mood in ("hurt", "ko") else 14, mood, OVAL, 3, GRIN[1:]))
        elif view == "side":
            d.update(stamp(18, 10, OVAL, E)); d.update(stamp(22, 15, ["k...", ".kkk"], E))
        else:
            d.update(stamp(12, 11, [".ll..ll.", "l.kllk.d", "l.kddk.d", ".dd..dd."], {"l": "copper", "k": "bark", "d": "rust"}))
        if mood == "ko":
            d.update(stamp(19, 8, ["k..", ".k.", "k..", ".k."], {"k": "bark"}))
        parts += [d, rim]
        return parts


class Breaker:
    light, base, dark, line = "steel1", "steel", "steel2", "ink"
    leg, boot, top = "steel3", ("steel", "steel2", "steel3"), 25
    shoulder, side_y = (4, 19, 27), 21

    def body(s, view):
        return {}

    def head(s, view, mood):
        ko = mood == "ko"
        lv = {"l": "peach", "b": "copper", "d": "rust", "s": "steel2", "w": "steel1", "k": "steel3"}
        parts = []
        if ko:                                                  # tripped: the lever is down
            parts.append(stamp(17, 7, [".....llll", "wssslbbbd", "kkkkbbbdd", ".....ddd."], lv))
        else:
            parts.append(stamp(13, 3, ["...lllbb.", "...lbbbbd", "..lbbbbd.", "..bbbbdd.", "..wwssk..", ".wwssk...", ".wwssk..."], lv))
        parts.append(shade(box(11, 10, 20, 11), "steel1", "steel2", "steel3", dk=1))
        x0, x1 = (8, 23) if view == "side" else (6, 25)
        b = shade(box(x0, 12, x1, 25, 1), "steel1", "steel", "steel2", lt=1, dk=2)
        for x, y in ((x0 + 1, 13), (x1 - 2, 13), (x0 + 1, 23), (x1 - 2, 23)):
            b[x + (x < 16), y] = "steel3"
        if view == "front":
            lamp = {"k": "ink", "r": "maroon" if ko else "red", "w": "red2" if ko else "red1", "R": "maroon" if ko else "red2"}
            if mood == "happy":
                b.update(stamp(8, 16, [".rrrr.", "rr..rr", "r....r"], {"r": "red"})); b.update(stamp(18, 16, [".rrrr.", "rr..rr", "r....r"], {"r": "red"}))
            elif mood in ("hurt", "ko"):
                b.update(face(16, 14, 20, mood, OVAL, 3, SMILE))
            else:
                left = ["kk....", "kkkk..", "krkkkk", "kwrrrk", "krrrRk", ".kkkk."]
                b.update(stamp(8, 13, left, lamp))
                b.update(stamp(18, 13, [r[::-1] for r in left[:3]] + ["kwrrrk", "krrrRk", ".kkkk."], lamp))
            if mood not in ("hurt", "ko"):
                b.update(stamp(11, 20, ["kkkkkkkkkk", "kwkwkwkwkk", "kkkkkkkkkk"] if mood != "normal" else [".kkkkkkkk.", "kk......kk", "k........k"], E))
        elif view == "side":
            b.update(stamp(18, 14, ["..kkk", "kkkrk", "kwrrk", "krrRk", ".kkk."], E))
            b.update(stamp(19, 21, ["kkkk", "k..."], E))
            for y in (15, 17):
                b.update(flat(box(10, y, 14, y), "steel2"))
        else:
            b.update(flat(box(10, 15, 21, 22), "steel2"))
            for y in (16, 18, 20):
                b.update(flat(box(11, y, 20, y), "steel3"))
        parts.append(b)
        return parts


CAST = {"fizz": Fizz(), "prong": Prong(), "cell": Cell(), "ding": Ding(), "breaker": Breaker()}


# ---------- putting a frame together ----------
def tones(c):
    return {"light": c.light, "base": c.base, "dark": c.dark, "leg": c.leg, "boot": c.boot}

def walk(c, view, step):
    """One walk frame. The side view faces right."""
    t, up, fig = tones(c), -1 if step else 0, {}
    lx, sy, rx = c.shoulder
    if view == "side":
        sy = getattr(c, "side_y", sy)
        put(fig, move(arm(17, sy, 17 + 5 * -step, sy + 2, t, dim=True), 0, up))
    elif view == "front" and hasattr(c, "tail"):
        put(fig, move(c.tail(view), 0, up))
    if view == "side" and hasattr(c, "tail"):
        put(fig, move(c.tail(view), 0, up))
    for part in legs(view, step, t, c.top + up):
        put(fig, part, c.line)
    put(fig, move(c.body(view), 0, up), c.line)
    for part in c.head(view, "normal"):
        put(fig, move(part, 0, up), c.line)
    if view == "side":
        put(fig, move(arm(15, sy, 15 + 5 * step, sy + 2 - abs(step), t), 0, up), c.line)
    else:
        s = step if view == "front" else -step
        put(fig, move(arm(lx - 1, sy, lx - 1, sy + 2 + s, t), 0, up), c.line)
        put(fig, move(arm(rx + 1, sy, rx + 1, sy + 2 - s, t), 0, up), c.line)
        if view == "back" and hasattr(c, "tail"):
            put(fig, move(c.tail(view), 0, up), c.line)
    return fig

def pose(c, name):
    """The four special poses; returns the figure and the sparks drawn over it."""
    t, fig, extra = tones(c), {}, {}
    lx, sy, rx = c.shoulder
    if name == "ko":                                            # sat down on the floor, boots out in front
        drop = 4 if c.body("front") else 2
        if hasattr(c, "tail"):
            put(fig, move(c.tail("front"), 1, 2))
        put(fig, move(c.body("front"), 0, 2), c.line)
        for part in c.head("front", "ko"):
            put(fig, move(part, 0, drop), c.line)
        ay = min(sy + drop, 25)
        put(fig, arm(lx - 2, ay, 3, 26, t), c.line)
        put(fig, arm(rx + 2, ay, 28, 26, t), c.line)
        b = {"l": c.boot[0], "b": c.boot[1], "d": c.boot[2]}
        for x, rows in ((6, ["ll....", "lbll..", "lbbbbb", "bddddd"]), (20, ["....ll", "..llbb", "lbbbbb", "dddddd"])):
            put(fig, stamp(x, 26, rows, b), c.line)
        return fig, extra
    up = {"cheerA": 0, "cheerB": -2, "hurt": -1}[name]
    mood = {"cheerA": "cheer", "cheerB": "happy", "hurt": "hurt"}[name]
    if hasattr(c, "tail"):
        put(fig, move(c.tail("front"), 0, up))
    for i, part in enumerate(legs("front", 0, t, c.top)):
        spread = (-1 if i == 0 else 1) if name != "cheerA" else 0
        put(fig, move(part, spread, up), c.line)
    put(fig, move(c.body("front"), 0, up), c.line)
    for part in c.head("front", mood):
        put(fig, move(part, 0, up), c.line)
    hand = sy - (9 if name == "cheerB" else 7) if name != "hurt" else sy - 3
    put(fig, move(arm(lx - 1, sy, 3, hand, t), 0, up), c.line)
    put(fig, move(arm(rx + 1, sy, 28, hand, t), 0, up), c.line)
    if name == "hurt":
        z = {"w": "arc0", "a": "arc1", "b": "arc2"}
        extra.update(stamp(1, 4, ["..aw", ".aw.", "aww.", ".wb.", "wb..", "b..."], z))
        extra.update(stamp(27, 4, ["wa..", ".wa.", ".wwa", ".bw.", "..bw", "...b"], z))
        extra.update(stamp(0, 23, [".wa.", "wwb.", ".bw.", "b..."], z))
        extra.update(stamp(28, 23, [".aw.", ".bww", ".wb.", "...b"], z))
    return fig, extra

def sheet(c):
    im = new(128, 160)
    for row, step in enumerate((0, 1, 0, -1)):
        cols = [walk(c, "front", step), walk(c, "back", step), mirror(walk(c, "side", -step)), walk(c, "side", step)]
        for col, fig in enumerate(cols):
            im.alpha_composite(picture(fig), (col * 32, row * 32))
    for col, name in enumerate(("cheerA", "cheerB", "hurt", "ko")):
        im.alpha_composite(picture(*pose(c, name)), (col * 32, 128))
    return im


# ---------- portraits: head and shoulders, drawn at their own size ----------
EYE = ["..www..", ".wwwww.", "wwwwwww", "wwwwkkw", "wwwkwkk", "wwwkkkk", "wwwkkkk", ".wwwww.", "..www.."]
GLOSSY = [".kkkk.", "kwwkkk", "kwwkkk", "kkkkkk", "kkkkkk", "kkkkwk", "kkkwkk", ".kkkk."]
LAUGH = ["kkkkkkkkkk", "kwwwwwwwwk", ".krrrrrrk.", "..krppprk.".replace("rk.", "k.."), "...kkkk..."]
SMIRK = ["k......k", "kk....kk", ".kkkkkk."]

def two(x, y, rows, gap, flip=False):
    """The same eye twice, `gap` px apart, centred on the frame."""
    out = stamp(x, y, rows, E)
    out.update(stamp(x + len(rows[0]) + gap, y, [q[::-1] for q in rows] if flip else rows, E))
    return out

def shoulders(c, mark=None, y=27):
    b = shade(spans(y, [(9, 22), (7, 24), (6, 25), (5, 26), (5, 26)][:32 - y]), c.light, c.base, c.dark, dk=1)
    b.update(mark or {})
    return b

def portrait(name):
    c, f = CAST[name], {}
    if name == "fizz":
        put(f, shoulders(c))
        put(f, stamp(8, 24, ["lbbbbbbbbbbbbbbd", ".ssssssssssssss.", ".lbbbbbbbbbbbbd.", "..ssssssssssss.."],
                     {"l": "white", "b": "steel1", "s": "steel2", "d": "steel2"}), c.line)
        g = shade(spans(2, [(11, 20), (8, 23), (6, 25), (5, 26), (4, 27)] + [(3, 28)] * 10 + [(4, 27), (4, 27), (5, 26), (6, 25), (7, 24), (8, 23), (9, 22)]),
                  c.light, c.base, c.dark, dk=2)
        g.update(flat(spans(3, [(11, 20), (9, 22), (9, 22), (9, 22), (11, 20)]), "copper"))
        g.update(stamp(10, 3, [".ggg....ggg.", "gg.gg..gg.gg", "g...gggg...g", "a....gg....a", "a..........a"], E))
        g.update(stamp(5, 6, ["..w", ".w.", "w..", "w.."], E))
        g.update(two(7, 8, EYE, 4, True))
        g.update(stamp(11, 18, LAUGH, E))
        put(f, g, c.line)
    elif name == "prong":
        pin = {"w": "white", "l": "steel1", "s": "steel2", "k": "ink"}
        for x in (6, 21):
            put(f, stamp(x, 1, ["wllll", "wllss", "wkkss", "wkkss", "wllss", "llsss", "llsss"], pin))
        put(f, shoulders(c), c.line)
        h = shade(box(2, 8, 29, 26, 3), c.light, c.base, c.dark, dk=2)
        h.update(two(7, 11, GLOSSY, 6))
        h.update(stamp(12, 20, SMIRK, E))
        h.update(stamp(5, 20, ["ppp", "ppp"], E)); h.update(stamp(24, 20, ["ppp", "ppp"], E))
        put(f, h, c.line)
    elif name == "cell":
        put(f, stamp(10, 1, [".wlllllbbbd.", "wwllllbbbbdd", "wwllllbbbbdd"], {"w": "white", "l": "steel1", "b": "steel", "d": "steel2"}))
        for y in range(4, 32):
            for x in range(4, 28) if y > 4 else range(6, 26):
                k = x - 4
                if y < 8:
                    v = "white" if k in (3, 4, 5) else "steel1" if k < 8 else "steel" if k < 18 else "steel2"
                elif y < 25:
                    v = "lime1" if k in (1, 2, 3) else "lime" if k < 20 else "lime2"
                else:
                    v = "steel3" if k in (1, 2, 3) else "deep" if k < 20 else "ink"
                f[x, y] = v
        for x in range(4, 28):
            f[x, 8] = "lime2"
        f.update(stamp(13, 26, ["..ll..", "..ll..", "llllll", "llllll", "..ll..", "..ll.."], {"l": "lime1"}))
        f.update(two(8, 10, GLOSSY, 4))
        f.update(stamp(11, 19, LAUGH, E))
    elif name == "ding":
        bell = ["..llll..", ".lwwbbb.", "lwbbbbbd", "lbbbbbdd", "bbbbbddd"]
        t = {"w": "white", "l": "gold1", "b": "gold", "d": "gold2"}
        put(f, stamp(14, 1, [".wl.", "wlld", "wlld", ".ld.", ".ld.", ".ld."], {"w": "white", "l": "steel1", "d": "steel2"}))
        for x in (4, 20):
            put(f, stamp(x, 2, bell, t), c.line)
        put(f, shade(spans(27, [(9, 22), (8, 23), (7, 24), (6, 25), (6, 25)]), "copper", "rust", "bark"), c.line)
        d = shade(spans(6, [(11, 20), (8, 23), (6, 25), (5, 26), (4, 27), (4, 27)] + [(3, 28)] * 13), c.light, c.base, c.dark, dk=2)
        d.update(stamp(6, 9, ["..w", ".w.", "w..", "w.."], E))
        d.update(two(7, 11, GLOSSY, 6))
        d.update(stamp(11, 18, LAUGH, E))
        put(f, d, c.line)
        rim = flat(box(1, 25, 30, 25), "gold1"); rim.update(flat(box(1, 26, 30, 26), "gold")); rim.update(flat(box(1, 27, 30, 27), "gold2"))
        put(f, rim, c.line)
    else:
        lv = {"l": "peach", "b": "copper", "d": "rust", "s": "steel2", "w": "steel1", "k": "steel3"}
        put(f, stamp(13, 1, ["...llllbbb.", "...lbbbbbbd", "..lbbbbbbd.", "..lbbbbbbd.", "..bbbbbddd.", "..wwwsssk..", ".wwwsssk...", ".wwwsssk...", ".wwwsssk..."], lv))
        put(f, shade(box(9, 9, 22, 11), "steel1", "steel2", "steel3", dk=1), c.line)
        b = shade(box(2, 12, 29, 34, 2), c.light, c.base, c.dark, dk=2)
        for x, y in ((5, 14), (26, 14), (5, 30), (26, 30)):
            b[x, y] = "steel3"
        left = ["kkk.....", "kkkkk...", "kkkkkkk.", "krrkkkkk", "kroorrrk", "krorrrRk", "krrrrRRk", ".kkkkkk."]
        b.update(stamp(6, 15, left, E))
        b.update(stamp(18, 15, [q[::-1] for q in left[:4]] + ["kroorrrk", "krorrrRk", "krrrrRRk", ".kkkkkk."], E))
        b.update(stamp(10, 25, [".kkkkkkkkkk.", "kkwkwkwkwkkk", "kk........kk", "k..........k"], E))
        put(f, b, c.line)
    bg = new(32, 32, "night")
    for x, y in box(0, 18, 31, 31):                             # a skirting band in the character's darkest tone
        bg.putpixel((x, y), rgb(c.line if name in ("fizz", "prong", "ding") else "moss" if name == "cell" else "steel3"))
    return picture(f, bg=bg)


if __name__ == "__main__":
    sheets = {n: sheet(c) for n, c in CAST.items()}
    for n, im in sheets.items():
        save(im, f"chars/{n}.png")
        save(portrait(n), f"chars/{n}-face.png")
    if len(sys.argv) > 1:                                       # python characters.py <folder>: also write previews
        allofit = new(128 * 5, 160)
        for i, im in enumerate(sheets.values()):
            allofit.alpha_composite(im, (i * 128, 0))
        preview(allofit, sys.argv[1] + "/all.png", 6)
        for n, im in sheets.items():
            preview(im, f"{sys.argv[1]}/{n}.png", 8)
        row = new(320, 96)
        for i, im in enumerate(sheets.values()):                # close-up: stand, step (right), cheer, hurt, knocked out
            for j, at in enumerate(((0, 0), (3, 1), (3, 3), (0, 4), (2, 4), (3, 4))):
                row.alpha_composite(im.crop((at[0] * 32, at[1] * 32, at[0] * 32 + 32, at[1] * 32 + 32)), (i * 64 + j % 2 * 32, j // 2 * 32))
        preview(row, sys.argv[1] + "/row.png", 5)
        preview(allofit, sys.argv[1] + "/small.png", 2)
        faces = new(160, 32)
        for i, n in enumerate(CAST):
            faces.paste(portrait(n), (i * 32, 0))
        preview(faces, sys.argv[1] + "/faces.png", 8)
