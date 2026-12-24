// How a player moves through the grid. Shared on purpose:
//   - the server (server/game.js) uses it to move everyone: it is the referee;
//   - the client (client/predict.js) runs the very same code for its OWN player the moment a key
//     is pressed, so the controls feel instant instead of waiting for the server's answer.
// Same code on both sides = the prediction almost never disagrees with the server.
//
// Positions are in cells: a player standing in the middle of cell (3, 5) is at x=3, y=5.

export const DIRS = {
    up: { dx: 0, dy: -1 },
    down: { dx: 0, dy: 1 },
    left: { dx: -1, dy: 0 },
    right: { dx: 1, dy: 0 },
};

export const round3 = (n) => Math.round(n * 1000) / 1000;

// Move player p (an object with x, y) `step` cells in direction (dx, dy).
//   isFree(cx, cy): can p step into that cell?
//   onBlocked(cx, cy): called with the cell that blocked a step (used for Bomb Push)
//
// Players walk along the corridors between pillars. To turn into a corridor you have to be
// lined up with it, which is hard to hit exactly, so the game helps ("corner sliding"):
// if the cell ahead is free, the player is first pulled onto the centre line of their row
// (or column), and whatever is left of the step moves them forward.
export function moveAlong(p, dx, dy, step, isFree, onBlocked = () => {}) {
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    const along = dx !== 0 ? "x" : "y";
    const across = dx !== 0 ? "y" : "x";
    const sign = dx !== 0 ? dx : dy;
    const cellAlong = dx !== 0 ? cx : cy;
    const cellAcross = dx !== 0 ? cy : cx;

    if (!isFree(cx + dx, cy + dy)) {
        onBlocked(cx + dx, cy + dy);
        // blocked ahead: you can still walk up to the centre of your own cell, no further
        const toCentre = cellAlong - p[along];
        if (Math.sign(toCentre) === sign) {
            p[along] += sign * Math.min(step, Math.abs(toCentre));
            return;
        }
        // ...but if you are a little to one side and THAT side has an open way ahead,
        // slide sideways towards it (you were nearly lined up with a corridor)
        const side = Math.sign(p[across] - cellAcross);
        if (side !== 0) {
            const sx = dx !== 0 ? cx : cx + side; // the neighbouring cell on that side
            const sy = dx !== 0 ? cy + side : cy;
            if (isFree(sx, sy) && isFree(sx + dx, sy + dy)) {
                p[across] += side * step;
            }
        }
        return;
    }

    // free ahead: line up first (corner sliding), then use the rest of the step to move on
    const off = cellAcross - p[across];
    if (Math.abs(off) > 1e-9) {
        const slide = Math.min(step, Math.abs(off));
        p[across] += Math.sign(off) * slide;
        step -= slide;
    }
    p[along] += sign * step;
}

// One movement tick for player p holding direction `dir`. Returns true if p moved.
export function movePlayer(p, dir, dtSec, isFree, onBlocked) {
    const { dx, dy } = DIRS[dir];
    const bx = p.x;
    const by = p.y;
    moveAlong(p, dx, dy, p.speed * dtSec, isFree, onBlocked);
    p.x = round3(p.x);
    p.y = round3(p.y);
    return p.x !== bx || p.y !== by;
}
