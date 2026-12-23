# Copies the sounds and the music the game uses out of the CC0 "Ninja Adventure" pack.
# (The pictures are ours: they are drawn by the scripts in tools/art.)
#
#   python tools/build-sounds.py <pack folder> client/assets
import os
import shutil
import sys

SRC = sys.argv[1]
OUT = sys.argv[2]
for d in ['sfx', 'music']:
    os.makedirs(f'{OUT}/{d}', exist_ok=True)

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
