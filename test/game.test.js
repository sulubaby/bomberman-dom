// Server-side game simulation (TODO group F): spawns, movement, collisions, corner sliding.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../server/game.js";
import { generateMap } from "../server/map.js";
import { SPAWNS, BLOCK } from "../shared/map.js";
import { BASE_SPEED } from "../shared/constants.js";
import { MSG } from "../shared/protocol.js";

const roster = [
    { id: 1, nickname: "a", slot: 0 },
    { id: 2, nickname: "b", slot: 1 },
    { id: 3, nickname: "c", slot: 2 },
    { id: 4, nickname: "d", slot: 3 },
];

// map with walls only (no random blocks), optionally with blocks at the given cells
function openMap(blocks = []) {
    const map = generateMap({ density: 0 });
    const cells = [...map.cells];
    for (const [x, y] of blocks) cells[y * map.cols + x] = BLOCK;
    return { ...map, cells: cells.join("") };
}

function game(opts = {}) {
    const sent = [];
    const g = createGame(roster, {
        onEnd: opts.onEnd || (() => {}),
        send: (type, payload) => sent.push({ type, ...payload }),
        map: opts.map || openMap(),
        autoStart: false,
    });
    return { g, sent };
}

// run the simulation for `ms` milliseconds in 1/30 s ticks
function run(g, ms) {
    for (let t = 0; t < ms; t += 1000 / 30) g.step(1000 / 30);
}

test("each player starts in their own corner", () => {
    const { g } = game();
    for (const r of roster) {
        const p = g.player(r.id);
        assert.deepEqual([p.x, p.y], [SPAWNS[r.slot].x, SPAWNS[r.slot].y]);
    }
    assert.equal(new Set(roster.map((r) => `${g.player(r.id).x},${g.player(r.id).y}`)).size, 4);
});

test("holding a direction moves at BASE_SPEED cells per second", () => {
    const { g } = game();
    g.setInput(1, "right");
    run(g, 1000);
    const p = g.player(1);
    assert.ok(Math.abs(p.x - (1 + BASE_SPEED)) < 0.15, `x=${p.x}`);
    assert.equal(p.y, 1);
    assert.equal(p.dir, "right");
});

test("walls stop the player at the centre of the last free cell", () => {
    const { g } = game();
    g.setInput(1, "left"); // x=0 is the border wall
    run(g, 500);
    assert.equal(g.player(1).x, 1);
    g.setInput(1, "right");
    run(g, 10_000); // row 1 is open all the way: stops next to the right border
    assert.equal(g.player(1).x, 13);
});

test("pillars block the way: exactly in front of one you can't pass", () => {
    const { g } = game();
    const p = g.player(1);
    p.x = 2; p.y = 1; // the pillar (2,2) is right below
    g.setInput(1, "down");
    run(g, 1000);
    assert.deepEqual([p.x, p.y], [2, 1]);
});

test("nearly lined up with a corridor: you slide into it", () => {
    const { g } = game();
    const p = g.player(1);
    p.x = 2.3; p.y = 1; // pillar below, but column 3 (open downwards) is close on the right
    g.setInput(1, "down");
    run(g, 1000);
    assert.equal(p.x, 3);
    assert.ok(p.y > 2, `y=${p.y}`);
});

test("blocks stop the player", () => {
    const { g } = game({ map: openMap([[3, 1]]) });
    g.setInput(1, "right");
    run(g, 2000);
    assert.equal(g.player(1).x, 2);
});

test("corner sliding: slightly off the corridor line still turns into it", () => {
    const { g } = game();
    const p = g.player(1);
    p.x = 3; p.y = 1.3; // a bit below row 1, in column 3 (free going down? pillar at (2,2),(4,2): column 3 is free)
    g.setInput(1, "right"); // row 1 is free to the right -> pulled up onto y=1 first
    run(g, 200);
    assert.equal(p.y, 1);
    assert.ok(p.x > 3);
});

test("bad input is ignored", () => {
    const { g } = game();
    g.setInput(1, "diagonal");
    g.setInput(99, "up");
    run(g, 300);
    assert.deepEqual([g.player(1).x, g.player(1).y], [1, 1]);
});

