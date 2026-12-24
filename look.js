// "Look inside": the board as a stack of sheets, pictures with numbers on them, before and after, and the flip book.
import * as C from "./game/shared/constants.js";
import { spiralOrder, isFixedWall, WALL } from "./game/shared/map.js";
import { createGame } from "./game/server/game.js";
import { createBot } from "./game/server/bot.js";
import { $, make, Board, sprite, setSprite, whileVisible, calm, button, check, slider, choice, codeLink, codeBox, light } from "./lib.js";

const TICK = 1000 / C.TICK_RATE;
const NAMES = ["fizz", "prong", "cell", "ding"];
const { dangerCells } = createBot();

// the tiles these bombs will hit, worked out by the bot's own function
export function blastTiles(map, cells, bombs) {
    const world = { cols: map.cols, flames: new Set(), cell: (x, y) => cells[y * map.cols + x] ?? WALL };
    return [...dangerCells(world, bombs)].map((i) => ({ x: i % map.cols, y: Math.floor(i / map.cols), coil: cells[i] === "+" }));
}

// ---------- a round that plays itself: four robots on the real server/game.js ----------
export function liveRound({ onNew, onState }) {
    let game, rest = 0, carry = 0;
    function fresh() {
        rest = 0;
        game = createGame(NAMES.map((nickname, slot) => ({ id: slot + 1, nickname, slot, team: slot, bot: true })), {
            autoStart: false, onEnd() { rest = 1800; }, send: (_, s) => onState(s, game),
        });
        onNew(game);
    }
    return {
        fresh,
        // returns after running as many ticks as fit in dt
        run(dt) {
            if (rest > 0) { rest -= dt; if (rest <= 0) fresh(); return; }
            for (carry = Math.min(carry + dt, 200); carry >= TICK && !rest; carry -= TICK) game.step(TICK);
        },
    };
}

