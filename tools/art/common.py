# Shared by every art script in this folder: the FUSEBOX palette and a few pixel helpers.
# All pictures in the game are drawn by these scripts (Python 3 + Pillow); nothing is imported.
import os
from PIL import Image, ImageDraw

ASSETS = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "client", "assets"))

PAL = {
    # cabinet (backgrounds, panels): bottle green
    "ink": "#081614", "night": "#0D211F", "deep": "#12302D", "board": "#1A413B", "board2": "#1F4C45",
    "moss": "#2B6157", "sage": "#4F8A7B", "mist": "#9DBDB0",
    # porcelain (solid walls, text)
    "white": "#FFFDF4", "cream": "#F7EED8", "bone": "#E2D3B2", "clay": "#B59F7C", "umber": "#6E5C48",
    # copper (breakable coils, wires, trims)
    "peach": "#FFB37A", "copper": "#E07F42", "rust": "#B4522A", "bark": "#6F2E1E", "maroon": "#3D1A18",
    # lamp amber (accent)
    "glow": "#FFF1A8", "amber": "#FFC23D", "honey": "#D98A1F",
    # the blue arc (explosions only)
    "arc0": "#FFFFFF", "arc1": "#C9FBFF", "arc2": "#5FE3FF", "arc3": "#1C8BEA", "arc4": "#123C8C",
    # players: light, base, dark
    "red1": "#FF9C86", "red": "#F0503C", "red2": "#A62A2F",
    "blue1": "#A5DBFF", "blue": "#4AA8FF", "blue2": "#2563B8",
    "lime1": "#D9F79A", "lime": "#93D94A", "lime2": "#4C8F2E",
    "gold1": "#FFF0A0", "gold": "#FFC93C", "gold2": "#C07F1C",
    "steel1": "#D3DEDE", "steel": "#9AA9AB", "steel2": "#5C6B70", "steel3": "#333F45",
    "pink": "#FF6F91",
}

def rgb(name, a=255):
    h = PAL.get(name, name).lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (a,)

def new(w, h, fill=None):
    return Image.new("RGBA", (w, h), rgb(fill) if fill else (0, 0, 0, 0))

def grid(rows, legend):
    """A picture from text: one character per pixel, legend = {char: colour name or hex}. ' ' and '.' are clear."""
    im = new(max(len(r) for r in rows), len(rows))
    px = im.load()
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c not in " .":
                px[x, y] = rgb(legend[c])
    return im

def outline(im, colour="ink"):
    """A 1 px outline around everything opaque (drawn outside the shape)."""
    w, h = im.size
    src, out = im.load(), im.copy()
    o = out.load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] == 0 and any(0 <= x + dx < w and 0 <= y + dy < h and src[x + dx, y + dy][3] > 200
                                         for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                o[x, y] = rgb(colour)
    return out

def save(im, path):
    p = os.path.join(ASSETS, path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p, optimize=True)
    print(path, im.size)

def preview(im, path, scale=8, bg="board"):
    """An enlarged copy on a flat colour, only for looking at (never saved in client/assets)."""
    b = Image.new("RGBA", im.size, rgb(bg)); b.alpha_composite(im)
    b.resize((im.width * scale, im.height * scale), Image.NEAREST).save(path)