test("every tick sends a snapshot with all players", () => {
    const { g, sent } = game();
    g.setInput(2, "left");
    run(g, 100);
    const states = sent.filter((m) => m.type === MSG.STATE);
    assert.equal(states.length, 3);
    const last = states.at(-1);
    assert.equal(last.players.length, 4);
    const b = last.players.find((p) => p.id === 2);
    assert.ok(b.x < SPAWNS[1].x && b.moving && b.dir === "left");
    assert.ok(last.t > states[0].t);
});

test("eliminating all but one player ends the game with a winner", () => {
    let winner;
    const { g } = game({ onEnd: (w) => { winner = w; } });
    g.eliminate(2); g.eliminate(3);
    assert.equal(winner, undefined);
    g.eliminate(4);
    assert.deepEqual(winner, { id: 1, nickname: "a" });
});

// ---------- bombs (TODO group G) and lives (group I) ----------
import { BOMB_FUSE_MS, FLAME_MS, LIVES, RESPAWN_INVINCIBLE_MS } from "../shared/constants.js";
import { EMPTY as FLOOR } from "../shared/map.js";

const TICK = 1000 / 30;

test("a bomb is dropped on the player's cell, one at a time to start with", () => {
    const { g, sent } = game();
    g.placeBomb(1);
    g.placeBomb(1); // same cell, and limit is 1
    assert.deepEqual(g.bombs().map((b) => [b.x, b.y]), [[1, 1]]);
    g.player(1).x = 3;
    g.placeBomb(1); // limit reached
    assert.equal(g.bombs().length, 1);
    g.step(TICK);
    assert.deepEqual(sent.at(-1).bombs, [{ id: 1, x: 1, y: 1, sliding: false, owner: 1, range: 1, fuse: Math.round(BOMB_FUSE_MS - TICK), total: BOMB_FUSE_MS }]);
    assert.deepEqual(sent.at(-1).events, [{ e: "bomb", x: 1, y: 1, id: 1, from: { x: 1, y: 1 } }], "the drop is announced once");
    g.step(TICK);
    assert.equal(sent.at(-1).bombs, undefined, "bombs only sent when they change");
});

test("the bomb explodes after its fuse; flames reach `range` cells and vanish after FLAME_MS", () => {
    const { g, sent } = game();
    const p = g.player(1);
    g.placeBomb(1);
    p.x = 3; // step away (row 1 is open)
    run(g, BOMB_FUSE_MS - 100);
    assert.equal(g.bombs().length, 1);
    run(g, 200);
    assert.equal(g.bombs().length, 0);
    assert.ok(g.hasFlame(1, 1) && g.hasFlame(2, 1) && g.hasFlame(1, 2));
    assert.ok(!g.hasFlame(3, 1), "range 1 only");
    const withFlames = sent.filter((m) => m.flames && m.flames.length);
    assert.ok(withFlames.length >= 1);
    run(g, FLAME_MS + 100);
    assert.ok(!g.hasFlame(1, 1));
    assert.equal(p.lives, LIVES, "out of range: no damage");
});

test("walls stop flames; the first block is destroyed and stops the flame", () => {
    const { g, sent } = game({ map: openMap([[3, 1], [4, 1]]) });
    const p = g.player(1);
    p.x = 2;
    p.range = 3;
    g.placeBomb(1);
    p.x = 1; p.y = 3; // hide down the left column
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(g.cell(3, 1), FLOOR, "first block destroyed");
    assert.equal(g.cell(4, 1), BLOCK, "second block survives");
    assert.ok(!g.hasFlame(4, 1));
    assert.ok(!g.hasFlame(2, 0), "border wall stops it");
    assert.ok(!g.hasFlame(2, 2), "pillar below stops it");
    const change = sent.find((m) => m.cells);
    assert.deepEqual(change.cells, [[1 * 15 + 3, FLOOR]]);
});

