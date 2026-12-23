"""The interface icons: 12x12 pixel pictures written here as text, saved as CSS masks.

  python tools/art/icons.py              ->  client/icons.css
  python tools/art/icons.py sheet.png    ->  also a contact sheet, to look at
"""
import sys
from pathlib import Path
from PIL import Image
from common import PAL, grid, outline, rgb

CSS = Path(__file__).resolve().parents[2] / "client" / "icons.css"

# five icons per block, side by side
ICONS = r"""
logo         sound        mute         help         settings
..........#. ............ ............ ............ .....##.....
......##.### .....#...#.. .....#...... ...######... .##.####.##.
.....##...#. ....##....#. ....##...... ..########.. .##########.
...#####.... ######.#...# ######...... ..###..###.. ..###..###..
..#######... ######..#..# ######.#...# .......###.. .###....###.
.#########.. ######..#..# ######..#.#. ......###... ####....####
.##..#####.. ######..#..# ######...#.. .....###.... ####....####
.##.######.. ######..#..# ######..#.#. .....##..... .###....###.
.#########.. ######.#...# ######.#...# ............ ..###..###..
.#########.. ....##....#. ....##...... .....##..... .##########.
..#######... .....#...#.. .....#...... .....##..... .##.####.##.
...#####.... ............ ............ ............ .....##.....

back         arrow        send         bombs        flames
............ ............ ............ .......##... .......##...
.......##... .....##..... ###......... ........#... ......##....
......###... .....####... ######...... ......####.. #....###..#.
.....###.... .......###.. .########... ..##.######. .#..###..#..
....###..... .##########. .##########. ...#.####### ...###......
...###...... .########### ......###### .####.###### ..########..
...###...... .########### ......###### ######.##### ..########..
....###..... .##########. .##########. #.####.####. ......###...
.....###.... .......###.. .########... ######.###.. ..#..###..#.
......###... .....####... ######...... ######...... .#..###....#
.......##... .....##..... ###......... .####....... ....##......
............ ............ ............ ............ ...##.......

speed        heart        clock        close        replay
............ ....####.... ...######... ............ ............
.##...##.... ..########.. .##########. .##......##. ...#####..##
.###..###... ..########.. .###....###. .###....###. ..#######.##
..###..###.. ..#....#.#.. ###..##..### ..###..###.. .###...#####
...###..###. ..#...##.#.. ##...##...## ...######... .##.....####
....###..### ..#..##..#.. ##...##...## ....####.... .##....#####
....###..### ..#..##..#.. ##...####.## ....####.... .##.........
...###..###. ..#.##...#.. ##...####.## ...######... .##......##.
..###..###.. ..#.#....#.. ###......### ..###..###.. .###....###.
.###..###... ..########.. .###....###. .###....###. ..########..
.##...##.... ..########.. .##########. .##......##. ...######...
............ ....####.... ...######... ............ ............

alert        oneUp        bombPass     blockPass    detonator
.....##..... ..##........ ......##.... ##.##.##.##. ..########..
....####.... ######...... ...#####.... ##.##.##.##. ..########..
....####.... ######...... ..##...##... ##.##....##. .....##.....
...##..##... #....#...##. .##.....##.. .......#.... .....##.....
...##..##... #..#.#...##. .#.....#.... .......##... .....##.....
..###..###.. #.##.#.##### .......##... ############ .....##.....
..###..###.. #.##.#.##### ###########. ############ .##########.
.####..####. #.#..#...##. ###########. .......##... ############
.##########. #....#...##. .......##... .......#.... ###......###
#####..##### ######...... .#.....#.... ##.##....##. ###......###
#####..##### ######...... .##.....##.. ##.##.##.##. ############
############ ..##........ ..#######... ##.##.##.##. ############

bombPush     users        bot          ghost        skull
............ ............ .......###.. ....####.... ............
.........##. ...###...... ......###... ..########.. ..########..
........##.. ..#####..##. .....##..... .##########. .##########.
......#####. ..#####..### .##########. .##.####.##. ############
#....####### ..#####..### ############ .##.####.##. ##...##...##
##...##..### ...###...##. ##..####..## .##.####.##. ##...##...##
###..##.#### ............ ##..####..## .##########. ##...##...##
###..####### .#######.##. ############ .####..####. #####..#####
##...####### #########.## ###......### .####..####. .##########.
#....####### #########.## ############ .##########. ..########..
......#####. #########.## .##########. .###.##.###. ..##.##.##..
............ ............ ..##....##.. .##..##..##. ..##.##.##..

trophy       chat         swords       team         wifi
..########.. ............ ##........## ............ ............
############ .##########. ###......### ..##....##.. ..########..
#.####.###.# ############ .###....###. .####..####. .##########.
#.###..###.# ############ ..###..###.. .####..####. ###......###
#.###.####.# ##..#..#..## ...######... ..##....##.. #..........#
.##########. ##..#..#..## ....####.... ............ ...######...
...######... ############ ....####.... .####..####. ..########..
....####.... ############ ##.######.## ############ ..##....##..
.....##..... .##########. .####..####. ############ ............
.....##..... ..###....... ..##....##.. #####..##### .....##.....
...######... ..##........ .####..####. #####..##### .....##.....
..########.. ..#......... ##.#....#.## ............ ............
"""

