// "How it works": six topics, each with a demo on the game's real modules.
import * as C from "./game/shared/constants.js";
import { MSG, encode, decode } from "./game/shared/protocol.js";
import { spiralOrder, isFixedWall } from "./game/shared/map.js";
import { createLobby } from "./game/server/lobby.js";
import { createGame } from "./game/server/game.js";
import { generateMap, seededRandom } from "./game/server/map.js";
import { createPredictor } from "./game/client/predict.js";
import { h, createStore, createApp } from "./game/framework/index.js";
import { $, make, Board, setSprite, keysOn, holdButton, whileVisible, onStats, calm, button, check, slider, codeLink, light } from "./lib.js";
import { tripDemo, chatDemo, startWiring } from "./wires.js";

const sec = (ms) => ms / 1000;
const TOPICS = [
    { id: "trip", title: "Follow one key press", files: ["client/input.js", "client/net.js", "server/game.js"], demo: tripDemo,
        text: ["You press the right arrow. In less time than a blink the key travels to the server and comes back to every screen in the room.",
            "Step through the nine stops. At each one you can read the code that does the work."],
        say: "The browser sends keys, the server decides, and every browser draws the answer." },
    { id: "messages", title: "Messages over a WebSocket", files: ["server/websocket.js", "shared/protocol.js", "client/net.js"], demo: messagesDemo,
        text: ["A normal web page asks and the server answers. A WebSocket stays open, so both sides can talk whenever they want. That is what a live game needs.",
            "Every message is a line of JSON with a type. The game and the chat use the same connection.",
            `The browser says little: the direction you hold, "bomb", "chat". The server says a lot: the state of the world, ${C.TICK_RATE} times a second.`],
        say: "One open connection carries small JSON messages both ways, for the game and for the chat." },
    { id: "chat", title: "Two players and one chat", files: ["server/lobby.js", "client/views/chat.js"], demo: chatDemo,
        text: ["Both phones are connected to the same real lobby. Write on one side and watch the line go up to the server and come back down to both.",
            `The server trims every line to ${C.CHAT_MAX} characters and allows ${C.CHAT_BURST} lines in ${sec(C.CHAT_WINDOW_MS)} seconds. Try to send faster than that.`,
            "Try some HTML too, like <b>hi</b>. It stays plain text, because the page never treats a message as code."],
        say: "You only see your own line once the server has sent it back, so everyone reads the same chat in the same order." },
    { id: "lobby", title: "The lobby and its two timers", files: ["server/lobby.js"], demo: lobbyDemo,
        text: [`With ${C.MIN_PLAYERS} players in the room, a ${sec(C.LOBBY_WAIT_MS)} second wait begins so that others can join. Then a ${sec(C.READY_COUNTDOWN_MS)} second countdown starts the round.`,
            `When player ${C.MAX_PLAYERS} arrives, the rest of the wait is skipped.`,
            "If too many people leave, the lobby goes back to waiting. The server keeps the time, the browsers only show it."],
        say: "The lobby is a small machine with five states: waiting, filling, countdown, playing and results." },
    { id: "server", title: "The server decides, the browser hides the wait", files: ["server/game.js", "client/predict.js", "client/players.js", "shared/movement.js"], demo: netDemo,
        text: ["The browser sends what you want. The server moves everyone and sends back what happened. That is fair, but the answer needs time to travel.",
            "Prediction: your own character moves at once, with the same movement code the server uses. The server's answer then corrects it.",
            `Interpolation: the others are drawn ${C.INTERP_DELAY_MS} ms in the past, sliding between two updates, so they don't jump.`],
        say: "The server is the referee. Prediction makes your own moves instant, interpolation makes the others smooth." },
    { id: "frames", title: "Drawing at 60 frames a second", files: ["client/loop.js", "client/perf.js", "client/players.js"], demo: frameDemo,
        text: ["requestAnimationFrame calls our function just before the screen is drawn. At 60 frames a second, all the work for one frame has to fit in 16.7 ms.",
            "The game has one loop. Each frame it only writes style.transform on things that move, which the browser can do without a new page layout.",
            "This page uses the same loop file. Give it too much work below and watch frames drop."],
        say: "One requestAnimationFrame loop moves things with transform, and every frame is measured." },
    { id: "framework", title: "The mini-framework", files: ["framework/dom.js", "framework/state.js", "framework/index.js"], demo: frameworkDemo,
        text: ["All the data sits in one store. A view function turns that data into a description of the page, made with h().",
            "When the data changes, the view runs again. The framework compares the new description with the old one and changes only what differs. That is the diff.",
            "A key tells the diff which row is which. Without keys it compares by position, so adding a row at the front rewrites every row."],
        say: "State goes in, h() describes the page, and the diff changes only what is different." },
    { id: "sudden", title: "Sudden death", files: ["server/game.js", "shared/map.js"], demo: spiralDemo,
        text: [`After ${sec(C.SUDDEN_DEATH_MS)} seconds the walls close in, so a round can't go on forever. Players get a warning ${sec(C.SUDDEN_WARN_MS)} seconds before.`,
            "spiralOrder() lists the tiles in a spiral from the outer ring to the middle. The server shuts them one by one. The browser has the same list, so it can mark the next ones.",
            `Bombs dropped now go off after ${sec(C.SUDDEN_FUSE_MS)} seconds and reach ${C.SUDDEN_RANGE_BONUS} tile further.`],
        say: "One shared list gives the order. The server closes a tile every " + C.CLOSE_CELL_MS + " milliseconds." },
];