test("chain reaction: a flame sets off another bomb immediately", () => {
    const { g } = game();
    const a = g.player(1);
    const b = g.player(2);
    g.placeBomb(1); // (1,1)
    b.x = 2; b.y = 1;
    run(g, 1000);  // b's bomb is placed 1 s later, next to a's
    g.placeBomb(2); // (2,1)
    a.x = 1; a.y = 5; b.x = 5; b.y = 1; // both step away
    run(g, BOMB_FUSE_MS - 1000 + 50);
    assert.equal(g.bombs().length, 0, "second bomb went off with the first, 1 s early");
    assert.ok(g.hasFlame(3, 1), "flames of the second bomb are there");
});

test("you can walk off your own bomb, but not back onto it", () => {
    const { g } = game();
    const p = g.player(1);
    g.placeBomb(1);
    g.setInput(1, "right");
    run(g, 600);
    assert.ok(p.x >= 2, `walked off: x=${p.x}`);
    g.setInput(1, "left");
    run(g, 600);
    assert.equal(p.x, 2, "stopped in front of the bomb");
});

test("others can't walk through a bomb", () => {
    const { g } = game();
    const p = g.player(1);
    p.x = 3;
    g.placeBomb(1); // bomb at (3,1)
    p.x = 3; p.y = 3; // move the owner away (column 3 is open)
    run(g, TICK);
    const q = g.player(2);
    q.x = 5; q.y = 1;
    g.setInput(2, "left");
    run(g, 1000);
    assert.equal(q.x, 4);
});

test("a flame costs a life: respawn in the corner, invincible for a moment", () => {
    const { g } = game();
    const p = g.player(1);
    g.placeBomb(1);
    p.x = 2; // still in range
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(p.lives, LIVES - 1);
    assert.deepEqual([p.x, p.y], [1, 1]);
    assert.ok(g.snapshot().players[0].invincible);
    run(g, FLAME_MS);  // standing in the flames on the spawn, but invincible
    assert.equal(p.lives, LIVES - 1);
    run(g, RESPAWN_INVINCIBLE_MS);
    assert.ok(!g.snapshot().players[0].invincible);
});

test("losing the last life takes the player out; last one standing wins", () => {
    let winner;
    const { g } = game({ onEnd: (w) => { winner = w; } });
    g.eliminate(3); g.eliminate(4);
    const p = g.player(2);
    p.lives = 1;
    g.placeBomb(2);
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(p.alive, false);
    assert.deepEqual(winner, { id: 1, nickname: "a" });
});

test("if the last players die in the same explosion it's a draw", () => {
    let winner = "not ended";
    const { g } = game({ onEnd: (w) => { winner = w; } });
    g.eliminate(3); g.eliminate(4);
    const a = g.player(1);
    const b = g.player(2);
    a.lives = 1; b.lives = 1;
    b.x = 2; b.y = 1;
    g.placeBomb(1);
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(winner, null);
});

// ---------- power-ups (TODO group H) ----------
import { MAX_SPEED, SPEED_STEP } from "../shared/constants.js";

// random() that returns these values in order (then repeats the last one)
const sequence = (...vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };

function blockGame(random) {
    const sent = [];
    const g = createGame(roster, {
        onEnd: () => {}, send: (type, payload) => sent.push({ type, ...payload }),
        map: openMap([[3, 1]]), autoStart: false, random,
    });
    const p = g.player(1);
    p.x = 2;
    g.placeBomb(1);
    p.x = 1; p.y = 3; // hide
    run(g, BOMB_FUSE_MS + 50);
    return { g, sent };
}

test("a destroyed block sometimes leaves a power-up (the flame that freed it doesn't burn it)", () => {
    const { g, sent } = blockGame(sequence(0.1, 0.1)); // 0.1 < chance -> drop; 0.1 -> pool entry #1
    assert.equal(g.powerupAt(3, 1), "flames");
    assert.deepEqual(sent.find((m) => m.powerups).powerups, [{ x: 3, y: 1, type: "flames" }]);
    run(g, 1000); // its flame ends, still there
    assert.equal(g.powerupAt(3, 1), "flames");
});

