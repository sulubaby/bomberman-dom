// Builds the map for one game: fixed walls + random destructible blocks.
// The corners where players start are always kept clear (see safeCells).
import { MAP_COLS, MAP_ROWS } from "../shared/constants.js";
import { WALL, BLOCK, EMPTY, SPAWNS, isFixedWall } from "../shared/map.js";

export const BLOCK_DENSITY = 0.7; // chance that a free (non-safe) cell gets a block

// A small seeded random generator (mulberry32), so tests can ask for the same map twice.
export function seededRandom(seed) {
    let a = seed >>> 0;
    return function random() {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Cells that must stay empty: each spawn plus the 2 cells next to it along both corridors.
//
//   # # # # #          S = spawn, o = kept clear.
//   # S o o .          A player who drops a bomb on S (range 1) can walk 2 cells away,
//   # o # . #          out of the flame, in either direction.
//   # o . . .
export function safeCells(cols = MAP_COLS, rows = MAP_ROWS) {
    const safe = new Set();
    for (const { x, y } of SPAWNS) {
        const dx = x === 1 ? 1 : -1; // towards the middle of the map
        const dy = y === 1 ? 1 : -1;
        for (const [cx, cy] of [[x, y], [x + dx, y], [x + 2 * dx, y], [x, y + dy], [x, y + 2 * dy]]) {
            safe.add(cy * cols + cx);
        }
    }
    return safe;
}

export function generateMap({ random = Math.random, density = BLOCK_DENSITY, cols = MAP_COLS, rows = MAP_ROWS } = {}) {
    const safe = safeCells(cols, rows);
    let cells = "";
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            if (isFixedWall(x, y, cols, rows)) cells += WALL;
            else if (safe.has(y * cols + x)) cells += EMPTY;
            else cells += random() < density ? BLOCK : EMPTY;
        }
    }
    return { cols, rows, cells };
}
