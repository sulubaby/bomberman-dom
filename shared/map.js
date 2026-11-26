// The map format, shared by server and client.
//
// A map is { cols, rows, cells } where `cells` is a string with one character per cell,
// row by row (index = y * cols + x):
//   "#" wall  (never destroyed, always in the same place)
//   "+" block (destroyed by bombs, placed randomly each game)
//   "." empty floor
import { MAP_COLS, MAP_ROWS } from "./constants.js";

export const WALL = "#";
export const BLOCK = "+";
export const EMPTY = ".";

// starting corner of each player slot (0-3): top-left, top-right, bottom-left, bottom-right
export const SPAWNS = [
    { x: 1, y: 1 },
    { x: MAP_COLS - 2, y: 1 },
    { x: 1, y: MAP_ROWS - 2 },
    { x: MAP_COLS - 2, y: MAP_ROWS - 2 },
];

// Walls: the border, plus every cell where x and y are both even (the classic pillar grid).
export function isFixedWall(x, y, cols = MAP_COLS, rows = MAP_ROWS) {
    return x === 0 || y === 0 || x === cols - 1 || y === rows - 1 || (x % 2 === 0 && y % 2 === 0);
}

export function cellAt(map, x, y) {
    if (x < 0 || y < 0 || x >= map.cols || y >= map.rows) return WALL;
    return map.cells[y * map.cols + x];
}
