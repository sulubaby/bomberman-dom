// "The workbench": build a map, set off chains, watch the robot think, break coils by the hundred.
import * as C from "./game/shared/constants.js";
import { WALL, BLOCK, isFixedWall, SPAWNS } from "./game/shared/map.js";
import { createGame } from "./game/server/game.js";
import { createBot, BOT_THINK_MS } from "./game/server/bot.js";
import { generateMap, seededRandom, safeCells } from "./game/server/map.js";
import { POWERUPS } from "./game/client/theme.js";
import { $, make, Board, PU_ORDER, powerIcon, keysOn, holdButton, whileVisible, button, check, slider, choice, tilePicker, codeLink, light } from "./lib.js";
import { blastTiles } from "./look.js";

const TICK = 1000 / C.TICK_RATE;
const dangerMark = (t) => make("b", { class: "danger" + (t.coil ? " coil" : "") });
const parked = { x: 0, y: 0 }; // inside the edge of the cabinet, where no fire reaches

const BENCH = [
    { id: "chain", title: "Chain reactions", files: ["server/game.js#explode"], demo: chainDemo,
        text: ["Click the floor to set bombs, then light the first one. If the fire of a bomb touches another, that one goes off too, even with seconds left on its fuse.",
            "The numbers show the order in which the server worked through them. In a real round all of this happens inside one tick. Here you can slow it down.",
            "Coils only leave a power-up after the whole chain is done. Otherwise the same fire would burn it."] },
    { id: "map", title: "Build a map and walk it", files: ["server/map.js#generateMap", "shared/movement.js#moveAlong"], demo: mapDemo,
        text: ["Every map grows from a number, the seed. The same seed gives the same coils, which makes it possible to test the game.",
            "The walls stand on every second tile and never move. Each corner keeps five tiles free, so a first bomb can't trap you.",
            "Click a tile to add or remove a coil. Then walk Fizz to the glowing socket in the far corner. Bombs work too.",
            "Turn a little too early at a corner and watch: the game slides you into line, so you don't get stuck on edges."] },
    { id: "robot", title: "Inside Breaker's head", files: ["server/bot.js#think", "server/bot.js#firstStepTo"], demo: robotDemo,
        text: [`Breaker thinks every ${BOT_THINK_MS} milliseconds. First question: will my tile be hit? If yes, it runs to the nearest safe one.`,
            "To find it, the robot searches outward like water on a floor. The numbers are the steps to each tile. The bright line is the shortest way.",
            "Click a tile to drop a bomb there and see the plan change. Breaker also lays its own bombs, but only if it can still get away."] },
    { id: "luck", title: "What's in the coils?", files: ["server/game.js#maybeDropPowerup", "shared/constants.js"], demo: luckDemo,
        text: [`Each broken coil rolls a dice. In ${C.POWERUP_CHANCE * 100} of 100 cases it leaves something.`,
            "Then a second dice picks what. The three basic power-ups are in the bag three times each, the five special ones only once.",
            "With a few coils anything can happen. Break some thousands and the bars settle down."] },
];
export function startBench() {
    for (const t of BENCH) {
        const demo = make("div", { class: "demo" });
        $("bench-list").append(make("article", { class: "topic", id: t.id },
            make("div", { class: "topic-text" }, make("h3", {}, t.title), t.text.map((p) => make("p", {}, p)),
                make("p", { class: "file" }, "Code: ", t.files.map((f, i) => [i ? ", " : "", codeLink(f)]).flat())), demo));
        t.demo(demo);
    }
}