test("...and sometimes not", () => {
    const { g } = blockGame(sequence(0.9));
    assert.equal(g.powerupAt(3, 1), undefined);
});

test("walking over power-ups applies them: bombs, flames, speed (with a cap)", () => {
    const { g } = game();
    const p = g.player(1);
    g.dropPowerup(2, 1, "bombs");
    g.dropPowerup(3, 1, "flames");
    g.dropPowerup(4, 1, "speed");
    g.setInput(1, "right");
    run(g, 1200);
    assert.equal(p.maxBombs, 2);
    assert.equal(p.range, 2);
    assert.equal(p.speed, 3.5 + SPEED_STEP);
    assert.equal(g.powerupAt(2, 1), undefined, "picked up");
    for (let i = 0; i < 10; i++) { g.dropPowerup(Math.round(p.x), 1, "speed"); g.step(TICK); }
    assert.equal(p.speed, MAX_SPEED);
    const snap = g.snapshot().players[0];
    assert.deepEqual([snap.bombs, snap.range, snap.speed], [2, 2, MAX_SPEED]);
});

test("with the Bombs power-up two bombs can be down at once; Flames makes them reach further", () => {
    const { g } = game();
    const p = g.player(1);
    p.maxBombs = 2; p.range = 2;
    g.placeBomb(1);
    p.x = 3;
    g.placeBomb(1);
    assert.equal(g.bombs().length, 2);
    p.x = 1; p.y = 5;
    run(g, BOMB_FUSE_MS + 50);
    assert.ok(g.hasFlame(5, 1), "range 2 from (3,1)");
});

test("a flame burns a power-up lying on the floor", () => {
    const { g } = game();
    const p = g.player(1);
    g.dropPowerup(2, 1, "speed");
    g.placeBomb(1);
    p.x = 1; p.y = 3;
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(g.powerupAt(2, 1), undefined);
});

// ---------- bonus power-ups (TODO group M) ----------
import { POWERUP_POOL, MAX_LIVES, DETONATOR_FUSE_MS } from "../shared/constants.js";

test("bonus: every power-up type can drop, basic ones 3x as often", () => {
    const counts = {};
    for (const t of POWERUP_POOL) counts[t] = (counts[t] || 0) + 1;
    assert.deepEqual(counts, { bombs: 3, flames: 3, speed: 3, oneUp: 1, bombPass: 1, blockPass: 1, detonator: 1, bombPush: 1 });
});

test("bonus 1 Up: an extra life, up to MAX_LIVES", () => {
    const { g } = game();
    const p = g.player(1);
    for (let i = 0; i < 5; i++) { g.dropPowerup(1, 1, "oneUp"); g.step(TICK); }
    assert.equal(p.lives, MAX_LIVES);
});

test("bonus Bomb Pass: walk through bombs", () => {
    const { g } = game();
    const q = g.player(2);
    const p = g.player(1);
    p.x = 3; g.placeBomb(1); p.x = 3; p.y = 3; // bomb at (3,1), owner gone
    q.x = 5; q.y = 1; q.bombPass = true;
    g.setInput(2, "left");
    run(g, 1000);
    assert.ok(q.x < 3, `x=${q.x}`);
});

test("bonus Block Pass: walk through blocks but not walls", () => {
    const { g } = game({ map: openMap([[2, 1], [3, 1]]) });
    const p = g.player(1);
    g.dropPowerup(1, 1, "blockPass");
    g.step(TICK);
    g.setInput(1, "right");
    run(g, 5000);
    assert.equal(p.x, 13, "through both blocks, stopped by the wall");
    assert.equal(g.cell(2, 1), BLOCK, "blocks are still there");
});

test("bonus Detonator: bombs wait for the key, then all go off", () => {
    const { g } = game();
    const p = g.player(1);
    p.detonator = true; p.maxBombs = 2;
    g.placeBomb(1);
    p.x = 3; g.placeBomb(1);
    p.x = 1; p.y = 5;
    run(g, BOMB_FUSE_MS + 500);
    assert.equal(g.bombs().length, 2, "no fuse with a detonator");
    g.detonate(1);
    g.step(TICK);
    assert.equal(g.bombs().length, 0);
    g.detonate(2); // no detonator: nothing happens
    g.player(2).x = 12; g.placeBomb(2); g.detonate(2); g.step(TICK);
    assert.equal(g.bombs().length, 1);
});

