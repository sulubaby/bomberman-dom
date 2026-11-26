// The co-op bot (bonus M1): danger map, fleeing, safe bombing, hunting, and how co-op ends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBot } from "../server/bot.js";
import { createGame } from "../server/game.js";
import { makeRoster } from "../server/lobby.js";
import { generateMap } from "../server/map.js";
import { BLOCK, WALL, EMPTY, SPAWNS } from "../shared/map.js";
import { BOT_ID, LIVES } from "../shared/constants.js";

function openMap(blocks = []) {
    const map = generateMap({ density: 0 });
    const cells = [...map.cells];
    for (const [x, y] of blocks) cells[y * map.cols + x] = BLOCK;
    return { ...map, cells: cells.join("") };
}

const coop = (n = 1) => makeRoster(
    Array.from({ length: n }, (_, i) => ({ id: i + 1, nickname: `p${i + 1}` })), "coop");

function game(roster, opts = {}) {
    const ends = [];
    const g = createGame(roster, {
        onEnd: (winner, team) => ends.push({ winner, team }),
        send: () => {},
        map: opts.map || openMap(),
        autoStart: false,
    });
    return { g, ends };
}

function run(g, ms) {
    for (let t = 0; t < ms; t += 1000 / 30) g.step(1000 / 30);
}

test("co-op roster: humans on team 0, the bot on team 1 in the last corner", () => {
    const r = coop(3);
    assert.deepEqual(r.map((p) => [p.slot, p.team]), [[0, 0], [1, 0], [2, 0], [3, 1]]);
    assert.equal(r[3].id, BOT_ID);
    assert.equal(r[3].bot, true);
    assert.equal(coop(4).length, 4, "at most 3 humans + the bot");
});

test("danger map: a bomb's flames follow its range and stop at walls and blocks", () => {
    const map = openMap([[3, 1]]);
    const cell = (x, y) => (x < 0 || y < 0 || x >= map.cols || y >= map.rows ? WALL : map.cells[y * map.cols + x]);
    const world = { cols: map.cols, rows: map.rows, cell, flames: new Set() };
    const danger = createBot().dangerCells(world, [{ x: 1, y: 1, range: 3 }]);
    const has = (x, y) => danger.has(y * map.cols + x);
    assert.ok(has(1, 1) && has(2, 1) && has(3, 1), "up to and including the block");
    assert.ok(!has(4, 1), "the block stops the flame");
    assert.ok(has(1, 2) && has(1, 3) && has(1, 4));
    assert.ok(!has(0, 1), "the outer wall stops it");
    assert.equal(cell(2, 2), WALL);
    assert.ok(!has(2, 2));
});

test("the bot runs away from a bomb and survives it", () => {
    const { g } = game(coop(1));
    const bot = g.player(BOT_ID);
    // a human-style bomb right on the bot's spawn cell
    bot.maxBombs = 1;
    g.placeBomb(BOT_ID);
    run(g, 4000);
    assert.equal(bot.lives, LIVES, "never caught in its own flames");
    assert.ok(bot.alive);
});

test("the bot blows up blocks next to it and gets out of the way", () => {
    const { x: sx, y: sy } = SPAWNS[3];
    // a block right beside the bot's corner
    const block = [sx, sy - 3];
    const { g } = game(coop(1), { map: openMap([block]) });
    const bot = g.player(BOT_ID);
    run(g, 8000);
    assert.equal(g.cell(...block), EMPTY, "the block was destroyed");
    assert.equal(bot.lives, LIVES);
});

test("the bot hunts a player who stands still", () => {
    const { g } = game(coop(1));
    run(g, 40000);
    const human = g.player(1);
    assert.ok(human.lives < LIVES, `the idle human lost a life (lives ${human.lives})`);
    assert.equal(g.player(BOT_ID).lives, LIVES, "without hurting itself");
});

test("co-op ends: the humans win when the bot is out, the bot wins when all humans are out", () => {
    const a = game(coop(2));
    a.g.eliminate(BOT_ID);
    a.g.step(1000 / 30);
    assert.deepEqual(a.ends, [{ winner: null, team: 0 }]);

    const b = game(coop(2));
    b.g.eliminate(1);
    b.g.step(1000 / 30);
    assert.equal(b.ends.length, 0, "one human is still in");
    b.g.eliminate(2);
    b.g.step(1000 / 30);
    assert.deepEqual(b.ends, [{ winner: null, team: 1 }]);
});
