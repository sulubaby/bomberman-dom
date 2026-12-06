// One round of the game, simulated on the server (the server is the referee).
//
// Every tick (TICK_RATE per second) the game:
//   1. moves each player according to the direction they are holding
//   2. counts down bomb fuses; a bomb at 0 explodes (and sets off bombs its flames touch)
//   3. removes old flames; players standing in a flame lose a life
//   4. after SUDDEN_DEATH_MS: drops a wall on the next cell of the spiral (sudden death)
//   5. sends a snapshot of the world to the players
//
// Positions are in cells: a player standing in the middle of cell (3, 5) is at x=3, y=5.
import {
    TICK_RATE, BASE_SPEED, LIVES,
    BOMB_FUSE_MS, FLAME_MS, START_BOMBS, START_RANGE, RESPAWN_INVINCIBLE_MS,
    SPEED_STEP, MAX_SPEED, POWERUP_CHANCE, POWERUP_POOL, MAX_LIVES, DETONATOR_FUSE_MS, PUSH_CELL_MS,
    SUDDEN_DEATH_MS, SUDDEN_WARN_MS, CLOSE_CELL_MS, SUDDEN_FUSE_MS, SUDDEN_RANGE_BONUS,
} from "../shared/constants.js";
import { MSG } from "../shared/protocol.js";
import { EMPTY, WALL, BLOCK, SPAWNS, spiralOrder } from "../shared/map.js";
import { DIRS, movePlayer } from "../shared/movement.js";
import { generateMap } from "./map.js";
import { createBot } from "./bot.js";