test("bonus Detonator: a forgotten bomb still goes off after DETONATOR_FUSE_MS", () => {
    const { g } = game();
    const p = g.player(1);
    p.detonator = true;
    g.placeBomb(1);
    p.x = 1; p.y = 5;
    run(g, DETONATOR_FUSE_MS + 50);
    assert.equal(g.bombs().length, 0);
});

test("bonus: a dying player drops one of their power-ups (a random one if they had none)", () => {
    const { g } = game();
    const a = g.player(1);
    a.lives = 1;
    g.dropPowerup(2, 1, "flames");
    g.setInput(1, "right");
    run(g, 400); // picks up flames at (2,1)
    g.setInput(1, null);
    a.x = 3; a.y = 1;
    g.placeBomb(1); // dies on its own bomb at (3,1)
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(a.alive, false);
    assert.equal(g.powerupAt(3, 1), "flames");

    const b = g.player(2);
    b.lives = 1;
    g.placeBomb(2); // (13,1), no power-ups collected
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(b.alive, false);
    assert.ok(POWERUP_POOL.includes(g.powerupAt(13, 1)));
});

test("bonus Bomb Push: walking into a bomb sends it sliding until something stops it", () => {
    const { g } = game({ map: openMap([[9, 1]]) });
    const p = g.player(1);
    p.x = 4; g.placeBomb(1); // bomb at (4,1)
    p.x = 2; p.bombPush = true;
    g.setInput(1, "right");
    run(g, 400);
    g.setInput(1, null);
    run(g, 1000);
    assert.deepEqual(g.bombs().map((b) => [b.x, b.y]), [[8, 1]], "slid right, stopped in front of the block at (9,1)");
    assert.ok(p.x < 8);
});

test("without Bomb Push a bomb doesn't move", () => {
    const { g } = game();
    const p = g.player(1);
    p.x = 4; g.placeBomb(1);
    p.x = 2;
    g.setInput(1, "right");
    run(g, 1000);
    assert.deepEqual(g.bombs().map((b) => [b.x, b.y]), [[4, 1]]);
});

// ---------- ghosts (bonus M9) ----------
test("bonus ghosts: losing the last life makes you a ghost that can still move", () => {
    const { g } = game();
    const p = g.player(1);
    p.lives = 1;
    g.placeBomb(1);
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(p.alive, false);
    assert.equal(p.ghost, true);
    assert.ok(g.snapshot().players[0].ghost);
    run(g, FLAME_MS + 100);
    g.setInput(1, "right");
    run(g, 300);
    assert.ok(p.x > 1, "ghost moves");
    g.placeBomb(1);
    assert.equal(g.bombs().length, 0, "ghosts can't drop bombs");
});

test("bonus ghosts: touching a living player brings the ghost back with 1 life", () => {
    const { g } = game();
    const p = g.player(1);
    p.alive = false; p.ghost = true; p.lives = 0;
    const q = g.player(3); // bottom-left corner, same column
    q.x = 1; q.y = 4;
    g.setInput(1, "down");
    run(g, 1000);
    assert.equal(p.alive, true);
    assert.equal(p.ghost, false);
    assert.equal(p.lives, 1);
    assert.ok(g.snapshot().players[0].invincible);
});

test("bonus ghosts: a ghost caught in a flame is gone for good", () => {
    const { g } = game();
    const p = g.player(1);
    p.alive = false; p.ghost = true; p.lives = 0;
    const q = g.player(2);
    q.x = 2; q.y = 1;
    g.placeBomb(2);
    q.x = 5;
    run(g, BOMB_FUSE_MS + 50);
    assert.equal(p.ghost, false);
    assert.equal(p.alive, false);
});

