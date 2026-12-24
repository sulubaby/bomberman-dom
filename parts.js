// "What's in the box": the tiles, and a small board that runs server/game.js.
import { createGame } from "./game/server/game.js";
import * as C from "./game/shared/constants.js";
import { POWERUPS } from "./game/client/theme.js";
import { $, make, Board, PU_ORDER, powerIcon, keysOn, whileVisible, calm } from "./lib.js";

const s = (ms) => ms / 1000;
const TILES = [
    ["floor-c", "Floor", "A quiet circuit board. You walk here."],
    ["wall", "Insulator", "Cream porcelain. It never breaks, and it stops every arc."],
    ["coil-a", "Coil", `Copper wire on a spool. A blast breaks it, and ${C.POWERUP_CHANCE * 100}% of coils leave a power-up.`],
    ["rim", "Cabinet edge", "Dark steel around the whole board."],
    ["bomb", "Capacitor", `The bomb. It goes off after ${s(C.BOMB_FUSE_MS)} seconds and flashes just before.`],
    ["arc", "Arc", `The blast. It stays for ${s(C.FLAME_MS)} seconds and costs one life if you touch it.`],
    ["fuse", "Glass fuse", `A life. You start with ${C.LIVES} and can hold ${C.MAX_LIVES}.`],
];

const OPEN = ["#########", "#.......#", "#.#.#.#.#", "#.......#", "#.#.#.#.#", "#.......#", "#########"];
const withRow = (y, row) => OPEN.map((r, i) => (i === y ? row : r));
const go = (x, y) => ({ go: [x, y] });
const wait = (ms) => ({ wait: ms });
const BOMB = { bomb: true };
// what Fizz does on the board for each power-up
const DEMOS = {
    bombs: { at: [3, 1], plan: [go(3, 1), BOMB, go(5, 1), BOMB, go(7, 1), go(7, 3), wait(3200)], say: () => `You can have one more bomb on the board at the same time. You start with ${C.START_BOMBS}.` },
    flames: { at: [3, 1], map: withRow(3, "#...++..#"), plan: [go(3, 1), go(5, 1), BOMB, go(1, 1), wait(2600)], say: () => "The arc reaches one tile further in all four directions. The coil two tiles down is now in range." },
    speed: { at: [3, 1], plan: [go(7, 1), go(7, 5), go(1, 5), go(1, 1), go(7, 1)], say: () => `You start at ${C.BASE_SPEED} tiles a second. Each one adds ${C.SPEED_STEP}, up to ${C.MAX_SPEED}.` },
    oneUp: { at: [3, 1], plan: [go(3, 1), wait(700), BOMB, wait(3600)], say: () => `One more life, up to ${C.MAX_LIVES}. Fizz then wastes it: a hit sends you back to your corner, safe for ${s(C.RESPAWN_INVINCIBLE_MS)} seconds.` },
    bombPass: { at: [3, 1], plan: [go(5, 1), BOMB, go(7, 1), go(1, 1), wait(1800)], say: () => "Bombs normally block the way. With this you walk straight through them." },
    blockPass: { at: [3, 1], map: withRow(1, "#...++..#"), plan: [go(7, 1), go(3, 1), wait(400)], say: () => "You walk through coils. The porcelain walls still stop you." },
    detonator: { at: [3, 1], plan: [go(5, 1), BOMB, go(1, 1), wait(700), { det: true }, wait(900)], say: () => `Bombs wait for the E key, or go off by themselves after ${s(C.DETONATOR_FUSE_MS)} seconds.` },
    bombPush: { at: [3, 1], plan: [go(3, 1), BOMB, go(1, 1), { push: "right", ms: 420 }, go(1, 1), wait(2200)], say: () => `Walk into a bomb and it slides away, one tile every ${C.PUSH_CELL_MS} ms, until something stops it.` },
};

