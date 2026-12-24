// The computer player for Solo / Co-op mode (bonus M1).
//
// It "thinks" a few times per second, looking only at the grid (cell by cell):
//
//   1. DANGER: which cells will be hit by flames (every bomb on the map + flames burning now)?
//   2. If my cell is in danger → walk the shortest path to the nearest safe cell.
//   3. Else, if a human is in my blast line, or I'm next to a block → drop a bomb,
//      but only if I can still reach a safe cell afterwards (checked by pretending the bomb is there).
//   4. Else → walk towards the nearest human (or block, or power-up), never stepping into danger.
//
// It returns the same things a human sends: a direction to hold, and "drop a bomb now".
import { EMPTY, WALL, BLOCK } from "../shared/map.js";

const STEPS = [
    { dir: "up", dx: 0, dy: -1 },
    { dir: "down", dx: 0, dy: 1 },
    { dir: "left", dx: -1, dy: 0 },
    { dir: "right", dx: 1, dy: 0 },
];

export const BOT_THINK_MS = 120; // a human-like reaction time

// world: { cols, rows, cell(x, y), bombs: [{x, y, range}], flames: Set(index), players, powerups: Map }
export function createBot() {
    let sinceThink = BOT_THINK_MS;
    let lastDir = null;

    // cells that flames from these bombs will cover
    function dangerCells(world, bombs) {
        const danger = new Set(world.flames);
        for (const b of bombs) {
            danger.add(b.y * world.cols + b.x);
            for (const { dx, dy } of STEPS) {
                for (let n = 1; n <= b.range; n++) {
                    const x = b.x + dx * n;
                    const y = b.y + dy * n;
                    const c = world.cell(x, y);
                    if (c === WALL) break;
                    danger.add(y * world.cols + x);
                    if (c === BLOCK) break;
                }
            }
        }
        return danger;
    }

    // breadth-first search from (sx, sy) over walkable cells; returns the first step of the
    // shortest path to a cell where goal(x, y) is true, or null
    function firstStepTo(world, sx, sy, goal, { avoid = null, bombs = world.bombs } = {}) {
        const start = sy * world.cols + sx;
        const seen = new Map([[start, null]]); // cell -> first step taken to get there
        const queue = [[sx, sy]];
        while (queue.length) {
            const [x, y] = queue.shift();
            const i = y * world.cols + x;
            if (i !== start && goal(x, y)) return seen.get(i);
            for (const s of STEPS) {
                const nx = x + s.dx;
                const ny = y + s.dy;
                const ni = ny * world.cols + nx;
                if (seen.has(ni) || world.cell(nx, ny) !== EMPTY) continue;
                if (bombs.some((b) => b.x === nx && b.y === ny)) continue;
                if (avoid && avoid.has(ni)) continue;
                seen.set(ni, seen.get(i) || s.dir);
                queue.push([nx, ny]);
            }
        }
        return null;
    }

    const isSafe = (world, danger) => (x, y) => !danger.has(y * world.cols + x);

    function think(me, world) {
        const x = Math.round(me.x);
        const y = Math.round(me.y);
        const here = y * world.cols + x;
        const danger = dangerCells(world, world.bombs);
        const humans = world.players.filter((p) => p.alive && p.id !== me.id && p.team !== me.team);

        // 1-2. in danger: run (flames burning right now are walls for the path)
        if (danger.has(here)) {
            const dir = firstStepTo(world, x, y, isSafe(world, danger), { avoid: world.flames });
            return { dir, bomb: false };
        }

        // 3. drop a bomb?
        const inLine = humans.some((h) => {
            const hx = Math.round(h.x);
            const hy = Math.round(h.y);
            if (hx !== x && hy !== y) return false;
            const dist = Math.abs(hx - x) + Math.abs(hy - y);
            if (dist > me.range) return false;
            // nothing solid in between
            const dx = Math.sign(hx - x);
            const dy = Math.sign(hy - y);
            for (let n = 1; n < dist; n++) {
                if (world.cell(x + dx * n, y + dy * n) !== EMPTY) return false;
            }
            return true;
        });
        const nextToBlock = STEPS.some((s) => world.cell(x + s.dx, y + s.dy) === BLOCK);
        const myBombs = world.bombs.filter((b) => b.owner === me.id).length;
        if ((inLine || nextToBlock) && myBombs < me.maxBombs && !world.bombs.some((b) => b.x === x && b.y === y)) {
            const pretend = [...world.bombs, { x, y, range: me.range }];
            const after = dangerCells(world, pretend);
            const escape = firstStepTo(world, x, y, isSafe(world, after), { avoid: danger, bombs: world.bombs });
            if (escape) return { dir: escape, bomb: true };
        }

        // 4. go somewhere useful, without walking into danger
        const goals = [
            // a cell next to a human
            (gx, gy) => humans.some((h) => Math.abs(Math.round(h.x) - gx) + Math.abs(Math.round(h.y) - gy) <= 1),
            // a power-up
            (gx, gy) => world.powerups.has(gy * world.cols + gx),
            // a cell next to a block
            (gx, gy) => STEPS.some((s) => world.cell(gx + s.dx, gy + s.dy) === BLOCK),
        ];
        for (const goal of goals) {
            const dir = firstStepTo(world, x, y, goal, { avoid: danger });
            if (dir) return { dir, bomb: false };
        }
        return { dir: null, bomb: false };
    }

    return {
        // called every tick; returns { dir, bomb } (dir may be the same as before)
        update(me, world, ms) {
            sinceThink += ms;
            if (sinceThink < BOT_THINK_MS) return { dir: lastDir, bomb: false };
            sinceThink = 0;
            const { dir, bomb } = think(me, world);
            lastDir = dir;
            return { dir, bomb };
        },
        dangerCells, // exported for tests
    };
}
