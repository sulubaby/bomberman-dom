// Client-side prediction for MY player: instant controls.
//
// Without it, a key press travels to the server, the server moves you on its next tick, the
// snapshot travels back and is drawn INTERP_DELAY_MS in the past: ~150 ms between pressing a
// key and seeing your pod move. That feels sluggish.
//
// With it, every frame we move our own pod right away with the SAME movement code the server
// uses (shared/movement.js) on our copy of the map and bombs. The server stays the referee:
//
//     key ──▶ predicted position (drawn now) ──┐
//      └────▶ INPUT ──▶ server ──▶ snapshot ───┴─▶ compare: small gap → ease towards the
//                                                   server; big gap (bomb in the way, respawn)
//                                                   → snap to the server's position
import { WALL, BLOCK } from "../shared/map.js";
import { movePlayer } from "../shared/movement.js";

const SNAP_DIST = 1.1;   // cells: further than this from the server and we jump to it
const EASE_IDLE = 14;    // per second: how fast we settle on the server's spot when standing still
const EASE_ACROSS = 10;  // per second: across-the-corridor correction while walking

export function createPredictor() {
    let me = null;        // { x, y, dir, speed, blockPass, bombPass, alive, ghost, lives }
    let server = null;    // the latest server copy of me
    let input = null;     // held direction
    let world = null;     // { cols, rows, cells: string, bombs: [{ id, x, y }] }
    let frozen = true;    // during the 3-2-1 intro
    let moving = false;
    const passable = new Set(); // bomb ids I may still walk off

    function isFree(cx, cy) {
        if (!world || cx < 0 || cy < 0 || cx >= world.cols || cy >= world.rows) return false;
        const cell = world.cells[cy * world.cols + cx];
        if (cell === WALL || (cell === BLOCK && !me.blockPass)) return false;
        if (me.bombPass) return true;
        const bomb = world.bombs.find((b) => b.x === cx && b.y === cy);
        return !bomb || passable.has(bomb.id);
    }

    const overlaps = (b) => Math.abs(me.x - b.x) < 1 && Math.abs(me.y - b.y) < 1;

    return {
        reset() {
            me = null;
            server = null;
            passable.clear();
            frozen = true;
        },
        setInput(dir) {
            input = dir;
        },
        setFrozen(f) {
            frozen = f;
        },
        setWorld(w) {
            const known = new Set(world ? world.bombs.map((b) => b.id) : []);
            world = w;
            // a new bomb under my feet: I may walk off it (same rule as the server)
            if (me) {
                for (const b of w.bombs) {
                    if (!known.has(b.id) && overlaps(b)) passable.add(b.id);
                }
            }
        },
        // my entry from a server snapshot
        onServer(p) {
            const jumped = !me || p.lives !== me.lives || p.alive !== me.alive || p.ghost !== me.ghost;
            server = p;
            if (jumped) {
                me = { ...p }; // first snapshot, lost a life (respawn), died or came back
                return;
            }
            Object.assign(me, {
                speed: p.speed, blockPass: p.blockPass, bombPass: p.bombPass,
                alive: p.alive, ghost: p.ghost, lives: p.lives,
            });
        },
        // advance my predicted position by dt ms; returns { x, y, dir, moving } or null
        frame(dt) {
            if (!me || !server) return null;
            const sec = Math.min(dt, 100) / 1000;
            moving = false;
            const canMove = (me.alive || me.ghost) && !frozen;
            if (canMove && input) {
                moving = movePlayer(me, input, sec, isFree);
                me.dir = input;
            }
            if (world) {
                for (const id of passable) {
                    const b = world.bombs.find((x) => x.id === id);
                    if (!b || !overlaps(b)) passable.delete(id);
                }
            }
            // reconcile with the server
            const ex = server.x - me.x;
            const ey = server.y - me.y;
            if (Math.abs(ex) > SNAP_DIST || Math.abs(ey) > SNAP_DIST || !canMove) {
                if (!canMove || Math.hypot(ex, ey) > SNAP_DIST) {
                    me.x = server.x;
                    me.y = server.y;
                }
            } else if (!input) {
                const k = Math.min(1, EASE_IDLE * sec);
                me.x += ex * k;
                me.y += ey * k;
            } else {
                // walking: the server lags a little behind along the corridor (that's expected),
                // but across it we should agree, so ease that axis in
                const k = Math.min(1, EASE_ACROSS * sec);
                if (input === "left" || input === "right") me.y += ey * k;
                else me.x += ex * k;
                // stuck while the server stopped (e.g. a bomb we didn't know about): give way
                if (!server.moving && Math.hypot(ex, ey) > 0.5) {
                    me.x += ex * k;
                    me.y += ey * k;
                }
            }
            return { x: me.x, y: me.y, dir: me.dir, moving: moving || Boolean(server.moving && input) };
        },
    };
}