// roster: [{ id, nickname, slot }]
// send(type, payload): broadcast to the players of this game
// autoStart: false in unit tests, which call step(ms) themselves
// random: () => [0, 1), for power-up drops (tests pass a fixed sequence)
// introMs: a "3, 2, 1, GO" freeze at the start (players see the map, nothing moves yet)
// onEnd(winner, team, results): see checkEnd() and results()
// suddenDeathMs: round time when sudden death starts (tests make it short)
export function createGame(roster, {
    onEnd, send = () => {}, map = generateMap(), autoStart = true, random = Math.random, introMs = 0,
    suddenDeathMs = SUDDEN_DEATH_MS,
}) {
    const { cols, rows } = map;
    const grid = [...map.cells];
    const players = roster.map((r) => ({
        ...r,
        x: SPAWNS[r.slot].x,
        y: SPAWNS[r.slot].y,
        dir: "down",      // facing
        input: null,      // direction being held, or null
        moving: false,
        speed: BASE_SPEED,
        maxBombs: START_BOMBS,
        range: START_RANGE,
        lives: LIVES,
        invincibleMs: 0,  // > 0 right after losing a life
        alive: true,
        // bonus power-ups
        bombPass: false,  // walk through bombs
        blockPass: false, // walk through blocks (not walls)
        detonator: false, // bombs go off when you press the key
        bombPush: false,  // walking into a bomb sends it sliding
        collected: [],    // power-ups picked up, one is dropped when you die
        ghost: false,     // bonus M9: out of lives but still haunting the map
        // match stats, for the results screen
        kos: 0,           // lives taken from other players
        bombsPlaced: 0,
        crates: 0,        // blocks destroyed by this player's bombs
        pickups: 0,       // power-ups picked up
        outAt: null,      // ms into the game when they ran out of lives (null = still in)
        killedBy: null,   // id of the player whose flame took the last life
    }));
    const byId = new Map(players.map((p) => [p.id, p]));
    const teamMode = players.some((p) => p.team !== undefined && p.team !== null);
    const bots = new Map(players.filter((p) => p.bot).map((p) => [p.id, createBot()]));

    const bombs = [];          // { id, x, y, owner, fuseMs, range, passable: Set(playerId) }
    const flames = new Map();  // cell index -> { ms: ms left, owner: id of the bomb's player }
    const powerups = new Map(); // cell index -> "bombs" | "flames" | "speed"
    let powerupsChanged = false;
    let nextBombId = 1;
    let changedCells = [];     // [[index, char]] since the last snapshot
    let bombsChanged = false;
    let flamesChanged = false;

    let events = [];           // things that happened this tick, for sounds / effects / kill feed
    let introLeft = introMs;

    let ended = false;
    let elapsed = 0;
    let timer = null;

    // sudden death: walls close in along this spiral, one cell every CLOSE_CELL_MS
    const closeOrder = spiralOrder(cols, rows);
    let closeNext = 0;         // index in closeOrder of the next cell to close
    let closeClock = 0;        // ms since the last cell closed
    let warned = false;
    let suddenStarted = false;
    const sudden = () => elapsed >= suddenDeathMs;

    const index = (x, y) => y * cols + x;
    const cellOf = (p) => ({ x: Math.round(p.x), y: Math.round(p.y) });
    const bombAt = (x, y) => bombs.find((b) => b.x === x && b.y === y);

    // ---------- movement ----------

    // Can player p step into cell (cx, cy)? Walls, blocks and bombs block the way, except a bomb
    // the player is still standing on (you can walk off the bomb you just dropped).
    function isFree(cx, cy, p) {
        if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return false;
        const cell = grid[index(cx, cy)];
        if (cell === WALL || (cell === BLOCK && !p.blockPass)) return false;
        const bomb = bombAt(cx, cy);
        return !bomb || p.bombPass || bomb.passable.has(p.id);
    }

    function movePlayers(dtSec) {
        for (const p of players) {
            p.moving = false;
            if (!(p.alive || p.ghost) || !p.input) continue;
            const { dx, dy } = DIRS[p.input];
            p.moving = movePlayer(p, p.input, dtSec, (cx, cy) => isFree(cx, cy, p), (cx, cy) => {
                // Bomb Push: walking into a bomb sends it sliding away
                const ahead = bombAt(cx, cy);
                if (ahead && p.bombPush && !ahead.slide) ahead.slide = { dx, dy, ms: 0 };
            });
            p.dir = p.input;
        }
        // once a player has fully stepped off a bomb, it blocks them like any other bomb
        for (const b of bombs) {
            for (const id of b.passable) {
                const p = byId.get(id);
                if (!p.alive || Math.abs(p.x - b.x) >= 1 || Math.abs(p.y - b.y) >= 1) {
                    b.passable.delete(id);
                }
            }
        }
    }

    // ---------- bombs ----------
    function placeBomb(p) {
        if (!p.alive || introLeft > 0) return;
        const { x, y } = cellOf(p);
        const mine = bombs.filter((b) => b.owner === p.id).length;
        if (mine >= p.maxBombs || bombAt(x, y)) return;

        // everyone standing on that cell may walk off it
        const passable = new Set(
            players.filter((o) => o.alive && Math.abs(o.x - x) < 1 && Math.abs(o.y - y) < 1).map((o) => o.id));
        // in sudden death bombs are faster and stronger
        const fuseMs = p.detonator ? DETONATOR_FUSE_MS : sudden() ? SUDDEN_FUSE_MS : BOMB_FUSE_MS;
        const range = p.range + (sudden() ? SUDDEN_RANGE_BONUS : 0);
        bombs.push({ id: nextBombId++, x, y, owner: p.id, fuseMs, total: fuseMs, range, passable });
        bombsChanged = true;
        p.bombsPlaced++;
        events.push({ e: "bomb", x, y, id: p.id, from: { x: p.x, y: p.y } });
    }

    function setFlame(x, y, owner) {
        flames.set(index(x, y), { ms: FLAME_MS, owner });
        flamesChanged = true;
        // a flame burns a power-up lying there
        if (powerups.delete(index(x, y))) powerupsChanged = true;
    }

    // a destroyed block may leave a power-up (after its own flame, so that flame can't burn it)
    function maybeDropPowerup(x, y) {
        if (random() < POWERUP_CHANCE) {
            const type = POWERUP_POOL[Math.floor(random() * POWERUP_POOL.length)];
            powerups.set(index(x, y), type);
            powerupsChanged = true;
        }
    }

    function applyPowerup(p, type) {
        if (type === "bombs") p.maxBombs++;
        else if (type === "flames") p.range++;
        else if (type === "speed") p.speed = Math.min(MAX_SPEED, p.speed + SPEED_STEP);
        else if (type === "oneUp") p.lives = Math.min(MAX_LIVES, p.lives + 1);
        else if (type === "bombPass") p.bombPass = true;
        else if (type === "blockPass") p.blockPass = true;
        else if (type === "detonator") p.detonator = true;
        else if (type === "bombPush") p.bombPush = true;
        p.collected.push(type);
    }

    function pickUpPowerups() {
        for (const p of players) {
            if (!p.alive) continue;
            const { x, y } = cellOf(p);
            const type = powerups.get(index(x, y));
            if (type) {
                powerups.delete(index(x, y));
                powerupsChanged = true;
                applyPowerup(p, type);
                p.pickups++;
                events.push({ e: "pickup", id: p.id, type, x, y });
            }
        }
    }

    // Explode a bomb: flames go out in 4 directions up to its range. A wall stops the flame;
    // a block stops it too but is destroyed; a bomb in the way explodes right away (chain).
    function explode(first) {
        const destroyed = []; // blocks destroyed by this chain: power-ups drop after all its flames
        const queue = [first];
        while (queue.length) {
            const bomb = queue.shift();
            const i = bombs.indexOf(bomb);
            if (i === -1) continue; // already exploded in this chain
            bombs.splice(i, 1);
            bombsChanged = true;

            setFlame(bomb.x, bomb.y, bomb.owner);
            const owner = byId.get(bomb.owner);
            for (const { dx, dy } of Object.values(DIRS)) {
                for (let n = 1; n <= bomb.range; n++) {
                    const x = bomb.x + dx * n;
                    const y = bomb.y + dy * n;
                    const cell = grid[index(x, y)];
                    if (cell === WALL) break;
                    setFlame(x, y, bomb.owner);
                    if (cell === BLOCK) {
                        grid[index(x, y)] = EMPTY;
                        changedCells.push([index(x, y), EMPTY]);
                        destroyed.push([x, y]);
                        if (owner) owner.crates++;
                        events.push({ e: "crate", x, y });
                        break;
                    }
                    const other = bombAt(x, y);
                    if (other) queue.push(other);
                }
            }
            events.push({ e: "boom", x: bomb.x, y: bomb.y, id: bomb.owner });
        }
        for (const [x, y] of destroyed) maybeDropPowerup(x, y);
    }

    // a cell a sliding bomb can move into: floor, no bomb, no player
    function bombCanEnter(x, y) {
        if (grid[index(x, y)] !== EMPTY || bombAt(x, y)) return false;
        return !players.some((p) => p.alive && Math.round(p.x) === x && Math.round(p.y) === y);
    }

    function slideBombs(ms) {
        for (const b of bombs) {
            if (!b.slide) continue;
            b.slide.ms += ms;
            while (b.slide && b.slide.ms >= PUSH_CELL_MS) {
                b.slide.ms -= PUSH_CELL_MS;
                const nx = b.x + b.slide.dx;
                const ny = b.y + b.slide.dy;
                if (!bombCanEnter(nx, ny)) {
                    b.slide = null; // stopped
                    break;
                }
                b.x = nx;
                b.y = ny;
                b.passable.clear();
                bombsChanged = true;
            }
        }
    }

    function updateBombs(ms) {
        slideBombs(ms);
        for (const b of bombs) b.fuseMs -= ms;
        let due;
        while ((due = bombs.find((b) => b.fuseMs <= 0))) {
            explode(due);
        }
        for (const [i, flame] of flames) {
            flame.ms -= ms;
            if (flame.ms <= 0) {
                flames.delete(i);
                flamesChanged = true;
            }
        }
    }

    // ---------- damage ----------
    // by: id of the player whose flame did it (may be p itself)
    function loseLife(p, by) {
        p.lives--;
        const killer = byId.get(by);
        if (killer && killer !== p) killer.kos++;
        events.push({ e: "hit", id: p.id, by, lives: p.lives });
        if (p.lives <= 0) {
            p.alive = false;
            p.outAt = elapsed;
            p.killedBy = by;
            p.ghost = true; // bonus M9: keep playing as a ghost
            p.invincibleMs = RESPAWN_INVINCIBLE_MS; // so the flame that killed you doesn't end the ghost too
            dropOnDeath(p);
            return;
        }
        // back to your corner, safe for a moment. Close to sudden death you stay where you are
        // instead
        // (also from the sudden-death warning on: a corner is the first place the walls close)
        const spawn = SPAWNS[p.slot];
        if (elapsed < suddenDeathMs - SUDDEN_WARN_MS && grid[index(spawn.x, spawn.y)] !== WALL) {
            p.x = spawn.x;
            p.y = spawn.y;
        }
        p.invincibleMs = RESPAWN_INVINCIBLE_MS;
    }

    // Bonus M7: a player who dies leaves one of their power-ups where they fell
    // (a random one of theirs, or any random one if they had none).
    function dropOnDeath(p) {
        const { x, y } = cellOf(p);
        if (grid[index(x, y)] !== EMPTY) return;
        const from = p.collected.length ? p.collected : POWERUP_POOL;
        powerups.set(index(x, y), from[Math.floor(random() * from.length)]);
        powerupsChanged = true;
    }

    // Bonus M5: set off all of this player's bombs now
    function detonate(p) {
        if (!p.alive || !p.detonator) return;
        for (const b of bombs.filter((b) => b.owner === p.id)) b.fuseMs = 0;
    }

    // Bonus M9: a ghost that touches a living player comes back to life (1 life, a moment of safety)
    function reviveGhosts() {
        for (const g of players) {
            if (!g.ghost) continue;
            const touching = players.some((o) => o.alive && Math.abs(o.x - g.x) < 0.7 && Math.abs(o.y - g.y) < 0.7);
            if (touching) {
                g.ghost = false;
                g.alive = true;
                g.outAt = null;
                g.killedBy = null;
                events.push({ e: "revive", id: g.id });
                g.lives = 1;
                g.invincibleMs = RESPAWN_INVINCIBLE_MS;
            }
        }
    }

    function applyDamage(ms) {
        for (const p of players) {
            if (p.ghost) {
                if (p.invincibleMs > 0) {
                    p.invincibleMs = Math.max(0, p.invincibleMs - ms);
                    continue;
                }
                // a ghost caught in a flame is gone for good
                const { x, y } = cellOf(p);
                if (flames.has(index(x, y))) {
                    p.ghost = false;
                    p.input = null;
                    events.push({ e: "gone", id: p.id, by: flames.get(index(x, y)).owner });
                }
                continue;
            }
            if (!p.alive) continue;
            if (p.invincibleMs > 0) {
                p.invincibleMs = Math.max(0, p.invincibleMs - ms);
                continue;
            }
            const { x, y } = cellOf(p);
            const flame = flames.get(index(x, y));
            if (flame) loseLife(p, flame.owner);
        }
    }

    // ---------- sudden death ----------
    // After suddenDeathMs, walls drop one by one in a spiral from the edges to the middle.
    // A wall crushes whatever is on its cell: a player there is out for good (no ghost), a bomb
    // or power-up is gone. Bombs placed from then on have a short fuse and +1 range. The whole
    // map ends up closed, so a round can never last forever.
    function closeCell({ x, y }) {
        const i = index(x, y);
        if (grid[i] === WALL) return false; // a pillar already: nothing to do
        grid[i] = WALL;
        changedCells.push([i, WALL]);
        if (powerups.delete(i)) powerupsChanged = true;
        if (flames.delete(i)) flamesChanged = true;
        const bomb = bombAt(x, y);
        if (bomb) {
            bombs.splice(bombs.indexOf(bomb), 1);
            bombsChanged = true;
        }
        events.push({ e: "close", x, y, n: closeNext });
        for (const p of players) {
            if (!(p.alive || p.ghost)) continue;
            const c = cellOf(p);
            if (c.x === x && c.y === y) {
                crush(p);
            } else if (Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1) {
                // half on the cell: pushed back to the middle of the cell they're mostly in
                p.x = c.x;
                p.y = c.y;
            }
        }
        return true;
    }

    function crush(p) {
        if (p.alive) {
            p.lives = 0;
            p.alive = false;
            p.outAt = elapsed;
            p.killedBy = null;
        }
        p.ghost = false;
        p.input = null;
        events.push({ e: "crushed", id: p.id });
    }

    function updateSuddenDeath(ms) {
        if (!warned && elapsed >= suddenDeathMs - SUDDEN_WARN_MS) {
            warned = true;
            events.push({ e: "warn", inMs: Math.max(0, Math.round(suddenDeathMs - elapsed)) });
        }
        if (!sudden()) return;
        if (!suddenStarted) {
            suddenStarted = true;
            events.push({ e: "sudden" });
        }
        closeClock += ms;
        // close cells until one real (non-pillar) cell closed per CLOSE_CELL_MS
        while (closeNext < closeOrder.length && closeClock >= CLOSE_CELL_MS) {
            const closed = closeCell(closeOrder[closeNext]);
            closeNext++;
            if (closed) closeClock -= CLOSE_CELL_MS;
        }
    }

    // ---------- the tick ----------
    function snapshot() {
        const s = {
            t: Math.round(elapsed),
            players: players.map((p) => ({
                id: p.id, x: p.x, y: p.y, dir: p.dir, moving: p.moving, alive: p.alive, ghost: p.ghost,
                lives: p.lives, invincible: p.invincibleMs > 0,
                bombs: p.maxBombs, range: p.range, speed: p.speed,
                bombPass: p.bombPass, blockPass: p.blockPass, detonator: p.detonator, bombPush: p.bombPush,
            })),
        };
        if (powerupsChanged) {
            s.powerups = [...powerups].map(([i, type]) => ({ x: i % cols, y: Math.floor(i / cols), type }));
        }
        if (bombsChanged) {
            s.bombs = bombs.map(({ id, x, y, slide, owner, range, fuseMs, total }) =>
                ({ id, x, y, sliding: Boolean(slide), owner, range, fuse: Math.max(0, Math.round(fuseMs)), total }));
        }
        if (flamesChanged) s.flames = [...flames.keys()].map((i) => ({ x: i % cols, y: Math.floor(i / cols) }));
        if (changedCells.length) s.cells = changedCells;
        if (introLeft > 0) s.intro = Math.round(introLeft);
        // sudden death: ms until it starts (> 0), or how far the spiral got (sd = -next index - 1)
        s.sd = sudden() ? -(closeNext + 1) : Math.max(0, Math.round(suddenDeathMs - elapsed));
        if (events.length) s.events = events;
        return s;
    }

    // the next cells the sudden-death spiral will close (about 2 s ahead)
    function closingSoon() {
        if (elapsed < suddenDeathMs - 2000) return [];
        return closeOrder.slice(closeNext, closeNext + 10).map((c) => index(c.x, c.y));
    }

    // what a bot is allowed to look at
    function botWorld() {
        return {
            cols, rows,
            cell: (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? WALL : grid[index(x, y)]),
            bombs,
            // cells about to be walled up count as fire for the bot
            flames: new Set([...flames.keys(), ...closingSoon()]),
            players,
            powerups,
        };
    }

    function runBots(ms) {
        if (bots.size === 0) return;
        const world = botWorld();
        for (const [id, bot] of bots) {
            const p = byId.get(id);
            if (!p.alive) continue;
            const { dir, bomb } = bot.update(p, world, ms);
            p.input = dir;
            if (bomb) placeBomb(p);
        }
    }

    function step(ms) {
        if (ended) return;
        if (introLeft > 0) {
            // "3, 2, 1": everyone sees the map, nothing moves yet (held keys count from GO)
            introLeft = Math.max(0, introLeft - ms);
            send(MSG.STATE, snapshot());
            if (introLeft === 0) {
                bombsChanged = true; // first real tick: send the full world again
            }
            return;
        }
        elapsed += ms;
        runBots(ms);
        movePlayers(ms / 1000);
        reviveGhosts();
        pickUpPowerups();
        updateBombs(ms);
        applyDamage(ms);
        updateSuddenDeath(ms);
        send(MSG.STATE, snapshot());
        bombsChanged = false;
        flamesChanged = false;
        powerupsChanged = false;
        changedCells = [];
        events = [];
        checkEnd();
    }

    function start() {
        const ms = 1000 / TICK_RATE;
        let last = performance.now();
        timer = setInterval(() => {
            // use the real time since the last tick: setInterval can run late
            const now = performance.now();
            step(Math.min(now - last, 250));
            last = now;
        }, ms);
    }

    function stop() {
        ended = true;
        clearInterval(timer);
    }

    // Last one standing wins (ghosts don't count). If the last players die in the same tick,
    // it's a draw (null). In team mode the game ends when only one team has living players:
    // onEnd(null, team) (team null = draw).
    function checkEnd() {
        if (ended) return;
        const alive = players.filter((p) => p.alive);
        if (teamMode) {
            const teams = new Set(alive.map((p) => p.team));
            if (teams.size > 1) return;
            stop();
            onEnd(null, teams.size ? [...teams][0] : null, results());
            return;
        }
        if (alive.length > 1) return;
        stop();
        onEnd(alive[0] ? { id: alive[0].id, nickname: alive[0].nickname } : null, null, results());
    }

    // The final standings: players still alive first (most lives first), then the others by
    // how long they lasted. place 1 = the winner; players out in the same tick share a place.
    function results() {
        const lasted = (p) => (p.alive ? Infinity : p.outAt ?? -1);
        const order = [...players].sort((a, b) => lasted(b) - lasted(a) || b.lives - a.lives || b.kos - a.kos);
        return {
            durationMs: Math.round(elapsed),
            standings: order.map((p) => ({
                id: p.id, nickname: p.nickname, slot: p.slot, team: p.team ?? null, bot: Boolean(p.bot),
                place: 1 + order.filter((o) => lasted(o) > lasted(p)).length,
                alive: p.alive, lives: Math.max(0, p.lives), kos: p.kos, bombs: p.bombsPlaced,
                crates: p.crates, pickups: p.pickups, outAt: p.outAt === null ? null : Math.round(p.outAt),
                killedBy: p.killedBy,
            })),
        };
    }

    if (autoStart) start();

    return {
        players: roster,
        map,
        has: (id) => byId.has(id),
        player: (id) => byId.get(id),
        bombs: () => bombs,
        cell: (x, y) => grid[index(x, y)],
        isSuddenDeath: () => sudden(),
        hasFlame: (x, y) => flames.has(index(x, y)),
        powerupAt: (x, y) => powerups.get(index(x, y)),
        // tests: put a power-up somewhere
        dropPowerup: (x, y, type) => { powerups.set(index(x, y), type); powerupsChanged = true; },
        snapshot,
        step,
        // the direction a player is holding (from their INPUT message)
        setInput(id, dir) {
            const p = byId.get(id);
            if (p && (dir === null || Object.hasOwn(DIRS, dir))) {
                p.input = dir;
            }
        },
        placeBomb(id) {
            const p = byId.get(id);
            if (p) placeBomb(p);
        },
        detonate(id) {
            const p = byId.get(id);
            if (p) detonate(p);
        },
        // a player disconnected: out of the game
        eliminate(id) {
            const p = byId.get(id);
            if (p && (p.alive || p.ghost)) {
                if (p.alive) p.outAt = elapsed;
                p.alive = false;
                p.ghost = false;
                p.input = null;
                events.push({ e: "left", id: p.id });
                checkEnd();
            }
        },
        stop,
    };
}
