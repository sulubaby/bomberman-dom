# bomberman-dom

Multiplayer bomberman for 2–4 players in the browser. Everything is drawn with plain DOM
elements through our own [mini-framework](framework/) (no canvas, no WebGL, no UI library), and
the game runs on a Node server that talks to the browsers over a WebSocket written from scratch.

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
3. Everyone starts in a corner. Break blocks, collect power-ups, and blow up the others.
4. Each player has **3 lives**. The last player standing wins. Then everyone goes back to the waiting room.
5. Out of lives? You come back as a **ghost**: touch a living player to come back to life with 1
   life, but if a flame catches you as a ghost, you're out for good.

## Game modes

Pick one in the waiting room (anyone can change it, and it applies to the next game):

- **Everyone for themselves**: last player standing wins.
- **Teams (2 vs 2)**: players alternate between the left and right team; the last team with
  someone alive wins.
- **Solo / Co-op vs Bot**: 1 to 3 players against a computer player (the grey robot). Beat the bot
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

Keys can be changed in Settings → Controls. Keys typed into the chat box never move your pod.
Settings also has volume, the FPS meter, blast preview, screen shake, reduce motion and shape
markers; they are saved in your browser.

## Power-ups

A destroyed block sometimes leaves one:

| Tile | Name | Effect |
|---|---|---|
| **B** | Bombs | one more bomb on the map at a time |
| **F** | Flames | explosions reach one cell further |
| **S** | Speed | walk faster (up to a limit) |
| **+1** | 1 Up | one extra life (up to 5) |
| **BP** | Bomb Pass | walk through bombs |
| **WP** | Block Pass | walk through blocks (not walls) |
| **D** | Detonator | your bombs wait until you press E (or 10 s) |
| **K** | Bomb Push | walk into a bomb to send it sliding until it hits something |

The first three are three times as common as each of the last five. A player who dies drops one of
the power-ups they had collected (or a random one if they had none).

## Performance

The FPS meter (bottom corner, can be hidden in Settings) shows frames per second, the slowest frame, dropped frames
and how often the framework re-rendered in the last second. See
[docs/EXPLANATION.md](docs/EXPLANATION.md#6-measuring-performance-built) for how the game stays
at 60 fps and what we measured.

## Tests

```bash
npm test                                                   # everything
node --test test/game.test.js                              # one file
node --test --test-name-pattern="chain" test/game.test.js  # one test by name
```

## Docs

- [docs/EXPLANATION.md](docs/EXPLANATION.md): how it works, with diagrams
- [docs/TODO.md](docs/TODO.md): what's done and what's left
