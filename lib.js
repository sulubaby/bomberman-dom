// Shared pieces for the page: sprites, a small board that draws the game's own pictures, and one
// animation loop (the game's own client/loop.js).
import { onFrame, startLoop } from "./game/client/loop.js";

export const A = "game/client/assets/";
export const $ = (id) => document.getElementById(id);
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const DIR_COL = { down: 0, up: 1, left: 2, right: 3 };

// make("p", { class: "x", onclick: fn }, "text", child)
export function make(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
        else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
    return el;
}

export function sprite(name, zoom, cls = "") {
    const el = make("i", { class: "sprite " + cls });
    setSprite(el, { name, zoom, dir: "down" });
    return el;
}
export function setSprite(el, { name, zoom, dir, pose, walking }) {
    if (name) el.style.backgroundImage = `url(${A}chars/${name}.png)`;
    if (zoom) el.style.setProperty("--z", zoom);
    if (dir) el.style.setProperty("--col", DIR_COL[dir]);
    if (pose !== undefined) {
        el.style.setProperty("--row", pose === null ? 0 : 4);
        if (pose !== null) el.style.setProperty("--col", pose);
    }
    if (walking !== undefined) el.classList.toggle("walk", walking);
}

// ---------- the loop ----------
const statFns = new Set();
export const onStats = (fn) => statFns.add(fn);
startLoop((s) => statFns.forEach((fn) => fn(s)));

// run fn(dt, now) every frame, only while el is on screen
export function whileVisible(el, fn, onShow) {
    let visible = false;
    new IntersectionObserver(([e]) => {
        if (e.isIntersecting && !visible && onShow) onShow();
        visible = e.isIntersecting;
    }, { threshold: 0.15 }).observe(el);
    if (fn) onFrame((dt, now) => { if (visible && !document.hidden) fn(dt, now); });
}

// ---------- the board ----------
const ARC = { c: 0, h: 1, v: 2, l: 3, r: 4, d: 5, u: 6 };
export class Board {
    constructor(host, map, { max = 48, sheets = ["marks", "powerups", "bombs", "flames", "players"] } = {}) {
        this.host = host;
        this.el = make("div", { class: "board" });
        this.el.style.setProperty("--cols", map.cols);
        host.replaceChildren(this.el);
        this.layers = {};
        this.tiles = [];
        this.players = new Map();
        const ground = make("div", { class: "ground" });
        this.el.append(ground);
        for (const name of sheets) this.el.append(this.layers[name] = make("div", { class: "layer" }));
        this.setMap(map, ground);
        const fit = () => this.el.style.setProperty("--s", Math.min(max, Math.floor(host.clientWidth / map.cols)) + "px");
        this.watch = new ResizeObserver(fit);
        this.watch.observe(host);
        fit();
    }
    setMap(map, ground = this.el.firstChild) {
        this.map = map;
        this.cells = [...map.cells];
        if (!this.tiles.length) for (const _ of this.cells) { const t = make("i"); this.tiles.push(t); ground.append(t); }
        this.cells.forEach((c, i) => this.setCell(i, c));
    }
    setCell(i, c) {
        const { cols, rows } = this.map;
        const x = i % cols, y = Math.floor(i / cols);
        const edge = x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
        this.cells[i] = c;
        this.tiles[i].className = c === "#" ? (edge ? "rim" : "wall") : c === "+" ? ((x * 5 + y * 3) % 4 ? "coil-a" : "coil-b") : (x + y) % 2 ? "floor-b" : "floor-a";
    }
    place(el, x, y) { el.style.transform = `translate(calc(var(--s) * ${x}), calc(var(--s) * ${y}))`; }
    fill(layer, list, build) {
        this.layers[layer].replaceChildren(...list.map((o) => { const el = build(o); this.place(el, o.x, o.y); return el; }));
    }
    // a state message from server/game.js
    apply(s) {
        for (const [i, c] of s.cells || []) this.setCell(i, c);
        if (s.bombs) this.fill("bombs", s.bombs, (b) => make("b", { class: "bomb" + (b.fuse < 900 ? " hot" : "") }));
        if (s.powerups) this.fill("powerups", s.powerups, (u) => powerIcon(u.type));
        if (s.flames) {
            const on = new Set(s.flames.map((f) => f.x + "," + f.y));
            this.fill("flames", s.flames, ({ x, y }) => {
                const l = on.has(x - 1 + "," + y), r = on.has(x + 1 + "," + y), u = on.has(x + "," + (y - 1)), d = on.has(x + "," + (y + 1));
                const kind = (l || r) && !(u || d) ? (l && r ? "h" : l ? "r" : "l") : (u || d) && !(l || r) ? (u && d ? "v" : u ? "d" : "u") : "c";
                return make("b", { class: "arc", style: `--p:${ARC[kind]}` });
            });
        }
    }
    // the tile under a mouse or finger
    tileAt(e) {
        const r = this.el.getBoundingClientRect();
        const x = Math.floor(((e.clientX - r.left) / r.width) * this.map.cols), y = Math.floor(((e.clientY - r.top) / r.height) * this.map.rows);
        return x >= 0 && y >= 0 && x < this.map.cols && y < this.map.rows ? { x, y } : null;
    }
    player(id, name, cls = "") {
        const el = make("div", { class: "who " + cls }, sprite(name, 1));
        el.sprite = el.firstChild;
        this.layers.players.append(el);
        this.players.set(id, el);
        return el;
    }
    move(id, x, y, dir, moving, faded = false) {
        const el = this.players.get(id);
        this.place(el, x, y);
        setSprite(el.sprite, { dir, walking: Boolean(moving) });
        el.classList.toggle("faded", faded);
    }
}
export const PU_ORDER = ["bombs", "flames", "speed", "oneUp", "bombPass", "blockPass", "detonator", "bombPush"];
export const powerIcon = (type) => make("b", { class: "power", style: `--p:${PU_ORDER.indexOf(type)}` });