// ---------- 1. the stack ----------
const SHEETS = [
    { name: "ground", title: "Tiles", what: "Every tile of the floor, the walls and the coils is an element. They are made once, when the round starts, and hardly ever change again.", code: "client/views/game.js#boardView" },
    { name: "marks", title: "Blast warnings", what: "Marks on every tile a bomb is about to hit. They can be switched off in the settings, and then this sheet stays empty.", code: "client/main.js#dangerCells" },
    { name: "closing", title: "Closing walls", what: "In sudden death the next three tiles that turn into wall are marked here. Until then it is empty.", code: "client/main.js#closingCells" },
    { name: "powerups", title: "Power-ups", what: "What the broken coils leave behind. Each one is a single element that shows one square of a shared picture.", code: "server/game.js#maybeDropPowerup" },
    { name: "flames", title: "Electric arcs", what: "The explosions. For each tile the game looks at the neighbours and picks the piece that fits: a middle, a line or a tip.", code: "client/views/game.js#flameShapes" },
    { name: "bombs", title: "Bombs", what: "One element for each bomb. A new bomb touches only this sheet, so the tiles below are left alone.", code: "server/game.js#placeBomb" },
    { name: "players", title: "Players", what: "The only sheet that changes in every frame. Moving a character means writing one line of CSS, a transform.", code: "client/players.js#findElements" },
    { name: "fx", title: "Sparks and rings", what: "Short effects. The game keeps a fixed set of spare elements for them, so an explosion never has to create new ones.", code: "client/fx.js#spawn" },
];
function layersDemo(box) {
    const host = make("div", { class: "deep", tabindex: "0", role: "application", "aria-label": "The board in 3D. Drag to turn it, or use the arrow keys." });
    const scene = make("div", { class: "deep-scene" });
    host.append(scene);
    const list = make("ol", { class: "sheets" });
    const what = make("div", { class: "sheet-text", "aria-live": "polite" });
    let gap = 46, rx = 56, rz = -34, spin = !calm, only = null, board, sudden = null, booms = 0;
    const turn = () => { scene.style.setProperty("--rx", rx + "deg"); scene.style.setProperty("--rz", rz + "deg"); scene.style.setProperty("--gap", gap + "px"); };
    const layer = (name) => (name === "ground" ? board.el.firstChild : board.layers[name]);
    function pick(i) {
        only = only === i ? null : i;
        scene.classList.toggle("focus", only !== null);
        SHEETS.forEach((s, n) => { layer(s.name).classList.toggle("on", n === only); list.children[n].firstChild.setAttribute("aria-pressed", String(n === only)); });
        const s = SHEETS[only];
        what.replaceChildren(...(s ? [make("h4", {}, s.title), make("p", {}, s.what), codeLink(s.code)]
            : [make("h4", {}, "Eight sheets, one picture"), make("p", {}, "Pick a sheet to look at it alone. The number is how many elements it holds right now, while the robots play.")]));
    }
    SHEETS.forEach((s, i) => list.prepend(make("li", {}, make("button", { onclick: () => pick(i), "aria-pressed": "false" }, make("i", {}, String(i + 1)), make("span", {}, s.title), make("b", {}, "0")))));
    // the list shows the top sheet first, so read it backwards
    const row = (i) => list.children[SHEETS.length - 1 - i];

    const round = liveRound({
        onNew(game) {
            board?.watch.disconnect();
            board = new Board(scene, game.map, { max: 40, sheets: SHEETS.slice(1).map((s) => s.name) });
            SHEETS.forEach((s, i) => { const el = layer(s.name); el.classList.add("sheet"); el.style.setProperty("--i", i); el.classList.toggle("on", i === only); });
            NAMES.forEach((n, i) => board.player(i + 1, n));
            sudden = null;
            fit();
        },
        onState(s, game) {
            board.apply(s);
            if (s.bombs || s.cells) board.fill("marks", blastTiles(board.map, board.cells, game.bombs()), (t) => make("b", { class: "danger" + (t.coil ? " coil" : "") }));
            for (const [i, b] of game.bombs().entries()) board.layers.bombs.children[i]?.classList.toggle("hot", b.fuseMs < 900);
            for (const p of s.players) { board.move(p.id, p.x, p.y, p.dir, p.moving, p.invincible); board.players.get(p.id).hidden = !p.alive && !p.ghost; board.players.get(p.id).classList.toggle("ghosted", p.ghost); }
            if (s.sd < 0 && s.sd !== sudden) {
                sudden = s.sd;
                board.fill("closing", spiralOrder().slice(-s.sd - 1).filter((c) => board.cells[c.y * board.map.cols + c.x] !== WALL).slice(0, 3), () => make("b", { class: "closing" }));
            }
            for (const e of s.events || []) if (e.e === "boom" && !calm) {
                const ring = make("b", {}, make("u", { class: "ring" }));
                board.place(ring, e.x, e.y);
                board.layers.fx.append(ring);
                ring.firstChild.animate([{ transform: "scale(.4)", opacity: 1 }, { transform: "scale(2.6)", opacity: 0 }], { duration: 480, easing: "ease-out" }).onfinish = () => ring.remove();
                booms++;
            }
        },
    });
    // keep the whole stack in view, however far it is pulled apart
    const fit = () => { board.el.style.setProperty("--s", Math.max(11, Math.min(34, Math.floor((Math.min(host.clientWidth, 900) * 0.6) / board.map.cols))) + "px"); };
    const Board_fit = new ResizeObserver(() => board && fit());

    let drag = null;
    host.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, rx, rz }; spin = false; spinBox.querySelector("input").checked = false; });
    addEventListener("pointermove", (e) => {
        if (!drag) return;
        rz = drag.rz - (e.clientX - drag.x) * 0.35;
        if (e.pointerType === "mouse") rx = Math.max(0, Math.min(82, drag.rx - (e.clientY - drag.y) * 0.3));
        turn();
    });
    for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => { drag = null; });
    host.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: [0, 5], ArrowRight: [0, -5], ArrowUp: [-4, 0], ArrowDown: [4, 0] }[e.key];
        if (!d) return;
        e.preventDefault();
        spin = false;
        spinBox.querySelector("input").checked = false;
        rx = Math.max(0, Math.min(82, rx + d[0]));
        rz += d[1];
        turn();
    });
    const pull = slider("Pull the sheets apart", { id: "gap", min: 0, max: 90, step: 1, value: gap, show: (v) => (v === 0 ? "together" : v === 90 ? "fully apart" : `${v}`), oninput: (v) => { gap = v; turn(); if (v === 90) light("layers"); } });
    const spinBox = check("Turn slowly", spin, (on) => { spin = on; });
    const flat = button("Look from above", () => { spin = false; spinBox.querySelector("input").checked = false; gap = 0; rx = 0; rz = 0; pull.set(0); turn(); });
    const tilt = button("Tilt it", () => { rx = 56; rz = -34; gap = 60; pull.set(60); turn(); });
    box.append(make("div", { class: "deep-wrap" }, host, make("div", { class: "deep-side" }, list, what)), pull, make("div", { class: "row" }, tilt, flat, spinBox),
        make("p", { class: "small" }, "Drag to turn it. This is a live round: four robots are playing it on the game's own server code."));
    round.fresh();
    Board_fit.observe(host);
    pick(null);
    only = null;
    turn();
    let said = 0, t = 0;
    whileVisible(host, (dt, now) => {
        round.run(Math.min(dt, 100));
        if (spin) { t += dt; rz = -34 + Math.sin(t / 5200) * 26; scene.style.setProperty("--rz", rz.toFixed(2) + "deg"); }
        if (now - said > 200) { said = now; SHEETS.forEach((s, i) => { const n = String(layer(s.name).childElementCount), b = row(i).firstChild.lastChild; if (b.textContent !== n) b.textContent = n; }); }
    });
    // buttons in the list are drawn top sheet first
    function pickRow() { SHEETS.forEach((_, n) => row(n).firstChild.setAttribute("aria-pressed", String(n === only))); }
    list.addEventListener("click", pickRow);
    pickRow();
}