// ---------- chains ----------
function chainDemo(box) {
    const host = make("div", { class: "board-box", tabindex: "0", role: "application", "aria-label": "Board for bombs. Click a tile, or move with the arrow keys and press Enter." });
    const read = make("p", { class: "readout", "aria-live": "polite" });
    let map, board, seed = 3, bombs = [], range = 2, slow = true, busy = 0;
    const cols = 15, rows = 11;
    function fresh() {
        busy++;
        map = generateMap({ random: seededRandom(seed), density: 0.18, cols, rows });
        board?.watch.disconnect();
        board = new Board(host, map, { max: 44, sheets: ["marks", "powerups", "bombs", "flames", "notes"] });
        bombs = [];
        // a first chain to play with
        for (const [x, y] of [[1, 1], [3, 1], [3, 3], [5, 3], [5, 5]]) if (map.cells[y * cols + x] !== WALL) { board.setCell(y * cols + x, "."); bombs.push({ x, y }); }
        for (const [x, y] of [[2, 1], [3, 2], [4, 3], [5, 4]]) board.setCell(y * cols + x, ".");
        draw();
        boom.disabled = false;
        read.textContent = "Five bombs are set. Light the first one, or add your own.";
    }
    function draw() {
        board.fill("bombs", bombs, () => make("b", { class: "bomb" }));
        board.fill("marks", blastTiles(map, board.cells, bombs.map((b) => ({ ...b, range }))), dangerMark);
        board.fill("notes", bombs.slice(0, 1), () => make("b", { class: "num first" }, "1"));
    }
    function toggle(x, y) {
        if (boom.disabled) return;
        const i = y * cols + x;
        if (board.cells[i] === WALL) return;
        if (board.cells[i] === BLOCK) board.setCell(i, ".");
        else {
            const at = bombs.findIndex((b) => b.x === x && b.y === y);
            if (at >= 0) bombs.splice(at, 1);
            else if (bombs.length < 40) bombs.push({ x, y });
        }
        draw();
        read.textContent = bombs.length ? `${bombs.length} ${bombs.length === 1 ? "bomb" : "bombs"}. Number 1 goes off first.` : "No bombs yet. Click the floor.";
    }
    async function explode() {
        if (!bombs.length) return;
        const mine = ++busy;
        boom.disabled = true;
        // hand the board to the real game, light bomb 1 and read back what happened
        let events = [];
        const game = createGame([{ id: 1, nickname: "you", slot: 0 }, { id: 2, nickname: "nobody", slot: 1 }], {
            map: { cols, rows, cells: board.cells.join("") }, autoStart: false, random: () => 1, onEnd() {}, suddenDeathMs: Infinity,
            send: (_, s) => { events.push(...(s.events || [])); },
        });
        const me = game.player(1);
        Object.assign(game.player(2), parked);
        Object.assign(me, { maxBombs: 99, range });
        for (const b of bombs) { me.x = b.x; me.y = b.y; game.placeBomb(1); }
        Object.assign(me, parked);
        game.bombs()[0].fuseMs = 1;
        events = [];
        game.step(TICK);
        let n = 0, coils = 0, broken = [];
        const nums = [];
        board.fill("notes", [], () => null);
        board.fill("marks", [], () => null);
        for (const e of events) {
            if (e.e === "crate") { broken.push(e); coils++; continue; }
            if (e.e !== "boom") continue;
            n++;
            const fire = blastTiles(map, board.cells, [{ x: e.x, y: e.y, range }]);
            for (const c of broken) board.setCell(c.y * cols + c.x, ".");
            broken = [];
            bombs = bombs.filter((b) => b.x !== e.x || b.y !== e.y);
            board.fill("bombs", bombs, () => make("b", { class: "bomb hot" }));
            board.apply({ flames: fire });
            nums.push({ x: e.x, y: e.y, n });
            board.fill("notes", nums, (o) => make("b", { class: "num" }, String(o.n)));
            read.textContent = `Bomb ${n} goes off.`;
            if (slow) { await new Promise((r) => setTimeout(r, 420)); if (mine !== busy) return; }
        }
        await new Promise((r) => setTimeout(r, C.FLAME_MS));
        if (mine !== busy) return;
        board.apply({ flames: [] });
        read.textContent = `${n === 1 ? "One bomb, no chain" : `A chain of ${n} bombs`}, ${coils} ${coils === 1 ? "coil" : "coils"} broken${bombs.length ? `. ${bombs.length} out of reach` : ""}.`;
        if (n >= 5) light("chain");
        setTimeout(() => { if (mine === busy) { boom.disabled = false; draw(); } }, 900);
    }
    const boom = make("button", { class: "btn", onclick: explode }, "Light bomb 1");
    box.append(host, read, slider("Reach of every bomb", { id: "chain-range", min: 1, max: 6, step: 1, value: range, show: (v) => `${v} ${v === 1 ? "tile" : "tiles"}`, oninput: (v) => { range = v; if (!boom.disabled) draw(); } }),
        make("div", { class: "row" }, boom, button("Clear the bombs", () => { if (!boom.disabled) { bombs = []; draw(); read.textContent = "Click the floor to set a bomb."; } }), button("New board", () => { seed++; fresh(); })),
        check("Slow motion", true, (on) => { slow = on; }));
    tilePicker(host, () => board, toggle, { x: 7, y: 5 });
    fresh();
}