// held arrow keys / WASD on a focused element; the newest key wins, as in client/input.js
const KEYS = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
export function keysOn(el, { dir, key = () => false }) {
    const held = [];
    const say = () => dir(held.at(-1) || null);
    el.addEventListener("keydown", (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const d = KEYS[e.code];
        if (d) {
            e.preventDefault();
            if (!held.includes(d)) { held.push(d); say(); }
        } else if (key(e.code, e.repeat)) e.preventDefault();
    });
    const up = (d) => { const i = held.indexOf(d); if (i >= 0) { held.splice(i, 1); say(); } };
    el.addEventListener("keyup", (e) => up(KEYS[e.code]));
    el.addEventListener("blur", () => { if (held.length) { held.length = 0; say(); } });
}
// a button that counts as held while pressed
export function holdButton(el, press) {
    const off = () => { if (el.dataset.down) { delete el.dataset.down; press(false); } };
    el.addEventListener("pointerdown", (e) => { e.preventDefault(); el.dataset.down = 1; try { el.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ } press(true); });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(t, off);
    // never take the keyboard away from the game
    for (const t of ["mousedown", "touchstart"]) el.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
}

// ---------- controls ----------
export const button = (text, onclick, cls = "") => make("button", { class: "btn dark sm " + cls, onclick }, text);
export const check = (text, on, onchange) => {
    const input = make("input", { type: "checkbox", checked: on });
    input.addEventListener("change", () => onchange(input.checked));
    return make("label", { class: "check" }, input, make("span", {}, text));
};
export function slider(label, { min, max, step, value, show = String, oninput, id }) {
    const out = make("output", { for: id }, show(value));
    const input = make("input", { type: "range", id, min, max, step, value });
    input.addEventListener("input", () => { out.textContent = show(+input.value); oninput(+input.value); });
    const el = make("div", { class: "slider" }, make("label", { for: id }, label), out, input);
    el.set = (v) => { input.value = v; out.textContent = show(v); };
    return el;
}
// one of several: a row of chips, calls pick(value)
export function choice(label, options, value, pick) {
    const row = make("div", { class: "chips", role: "group", "aria-label": label }, options.map(([v, text]) => make("button", {
        class: "chip", "aria-pressed": String(v === value),
        onclick: (e) => { row.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget))); pick(v); },
    }, text)));
    return row;
}
// click a tile, or walk a cursor over the tiles with the arrow keys and press Enter or Space
export function tilePicker(host, getBoard, act, start = { x: 1, y: 1 }) {
    const at = { ...start };
    const cursor = make("b", { class: "cursor" });
    const show = () => { const b = getBoard(); b.el.append(cursor); b.place(cursor, at.x, at.y); };
    host.addEventListener("click", (e) => {
        const t = getBoard().tileAt(e);
        if (!t) return;
        Object.assign(at, t);
        show();
        act(t.x, t.y);
    });
    host.addEventListener("keydown", (e) => {
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        const { cols, rows } = getBoard().map;
        if (step) { at.x = Math.max(1, Math.min(cols - 2, at.x + step[0])); at.y = Math.max(1, Math.min(rows - 2, at.y + step[1])); show(); }
        else if (e.key === "Enter" || e.key === " ") { if (!e.repeat) act(at.x, at.y); } else return;
        e.preventDefault();
    });
}
// a link that opens the code section at a file or a function: "server/game.js#explode"
export const codeLink = (ref, text) => make("a", { class: "codelink", href: "#code", "data-open": ref }, make("code", {}, text || ref.replace("#", " \u203a ")));

