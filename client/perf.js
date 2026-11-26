// The FPS meter (top-right chip): bars for the last 20 seconds, frames per second, the worst
// frame time and dropped frames. It lives outside #app on purpose: updating it once a second
// must not make the framework redraw the page. Built once with plain DOM calls.
import { startLoop } from "./loop.js";

const BARS = 20;

export function startPerfMeter(el) {
    el.innerHTML = "";
    const bars = document.createElement("div");
    bars.className = "perf-bars";
    const barEls = [];
    for (let i = 0; i < BARS; i++) {
        const b = document.createElement("span");
        bars.appendChild(b);
        barEls.push(b);
    }
    const text = document.createElement("div");
    text.className = "perf-text";
    const fps = document.createElement("b");
    const detail = document.createElement("span");
    text.append(fps, detail);
    el.append(bars, text);

    const history = [];
    startLoop((s) => {
        history.push(s.fps);
        if (history.length > BARS) history.shift();
        for (let i = 0; i < BARS; i++) {
            const v = history[i - (BARS - history.length)];
            const bar = barEls[i];
            // bar height: 60 fps = full; below 55 the bar turns amber, below 45 red
            const h = v === undefined ? 0 : Math.min(1, v / 60);
            bar.style.transform = `scaleY(${Math.max(0.08, h)})`;
            bar.className = v === undefined ? "" : v >= 55 ? "ok" : v >= 45 ? "meh" : "bad";
        }
        fps.textContent = `${s.fps} FPS`;
        fps.className = s.fps >= 55 ? "ok" : s.fps >= 45 ? "meh" : "bad";
        detail.textContent = `worst ${s.worstMs} ms · ${s.dropped} drops · ${s.renders} renders/s`;
    });
}