export function startHow(game) {
    startWiring($("wiring"));
    for (const t of TOPICS) {
        const demo = make("div", { class: "demo" });
        $("topics").append(make("article", { class: "topic", id: t.id },
            make("div", { class: "topic-text" },
                make("h3", {}, t.title),
                t.text.map((p) => make("p", {}, p)),
                make("p", { class: "say" }, make("b", {}, "In short: "), t.say),
                make("p", { class: "file" }, t.files.length > 1 ? "Files: " : "File: ", t.files.map((f, i) => [i ? ", " : "", codeLink(f)]).flat())),
            demo));
        t.demo(demo, game);
    }
}

// ---------- 1. the live log ----------
// the bytes server/websocket.js puts in front of a text (the browser adds a 4 byte mask of its own)
function frameHead(text, fromBrowser) {
    const n = new TextEncoder().encode(text).length;
    const mask = fromBrowser ? 0x80 : 0;
    const head = n < 126 ? [0x81, mask | n] : n < 65536 ? [0x81, mask | 126, n >> 8, n & 255] : [0x81, mask | 127];
    return { n, hex: head.map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ") + (fromBrowser ? " + 4 mask bytes" : "") };
}
function messagesDemo(box, game) {
    const MEANS = {
        [MSG.JOIN]: "I want to join", [MSG.CHAT]: "a chat line", [MSG.MODE]: "pick a mode", [MSG.INPUT]: "the direction I hold", [MSG.BOMB]: "drop a bomb",
        [MSG.DETONATE]: "set off my bombs", [MSG.PING]: "are you there?", [MSG.PONG]: "yes, here", [MSG.WELCOME]: "you're in, this is your id",
        [MSG.LOBBY]: "who is in the room", [MSG.GAME_START]: "the round starts, here is the map", [MSG.STATE]: "the world right now", [MSG.GAME_OVER]: "who won", [MSG.ERROR]: "that didn't work",
    };
    const list = make("div", { class: "log", role: "group", "aria-label": "Messages, newest first" });
    const detail = make("pre", { class: "detail", tabindex: "0", "aria-label": "The chosen message" }, "Pick a line to read the whole message.");
    const rate = make("p", { class: "readout" }, "No game is running.");
    const empty = make("div", { class: "log-empty" }, make("p", {}, "Start a game to see its messages."), button("Let the robots play", () => game.start("watch", true)));
    const chat = button("Send \"gg\" in the chat", () => game.send({ cmd: "chat" }));
    const pause = button("Pause the log", () => { paused = !paused; pause.textContent = paused ? "Resume the log" : "Pause the log"; });
    chat.disabled = true;
    let paused = false, stateRow = null, count = { in: 0, out: 0, bytes: 0 };
    const row = (dir, type, text) => {
        const el = make("button", { class: "line " + dir, onclick() {
            list.querySelector("[aria-pressed=true]")?.setAttribute("aria-pressed", "false");
            el.setAttribute("aria-pressed", "true");
            const f = frameHead(el.text, dir === "out");
            detail.textContent = `${dir === "out" ? "Browser to server" : "Server to browser"}: ${MEANS[type] || type}\nFrame: ${f.hex} + ${f.n} bytes of text\n\n${JSON.stringify(decode(el.text), null, 1).slice(0, 4000)}`;
        } }, make("b", {}, dir === "out" ? "sent" : "got"), make("code", {}, type), make("span", {}, MEANS[type] || ""));
        el.text = text;
        return el;
    };
    // newest first, under the line for the state messages, which stays on top
    const add = (el) => { if (stateRow) stateRow.after(el); else list.prepend(el); while (list.childElementCount > 150) list.lastChild.remove(); };
    list.append(empty);
    game.listeners.add((m) => {
        if (m.kind === "start") { list.replaceChildren(); stateRow = null; chat.disabled = false; }
        if (m.kind === "stop") { list.replaceChildren(empty); chat.disabled = true; rate.textContent = "No game is running."; }
        if (m.kind !== "msg") return;
        count[m.dir]++;
        count.bytes += m.text.length;
        if (paused) return;
        if (m.text.startsWith(`{"type":"${MSG.STATE}"`)) {
            // 30 a second: one line that counts up
            if (!stateRow) { stateRow = row("in", MSG.STATE, m.text); stateRow.n = 0; list.prepend(stateRow); }
            stateRow.text = m.text;
            stateRow.lastChild.textContent = `the world right now, ${++stateRow.n} ${stateRow.n === 1 ? "update" : "updates"}`;
        } else add(row(m.dir, decode(m.text)?.type, m.text));
    });
    setInterval(() => {
        if (game.frame) rate.textContent = `Last second: ${count.out} sent, ${count.in} received, ${(count.bytes / 1024).toFixed(1)} KB.`;
        count = { in: 0, out: 0, bytes: 0 };
    }, 1000);
    box.append(rate, list, detail, make("div", { class: "row" }, chat, pause),
        slider("Extra delay in the game above", { id: "game-delay", min: 0, max: 400, step: 20, value: 0, show: (v) => `${v} ms`, oninput: (v) => { game.delay = v; game.send({ cmd: "delay", ms: v }); } }));
}

// ---------- 2. the lobby ----------
function lobbyDemo(box) {
    const PHASES = ["waiting", "filling", "countdown", "playing"];
    const NAMES = ["Fizz", "Prong", "Cell", "Ding"];
    const LABEL = { waiting: "waiting", filling: `filling, ${sec(C.LOBBY_WAIT_MS)} s`, countdown: `countdown, ${sec(C.READY_COUNTDOWN_MS)} s`, playing: "playing" };
    let lobby, sockets, speed = 4, phase, endsAt, total, mode;
    const steps = PHASES.map((p) => make("li", {}, make("b", {}, LABEL[p]), make("i", {}, make("u"))));
    const seats = NAMES.map((n) => make("div", { class: "seat" }, make("i", { class: "sprite", style: `background-image:url(game/client/assets/chars/${n.toLowerCase()}.png);--z:2` }), make("span", {}, "empty")));
    const text = make("p", { class: "readout", "aria-live": "polite" });
    const clock = make("b", { class: "bigclock" });
    const join = button("A player joins", () => {
        const on = { message: [], close: [] };
        const ws = { send: hear, on: (t, fn) => on[t].push(fn), emit: (t, d) => on[t].forEach((fn) => fn(d)) };
        lobby.connect(ws);
        ws.name = NAMES.find((n) => !sockets.some((s) => s.name === n));
        sockets.push(ws);
        ws.emit("message", encode(MSG.JOIN, { nickname: ws.name }));
        if (mode === "coop" && sockets.length === 1) ws.emit("message", encode(MSG.MODE, { mode }));
    });
    const leave = button("A player leaves", () => sockets.pop().emit("close"));
    const coop = check("Co-op mode: one player is enough", false, (on) => { mode = on ? "coop" : "ffa"; sockets[0]?.emit("message", encode(MSG.MODE, { mode })); });
    mode = "ffa";
    function hear(raw) {
        const m = decode(raw);
        if (m.type !== MSG.LOBBY) return;
        phase = m.phase;
        endsAt = m.remainingMs === null ? null : performance.now() + m.remainingMs;
        total = (phase === "filling" ? C.LOBBY_WAIT_MS : C.READY_COUNTDOWN_MS) / speed;
        seats.forEach((el, i) => { const p = m.players[i]; el.classList.toggle("in", Boolean(p)); el.lastChild.textContent = p ? p.nickname : "empty"; if (p) el.firstChild.style.backgroundImage = `url(game/client/assets/chars/${p.nickname.toLowerCase()}.png)`; });
        const n = m.players.length, full = C.roomSize(m.mode);
        join.disabled = phase === "playing" || n >= full;
        coop.querySelector("input").disabled = n > C.roomSize("coop"); // the bot needs the 4th corner
        leave.disabled = phase === "playing" || n === 0;
        text.textContent = phase === "waiting" ? (n ? "One player. The lobby needs one more." : "The room is empty.")
            : phase === "filling" ? `${n} in the room. There is time for others to join.`
            : phase === "countdown" ? (n >= full ? "The room is full, so the wait is skipped." : "The wait is over. Get ready.") : "The lobby has started a round.";
        if (phase === "playing") { lobby.stop(); light("lobby"); }
        paint();
    }
    function paint() {
        const left = endsAt === null || phase === "playing" ? 0 : Math.max(0, endsAt - performance.now());
        clock.textContent = endsAt === null || phase === "playing" ? "–" : String(Math.ceil((left * speed) / 1000));
        const at = PHASES.indexOf(phase);
        steps.forEach((li, i) => {
            li.classList.toggle("now", i === at);
            li.lastChild.firstChild.style.transform = `scaleX(${i < at || phase === "playing" ? 1 : i === at && endsAt !== null ? 1 - left / total : 0})`;
        });
    }
    function reset() {
        lobby?.stop();
        sockets = [];
        phase = "waiting";
        endsAt = null;
        lobby = createLobby({ waitMs: C.LOBBY_WAIT_MS / speed, countdownMs: C.READY_COUNTDOWN_MS / speed, gameOptions: { introMs: 1e9 } });
        hear(encode(MSG.LOBBY, { players: [], phase, remainingMs: null, mode }));
        leave.disabled = true;
    }
    box.append(make("div", { class: "lobby-top" }, clock, make("ol", { class: "phases" }, steps)), text, make("div", { class: "seats" }, seats),
        make("div", { class: "row" }, join, leave, button("Start over", reset)),
        coop, check("Run the timers 4 times faster", true, (on) => { speed = on ? 4 : 1; reset(); }));
    reset();
    whileVisible(box, paint);
}

// ---------- 3. prediction and interpolation ----------
function netDemo(box) {
    const map = { cols: 13, rows: 5, cells: ["#############", "#...........#", "#############", "#...........#", "#############"].join("") };
    const host = make("div", { class: "board-box", tabindex: "0", role: "application", "aria-label": "Two corridors. Left and right arrow keys move Fizz." });
    const read = make("p", { class: "readout" });
    let rtt = 160, predict = true, blend = true, every = 1;
    let toServer = [], toClient = [], snaps = [], tick = 0, carry = 0, held = null, auto = !calm, autoAt = 0, pressed = null, lag = null, drawnX = 1, lastT = 0, lastAt = 0;
    const board = new Board(host, map, { max: 44 });
    const TICK = 1000 / C.TICK_RATE;
    const world = createGame([{ id: 1, nickname: "Fizz", slot: 0 }, { id: 2, nickname: "Prong", slot: 2 }], {
        map, autoStart: false, onEnd() {}, suddenDeathMs: Infinity,
        send: (_, state) => { if (tick++ % every === 0) toClient.push({ at: performance.now() + rtt / 2, state }); },
    });
    const me = world.player(1), other = world.player(2);
    other.y = 3;
    world.setInput(2, "right");
    const mine = createPredictor();
    mine.setWorld({ ...map, bombs: [] });
    mine.setFrozen(false);
    for (const [id, name] of [["real1", "fizz"], ["real2", "prong"]]) board.player(id, name, "ghosted");
    board.player(1, "fizz");
    board.player(2, "prong");

    function steer(dir) {
        if (dir === "up" || dir === "down" || dir === held) return;
        held = dir;
        mine.setInput(dir);
        if (dir) pressed = { at: performance.now(), x: drawnX, sign: dir === "right" ? 1 : -1 };
        toServer.push({ at: performance.now() + rtt / 2, dir });
    }
    const manual = (dir) => { auto = false; autoBox.querySelector("input").checked = false; steer(dir); };
    function frame(dt, now) {
        if (auto && now > autoAt) {
            autoAt = now + (held ? 700 : 1500);
            steer(held ? null : me.x < 6 ? "right" : "left");
        }
        while (toServer.length && toServer[0].at <= now) world.setInput(1, toServer.shift().dir);
        carry = Math.min(carry + dt, 200);
        while (carry >= TICK) {
            carry -= TICK;
            if (other.x >= 11) world.setInput(2, "left");
            if (other.x <= 1) world.setInput(2, "right");
            world.step(TICK);
        }
        while (toClient.length && toClient[0].at <= now) {
            const { state } = toClient.shift();
            snaps.push(state);
            if (snaps.length > 30) snaps.shift();
            lastT = state.t;
            lastAt = now;
            mine.onServer(state.players[0]);
        }
        if (!snaps.length) return;
        // the same blend as client/players.js
        const t = lastT + (now - lastAt) - C.INTERP_DELAY_MS;
        let a = snaps[0], b = snaps[0];
        snaps.forEach((s, i) => { if (s.t <= t) { a = s; b = snaps[i + 1] || s; } });
        const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
        const see = (i) => {
            const pa = a.players[i], pb = b.players[i];
            return blend ? { ...pb, x: pa.x + (pb.x - pa.x) * k } : snaps.at(-1).players[i];
        };
        const guess = mine.frame(dt);
        const m = predict && guess ? guess : see(0);
        const o = see(1);
        drawnX = m.x;
        board.move(1, m.x, 1, m.dir, m.moving);
        board.move(2, o.x, 3, o.dir, o.moving);
        board.move("real1", me.x, 1, me.dir, me.moving);
        board.move("real2", other.x, 3, other.dir, other.moving);
        if (pressed && (m.x - pressed.x) * pressed.sign > 0.02) { lag = now - pressed.at; pressed = null; }
        const gap = Math.abs(m.x - me.x);
        const line = `Key to movement: ${lag === null ? "not measured yet" : lag < 25 ? "one frame" : Math.round(lag / 10) * 10 + " ms"}. Distance to the server's Fizz: ${gap.toFixed(1)} tiles.`;
        if (read.textContent !== line && now - (read.at || 0) > 200) { read.textContent = line; read.at = now; }
    }
    const left = make("button", { class: "key left", "aria-label": "Walk left" }, make("i")), right = make("button", { class: "key right", "aria-label": "Walk right" }, make("i"));
    holdButton(left, (d) => manual(d ? "left" : null));
    holdButton(right, (d) => manual(d ? "right" : null));
    keysOn(host, { dir: manual });
    const autoBox = check("Fizz walks by itself", auto, (on) => { auto = on; if (!on) steer(null); });
    box.append(host, make("p", { class: "small" }, "Solid: what you see. Faded: where the server has them. You steer Fizz, on top."), read,
        slider("Delay, there and back", { id: "net-delay", min: 0, max: 500, step: 20, value: rtt, show: (v) => `${v} ms`, oninput: (v) => { rtt = v; } }),
        make("div", { class: "checks" }, check("Prediction, for Fizz", true, (on) => { predict = on; }), check("Interpolation, for the others", true, (on) => { blend = on; }),
            check("Only 10 updates a second, to see the steps", false, (on) => { every = on ? 3 : 1; }), autoBox),
        make("div", { class: "row" }, left, right),
        make("p", { class: "small" }, "Try more than 320 ms with prediction on. Fizz starts to jump, because the browser goes back to the server's position when the two are over 1.1 tiles apart."));
    // coming back after a break: forget what was on the way
    whileVisible(box, frame, () => { toServer = []; toClient = []; snaps = []; pressed = null; autoAt = performance.now() + 900; world.setInput(1, held); });
}

// ---------- 4. frames ----------
function frameDemo(box) {
    const BUDGET = 1000 / 60, BARS = 60;
    let work = 2, x = 0, sign = 1, at = 0;
    const runner = make("i", { class: "sprite walk" });
    setSprite(runner, { name: "cell", zoom: 2, dir: "right" });
    const track = make("div", { class: "track", "aria-hidden": "true" }, runner);
    const bars = Array.from({ length: BARS }, () => make("i"));
    const fill = make("i");
    const read = make("p", { class: "readout" }, "Measuring.");
    const say = (v) => { fill.style.transform = `scaleX(${Math.min(1, v / 40)})`; fill.className = v > BUDGET ? "over" : ""; };
    box.append(track, make("div", { class: "budget" }, fill, make("span", { style: `left:${(BUDGET / 40) * 100}%` }, "16.7 ms")),
        slider("Work in every frame", { id: "frame-work", min: 0, max: 40, step: 1, value: work, show: (v) => `${v} ms`, oninput: (v) => { work = v; say(v); } }),
        make("div", { class: "bars", "aria-hidden": "true" }, bars), make("p", { class: "small" }, "The last 60 frames. A tall red bar is a dropped frame: over 25 ms."), read);
    say(work);
    let on = 0;
    whileVisible(box, (dt, now) => {
        on = now;
        const until = performance.now() + work;
        while (performance.now() < until); // pretend work
        const width = track.clientWidth - 64;
        if (!calm) {
            x += sign * (dt / 1000) * 150;
            if (x >= width || x <= 0) { x = Math.max(0, Math.min(width, x)); sign = x > 0 ? -1 : 1; setSprite(runner, { dir: sign > 0 ? "right" : "left" }); }
            runner.style.transform = `translateX(${x}px)`;
        }
        const b = bars[at = (at + 1) % BARS];
        b.style.transform = `scaleY(${Math.min(1, dt / 50)})`;
        b.className = dt > BUDGET * 1.5 ? "bad" : "";
        if (work >= 25 && dt > BUDGET * 1.5) light("frames");
    });
    onStats((s) => { if (performance.now() - on < 1500) read.textContent = `${s.fps} frames a second. Slowest frame ${s.worstMs} ms. ${s.dropped} dropped in the last second.`; });
}

// ---------- 5. the framework ----------
function frameworkDemo(box) {
    const start = () => ({ players: [{ id: 1, name: "Fizz", lives: 3 }, { id: 2, name: "Prong", lives: 3 }, { id: 3, name: "Cell", lives: 3 }] });
    let keyed = true, nextId = 4, app = null, store;
    const root = make("div", { class: "fw-page" });
    const state = make("pre"), tree = make("pre"), ops = make("ul", { class: "ops", "aria-live": "polite" });
    const view = (s) => h("ul", { class: "fw-list" }, s.players.map((p) => h("li", keyed ? { key: p.id } : {}, h("b", {}, p.name), h("span", {}, `${p.lives} lives`))));
    const short = (v) => (typeof v === "string" ? JSON.stringify(v) : `h("${v.tag}"${v.key !== undefined ? `, { key: ${v.key} }` : ""}${v.children.length ? ", " + v.children.map(short).join(", ") : ""})`);
    const watch = new MutationObserver((list) => {
        const said = [];
        for (const m of list) {
            if (m.type === "characterData") said.push(`Text changed to "${m.target.data}"`);
            for (const n of m.addedNodes) said.push(`Added <${n.nodeName.toLowerCase()}> ${n.textContent}`);
            for (const n of m.removedNodes) said.push(`Removed <${n.nodeName.toLowerCase()}> ${n.textContent}`);
            const el = m.type === "characterData" ? m.target.parentElement : [...m.addedNodes].find((n) => n.nodeType === 1);
            if (el?.animate) el.animate([{ background: "#E07F42" }, { background: "transparent" }], 900);
        }
        ops.replaceChildren(...said.map((t) => make("li", {}, t)));
    });
    function show() {
        const s = store.getState();
        state.textContent = "{ players: [\n" + s.players.map((p) => `  { id: ${p.id}, name: "${p.name}", lives: ${p.lives} }`).join(",\n") + "\n] }";
        tree.textContent = `h("ul",\n${view(s).children.map((c) => "  " + short(c)).join(",\n")})`;
    }
    function reset() {
        app?.destroy();
        watch.disconnect();
        root.replaceChildren();
        nextId = 4;
        store = createStore(start());
        app = createApp({ root, store, view, afterRender: show });
        show();
        ops.replaceChildren(make("li", {}, "Press a button."));
        watch.observe(root, { childList: true, characterData: true, subtree: true });
    }
    const NAMES = ["Ding", "Breaker"];
    box.append(make("div", { class: "row" },
        button("First player loses a life", () => store.setState((s) => (s.players[0]?.lives ? { players: s.players.map((p, i) => (i ? p : { ...p, lives: p.lives - 1 })) } : {}))),
        button("Add one at the front", () => store.setState((s) => (s.players.length < 6 ? { players: [{ id: nextId, name: NAMES[nextId++ % 2], lives: 3 }, ...s.players] } : {}))),
        button("Remove the first", () => store.setState((s) => (s.players.length ? { players: s.players.slice(1) } : {}))),
        button("Reset", reset)),
    check("Give each row a key", true, (on) => { keyed = on; reset(); }),
    make("div", { class: "fw" },
        make("div", {}, make("h4", {}, "The state"), state),
        make("div", {}, make("h4", {}, "What the view describes"), tree),
        make("div", {}, make("h4", {}, "The page"), root),
        make("div", {}, make("h4", {}, "What the diff changed"), ops)));
    reset();
}

// ---------- 6. the spiral ----------
function spiralDemo(box) {
    const map = generateMap({ random: seededRandom(7) });
    const host = make("div", { class: "board-box" });
    const board = new Board(host, map, { max: 36 });
    const order = spiralOrder();
    const open = order.filter((c) => !isFixedWall(c.x, c.y)); // pillars are walls already and take no time
    let closed = 0, playing = false, clock = 0;
    const read = make("p", { class: "readout" });
    const time = (n) => { const s = sec(C.SUDDEN_DEATH_MS + n * C.CLOSE_CELL_MS); return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`; };
    function show(n) {
        closed = n;
        if (n === open.length) light("sudden");
        board.cells.forEach((_, i) => { if (board.cells[i] !== map.cells[i]) board.setCell(i, map.cells[i]); });
        for (const c of open.slice(0, n)) board.setCell(c.y * map.cols + c.x, "#");
        board.fill("marks", open.slice(n, n + 3), () => make("b", { class: "closing" }));
        read.textContent = `Round time ${time(n)}. ${n} of ${open.length} tiles closed.`;
    }
    const bar = slider("Tiles closed", { id: "spiral", min: 0, max: open.length, step: 1, value: 0, show: String, oninput: (v) => { play(false); show(v); } });
    const go = button("Play at real speed", () => { if (closed === open.length) { show(0); bar.set(0); } play(!playing); });
    const play = (on) => { playing = on; clock = 0; go.textContent = on ? "Stop" : "Play at real speed"; };
    box.append(host, read, bar, make("div", { class: "row" }, go), make("p", { class: "small" }, `The whole board is shut ${sec(open.length * C.CLOSE_CELL_MS).toFixed(1)} seconds after sudden death begins.`));
    show(24);
    bar.set(24);
    whileVisible(box, (dt) => {
        if (!playing) return;
        for (clock += Math.min(dt, 500); clock >= C.CLOSE_CELL_MS && closed < open.length; clock -= C.CLOSE_CELL_MS) { show(closed + 1); bar.set(closed); }
        if (closed === open.length) play(false);
    });
}
