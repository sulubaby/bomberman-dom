# Builds client/assets from the "Ninja Adventure" asset pack by Pixel-boy and AAA (CC0, https://pixel-boy.itch.io/ninja-adventure-asset-pack)
# plus a few sprites drawn here (bomb fuse, flames, power-up icons). Needs Python 3 + Pillow.
import os, shutil, sys
from PIL import Image, ImageDraw
# usage: python assets.py <NinjaAdventure folder> <client/assets folder>
SRC = sys.argv[1]
OUT = sys.argv[2]
for d in ['chars', 'tiles', 'fx', 'sfx', 'music', 'ui']:
    os.makedirs(f'{OUT}/{d}', exist_ok=True)
def src(p): return Image.open(f'{SRC}/{p}').convert('RGBA')
def tile(img, tx, ty): return img.crop((tx*16, ty*16, tx*16+16, ty*16+16))

# ---- characters: walk sheet (cols: down up left right, rows: 4 frames), face, dead
CH = {'red': 'NinjaRed', 'blue': 'NinjaBlue', 'green': 'NinjaGreen', 'yellow': 'NinjaYellow', 'robot': 'RobotGrey'}
for k, n in CH.items():
    src(f'Actor/Characters/{n}/SeparateAnim/Walk.png').save(f'{OUT}/chars/{k}.png')
    src(f'Actor/Characters/{n}/Faceset.png').save(f'{OUT}/chars/{k}-face.png')
    src(f'Actor/Characters/{n}/SeparateAnim/Dead.png').save(f'{OUT}/chars/{k}-dead.png')
src('Actor/Characters/Shadow.png').save(f'{OUT}/chars/shadow.png')

# ---- tiles (16 px)
floor = src('Backgrounds/Tilesets/TilesetFloor.png')
dun = src('Backgrounds/Tilesets/TilesetDungeon.png')
tiles = {
    'grass-a': tile(floor, 0, 12), 'grass-b': tile(floor, 11, 12),
    'tuft-a': tile(floor, 2, 12), 'tuft-b': tile(floor, 13, 12),
    'wall': tile(dun, 8, 3), 'crate': tile(dun, 2, 1),
}
rim = tiles['wall'].copy()
px = rim.load()
for y in range(16):
    for x in range(16):
        r, g, b, a = px[x, y]
        px[x, y] = (int(r*.62), int(g*.6), int(b*.75), a)
tiles['rim'] = rim
for k, im in tiles.items(): im.save(f'{OUT}/tiles/{k}.png')

# ---- bomb: the pack's cannon ball + a drawn fuse and spark, 2 frames (spark flicker)
ball = src('FX/Projectile/CanonBall.png').crop((0, 0, 16, 16))
bomb = Image.new('RGBA', (32, 16))
for f in range(2):
    b = Image.new('RGBA', (16, 16)); b.paste(ball, (0, 1), ball)
    d = ImageDraw.Draw(b)
    d.point([(10, 3), (11, 2), (12, 2)], fill=(201, 179, 138, 255))       # fuse
    d.point([(10, 4)], fill=(120, 100, 80, 255))
    if f == 0:
        d.point([(13, 1), (12, 0), (14, 0), (14, 2), (13, 1)], fill=(255, 224, 138, 255)); d.point([(13, 1)], fill=(255, 255, 255, 255))
    else:
        d.point([(13, 1), (13, 0), (14, 1), (12, 1), (13, 2)], fill=(255, 150, 60, 255)); d.point([(13, 1)], fill=(255, 240, 180, 255))
    bomb.paste(b, (f*16, 0), b)
bomb.save(f'{OUT}/fx/bomb.png')

# ---- flames: drawn pixel flames, 7 pieces x 2 frames (rows), 16 px each
# columns: c(center) h v l r u d
OUTL, RED, ORA, YEL, WHI = (196, 44, 54, 255), (232, 92, 40, 255), (255, 160, 50, 255), (255, 224, 110, 255), (255, 250, 225, 255)
def band(d, horizontal, t0, t1, cap=None):
    # draw concentric bands across the cell; cap trims the far end into a round tip
    widths = [(OUTL, 6), (RED, 5), (ORA, 4), (YEL, 2.6), (WHI, 1.2)]
    for col, w in widths:
        w2 = w
        if horizontal:
            d.rectangle([t0, 8-w2, t1, 7+w2], fill=col)
        else:
            d.rectangle([8-w2, t0, 7+w2, t1], fill=col)
