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
    constructor(host, map, { max = 48 } = {}) {
        this.host = host;
        this.el = make("div", { class: "board" });
        this.el.style.setProperty("--cols", map.cols);
        host.replaceChildren(this.el);
        this.layers = {};
        this.tiles = [];
        this.players = new Map();
        const ground = make("div", { class: "ground" });
        this.el.append(ground);
        for (const name of ["marks", "powerups", "bombs", "flames", "players"]) this.el.append(this.layers[name] = make("div", { class: "layer" }));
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
