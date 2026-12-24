// Runs the game's real server inside the page.
//
// The client opens a WebSocket as always. Here that name points to a stand-in which hands the text to
// lobby.connect(), exactly as server/index.js does with a real connection. The lobby, the rounds and
// the bot are the files from server/, untouched; only the wire is replaced.
//
// #coop    you against the bot            #robots  you against three robot players
// #watch   the robots play, your seat too
import { createLobby } from "./server/lobby.js";
import { createBot } from "./server/bot.js";
import { MSG, encode, decode } from "./shared/protocol.js";
import { spiralOrder, WALL } from "./shared/map.js";
import { MUSIC } from "./build-info.js";

// #teams   2v2 with robots                #sudden  the walls close in after 15 seconds
// #surge   every coil leaves a power-up
const SCENES = ["coop", "robots", "watch", "teams", "sudden", "surge"];
const scene = SCENES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "coop";
// the server asks for a number twice per coil: "does it leave something?" and then "what?"
let asked = 0;
const generous = () => (asked++ % 2 ? Math.random() : 0);
const lobby = createLobby({ waitMs: 1500, countdownMs: 3000, resultsMs: 8000,
    gameOptions: scene === "sudden" ? { suddenDeathMs: 15000 } : scene === "surge" ? { random: generous } : {} });
const tell = (data) => { if (parent !== window) parent.postMessage({ fusebox: true, ...data }, "*"); };

// storage can be refused in a sandboxed frame: the game copes, but keep settings for this visit
try { localStorage.getItem("x"); } catch {
    const kept = new Map();
    Object.defineProperty(window, "localStorage", { value: {
        getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k),
    } });
}
// no music files in this build: a silent player, so nothing is requested
if (!MUSIC) window.Audio = class { volume = 0; currentTime = 0; loop = false; play() { return Promise.resolve(); } pause() {} };

// ---------- the wire ----------
let delay = 0; // ms, there and back
// messages arrive in order, half the delay later
function wire() {
    const queue = [];
    return (deliver) => {
        queue.push(deliver);
        setTimeout(() => queue.shift()(), delay / 2);
    };
}
// what lobby.connect() expects: "message" and "close" events, and send(text)
function serverEnd(send) {
    const handlers = { message: [], close: [] };
    return {
        send,
        on: (type, fn) => handlers[type]?.push(fn),
        emit: (type, data) => handlers[type].forEach((fn) => fn(data)),
    };
}

let client = null; // the game's own connection
class PageSocket extends EventTarget {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    readyState = 0;
    #up = wire();
    #down = wire();
    #end = serverEnd((text) => {
        tell({ kind: "msg", dir: "in", text });
        this.#down(() => {
            if (this.readyState !== 1) return;
            this.dispatchEvent(new MessageEvent("message", { data: text }));
            onClientMessage(text);
        });
    });
    constructor() {
        super();
        client = this;
        setTimeout(() => {
            if (this.readyState !== 0) return;
            this.readyState = 1;
            this.dispatchEvent(new Event("open"));
            lobby.connect(this.#end);
        }, 30);
    }
    send(text) {
        if (this.readyState !== 1) return;
        tell({ kind: "msg", dir: "out", text });
        this.#up(() => this.#end.emit("message", text));
    }
    close() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.#end.emit("close");
        this.dispatchEvent(new Event("close"));
    }
}
window.WebSocket = PageSocket;

