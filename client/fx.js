// Short-lived effects: crate debris, explosion shock rings, "+1 FLAME" pop-ups, sparkles, poofs
// and screen shake.
//
// The framework draws a fixed pool of empty effect slots on the board (FX_SLOTS of them, always
// the same, so a render never touches them). An effect takes the next slot, positions it with
// a transform and plays a Web Animations API animation on it: the browser runs that on the
// compositor, so effects cost almost nothing on the main thread and need no per-frame code.
//
//   board ─┬─ cells
//          ├─ bombs / flames / players ...
//          └─ fx layer: [slot][slot][slot]... (round robin)
export const FX_SLOTS = 64;

let slots = [];
let next = 0;
let shakeEl = null;
let options = { motion: true, shake: true };

export function setFxOptions(o) {
    options = o;
}

export function findFxElements(root) {
    slots = [...root.querySelectorAll(".fx-slot")];
    shakeEl = root.querySelector(".arena-shake");
    if (next >= slots.length) next = 0;
}

function take() {
    if (!slots.length) return null;
    const el = slots[next];
    next = (next + 1) % slots.length;
    for (const a of el.getAnimations()) a.cancel();
    return el;
}

// one slot at cell (x, y) with a kind (CSS class) and a text, animated with keyframes
function spawn(kind, x, y, keyframes, timing, text = "") {
    const el = take();
    if (!el) return;
    el.className = "fx-slot fx-" + kind;
    el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
    const inner = el.firstChild;
    inner.dataset.text = text;
    inner.animate(keyframes, { fill: "forwards", ...timing }).onfinish = () => {
        el.className = "fx-slot";
    };
}

const rnd = (a, b) => a + Math.random() * (b - a);

// a crate breaks: 6 splinters fly out and fall
export function debris(x, y) {
    const n = options.motion ? 6 : 3;
    for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + rnd(-0.4, 0.4);
        const dist = rnd(30, 70);
        const dx = Math.cos(ang) * dist;
        const dy = Math.sin(ang) * dist - 10;
        spawn("shard", x, y, [
            { transform: "translate(0,0) rotate(0deg) scale(1)", opacity: 1 },
            { transform: `translate(${dx}%, ${dy}%) rotate(${rnd(-260, 260)}deg) scale(.9)`, opacity: 1, offset: 0.55 },
            { transform: `translate(${dx * 1.15}%, ${dy + 40}%) rotate(${rnd(-400, 400)}deg) scale(.6)`, opacity: 0 },
        ], { duration: rnd(450, 650), easing: "cubic-bezier(.2,.7,.4,1)" });
    }
    spawn("dust", x, y, [
        { transform: "scale(.4)", opacity: 0.7 },
        { transform: "scale(1.5)", opacity: 0 },
    ], { duration: 500, easing: "ease-out" });
}

// an explosion: a bright flash and a shock ring at the bomb
export function blast(x, y, big = false) {
    spawn("flash", x, y, [
        { transform: "scale(.3)", opacity: 1 },
        { transform: `scale(${big ? 2.6 : 2})`, opacity: 0 },
    ], { duration: 280, easing: "ease-out" });
    spawn("ring", x, y, [
        { transform: "scale(.4)", opacity: 0.9 },
        { transform: `scale(${big ? 3.6 : 2.8})`, opacity: 0 },
    ], { duration: 420, easing: "cubic-bezier(.1,.6,.3,1)" });
    // a dark smoke puff that rises after the flash
    spawn("smoke", x, y, [
        { transform: "translateY(0) scale(.5)", opacity: 0 },
        { transform: "translateY(-10%) scale(1.2)", opacity: 0.55, offset: 0.3 },
        { transform: "translateY(-45%) scale(1.8)", opacity: 0 },
    ], { duration: 900, delay: 120, easing: "ease-out" });
    embers(x, y, big ? 7 : 5);
}

// hot embers thrown out of an explosion
export function embers(x, y, n = 5) {
    if (!options.motion) return;
    for (let i = 0; i < n; i++) {
        const ang = rnd(0, Math.PI * 2);
        const dist = rnd(60, 130);
        spawn("ember", x, y, [
            { transform: "translate(0,0) scale(1)", opacity: 1 },
            { transform: `translate(${Math.cos(ang) * dist}%, ${Math.sin(ang) * dist - 30}%) scale(.4)`, opacity: 0 },
        ], { duration: rnd(380, 620), easing: "cubic-bezier(.15,.8,.35,1)" });
    }
}