// ---------- the map ----------
function mapDemo(box) {
    const host = make("div", { class: "board-box", tabindex: "0", role: "application", "aria-label": "Your map. Arrow keys walk Fizz, Space drops a bomb." });
    const read = make("p", { class: "readout", "aria-live": "polite" });
    let seed = 7, density = 70, map, board, game, me, safe = true, hitbox = false, won = false, carry = 0;
    const goal = SPAWNS[3];
    function start(cells, at) {
        map = { cols: C.MAP_COLS, rows: C.MAP_ROWS, cells };
        game = createGame([{ id: 1, nickname: "Fizz", slot: 0 }, { id: 2, nickname: "nobody", slot: 1 }], { map, autoStart: false, onEnd() {}, suddenDeathMs: Infinity, send: (_, s) => draw(s) });
        Object.assign(game.player(2), parked);
        me = game.player(1);
        Object.assign(me, at || {}, { lives: 99, maxBombs: 3, range: 2 });
        board?.watch.disconnect();
        board = new Board(host, map, { max: 44, sheets: ["safe", "goal", "powerups", "bombs", "flames", "players", "notes"] });
        board.player(1, "fizz");
        board.fill("goal", [goal], () => make("b", { class: "socket" }));
        marks();
        draw(game.snapshot());
    }
    function grow() {
        won = false;
        start(generateMap({ random: seededRandom(seed), density: density / 100 }).cells);
        say();
    }
    const say = () => { const n = [...map.cells].filter((c) => c === BLOCK).length; read.textContent = `Seed ${seed}: ${n} coils. ${won ? "Fizz is plugged in." : "Fizz needs to get to the socket."}`; };
    const marks = () => board.fill("safe", safe ? [...safeCells()].map((i) => ({ x: i % map.cols, y: Math.floor(i / map.cols) })) : [], () => make("b", { class: "safe" }));
    function draw(s) {
        board.apply(s);
        const p = s.players[0];
        board.move(1, p.x, p.y, p.dir, p.moving, p.invincible);
        board.fill("notes", hitbox ? [{ x: p.x, y: p.y }, { x: Math.round(p.x), y: Math.round(p.y) }] : [], () => make("b", { class: "hit" }));
        if (!won && Math.abs(p.x - goal.x) < 0.3 && Math.abs(p.y - goal.y) < 0.3) { won = true; say(); light("map"); board.players.get(1).firstChild.animate([{ translate: "0 0" }, { translate: "0 -30%" }, { translate: "0 0" }], { duration: 320, iterations: 3 }); }
    }
    host.addEventListener("click", (e) => {
        const t = board.tileAt(e);
        if (!t || isFixedWall(t.x, t.y)) return;
        if (Math.abs(t.x - me.x) < 1 && Math.abs(t.y - me.y) < 1) return;
        const cells = [...board.cells], i = t.y * map.cols + t.x;
        cells[i] = cells[i] === BLOCK ? "." : BLOCK;
        start(cells.join(""), { x: me.x, y: me.y, dir: me.dir });
        say();
    });
    keysOn(host, { dir: (d) => game.setInput(1, d), key: (code, repeat) => { if (code !== "Space") return false; if (!repeat) game.placeBomb(1); return true; } });
    const pad = make("div", { class: "row pads" }, ["left", "up", "down", "right"].map((d) => { const b = make("button", { class: "key " + d, "aria-label": `Walk ${d}` }, make("i")); holdButton(b, (on) => game.setInput(1, on ? d : null)); return b; }),
        button("Bomb", () => game.placeBomb(1)));
    box.append(host, read, pad,
        slider("Seed", { id: "map-seed", min: 1, max: 99, step: 1, value: seed, oninput: (v) => { seed = v; grow(); } }),
        slider("Coils", { id: "map-density", min: 0, max: 100, step: 5, value: density, show: (v) => (v === 70 ? "70%, as in the game" : `${v}%`), oninput: (v) => { density = v; grow(); } }),
        make("div", { class: "checks" }, check("Show the safe corners", true, (on) => { safe = on; marks(); }), check("Show the exact position", false, (on) => { hitbox = on; })));
    grow();
    whileVisible(host, (dt) => { for (carry = Math.min(carry + dt, 200); carry >= TICK; carry -= TICK) game.step(TICK); });
}

