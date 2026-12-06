// The home screen's mini arena: the four characters run laps around the outer corridor,
// chasing each other. Same technique as the game: the rAF loop writes transform + data-dir
// on elements the framework drew (found after each render), no framework re-render.
import { onFrame } from "./loop.js";

const CELL = 44;
// the lap: corners of the outer corridor of the 9x9 mini board, clockwise
const LAP = [[1, 1], [7, 1], [7, 7], [1, 7]];
const SIDE = 6;                // cells per side
const LAP_CELLS = SIDE * 4;
const SPEED = 2.6;             // cells per second
let runners = [];
let t = 0;

export function findRunners(root) {
    runners = [...root.querySelectorAll(".mini-board .runner")];
}

// where a runner is after `d` cells along the lap, and which way it faces
function along(d) {
    const s = ((d % LAP_CELLS) + LAP_CELLS) % LAP_CELLS;
    const side = Math.floor(s / SIDE);
    const k = s - side * SIDE;
    const [ax, ay] = LAP[side];
    const [bx, by] = LAP[(side + 1) % 4];
    const x = ax + ((bx - ax) / SIDE) * k;
    const y = ay + ((by - ay) / SIDE) * k;
    const dir = ["right", "down", "left", "up"][side];
    return { x, y, dir };
}

onFrame((dt) => {
    if (runners.length === 0) return;
    t += (dt / 1000) * SPEED;
    for (const el of runners) {
        if (!el.isConnected) continue;
        const i = Number(el.dataset.lap);
        const { x, y, dir } = along(t + i * SIDE);
        el.style.transform = `translate3d(${x * CELL}px, ${y * CELL}px, 0) scale(.917)`;
        if (el.dataset.dir !== dir) el.dataset.dir = dir;
    }
});