// sudden death: a wall block slams down onto a cell, with a dust burst when it lands
export function slam(x, y) {
    spawn("slab", x, y, [
        { transform: "translateY(-160%) scale(1.25)", opacity: 0 },
        { transform: "translateY(-60%) scale(1.12)", opacity: 1, offset: 0.4 },
        { transform: "translateY(0) scale(1)", opacity: 1, offset: 0.8 },
        { transform: "translateY(0) scale(1)", opacity: 0 },
    ], { duration: 260, easing: "cubic-bezier(.5,0,.9,.6)" });
    spawn("dust", x, y, [
        { transform: "scale(.6)", opacity: 0.8 },
        { transform: "scale(1.9)", opacity: 0 },
    ], { duration: 420, delay: 200, easing: "ease-out" });
}

// a comic-book word over an explosion: "BOOM!", bigger words for chains
const WORDS = ["BOOM!", "POW!", "BLAM!", "KABOOM!"];
export function boomWord(x, y, n = 1) {
    if (!options.motion) return;
    const text = n >= 3 ? "MEGA BOOM!" : n === 2 ? "KABOOM!" : WORDS[Math.floor(Math.random() * 3)];
    const rot = rnd(-14, 14);
    spawn("word", x, y, [
        { transform: `translate(0, -20%) scale(.2) rotate(${rot - 20}deg)`, opacity: 0 },
        { transform: `translate(0, -70%) scale(${n > 1 ? 1.35 : 1.1}) rotate(${rot}deg)`, opacity: 1, offset: 0.18 },
        { transform: `translate(0, -85%) scale(${n > 1 ? 1.25 : 1}) rotate(${rot}deg)`, opacity: 1, offset: 0.7 },
        { transform: `translate(0, -110%) scale(.9) rotate(${rot}deg)`, opacity: 0 },
    ], { duration: 750, easing: "cubic-bezier(.2,1.4,.4,1)" }, text);
}

// text floating up from a cell: "+1 FLAME"
export function popup(x, y, text, color) {
    const el = slots.length ? slots[next] : null;
    spawn("pop", x, y, [
        { transform: "translate(0, 0) scale(.6)", opacity: 0 },
        { transform: "translate(0, -45%) scale(1.1)", opacity: 1, offset: 0.2 },
        { transform: "translate(0, -110%) scale(1)", opacity: 0 },
    ], { duration: 1100, easing: "ease-out" }, text);
    if (el) el.style.setProperty("--fx", color || "#FFD166");
}

// a little burst of sparkles (someone picked something up)
export function sparkle(x, y, color) {
    const el = slots.length ? slots[next] : null;
    spawn("sparkle", x, y, [
        { transform: "scale(.2) rotate(0deg)", opacity: 1 },
        { transform: "scale(1.4) rotate(90deg)", opacity: 0 },
    ], { duration: 450, easing: "ease-out" });
    if (el) el.style.setProperty("--fx", color || "#FFD166");
}

// a player lost a life / was knocked out: a puff in their colour
export function poof(x, y, color) {
    const el = slots.length ? slots[next] : null;
    spawn("poof", x, y, [
        { transform: "scale(.5)", opacity: 0.95 },
        { transform: "scale(2.2)", opacity: 0 },
    ], { duration: 600, easing: "ease-out" });
    if (el) el.style.setProperty("--fx", color);
}

// spawn rings at the start of a round
export function spawnPing(x, y, color) {
    const el = slots.length ? slots[next] : null;
    spawn("ping", x, y, [
        { transform: "scale(.6)", opacity: 1 },
        { transform: "scale(1.6)", opacity: 0 },
    ], { duration: 1000, easing: "ease-out", iterations: 3 });
    if (el) el.style.setProperty("--fx", color);
}

// shake the arena; strength grows with how many bombs went off together
let shakeAnim = null;
export function shake(strength = 1) {
    if (!shakeEl || !options.shake || !options.motion) return;
    const s = Math.min(3, strength) * 3; // strength .3 = a small thud
    if (shakeAnim) shakeAnim.cancel();
    shakeAnim = shakeEl.animate([
        { transform: "translate(0,0)" },
        { transform: `translate(${-s}px, ${s * 0.6}px)` },
        { transform: `translate(${s * 0.8}px, ${-s * 0.5}px)` },
        { transform: `translate(${-s * 0.5}px, ${-s * 0.4}px)` },
        { transform: `translate(${s * 0.3}px, ${s * 0.3}px)` },
        { transform: "translate(0,0)" },
    ], { duration: 260 + s * 20, easing: "ease-out" });
}