export function startParts() {
    $("tiles").append(...TILES.map(([cls, name, text]) => make("li", {}, make("i", { class: "tile " + cls }), make("div", {}, make("b", {}, name), make("p", {}, text)))));

    let game, board, plan, me, stepNo, clock, manual, kind, carry = 0;
    const old = {}; // the numbers shown under the board
    const setInput = (d) => game.setInput(1, d);

    function show(type) {
        kind = type;
        const demo = DEMOS[type];
        const rows = demo.map || OPEN;
        const map = { cols: rows[0].length, rows: rows.length, cells: rows.join("") };
        board?.watch.disconnect();
        board = null;
        game = createGame([{ id: 1, nickname: "Fizz", slot: 0 }, { id: 2, nickname: "nobody", slot: 1 }], {
            map, autoStart: false, random: () => 1, onEnd() {}, // random 1: coils leave nothing here
            send: (_, state) => board && draw(state),
        });
        // a round needs a second player: this one waits inside the cabinet edge, out of reach
        Object.assign(game.player(2), { x: 0, y: 0 });
        me = game.player(1);
        game.dropPowerup(...demo.at, type);
        const b = new Board($("pu-board"), map, { max: 56 });
        b.player(1, "fizz");
        board = b;
        plan = demo.plan;
        stepNo = 0;
        clock = 0;
        manual = false;
        Object.assign(old, { Bombs: C.START_BOMBS, Reach: C.START_RANGE, Speed: C.BASE_SPEED, Lives: C.LIVES });
        $("pu-stats").replaceChildren();
        draw(game.snapshot());
        $("pu-text").replaceChildren(make("b", {}, POWERUPS[type].label + ". "), demo.say());
        $("pu-list").querySelectorAll("button").forEach((el) => el.setAttribute("aria-pressed", el.dataset.type === type));
    }

    function draw(state) {
        board.apply(state);
        const p = state.players[0];
        board.move(1, p.x, p.y, p.dir, p.moving, p.invincible || !p.alive);
        for (const [i, b] of game.bombs().entries()) board.layers.bombs.children[i]?.classList.toggle("hot", b.fuseMs < 900);
        const now = { Bombs: p.bombs, Reach: p.range, Speed: p.speed, Lives: Math.max(0, p.lives) };
        for (const k in now) if (old[k] !== now[k] || !$("pu-stats").childElementCount) {
            const changed = old[k] !== now[k];
            old[k] = now[k];
            $("pu-stats").replaceChildren(...Object.entries(now).map(([n, v]) => make("div", {}, make("dt", {}, n), make("dd", { class: changed ? (n === k ? "new" : "") : "" }, String(v)))));
        }
    }

    // follow the plan: walk to a tile in a straight line, wait, drop a bomb...
    function act(ms) {
        const step = plan[stepNo];
        if (manual || !step) return;
        clock += ms;
        const next = () => { stepNo++; clock = 0; setInput(null); };
        if (step.go) {
            const dx = step.go[0] - me.x, dy = step.go[1] - me.y;
            if (Math.abs(dx) < 0.12 && Math.abs(dy) < 0.12) next();
            else setInput(Math.abs(dx) >= 0.12 ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
        } else if (step.push) { setInput(step.push); if (clock > step.ms) next(); }
        else if (step.wait) { if (clock > step.wait) next(); }
        else { if (step.bomb) game.placeBomb(1); else game.detonate(1); next(); }
    }

    $("pu-list").append(...PU_ORDER.map((t) => make("button", { "data-type": t, onclick: () => show(t) }, powerIcon(t), make("span", {}, POWERUPS[t].label))));
    show("bombs");
    if (calm) manual = true; // nothing moves until a power-up is chosen
    const TICK = 1000 / C.TICK_RATE;
    whileVisible($("pu-board"), (dt) => {
        carry = Math.min(carry + dt, 200);
        while (carry >= TICK) {
            carry -= TICK;
            act(TICK);
            game.step(TICK);
            if (!me.alive) show(kind);
        }
    });
    keysOn($("pu-board"), {
        dir: (d) => { if (d) manual = true; if (manual) setInput(d); },
        key(code, repeat) {
            if (code !== "Space" && code !== "KeyE") return false;
            manual = true;
            if (!repeat) code === "Space" ? game.placeBomb(1) : game.detonate(1);
            return true;
        },
    });
}
