// Sudden death: after a set time walls close in along a spiral, and bombs get faster and bigger.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../server/game.js";
import { generateMap } from "../server/map.js";
import { WALL, spiralOrder } from "../shared/map.js";
import {
    BOMB_FUSE_MS, SUDDEN_FUSE_MS, SUDDEN_RANGE_BONUS, CLOSE_CELL_MS, SUDDEN_WARN_MS, MAP_COLS, MAP_ROWS,
} from "../shared/constants.js";

const TICK = 1000 / 30;
const roster = [
    { id: 1, nickname: "a", slot: 0 },
    { id: 2, nickname: "b", slot: 3 },
];

function game(suddenDeathMs, onEnd = () => {}) {
    const sent = [];
    const g = createGame(roster, {
        onEnd, autoStart: false, suddenDeathMs,
        map: generateMap({ density: 0 }),
        send: (type, payload) => sent.push(payload),
    });
    return { g, sent };
}
const run = (g, ms) => { for (let t = 0; t < ms; t += TICK) g.step(TICK); };
const events = (sent, e) => sent.flatMap((s) => s.events || []).filter((x) => x.e === e);

test("the spiral covers every playable cell once, outside ring first", () => {
    const order = spiralOrder(MAP_COLS, MAP_ROWS);
    assert.equal(order.length, (MAP_COLS - 2) * (MAP_ROWS - 2));
    assert.equal(new Set(order.map((c) => `${c.x},${c.y}`)).size, order.length);
    assert.deepEqual(order[0], { x: 1, y: 1 });
    // the first ring is the cells next to the border
    const ring = 2 * (MAP_COLS - 2) + 2 * (MAP_ROWS - 4);
    assert.ok(order.slice(0, ring).every((c) => c.x === 1 || c.y === 1 || c.x === MAP_COLS - 2 || c.y === MAP_ROWS - 2));
});

test("players are warned before sudden death, then it starts", () => {
    const { g, sent } = game(SUDDEN_WARN_MS + 1000);
    run(g, 900);
    assert.equal(events(sent, "warn").length, 0);
    run(g, 300);
    assert.equal(events(sent, "warn").length, 1);
    assert.equal(g.isSuddenDeath(), false);
    assert.ok(sent.at(-1).sd > 0, "snapshot says how long until sudden death");
    run(g, SUDDEN_WARN_MS);
    assert.equal(g.isSuddenDeath(), true);
    assert.equal(events(sent, "sudden").length, 1);
    assert.ok(sent.at(-1).sd < 0);
});

test("walls close in one cell at a time along the spiral", () => {
    const { g, sent } = game(100);
    // both players wait in the middle, away from the first ring
    Object.assign(g.player(1), { x: 7, y: 5 });
    Object.assign(g.player(2), { x: 7, y: 7 });
    run(g, 100 + CLOSE_CELL_MS * 5 + 10);
    const closed = events(sent, "close");
    assert.ok(closed.length >= 5 && closed.length <= 7, `closed ${closed.length}`);
    const order = spiralOrder();
    for (const c of closed) assert.equal(g.cell(c.x, c.y), WALL);
    assert.deepEqual({ x: closed[0].x, y: closed[0].y }, order[0]);
    // the closed cells went out to the clients as map changes
    const cells = sent.flatMap((s) => s.cells || []);
    assert.ok(cells.some(([i, c]) => i === order[0].y * MAP_COLS + order[0].x && c === WALL));
});

test("a wall dropping on a player knocks them out for good, and the round ends", () => {
    let ended = null;
    const { g, sent } = game(100, (winner) => { ended = winner; });
    // player 1 is at (1, 1): the very first cell to close. Player 2 hides in the middle.
    const p2 = g.player(2);
    p2.x = 7; p2.y = 6;
    run(g, 100 + CLOSE_CELL_MS + 50);
    const p1 = g.player(1);
    assert.equal(p1.alive, false);
    assert.equal(p1.ghost, false, "crushed players don't come back as ghosts");
    assert.equal(events(sent, "crushed")[0].id, 1);
    assert.equal(ended && ended.id, 2);
});

test("the whole map closes, so a round always ends", () => {
    let done = false;
    const { g } = game(100, () => { done = true; });
    run(g, 100 + CLOSE_CELL_MS * spiralOrder().length + 1000);
    assert.equal(done, true);
});

test("bombs placed in sudden death have a shorter fuse and more range", () => {
    const { g } = game(30_000);
    const p = g.player(2);
    p.x = 7; p.y = 5; // a corridor in the middle, far from the spiral's start
    g.placeBomb(2);
    assert.equal(g.bombs()[0].fuseMs, BOMB_FUSE_MS);
    run(g, BOMB_FUSE_MS + 700); // that bomb is gone
    run(g, 30_000 - g.snapshot().t + 50);
    assert.equal(g.isSuddenDeath(), true);
    g.placeBomb(2);
    const b = g.bombs().at(-1);
    assert.equal(b.total, SUDDEN_FUSE_MS);
    assert.equal(b.range, 1 + SUDDEN_RANGE_BONUS);
});

test("losing a life when your corner is walled up keeps you where you are", () => {
    const { g } = game(100);
    Object.assign(g.player(1), { x: 7, y: 7 });
    run(g, 100 + CLOSE_CELL_MS + 50); // (1,1) is closed now
    assert.equal(g.cell(1, 1), WALL);
    const p2 = g.player(2);
    // a fresh player in slot 0 would respawn at (1,1): use player 1's corner via player 2
    p2.slot = 0;
    p2.x = 7; p2.y = 5;
    p2.invincibleMs = 0;
    g.placeBomb(2);
    run(g, 2500);
    assert.ok(p2.lives < 3);
    assert.notDeepEqual([p2.x, p2.y], [1, 1]);
});

test("close to sudden death, losing a life doesn't send you back to your corner", () => {
    const { g } = game(SUDDEN_WARN_MS + 5000);
    run(g, 5100); // inside the warning window
    const p2 = g.player(2);
    p2.x = 7; p2.y = 5;
    g.placeBomb(2);
    run(g, 3100);
    assert.equal(p2.lives, 2);
    assert.deepEqual([p2.x, p2.y], [7, 5]);
});