let codePromise = null;
export const loadCode = () => (codePromise ||= fetch("code.json").then((r) => r.json()).catch((e) => { codePromise = null; throw e; }));
// the lines of one function, cut to a readable length
export async function snippet(ref, max = 16) {
    const [path, name] = ref.split("#");
    const file = (await loadCode()).find((f) => f.p === path);
    const fn = file.fns.find((f) => f[0] === name);
    const lines = file.src.split("\n").slice(fn[1] - 1, fn[2]);
    const pad = Math.min(...lines.filter((l) => l.trim()).map((l) => l.search(/\S/)));
    const cut = lines.map((l) => l.slice(pad));
    return cut.length > max ? [...cut.slice(0, max), `// ${cut.length - max} more lines`].join("\n") : cut.join("\n");
}
export function codeBox(ref, max) {
    const pre = make("pre", { class: "code", tabindex: "0", "aria-label": `Code of ${ref}` }, "Loading the code.");
    snippet(ref, max).then((t) => pre.replaceChildren(...colour(t)), () => { pre.textContent = "The code could not be loaded."; });
    return pre;
}
// a little colour for comments, strings, numbers and keywords
const TOKENS = /(\/\/.*$)|(\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d[\d_.]*)\b|\b(const|let|function|return|if|else|for|while|of|in|new|export|import|from|break|continue|switch|case|default|async|await|null|true|false|try|catch|class|typeof)\b/gm;
export function colour(text) {
    const out = [];
    let at = 0;
    for (const m of text.matchAll(TOKENS)) {
        if (m.index > at) out.push(text.slice(at, m.index));
        out.push(make("i", { class: m[1] || m[2] ? "c" : m[3] ? "s" : m[4] ? "n" : "k" }, m[0]));
        at = m.index + m[0].length;
    }
    out.push(text.slice(at));
    return out;
}

// ---------- the fuse panel: one lamp for every thing to try ----------
export const LAMPS = [
    ["layers", "Pull the board fully apart", "look-layers"],
    ["pictures", "Open four numbers on the pictures", "look-pictures"],
    ["chain", "Set off five bombs in one chain", "chain"],
    ["map", "Walk Fizz to the socket", "map"],
    ["robot", "Bomb Breaker and see it escape", "robot"],
    ["chat", "Send a chat line from each side", "chat"],
    ["lobby", "Get a round started in the lobby", "lobby"],
    ["frames", "Drop a frame on purpose", "frames"],
    ["sudden", "Close the whole board", "sudden"],
    ["quiz", "Finish the quiz", "quiz"],
];
const lit = new Set();
try { for (const id of JSON.parse(localStorage.getItem("fusebox-lamps") || "[]")) lit.add(id); } catch { /* storage is off: lamps last for this visit */ }
export const lampsLit = lit;
export const onLamp = new Set();
export function light(id) {
    if (lit.has(id)) return;
    lit.add(id);
    try { localStorage.setItem("fusebox-lamps", JSON.stringify([...lit])); } catch { /* same */ }
    onLamp.forEach((fn) => fn(id));
}