// ---------- the robot ----------
function robotDemo(box) {
    const host = make("div", { class: "board-box", tabindex: "0", role: "application", "aria-label": "Breaker's board. Click a tile to drop a bomb, or move with the arrow keys and press Enter." });
    const read = make("p", { class: "readout robot-say", "aria-live": "off" });
    const { dangerCells } = createBot();
    let map, board, game, bot, seed = 11, speed = 0.5, carry = 0, clock = 0, numbers = true, wait = 0, chased = false, key = "";
    const STEPS = [[0, -1], [0, 1], [-1, 0], [1, 0]]; // the same order as in bot.js
    function fresh() {
        seed++;
        wait = 0;
        chased = false;
        map = generateMap({ random: seededRandom(seed), density: 0.4 });
        game = createGame([{ id: 1, nickname: "hand", slot: 0, team: 0 }, { id: -1, nickname: "Breaker", slot: 3, team: 1, bot: true }], { map, autoStart: false, onEnd() { wait = 1200; }, suddenDeathMs: Infinity, send: (_, s) => draw(s) });
        Object.assign(game.player(1), parked, { maxBombs: 12, range: 2, lives: 99 });
        bot = game.player(-1);
        board?.watch.disconnect();
        board = new Board(host, map, { max: 44, sheets: ["marks", "way", "powerups", "bombs", "flames", "players", "notes"] });
        board.player(-1, "breaker");
        key = "";
        draw(game.snapshot());
    }
    // the same search as firstStepTo() in bot.js, but it keeps the distance to every tile
    function search(x, y, blocked) {
        const from = y * map.cols + x;
        const dist = new Map([[from, 0]]), back = new Map(), queue = [from];
        for (const i of queue) {
            const cx = i % map.cols, cy = Math.floor(i / map.cols);
            for (const [dx, dy] of STEPS) {
                const n = (cy + dy) * map.cols + cx + dx;
                if (dist.has(n) || board.cells[n] !== "." || game.bombs().some((b) => b.y * map.cols + b.x === n) || blocked?.has(n)) continue;
                dist.set(n, dist.get(i) + 1);
                back.set(n, i);
                queue.push(n);
            }
        }
        return { dist, back, queue };
    }
    function think() {
        const x = Math.round(bot.x), y = Math.round(bot.y), here = y * map.cols + x;
        const cell = (cx, cy) => board.cells[cy * map.cols + cx] ?? WALL;
        const burning = new Set([...board.cells.keys()].filter((i) => game.hasFlame(i % map.cols, Math.floor(i / map.cols))));
        const danger = dangerCells({ cols: map.cols, flames: burning, cell }, game.bombs());
        const inDanger = danger.has(here);
        const s = search(x, y, inDanger ? burning : danger);
        const byCoil = (i) => STEPS.some(([dx, dy]) => cell((i % map.cols) + dx, Math.floor(i / map.cols) + dy) === BLOCK);
        const others = s.queue.slice(1);
        const power = others.find((i) => game.powerupAt(i % map.cols, Math.floor(i / map.cols)));
        const target = inDanger ? others.find((i) => !danger.has(i)) : power ?? others.find(byCoil);
        const steps = s.dist.get(target);
        const say = inDanger ? (target === undefined ? "My tile will be hit and I see no way out!" : `My tile will be hit. The nearest safe one is ${steps} ${steps === 1 ? "step" : "steps"} away.`)
            : power !== undefined ? `I am safe. There is a power-up ${steps} ${steps === 1 ? "step" : "steps"} away.`
            : byCoil(here) && game.bombs().some((b) => b.owner === -1) ? "I am safe. My own bomb has to go off first."
            : target !== undefined ? `I am safe. The next coil is ${steps} ${steps === 1 ? "step" : "steps"} away.` : "I am safe, and nothing is in reach. I wait.";
        if (inDanger && game.bombs().some((b) => b.owner === 1)) chased = true;
        if (chased && !inDanger && bot.alive && !bot.invincibleMs) light("robot");
        const now = [here, target, [...danger].join(), [...s.dist.keys()].length, numbers].join("|");
        if (now === key) return;
        key = now;
        read.textContent = say;
        read.classList.toggle("alarm", inDanger);
        const at = (i) => ({ x: i % map.cols, y: Math.floor(i / map.cols), i, coil: board.cells[i] === BLOCK });
        board.fill("marks", [...danger].map(at), dangerMark);
        const way = [];
        for (let i = target; i !== undefined && i !== here; i = s.back.get(i)) way.push(i);
        board.fill("way", way.map(at), () => make("b", { class: "path" }));
        board.fill("notes", numbers ? others.filter((i) => s.dist.get(i) < 13).map(at) : [], (o) => make("b", { class: "step" }, String(s.dist.get(o.i))));
    }
    function draw(s) {
        board.apply(s);
        const p = s.players[1];
        board.move(-1, p.x, p.y, p.dir, p.moving, p.invincible);
        for (const [i, b] of game.bombs().entries()) board.layers.bombs.children[i]?.classList.toggle("hot", b.fuseMs < 900);
    }
    const hand = (x, y) => {
        if (board.cells[y * map.cols + x] !== ".") return;
        const me = game.player(1);
        Object.assign(me, { x, y });
        game.placeBomb(1);
        Object.assign(me, parked);
        draw(game.snapshot());
        key = "";
        think();
    };
    box.append(host, read, choice("Speed", [[0, "Pause"], [0.25, "Slow"], [0.5, "Half speed"], [1, "Real speed"]], speed, (v) => { speed = v; }),
        make("div", { class: "row" }, button("New board", fresh), check("Show the steps", true, (on) => { numbers = on; key = ""; think(); })));
    tilePicker(host, () => board, hand, { x: 11, y: 11 });
    fresh();
    whileVisible(host, (dt) => {
        if (wait > 0 && (wait -= dt) <= 0) fresh();
        for (carry = Math.min(carry + dt * speed, 200); carry >= TICK; carry -= TICK) { game.step(TICK); clock += TICK; }
        if (clock >= BOT_THINK_MS / 2) { clock = 0; think(); }
        if (!board.cells.includes(BLOCK) && !wait) wait = 2500;
    });
}