// ---------- robots: players without a person ----------
// They get the same messages as everyone and send the same two back. bot.js does the thinking.
const spiral = spiralOrder();
function createPilot({ steer, bomb }) {
    let me = null, map = null, team = null, bot = null, last = 0, dir = null;
    let world = null;
    return (msg) => {
        if (msg.type === MSG.WELCOME) me = msg.id;
        if (msg.type === MSG.GAME_START) {
            map = { ...msg.map, cells: [...msg.map.cells] };
            team = new Map(msg.players.map((p) => [p.id, p.team ?? `alone ${p.id}`]));
            world = { bombs: [], burning: [], powerups: new Map() };
            bot = createBot();
            last = 0;
            dir = null;
        }
        if (msg.type === MSG.GAME_OVER) { bot = null; steer(null); }
        if (msg.type !== MSG.STATE || !bot || msg.intro) return;
        const at = (x, y) => y * map.cols + x;
        for (const [i, c] of msg.cells || []) map.cells[i] = c;
        if (msg.bombs) world.bombs = msg.bombs;
        if (msg.flames) world.burning = msg.flames.map((f) => at(f.x, f.y));
        if (msg.powerups) world.powerups = new Map(msg.powerups.map((u) => [at(u.x, u.y), u.type]));
        const mine = msg.players.find((p) => p.id === me);
        const dt = msg.t - last;
        last = msg.t;
        if (!mine || !mine.alive) return;
        const next = msg.sd < 0 ? -msg.sd - 1 : 0;
        const closing = msg.sd < 2000 ? spiral.slice(next, next + 10).map((c) => at(c.x, c.y)) : [];
        const move = bot.update({ ...mine, team: team.get(me), maxBombs: mine.bombs }, {
            cols: map.cols, rows: map.rows,
            cell: (x, y) => map.cells[at(x, y)] ?? WALL,
            bombs: world.bombs, powerups: world.powerups,
            flames: new Set([...world.burning, ...closing]),
            players: msg.players.map((p) => ({ ...p, team: team.get(p.id) })),
        }, dt);
        if (move.dir !== dir) steer(dir = move.dir);
        if (move.bomb) bomb();
    };
}

const robots = [];
function addRobot(nickname) {
    const say = (type, payload) => queueMicrotask(() => end.emit("message", encode(type, payload)));
    const pilot = createPilot({ steer: (dir) => say(MSG.INPUT, { dir }), bomb: () => say(MSG.BOMB) });
    const end = serverEnd((text) => pilot(decode(text)));
    lobby.connect(end);
    say(MSG.JOIN, { nickname });
    robots.push(end);
}
// three robots fill the room, except in co-op where the game brings its own bot
function fillRoom(mode) {
    if (mode === "coop") while (robots.length) robots.pop().emit("close");
    else if (!robots.length) for (const name of ["Prong", "Cell", "Ding"]) addRobot(name);
}

// ---------- your seat ----------
const press = (code, down) => document.body.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, bubbles: true, cancelable: true }));
const ARROWS = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
let holding = null;
let autopilot = scene !== "watch" ? null : createPilot({
    steer(dir) {
        if (holding) press(holding, false);
        holding = dir && ARROWS[dir];
        if (holding) press(holding, true);
    },
    bomb() { press("Space", true); press("Space", false); },
});
// a real key press takes the seat back from the robot
window.addEventListener("keydown", (e) => {
    if (e.isTrusted && autopilot && /^(Arrow|Key[WASD]|Space)/.test(e.code)) takeOver();
}, true);
function takeOver() {
    if (!autopilot) return;
    autopilot = null;
    if (holding) press(holding, false);
    tell({ kind: "takeover" });
}

let fillTimer = null;
function onClientMessage(text) {
    const msg = decode(text);
    if (autopilot) autopilot(msg);
    if (msg.type === MSG.WELCOME && (scene === "coop" || scene === "teams")) client.send(encode(MSG.MODE, { mode: scene }));
    if (msg.type === MSG.LOBBY && msg.players.length && !["playing", "results"].includes(msg.phase)) {
        clearTimeout(fillTimer);
        fillTimer = setTimeout(() => fillRoom(msg.mode), 250);
    }
    if (msg.type === MSG.GAME_START) window.focus();
}

// fill in the nickname and press Join, once, as a person would
const joinTimer = setInterval(() => {
    const nick = document.getElementById("nick");
    if (!nick || client?.readyState !== 1) return;
    clearInterval(joinTimer);
    if (!nick.value.trim()) {
        nick.value = "Fizz";
        nick.dispatchEvent(new Event("input", { bubbles: true }));
    }
    nick.form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}, 60);

// ---------- the page around the game ----------
window.addEventListener("message", (e) => {
    if (e.source !== parent || !e.data?.fusebox) return;
    const { cmd } = e.data;
    if (cmd === "key") { if (e.data.down) takeOver(); press(e.data.code, e.data.down); }
    if (cmd === "delay") delay = Math.max(0, Math.min(1000, Number(e.data.ms) || 0));
    if (cmd === "chat") client.send(encode(MSG.CHAT, { text: "gg" }));
    if (cmd === "focus") window.focus();
});
tell({ kind: "ready" });
