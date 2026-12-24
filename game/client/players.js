// Everything that moves every frame, written straight to the DOM from the rAF loop
// (no framework render, no layout reads: only transform / data-* / text writes):
//
//   - other players: drawn INTERP_DELAY_MS in the past, blended between two server snapshots
//   - my player: the predicted position (client/predict.js), so my keys feel instant
//   - bomb fuse bars shrinking, sparks speeding up just before the blast
//   - the round clock
import { INTERP_DELAY_MS } from "../shared/constants.js";
import { onFrame } from "./loop.js";
import { fmtTime } from "./theme.js";

const snapshots = []; // [{ t, players: Map(id -> player) }], oldest first
let lastT = 0;        // server time of the newest snapshot
let lastAt = 0;       // performance.now() when it arrived
let myId = null;
let predictor = null;
let elements = new Map(); // id -> player element (refreshed after each framework render)
let fuses = [];           // [{ el, bar, end, total }]
let clockEl = null;
let clockText = "";
let sdEl = null;          // "SUDDEN DEATH IN 7" countdown in the top bar
let sdAt = null;          // performance.now() when sudden death starts (after the warning)
let sdText = "";
const drawn = new Map();  // id -> { x, y } last drawn position (for effects)

export function setMe(id, pred) {
    myId = id;
    predictor = pred;
}

export function addSnapshot(s) {
    if (snapshots.length && s.t < snapshots[snapshots.length - 1].t) return; // old
    if (snapshots.length && s.t === snapshots[snapshots.length - 1].t) snapshots.pop(); // intro ticks share t=0
    snapshots.push({ t: s.t, players: new Map(s.players.map((p) => [p.id, p])) });
    if (snapshots.length > 30) snapshots.shift();
    lastT = s.t;
    lastAt = performance.now();
}

export function resetSnapshots() {
    snapshots.length = 0;
    drawn.clear();
    clockText = "";
}

// where a player is drawn right now (cells), for effects like "+1 FLAME" pop-ups
export function drawnPosition(id) {
    return drawn.get(id) || null;
}

// briefly switch a pose on a player's figure: flagPlayer(id, "hit", 420) sets data-hit="true"
// for 420 ms (CSS in styles.css "players on the board" plays the matching animation)
const flagTimers = new Map();
export function flagPlayer(id, name, ms) {
    const el = elements.get(id);
    if (!el) return;
    const key = `${id}:${name}`;
    clearTimeout(flagTimers.get(key));
    el.dataset[name] = "false"; // restart the animation if it was already playing
    requestAnimationFrame(() => { el.dataset[name] = "true"; });
    flagTimers.set(key, setTimeout(() => { el.dataset[name] = "false"; }, ms + 20));
}

export function setSuddenAt(t) {
    sdAt = t;
    sdText = "";
    if (sdEl) sdEl.textContent = "";
}

// called after each framework render: elements may have been (re)created
export function findElements(root) {
    elements = new Map();
    for (const el of root.querySelectorAll(".pod[data-id]")) {
        elements.set(Number(el.dataset.id), el);
    }
    fuses = [];
    for (const el of root.querySelectorAll(".bomb[data-end]")) {
        fuses.push({ el, bar: el.querySelector(".fz b"), end: Number(el.dataset.end), total: Number(el.dataset.total) });
    }
    clockEl = root.querySelector("[data-live=clock]");
    sdEl = root.querySelector("[data-live=sd]");
    if (sdEl) sdEl.textContent = sdText;
    if (clockEl) clockEl.textContent = clockText || "0:00";
}

function setData(el, name, value) {
    if (el.dataset[name] !== value) el.dataset[name] = value;
}

onFrame((dt, now) => {
    for (const f of fuses) {
        const left = Math.max(0, (f.end - now) / f.total);
        if (f.bar) f.bar.style.transform = `scaleX(${left})`;
        setData(f.el, "hot", String(f.end - now < 900));
    }

    if (sdEl) {
        const text = sdAt === null ? "" : `Sudden death in ${Math.max(0, Math.ceil((sdAt - now) / 1000))}`;
        if (text !== sdText) {
            sdText = text;
            sdEl.textContent = text;
        }
    }

    if (snapshots.length === 0) return;

    if (clockEl) {
        const text = fmtTime(lastT + (now - lastAt) * (lastT > 0 ? 1 : 0));
        if (text !== clockText) {
            clockText = text;
            clockEl.textContent = text;
        }
    }

    if (elements.size === 0) return;
    const mine = predictor ? predictor.frame(dt) : null;

    // the server time we want to show for the others
    const renderT = lastT + (now - lastAt) - INTERP_DELAY_MS;
    let a = snapshots[0];
    let b = snapshots[0];
    for (let i = 0; i < snapshots.length; i++) {
        if (snapshots[i].t <= renderT) {
            a = snapshots[i];
            b = snapshots[i + 1] || snapshots[i];
        }
    }
    const span = b.t - a.t;
    const k = span > 0 ? Math.min(1, Math.max(0, (renderT - a.t) / span)) : 0;
    const latest = snapshots[snapshots.length - 1];

    for (const [id, el] of elements) {
        const pa = a.players.get(id);
        const pb = b.players.get(id) || pa;
        const now_ = latest.players.get(id);
        if (!pa || !now_) continue;
        let x;
        let y;
        let dir = pb.dir;
        let moving = pb.moving;
        if (id === myId && mine) {
            ({ x, y, dir, moving } = mine);
        } else {
            x = pa.x + (pb.x - pa.x) * k;
            y = pa.y + (pb.y - pa.y) * k;
        }
        drawn.set(id, { x, y });
        // the element is one cell big, so 100% = one cell
        el.style.transform = `translate3d(${x * 100}%, ${y * 100}%, 0)`;
        setData(el, "dir", dir);
        setData(el, "moving", String(Boolean(moving)));
        // life/death state from the newest snapshot (no reason to show it late)
        setData(el, "alive", String(now_.alive));
        setData(el, "ghost", String(Boolean(now_.ghost)));
        setData(el, "invincible", String(Boolean(now_.invincible)));
    }
});