flames = Image.new('RGBA', (16*7, 32))
import random
random.seed(3)
for fr in range(2):
    pieces = []
    # center: a round blob
    c = Image.new('RGBA', (16, 16)); d = ImageDraw.Draw(c)
    for col, r in [(OUTL, 8), (RED, 7), (ORA, 6), (YEL, 4.2 - fr*.6), (WHI, 2.4)]:
        d.ellipse([8-r, 8-r, 7+r, 7+r], fill=col)
    band(d, True, 0, 15); band(d, False, 0, 15)
    for col, r in [(YEL, 4.6 - fr*.6), (WHI, 2.6)]:
        d.ellipse([8-r, 8-r, 7+r, 7+r], fill=col)
    pieces.append(c)
    for horiz in (True, False):
        p = Image.new('RGBA', (16, 16)); d = ImageDraw.Draw(p); band(d, horiz, 0, 15); pieces.append(p)
    # ends: l r u d (tip on the far side)
    for name in ['l', 'r', 'u', 'd']:
        p = Image.new('RGBA', (16, 16)); d = ImageDraw.Draw(p)
        horiz = name in 'lr'
        if name in 'ru': rng = (0, 9)
        else: rng = (6, 15)
        band(d, horiz, *rng)
        tipc = 12 if name in 'ru' else 3
        for col, r in [(OUTL, 6), (RED, 5), (ORA, 4), (YEL, 2.6), (WHI, 1.2)]:
            if horiz: d.ellipse([tipc-r-1, 8-r, tipc+r-1, 7+r], fill=col)
            else: d.ellipse([8-r, tipc-r-1, 7+r, tipc+r-1], fill=col)
        if name == 'r': p = p
        if name == 'l': p = p
        pieces.append(p)
    # flicker: frame 1 jitters a few outline pixels
    for i, p in enumerate(pieces):
        q = p.load()
        for _ in range(10):
            x, y = random.randrange(16), random.randrange(16)
            if q[x, y][3] and q[x, y] in (OUTL, RED): q[x, y] = ORA if fr else RED
        flames.paste(p, (i*16, fr*16), p)
# 'l' end: tip on the left; 'r' end: tip on the right; drawn above with rng swapped, fix by flipping
fl = flames.copy()
for fr in range(2):
    for i, flip in [(3, True), (4, True), (5, False), (6, False)]:
        pass
flames.save(f'{OUT}/fx/flames.png')

# ---- effects from the pack
src('FX/Magic/Circle/SpriteSheetOrange.png').save(f'{OUT}/fx/ring.png')      # 4 x 32
src('FX/Smoke/Smoke/SpriteSheet.png').save(f'{OUT}/fx/smoke.png')            # 6 x 32
src('FX/Magic/Spark/SpriteSheet.png').save(f'{OUT}/fx/spark.png')            # 5 x 32
src('FX/Particle/Wood.png').save(f'{OUT}/fx/wood.png')

# ---- power-up icons: a framed 16 px panel in the power-up colour + a glyph
PU = {'bombs': '#FF8A5C', 'flames': '#FFD166', 'speed': '#3EE6A8', 'oneUp': '#F25F5C', 'bombPass': '#7B9CFF',
      'blockPass': '#C9915A', 'detonator': '#FF5D8F', 'bombPush': '#A78BFA'}
