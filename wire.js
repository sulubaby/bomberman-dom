// The live wire: runs down the page from section to section and lights a fuse at each one.
// Every stretch is a plain element that grows with transform, and the spark at its end trails the scroll a little.
import { make, calm } from "./lib.js";
import { onFrame } from "./game/client/loop.js";

const CROSS = 280; // how many scrolled pixels the wire takes to cross the page

export function startWire() {
    const main = document.querySelector("main");
    const host = make("div", { class: "wire", "aria-hidden": "true" });
    const tip = make("i", { class: "wire-tip" });
    const stops = [...main.children].slice(1).concat(null); // every section after the first, and the end of the page
    // a stretch along the side, then one across the page with a fuse in the middle
    const parts = stops.map(() => { const down = make("i", { class: "wire-part" }, make("b")), over = make("i", { class: "wire-part" }, make("b")), fuse = make("i", { class: "plug" }, make("b")); host.append(down, over, fuse); return { down, over, fuse }; });
    host.append(tip);
    main.append(host);
    let at = null, left = 0, right = 0, dirty = true, shown = [];

    function measure() {
        const top = main.getBoundingClientRect().top, w = main.clientWidth;
        const gutter = parseFloat(getComputedStyle(main.children[0]).paddingLeft);
        left = Math.round(Math.max(5, Math.min(gutter / 2, 40)));
        right = w - left;
        let from = main.children[0].querySelector(".cabinet").getBoundingClientRect().top - top;
        parts.forEach((p, i) => {
            const y = stops[i] ? stops[i].getBoundingClientRect().top - top : main.clientHeight - 34;
            Object.assign(p, { from, y, x: i % 2 ? right : left });
            p.down.style.cssText = `left:${p.x - 2}px;top:${from}px;width:4px;height:${y - from}px`;
            p.over.style.cssText = `left:${left - 2}px;top:${y - 2}px;width:${right - left + 4}px;height:4px;--from:${i % 2 ? "right" : "left"}`;
            p.fuse.style.cssText = `left:${w / 2}px;top:${y}px`;
            from = y;
        });
        shown = [];
        dirty = true;
    }
    const cut = (v) => Math.max(0, Math.min(1, v));
    function draw(y) {
        let tx = left, ty = parts[0].from;
        parts.forEach((p, i) => {
            const start = i ? p.from + CROSS : p.from;
            const d = cut((y - start) / Math.max(1, p.y - start)), o = cut((y - p.y) / CROSS);
            if (d > 0) { tx = p.x; ty = p.from + (p.y - p.from) * d; }
            if (o > 0) tx = i % 2 ? right - (right - left) * o : left + (right - left) * o;
            const key = d + "|" + o;
            if (shown[i] === key) return;
            shown[i] = key;
            p.down.firstChild.style.transform = `scaleY(${d})`;
            p.over.firstChild.style.transform = `scaleX(${o})`;
            p.fuse.classList.toggle("on", o >= 0.5);
        });
        tip.style.transform = `translate(${tx - 16}px, ${ty - 16}px)`;
        tip.hidden = y <= parts[0].from || y >= parts.at(-1).y + CROSS;
    }
    new ResizeObserver(measure).observe(main);
    measure();
    if (calm) return draw(Infinity);
    const goal = () => {
        const seen = scrollY - main.offsetTop + innerHeight * 0.62;
        // the page can't scroll far enough to pull the last stretch in, so speed up near the bottom
        const rest = document.documentElement.scrollHeight - innerHeight - scrollY;
        return rest < 500 ? seen + (1 - Math.max(0, rest) / 500) * (parts.at(-1).y + CROSS - seen) : seen;
    };
    onFrame((dt) => {
        const to = goal();
        if (at === null) at = to;
        if (!dirty && Math.abs(to - at) < 0.5) return;
        dirty = false;
        at += (to - at) * (1 - Math.exp(-Math.min(dt, 60) / 110));
        draw(at);
    });
}
