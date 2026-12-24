// The home screen's street: the whole cast runs along the bottom of the picture, chased by Breaker,
// then they all come back the other way. Same technique as the game: the rAF loop writes
// transform + data-dir on elements the framework drew (found after each render), no re-render.
import { onFrame } from "./loop.js";

const SPEED = 170;             // px per second
const GAP = 120;               // px between two runners
const MARGIN = 160;            // how far off screen they turn around
let runners = [];
let t = 0;
let width = window.innerWidth; // read on resize only, never inside the frame loop
window.addEventListener("resize", () => { width = window.innerWidth; });

export function findRunners(root) {
    runners = [...root.querySelectorAll(".street .runner")];
}

onFrame((dt) => {
    if (runners.length === 0) return;
    t += (dt / 1000) * SPEED;
    const trip = width + 2 * MARGIN + GAP * runners.length; // one crossing, until the last one is out
    const lap = t % (trip * 2);
    const back = lap >= trip;
    const d = back ? lap - trip : lap;
    for (const el of runners) {
        // the first four run ahead, Breaker (the last one) follows a bit further behind
        const i = Number(el.dataset.lap);
        const along = d - i * GAP - (i === runners.length - 1 ? GAP / 2 : 0) - MARGIN;
        const x = back ? width - along - 48 : along;
        el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
        const dir = back ? "left" : "right";
        if (el.dataset.dir !== dir) el.dataset.dir = dir;
    }
});