// ---------- 2. pictures with numbers ----------
// boxes are [left, top, width, height] in a 2000 x 1125 picture
const PICTURES = [
    { file: "home", title: "Home", alt: "The home screen: the Fusebox logo over a small city of electric parts, and a box for the nickname.", spots: [
        ["Server sign", [45, 28, 580, 65], "The page is connected before you even join. The server tells every open page how many people are waiting.", "client/views/home.js#statusOf"],
        ["Frame meter", [857, 28, 286, 65], "Counts the drawn frames and shows them once a second. Each bar is one second, and a full bar is 60.", "client/perf.js#startPerfMeter"],
        ["Nickname", [603, 548, 794, 172], "The box only sends a request. The server checks the name, and says no if it is empty, too long or taken, or if the room is full.", "server/lobby.js#handleJoin"],
        ["The runners", [15, 920, 280, 165], "The cast runs along the street. The animation loop moves them with transform, the same way as in a round.", "client/homeDemo.js#findRunners"],
    ] },
    { file: "waiting-room", title: "Waiting room", alt: "The waiting room: four characters stand under lamps, with the mode buttons, two timers and the chat.", spots: [
        ["Player count", [1195, 105, 255, 85], "Four people fit. In co-op it is three, because the bot takes the last corner. A fifth player gets a friendly no.", "server/lobby.js#fullAt"],
        ["The shelf", [55, 213, 1387, 520], "Each place on the shelf is a corner of the board, so you can see where you will start.", "client/views/lobby.js#slotsView"],
        ["Modes", [53, 757, 1387, 115], "Anyone can pick the mode for the next round. A mode with too few places for the people in the room is refused.", "server/lobby.js#handleMode"],
        ["Two timers", [53, 893, 1387, 130], `First ${C.LOBBY_WAIT_MS / 1000} seconds for others to join, then ${C.READY_COUNTDOWN_MS / 1000} to get ready. The server keeps the time, so everyone starts together.`, "server/lobby.js#setPhase"],
        ["Chat", [1478, 105, 470, 985], "Your line goes to the server, which cleans it and sends it to everybody, you included.", "server/lobby.js#handleChat"],
    ] },
    { file: "round", title: "A round", alt: "A round for four players: cards on the left, the board in the middle with bombs going off, and the chat on the right.", spots: [
        ["Player cards", [33, 110, 325, 746], "Lives, bombs, reach and speed for each player. The framework redraws a card only when one of its numbers changes.", "client/views/game.js#playerCard"],
        ["You", [466, 238, 84, 110], "Your own character doesn't wait for the server. It moves with your key at once, and is corrected later if needed.", "client/predict.js#createPredictor"],
        ["Walls and coils", [543, 400, 820, 205], "The cream walls are always in the same place. The copper coils are thrown in at random for every round.", "server/map.js#generateMap"],
        ["An arc", [541, 808, 208, 142], "The bomb sends fire in four directions. A wall stops it, a coil stops it and breaks, another bomb goes off too.", "server/game.js#explode"],
        ["A power-up", [1092, 193, 68, 62], `${C.POWERUP_CHANCE * 100}% of broken coils leave something. This boot makes you faster.`, "server/game.js#maybeDropPowerup"],
        ["What just happened", [643, 136, 555, 64], "Every update from the server can carry events, such as a hit. They become sounds, sparks and messages like this one.", "client/main.js#handleEvents"],
        ["Smoke", [1268, 295, 130, 130], "A player was hit here. The puff is one of a few spare elements that are used again and again.", "client/fx.js#poof"],
    ] },
    { file: "results", title: "Results", alt: "The results: Pixel the plug cheers on the podium, next to a table with the four players.", spots: [
        ["The headline", [380, 243, 492, 168], "The text depends on who is looking. The winner reads something else than the others.", "client/views/results.js#resultHeadline"],
        ["The podium", [305, 430, 645, 540], "The winner cheers and the other two are out cold. All three poses are in the same picture sheet as the walk.", "client/views/results.js#podium3"],
        ["The table", [1278, 220, 672, 392], "The server puts the players in order: who is still standing, then who lasted longest.", "server/game.js#results"],
        ["Play again", [1276, 778, 390, 72], `The room opens again by itself after ${C.RESULTS_MS / 1000} seconds, so a group can keep playing.`, "server/lobby.js#endGame"],
    ] },
];
function picturesDemo(box) {
    const img = make("img", { width: 1600, height: 900 });
    const zoom = make("div", { class: "pic-zoom" }, img);
    const frame = make("div", { class: "pic" }, zoom);
    const side = make("div", { class: "pic-side", "aria-live": "polite" });
    const seen = new Set();
    let pic, at;
    function show(p) {
        pic = p;
        img.src = `shots/${p.file}.webp`;
        img.alt = p.alt;
        zoom.querySelectorAll("button").forEach((b) => b.remove());
        zoom.append(...p.spots.map(([name, [x, y, w, h]], i) => make("button", { class: "spot-box", style: `left:${x / 20}%;top:${(y / 1125) * 100}%;width:${w / 20}%;height:${(h / 1125) * 100}%`, "aria-label": `${i + 1}, ${name}`, onclick: () => open(i) }, make("b", {}, String(i + 1)))));
        open(null);
    }
    function open(i) {
        at = i === at ? null : i;
        if (i === null) at = null;
        const boxes = [...zoom.querySelectorAll(".spot-box")];
        boxes.forEach((b, n) => { b.classList.toggle("on", n === at); b.classList.toggle("off", at !== null && n !== at); });
        if (at === null) {
            zoom.style.transform = "";
            side.replaceChildren(make("h4", {}, pic.title), make("p", {}, "Pick a number to move closer. You get what you see there, and the function behind it."),
                make("ol", { class: "spot-list" }, pic.spots.map(([name], n) => make("li", {}, make("button", { onclick: () => open(n) }, make("i", {}, String(n + 1)), make("span", {}, name))))));
            return;
        }
        const [name, [x, y, w, h], text, code] = pic.spots[at];
        const k = Math.min(3.2, Math.max(1.05, 0.72 * Math.min(2000 / w, 1125 / h)));
        // centre the box, but never show past the edge of the picture
        const clamp = (v) => Math.min(0, Math.max(100 - 100 * k, v));
        zoom.style.transform = `translate(${clamp(50 - ((x + w / 2) / 20) * k)}%, ${clamp(50 - ((y + h / 2) / 11.25) * k)}%) scale(${k})`;
        zoom.style.setProperty("--k", k);
        side.replaceChildren(make("h4", {}, `${at + 1}. ${name}`), make("p", {}, text), codeBox(code, 9), codeLink(code),
            make("div", { class: "row" }, button("Whole picture", () => open(null)), button("Next number", () => open((at + 1) % pic.spots.length))));
        seen.add(pic.file + at);
        if (seen.size >= 4) light("pictures");
    }
    box.append(choice("Pictures", PICTURES.map((p) => [p, p.title]), PICTURES[2], (p) => { at = null; show(p); }), make("div", { class: "pic-wrap" }, frame, side));
    show(PICTURES[2]);
}