# winner's crown: bent copper wire, a wound band, an amber bulb on top (left half, mirrored)
CROWN = """
............
..........aa
.........agg
.pp......agw
.cr......agg
..c......haa
..cc......hh
..ccc....rrr
..c.cc..cc.r
..c..cccc..c
..c...cc...c
..pcrpcrpcrp
..pcrpcrpcrp
..crrcrrcrrc
..rrrrrrrrrr
............
"""
CROWN_COLOURS = {"a": "amber", "g": "glow", "h": "honey", "w": "white", "p": "peach", "c": "copper", "r": "rust"}

HEAD = """/* Icons: 12x12 pixel art used as CSS masks, so they take the text colour (currentColor).
   Written by tools/art/icons.py: change the pictures there, not here. */
.ic { display: inline-block; flex-shrink: 0; width: 1.15em; height: 1.15em; background: currentColor;
      -webkit-mask: var(--i) center / contain no-repeat; mask: var(--i) center / contain no-repeat; }
"""


def parse():
    icons = {}
    for block in ICONS.strip().split("\n\n"):
        head, *rows = block.split("\n")
        cells = [r.split() for r in rows]
        for i, name in enumerate(head.split()):
            icons[name] = [r[i] for r in cells]
            assert len(rows) == 12 and all(len(r) == 12 for r in icons[name]), name
    return icons


def path(cells):
    """A set of (x, y) pixels as the d of one <path>: runs, joined downwards when they line up."""
    left, d = set(cells), []
    for x, y in sorted(cells, key=lambda c: (c[1], c[0])):
        if (x, y) not in left:
            continue
        w = h = 1
        while (x + w, y) in left:
            w += 1
        while all((x + i, y + h) in left for i in range(w)):
            h += 1
        left -= {(x + i, y + j) for i in range(w) for j in range(h)}
        d.append(f"M{x} {y}h{w}v{h}h-{w}z")
    return "".join(d)


def svg(w, h, paths):
    return (f"url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {w} {h}' "
            f"shape-rendering='crispEdges'>{paths}</svg>\")")


def crown():
    im = grid([r + r[::-1] for r in CROWN.strip().split("\n")], CROWN_COLOURS)
    # the light comes from the top left: the right-hand ball and bulb edge are darker
    for at, colour in {(21, 3): "copper", (22, 3): "rust", (21, 4): "rust", (22, 4): "rust",
                       (14, 2): "amber", (14, 3): "honey", (14, 4): "honey", (12, 3): "glow"}.items():
        im.putpixel(at, rgb(colour))
    return outline(im)


def main():
    icons, out = parse(), HEAD
    for name, rows in icons.items():
        cells = [(x, y) for y, r in enumerate(rows) for x, c in enumerate(r) if c == "#"]
        out += f".ic-{name} {{ --i: {svg(12, 12, f'<path d=%s/>' % repr(path(cells)))}; }}\n"
    top, by = crown(), {}
    for y in range(top.height):
        for x in range(top.width):
            p = top.getpixel((x, y))
            if p[3]:
                by.setdefault("%02X%02X%02X" % p[:3], []).append((x, y))
    paths = "".join(f"<path fill='%23{c}' d='{path(cells)}'/>" for c, cells in by.items())
    out += f".crown {{ background: {svg(top.width, top.height, paths)} center / contain no-repeat; }}\n"
    CSS.write_text(out, encoding="utf-8", newline="\n")
    print("client/icons.css", len(icons), "icons + crown", len(out), "bytes")
    if len(sys.argv) > 1:
        sheet(icons, top, sys.argv[1])


def sheet(icons, top, file):
    im = Image.new("RGBA", (10 * 84 + 10, 3 * 120 + 190), rgb("deep"))
    for i, rows in enumerate(icons.values()):
        pic = grid(rows, {"#": "cream"})
        x, y = 10 + i % 10 * 84, 10 + i // 10 * 120
        for scale, dx, dy in ((6, 0, 0), (2, 0, 78), (1, 40, 84)):
            big = pic.resize((12 * scale, 12 * scale), Image.NEAREST)
            im.alpha_composite(big, (x + dx, y + dy))
    im.alpha_composite(top.resize((240, 160), Image.NEAREST), (10, 380))
    im.alpha_composite(top.resize((48, 32), Image.NEAREST), (280, 440))
    im.save(file)


if __name__ == "__main__":
    main()