// ---------- luck ----------
function luckDemo(box) {
    let coils = 0, got = {};
    const total = C.POWERUP_POOL.length;
    const share = (t) => (C.POWERUP_CHANCE * C.POWERUP_POOL.filter((p) => p === t).length) / total;
    const top = Math.max(...PU_ORDER.map(share)) * 1.6;
    const rows = PU_ORDER.map((t) => make("li", {}, powerIcon(t), make("span", {}, POWERUPS[t].label), make("div", { class: "luck-bar" }, make("i"), make("u", { style: `left:${(share(t) / top) * 100}%` })), make("b", {}, "0")));
    const read = make("p", { class: "readout", "aria-live": "polite" });
    function draw() {
        PU_ORDER.forEach((t, i) => {
            const n = got[t] || 0;
            rows[i].querySelector(".luck-bar i").style.transform = `scaleX(${coils ? Math.min(1, n / coils / top) : 0})`;
            rows[i].lastChild.textContent = n.toLocaleString("en");
        });
        const sum = Object.values(got).reduce((a, b) => a + b, 0);
        read.textContent = coils ? `${coils.toLocaleString("en")} coils broken, ${sum.toLocaleString("en")} power-ups found. That is ${((sum / coils) * 100).toFixed(1)}%.` : "No coils broken yet.";
    }
    const smash = (n) => { for (let i = 0; i < n; i++) if (Math.random() < C.POWERUP_CHANCE) { const t = C.POWERUP_POOL[Math.floor(Math.random() * total)]; got[t] = (got[t] || 0) + 1; } coils += n; draw(); };
    box.append(read, make("ul", { class: "luck" }, rows), make("div", { class: "row" }, button("Break 10 coils", () => smash(10)), button("Break 1,000", () => smash(1000)), button("Start over", () => { coils = 0; got = {}; draw(); })),
        make("p", { class: "small" }, "The white line is what you can expect in the long run."));
    smash(100);
}
