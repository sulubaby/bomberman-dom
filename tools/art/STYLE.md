# FUSEBOX art: the concept and the rules

**The idea.** The game takes place inside an old electrical cabinet, the fusebox of an old house. At night,
when the lights go out, the little parts that live in it come alive and fight over who gets to stay
plugged in. Everything on screen is something you could find in that cabinet: porcelain insulators, copper
coils, glass fuses, bulbs, switches, label tape, wires. Warm, handmade, a bit silly. Not sci-fi, not neon,
no purple night sky, no brick walls, no helmets or ninjas.

**The cast** (each has its own silhouette, readable at 32 px):
| slot | file | name | who |
|---|---|---|---|
| 0 red | `fizz` | Fizz | a light bulb: a big round glass head with a glowing filament, red screw-cap collar and red body |
| 1 blue | `prong` | Prong | a wall plug: boxy blue head, two metal prongs sticking up like ears, a cable tail |
| 2 green | `cell` | Cell | a battery: tall lime cylinder body, a metal + cap on the head, a dark label band |
| 3 gold | `ding` | Ding | an alarm bell: gold dome head with two small bells on top and a clapper, round and squat |
| bot | `breaker` | Breaker | the grumpy circuit breaker: a square steel box on legs, a big switch lever on its head, red lamp eyes |

**The world.** Floor = bottle-green circuit board with dim copper tracks (quiet, low contrast).
Walls that never break = cream porcelain insulators with a screw. Blocks that break = orange copper-wire
coils on a wooden spool. The outer rim = the dark steel cabinet edge with rivets. Bombs = a round overcharged
capacitor with a copper cap, a gauge window and a crackling fuse wire. Explosions = a **blue-white electric
arc**, jagged, never orange fire. Interface = painted dark-green metal plates with screws, cream label tape,
amber lamps, chunky switches.

**Rules**
- Pixel art, drawn by the scripts here with `common.py` (`PAL` colours only; mix nothing else in).
- Light comes from the top left. Three tones per material (light, base, dark) + an `ink` outline on things that move.
- No anti-aliasing, no gradients (use dithering or bands), no text baked into pictures except the logo.
- Everything moving must stand out from the floor: floor stays between `night` and `moss`.
- Every picture is ours: never copy, trace or import another game's art.