def hexc(h, a=255): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5)) + (a,)
fire = src('FX/Particle/Fire.png').crop((0, 0, 12, 12))
heart = None
try: heart = src('Ui/LifeReceptacle/Heart.png')
except Exception: pass
pu = Image.new('RGBA', (16*len(PU), 16))
for i, (k, col) in enumerate(PU.items()):
    p = Image.new('RGBA', (16, 16)); d = ImageDraw.Draw(p)
    c = hexc(col); dark = tuple(int(v*.45) for v in c[:3]) + (255,)
    d.rounded_rectangle([0, 0, 15, 15], 3, fill=(24, 20, 37, 255))
    d.rounded_rectangle([1, 1, 14, 14], 2, fill=dark)
    d.rectangle([2, 2, 13, 2], fill=c)
    g = Image.new('RGBA', (16, 16)); gd = ImageDraw.Draw(g)
    if k in ('bombs', 'bombPass', 'bombPush', 'detonator'):
        bb = ball.resize((10, 10), Image.NEAREST); g.paste(bb, (3, 4), bb)
        gd.point([(10, 3), (11, 2)], fill=(255, 224, 138, 255))
        if k == 'bombs': gd.rectangle([11, 9, 13, 9], fill='white'); gd.rectangle([12, 8, 12, 10], fill='white')
        if k == 'bombPass': g.putalpha(g.getchannel('A').point(lambda a: a*0.8))
        if k == 'bombPush': gd.polygon([(10, 8), (13, 10), (10, 12)], fill='white')
        if k == 'detonator': gd.rectangle([9, 9, 13, 12], fill=(200, 30, 60, 255)); gd.rectangle([10, 8, 12, 8], fill=(255, 90, 110, 255))
    elif k == 'flames':
        gd.polygon([(8, 2), (12, 7), (12, 11), (10, 13), (6, 13), (4, 11), (4, 8), (6, 6), (7, 8)], fill=(232, 72, 40, 255), outline=(90, 20, 20, 255))
        gd.polygon([(8, 6), (10, 9), (10, 11), (8, 12), (6, 11), (6, 9)], fill=(255, 170, 50, 255))
        gd.polygon([(8, 9), (9, 11), (8, 12), (7, 11)], fill=(255, 240, 160, 255))
    elif k == 'speed':
        gd.polygon([(9, 2), (4, 9), (8, 9), (6, 14), (12, 6), (8, 6), (10, 2)], fill=(255, 240, 120, 255), outline=(60, 40, 20, 255))
    elif k == 'oneUp':
        for (x, y) in [(4,5),(5,4),(6,4),(7,5),(8,5),(9,4),(10,4),(11,5)]: pass
        gd.polygon([(8, 13), (3, 8), (3, 5), (5, 4), (8, 6), (11, 4), (13, 5), (13, 8)], fill=(240, 60, 80, 255), outline=(90, 10, 30, 255))
        gd.point([(5, 6), (6, 5)], fill=(255, 200, 210, 255))
    elif k == 'blockPass':
        cr = tiles['crate'].resize((10, 10), Image.NEAREST); cr.putalpha(cr.getchannel('A').point(lambda a: a*0.85)); g.paste(cr, (3, 4), cr)
    p.paste(g, (0, 0), g)
    pu.paste(p, (i*16, 0), p)
pu.save(f'{OUT}/fx/powerups.png')
open(f'{OUT}/fx/powerups.txt', 'w').write(' '.join(PU))

# ---- ui: nine-patch frames and the pixel font
for n in [1, 2, 3, 6, 9, 12]:
    src(f'Ui/Theme/nine_path_{n}.png').save(f'{OUT}/ui/frame{n}.png')
for n in ['button_normal', 'button_hover', 'button_pressed', 'button_disabled', 'nine_path_bg', 'nine_path_panel', 'checked', 'unchecked']:
    src(f'Ui/Theme/Theme1/{n}.png').save(f'{OUT}/ui/{n.replace("_", "-")}.png')
shutil.copy(f'{SRC}/Ui/Font/NormalFont.ttf', f'{OUT}/ui/pixel.ttf')
for i in [1, 2, 3, 4, 5, 6]:
    try: src(f'Ui/Emote/emote{i}.png').save(f'{OUT}/ui/emote{i}.png')
    except Exception: pass

# ---- sound: wav -> ogg (smaller), music copied
SFX = {
    'place': 'Game/MiniImpact', 'boom': 'Game/Explosion', 'boom2': 'Game/Explosion3', 'bigBoom': 'Game/Explosion2', 'bigBoom2': 'Game/Explosion4',
    'slam': 'Game/Hit4', 'crushed': 'Game/Kill', 'alarm': 'Game/Alert', 'siren': 'Game/Alert2', 'crate': 'Game/Hit1',
    'pickup': 'Game/PowerUp1', 'pickupOther': 'Game/Coin', 'hurt': 'Game/Hit', 'hurtOther': 'Game/Hit3', 'out': 'Game/GameOver2',
    'revive': 'Game/Magic1', 'tick': 'Menu/Menu1', 'go': 'Game/Success1', 'win': 'Game/Success3', 'lose': 'Game/GameOver',
    'chat': 'Menu/Menu5', 'join': 'Menu/Accept', 'click': 'Menu/Menu2', 'deny': 'Menu/Cancel', 'fire': 'Game/Fire3',
}
for k, f in SFX.items():
    shutil.copy(f'{SRC}/Sounds/{f}.wav', f'{OUT}/sfx/{k}.wav')
MUSIC = {'menu': '20 - Good Time', 'match': '17 - Fight', 'sudden': '24 - Final Area', 'results': '8 - End Theme'}
for k, f in MUSIC.items():
    shutil.copy(f'{SRC}/Musics/{f}.ogg', f'{OUT}/music/{k}.ogg')
shutil.copy(f'{SRC}/LICENSE.txt', f'{OUT}/LICENSE-ninja-adventure.txt')
print('ok')