test("bonus ghosts: the game still ends when only one living player is left", () => {
    let winner;
    const { g } = game({ onEnd: (w) => { winner = w; } });
    for (const id of [2, 3]) { const q = g.player(id); q.alive = false; q.ghost = true; }
    g.eliminate(4);
    assert.deepEqual(winner, { id: 1, nickname: "a" });
});

// ---------- team mode (bonus M8) ----------
import { makeRoster } from "../server/lobby.js";

test("bonus teams: players alternate teams; each team gets the two corners on one side", () => {
    const list = [1, 2, 3, 4].map((id) => ({ id, nickname: "p" + id }));
    assert.deepEqual(makeRoster(list, "teams").map((r) => [r.id, r.team, r.slot]), [[1, 0, 0], [2, 1, 1], [3, 0, 2], [4, 1, 3]]);
    assert.deepEqual(makeRoster(list.slice(0, 3), "teams").map((r) => r.team), [0, 1, 0]);
    assert.deepEqual(makeRoster(list, "ffa").map((r) => [r.slot, r.team]), [[0, null], [1, null], [2, null], [3, null]]);
});

test("bonus teams: the game goes on while both teams have someone alive, then the team wins", () => {
    const result = [];
    const teamRoster = makeRoster([1, 2, 3, 4].map((id) => ({ id, nickname: "p" + id })), "teams");
    const g = createGame(teamRoster, { onEnd: (w, team) => result.push([w, team]), map: openMap(), autoStart: false });
    g.eliminate(1); // team 0 still has player 3
    g.eliminate(2); // team 1 still has player 4
    assert.equal(result.length, 0);
    g.eliminate(4); // team 1 is out
    assert.deepEqual(result, [[null, 0]]);
});

// ---------- remake: round intro, kill credit, events, results ----------
test("round intro: during the 3-2-1 nobody moves or drops bombs, and snapshots count it down", () => {
    const sent = [];
    const g = createGame(roster, { autoStart: false, map: openMap(), send: (t, p) => sent.push(p), introMs: 1000 });
    g.setInput(1, "right");
    g.placeBomb(1);
    for (let i = 0; i < 15; i++) g.step(1000 / 30);
    assert.equal(g.player(1).x, 1, "frozen");
    assert.equal(g.bombs().length, 0, "no bombs before GO");
    assert.ok(sent.at(-1).intro > 0 && sent.at(-1).intro <= 1000 - 400);
    run(g, 1000);
    assert.equal(sent.at(-1).intro, undefined, "intro over");
    assert.ok(g.player(1).x > 1, "the held key works from GO");
});

test("a flame credits its bomb's owner: KO events, kill credit, standings", () => {
    let result = null;
    const sent = [];
    const g = createGame(roster.slice(0, 2), {
        autoStart: false, map: openMap(), send: (t, p) => sent.push(p),
        onEnd: (w, team, r) => { result = { w, r }; },
    });
    const a = g.player(1);
    const b = g.player(2);
    // b stands right next to a's bomb, three times
    for (let life = 0; life < 3; life++) {
        a.x = 3; a.y = 1; b.x = 4; b.y = 1;
        g.placeBomb(1);
        a.x = 1; // a walks away, b stays
        b.x = 4; b.y = 1;
        run(g, BOMB_FUSE_MS + 100);
        run(g, RESPAWN_INVINCIBLE_MS + 100);
    }
    const events = sent.flatMap((s) => s.events || []);
    assert.ok(events.some((e) => e.e === "boom" && e.id === 1));
    assert.deepEqual(events.filter((e) => e.e === "hit").map((e) => [e.id, e.by, e.lives]), [[2, 1, 2], [2, 1, 1], [2, 1, 0]]);
    assert.equal(a.kos, 3);
    // b is a ghost now (not alive): a wins
    assert.equal(result.w.nickname, "a");
    assert.deepEqual(result.r.standings.map((s) => [s.nickname, s.place, s.kos, s.killedBy]), [["a", 1, 3, null], ["b", 2, 0, 1]]);
    assert.equal(result.r.standings[0].bombs, 3);
});
