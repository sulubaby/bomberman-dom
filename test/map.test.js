// Map generation (TODO group E).
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateMap, seededRandom, safeCells } from "../server/map.js";
import { WALL, BLOCK, EMPTY, SPAWNS, cellAt, isFixedWall } from "../shared/map.js";
import { MAP_COLS, MAP_ROWS } from "../shared/constants.js";

const maps = Array.from({ length: 200 }, (_, seed) => generateMap({ random: seededRandom(seed) }));

test("map has the right size and only known characters", () => {
    for (const m of maps) {
        assert.equal(m.cols, MAP_COLS);
        assert.equal(m.rows, MAP_ROWS);
        assert.equal(m.cells.length, MAP_COLS * MAP_ROWS);
        assert.match(m.cells, /^[#+.]+$/);
    }
});

test("walls are always in the same place: border + even/even pillars", () => {
    for (const m of maps) {
        for (let y = 0; y < m.rows; y++) {
            for (let x = 0; x < m.cols; x++) {
                assert.equal(cellAt(m, x, y) === WALL, isFixedWall(x, y), `cell ${x},${y}`);
            }
        }
    }
    assert.equal(cellAt(maps[0], 2, 2), WALL);
    assert.equal(cellAt(maps[0], 0, 5), WALL);
    assert.equal(cellAt(maps[0], 1, 1), EMPTY);
});

test("blocks are random: different seeds give different maps, same seed the same map", () => {
    const distinct = new Set(maps.map((m) => m.cells));
    assert.ok(distinct.size > 190, `only ${distinct.size} different maps`);
    assert.equal(generateMap({ random: seededRandom(7) }).cells, maps[7].cells);
});

test("roughly 70% of the free cells get a block", () => {
    const free = maps[0].cells.length - [...maps[0].cells].filter((c) => c === WALL).length - safeCells().size;
    const avg = maps.reduce((n, m) => n + [...m.cells].filter((c) => c === BLOCK).length, 0) / maps.length;
    assert.ok(avg > free * 0.6 && avg < free * 0.8, `avg blocks ${avg} of ${free}`);
});

// cells hit by a bomb at (bx, by): the bomb cell + up to `range` cells each way, stopped by walls/blocks
function flameCells(map, bx, by, range) {
    const hit = new Set([`${bx},${by}`]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let i = 1; i <= range; i++) {
            const c = cellAt(map, bx + dx * i, by + dy * i);
            if (c === WALL) break;
            hit.add(`${bx + dx * i},${by + dy * i}`);
            if (c === BLOCK) break;
        }
    }
    return hit;
}

// empty cells reachable from (x, y) without walking through walls or blocks
function reachable(map, x, y) {
    const seen = new Set([`${x},${y}`]);
    const queue = [[x, y]];
    while (queue.length) {
        const [cx, cy] = queue.shift();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const key = `${cx + dx},${cy + dy}`;
            if (!seen.has(key) && cellAt(map, cx + dx, cy + dy) === EMPTY) {
                seen.add(key);
                queue.push([cx + dx, cy + dy]);
            }
        }
    }
    return seen;
}

test("every corner is survivable: drop a bomb on the spawn, a safe cell is reachable", () => {
    for (const m of maps) {
        for (const { x, y } of SPAWNS) {
            assert.equal(cellAt(m, x, y), EMPTY);
            const flame = flameCells(m, x, y, 1);
            const safe = [...reachable(m, x, y)].filter((c) => !flame.has(c));
            assert.ok(safe.length >= 2, `spawn ${x},${y}: no escape`);
        }
    }
});