// ---------- 3. before and after ----------
const PAIRS = {
    marks: ["Blast warnings", "Without them", "With them", "The browser works out which tiles each bomb will reach, with the same rules as the server, and marks them before anything happens.", "client/main.js#dangerCells"],
    smooth: ["Smooth walking", "Straight from the server", "Blended", "The server is slowed to 6 updates a second here, so you can see it. On the left the characters jump from update to update. On the right the browser fills in the steps between two updates.", "client/players.js#addSnapshot"],
    xray: ["Behind the picture", "The elements", "The picture", "There is no canvas. Every tile, bomb and character is an ordinary page element, like a paragraph or a button.", "client/views/game.js#boardView"],
};
function compareDemo(box) {
    const host = make("div", { class: "ba" });
    const one = make("div", { class: "ba-side" }), two = make("div", { class: "ba-side top" });
    const bar = make("input", { type: "range", class: "ba-range", min: 0, max: 100, step: 0.5, value: 50, "aria-label": "Move the line" });
    const tags = [make("span", { class: "ba-tag" }), make("span", { class: "ba-tag right" })];
    host.append(one, two, make("i", { class: "ba-line" }), ...tags, bar);
    const text = make("p", {}), link = make("p", {});
    let boards = [], kind = "marks", prev = null, last = null, lastAt = 0, n = 0;
    const cut = () => host.style.setProperty("--cut", bar.value + "%");
    bar.addEventListener("input", cut);
    const round = liveRound({
        onNew(game) {
            boards.forEach((b) => b.watch.disconnect());
            boards = [one, two].map((el) => { const b = new Board(el, game.map, { max: 44 }); NAMES.forEach((name, i) => b.player(i + 1, name)); return b; });
            prev = last = null;
        },
        onState(s, game) {
            for (const b of boards) b.apply(s);
            if (s.bombs || s.cells) {
                const tiles = blastTiles(game.map, boards[1].cells, game.bombs());
                boards.forEach((b, i) => b.fill("marks", kind === "marks" && i === 0 ? [] : tiles, (t) => make("b", { class: "danger" + (t.coil ? " coil" : "") })));
            }
            if (n++ % (kind === "smooth" ? 5 : 1) === 0) { prev = last || s; last = s; lastAt = performance.now(); }
        },
    });
    const every = () => (kind === "smooth" ? 5 : 1) * TICK;
    function use(k) {
        kind = k;
        const [, a, b, say, code] = PAIRS[k];
        tags[0].textContent = a;
        tags[1].textContent = b;
        text.textContent = say;
        link.replaceChildren(codeLink(code));
        one.classList.toggle("xray", k === "xray");
        round.fresh();
        for (let i = 0; i < 100; i++) round.run(TICK); // start in the middle of things
    }
    box.append(choice("What to compare", Object.entries(PAIRS).map(([k, v]) => [k, v[0]]), kind, use), host, text, link);
    use(kind);
    cut();
    whileVisible(host, (dt, now) => {
        round.run(Math.min(dt, 100));
        if (!last) return;
        const k = Math.min(1, (now - lastAt) / every());
        last.players.forEach((p, i) => {
            const a = prev.players[i];
            const far = Math.abs(a.x - p.x) + Math.abs(a.y - p.y) > 1.5; // sent back to the corner: no gliding
            boards[1].move(p.id, far ? p.x : a.x + (p.x - a.x) * k, far ? p.y : a.y + (p.y - a.y) * k, p.dir, p.moving, p.invincible);
            const raw = kind === "smooth";
            boards[0].move(p.id, raw || far ? p.x : a.x + (p.x - a.x) * k, raw || far ? p.y : a.y + (p.y - a.y) * k, p.dir, p.moving, p.invincible);
            for (const b of boards) { b.players.get(p.id).hidden = !p.alive && !p.ghost; b.players.get(p.id).classList.toggle("ghosted", p.ghost); }
        });
    });
}

