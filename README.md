# FUSEBOX (bomberman-dom)

Multiplayer bomberman for 2–4 players in the browser. At night, the little parts that live in an
old fusebox come alive and fight over who gets to stay plugged in. You play Fizz (a light bulb),
Prong (a plug), Cell (a battery) or Ding (an alarm bell). Everything is drawn with plain DOM
elements through our own [mini-framework](framework/) (no canvas, no WebGL, no UI library), and
the game runs on a Node server that talks to the browsers over a WebSocket written from scratch.

[Play it and see how it works](https://sulubaby.github.io/bomberman-dom/) in your browser, against robots.

![A four-player round](screenshots/round.png)

## Run it

```bash
npm start        # http://localhost:8080   (PORT=3000 npm start to change the port)
```

Node 22 or newer. No `npm install` needed: the project has no dependencies.

To play on your own machine, open the URL in 2 to 4 browser windows (or on other computers on
your network: `http://<your-ip>:8080`).

## How a game goes

1. Enter a nickname (1–16 characters, must be unique).
2. The waiting room shows the player counter (`n / 4`) and a chat.
   - With 2 or 3 players, a **20 s** wait starts for more players, then a **10 s** "get ready" countdown.
   - With 4 players, the 10 s countdown starts straight away.
3. Everyone starts in a corner. Break the copper coils, collect power-ups, and blow up the others.
4. Each player has **3 lives** (glass fuses). The last player standing wins. Then everyone goes back to the waiting room.
5. Out of lives? You come back as a **ghost**: touch a living player to come back to life with 1
   life, but if an electric arc catches you as a ghost, you're out for good.

## Game modes

Pick one in the waiting room (anyone can change it, and it applies to the next game):

- **Everyone for themselves**: last player standing wins.
- **Teams (2 vs 2)**: players alternate between Team Copper and Team Glass; the last team with
  someone alive wins.
- **Solo / Co-op vs Bot**: 1 to 3 players against the computer player, a grumpy circuit breaker called Breaker. Beat it
  and everyone wins; it can be played alone.

## Controls

| Key | Action |
|---|---|
| Arrow keys or W A S D | move |
| Space (or J) | drop a bomb |
| E (or K) | set off your bombs (only with the Detonator power-up) |
| Enter | open the chat; Enter again sends, Esc leaves it |
| 1 2 3 4 | quick chat: gg, nice!, run!, oops |
| Esc | settings |

Keys can be changed in Settings → Controls. Keys typed into the chat box never move your character.
Settings also has volume, the FPS meter, blast preview, screen shake, reduce motion and shape
markers; they are saved in your browser.

## Power-ups

A broken coil sometimes leaves one:

| Picture | Name | Effect |
|---|---|---|
| bomb | Bombs +1 | one more bomb on the map at a time |
| blue spark | Longer arc | explosions reach one cell further |
| red boot | Speed | walk faster (up to a limit) |
| fuse | 1 Up | one extra life (up to 5) |
| bomb with an arrow | Bomb Pass | walk through bombs |
| coil with an arrow | Coil Pass | walk through coils (not walls) |
| red button | Detonator | your bombs wait until you press E (or 10 s) |
| pushed bomb | Bomb Push | walk into a bomb to send it sliding until it hits something |

The first three are three times as common as each of the last five. A player who dies drops one of
the power-ups they had collected (or a random one if they had none).

## Performance

The FPS meter (can be hidden in Settings) shows frames per second, and during a round also the
slowest frame and the dropped frames of the last second. The framework
only redraws what changed, and one `requestAnimationFrame` loop moves the players with CSS transforms.

## Pictures and sound

All the pictures and the pixel font are our own. They are drawn by the Python scripts in
[tools/art](tools/art/) (needs Pillow and fontTools; you only need them to change the art), and
[tools/art/STYLE.md](tools/art/STYLE.md) explains the idea and the drawing rules.

```bash
python tools/art/characters.py     # the same for tiles, effects, icons, font and scenes
```

The sound effects and the music are our own too. The scripts in [tools/sound](tools/sound/) build
them from noise and sine waves, with no recordings: electric arcs, blown fuses and relays for the
effects, and a band of bells, copper wires, mains hum and relays for the four songs. All four share
one tune: the menu plays it softly, the match fast, sudden death faster still, and the results in
a major key. (They need numpy and scipy, and the music needs ffmpeg; you only need them to change the sound.)

```bash
python tools/sound/effects.py              # all of them, or name some: boom alarm
python tools/sound/music.py                # or: menu match sudden results
```

## Tests

```bash
npm test                                                   # everything
node --test test/game.test.js                              # one file
node --test --test-name-pattern="chain" test/game.test.js  # one test by name
```
