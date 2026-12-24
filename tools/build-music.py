# Copies the music the game uses out of the CC0 "Ninja Adventure" pack.
# (The pictures and sound effects are ours: see tools/art and tools/sound.)
#
#   python tools/build-music.py <pack folder> client/assets
import os
import shutil
import sys

SRC = sys.argv[1]
OUT = sys.argv[2]
os.makedirs(f'{OUT}/music', exist_ok=True)

MUSIC = {'menu': '20 - Good Time', 'match': '17 - Fight', 'sudden': '24 - Final Area', 'results': '8 - End Theme'}
for k, f in MUSIC.items():
    shutil.copy(f'{SRC}/Musics/{f}.ogg', f'{OUT}/music/{k}.ogg')
shutil.copy(f'{SRC}/LICENSE.txt', f'{OUT}/LICENSE-ninja-adventure.txt')