// ---------- 4. the flip book ----------
function flipDemo(box) {
    let name = "fizz", col = 0, row = 0, playing = !calm, ms = 125, clock = 0, x = 0;
    const sheet = make("div", { class: "flip-sheet" }, make("i"));
    const big = make("div", { class: "sprite", style: "--z:6" });
    const floor = make("div", { class: "flip-floor" }, big);
    const read = make("p", { class: "readout" });
    const DIRS = ["down", "up", "left", "right"];
    function draw() {
        sheet.style.backgroundImage = big.style.backgroundImage = `url(game/client/assets/chars/${name}.png)`;
        sheet.style.setProperty("--col", col);
        sheet.style.setProperty("--row", row);
        big.style.setProperty("--col", col);
        big.style.setProperty("--row", row);
        const sx = col === 2 ? -1 : col === 3 ? 1 : 0, sy = col === 0 ? 1 : col === 1 ? -1 : 0;
        floor.style.backgroundPosition = `${-x * sx}px ${-x * sy}px`;
        read.textContent = `Row ${row + 1} of 4, facing ${DIRS[col]}. The window moved to ${col * 32}, ${row * 32} in the picture.`;
    }
    const step = () => { row = (row + 1) % 4; x += 12; draw(); };
    const play = button(playing ? "Stop" : "Walk", () => { playing = !playing; play.textContent = playing ? "Stop" : "Walk"; });
    box.append(choice("Character", ["fizz", "prong", "cell", "ding", "breaker"].map((n) => [n, n[0].toUpperCase() + n.slice(1)]), name, (n) => { name = n; draw(); }),
        make("div", { class: "flip" }, make("figure", {}, sheet, make("figcaption", {}, "The whole picture: 20 drawings")), make("figure", {}, floor, make("figcaption", {}, "What you see: one of them"))),
        read,
        make("div", { class: "row" }, play, button("One step", () => { playing = false; play.textContent = "Walk"; step(); }), choice("Direction", DIRS.map((d, i) => [i, d[0].toUpperCase() + d.slice(1)]), 0, (c) => { col = c; draw(); })),
        slider("Time for each drawing", { id: "flip-ms", min: 40, max: 600, step: 5, value: ms, show: (v) => `${v} ms`, oninput: (v) => { ms = v; } }),
        make("p", { class: "small" }, "The four rows are the walk, the four columns are the directions. The last row holds the poses: two for cheering, one for being hit and one for being out."));
    draw();
    whileVisible(box, (dt) => { if (!playing) return; for (clock += Math.min(dt, 300); clock >= ms; clock -= ms) step(); });
}

export function startLook() {
    layersDemo($("look-layers"));
    picturesDemo($("look-pictures"));
    compareDemo($("look-compare"));
    flipDemo($("look-flip"));
}
