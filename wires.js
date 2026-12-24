// The parts about the wire: the two drawings, the trip of one key press, and the chat between two phones.
import * as C from "./game/shared/constants.js";
import { MSG, encode, decode } from "./game/shared/protocol.js";
import { createLobby } from "./game/server/lobby.js";
import { make, sprite, setSprite, whileVisible, calm, button, codeLink, codeBox, light } from "./lib.js";

const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...kids) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.append(...kids);
    return el;
}
const text = (x, y, s, attrs = {}) => svg("text", { x, y, "text-anchor": "middle", ...attrs }, s);

// ---------- the drawings ----------
export function startWiring(host) {
    // 1: everyone talks to the server, nobody to each other
    const people = [["You", 60, 44, "#FF6B55"], ["Prong", 60, 196, "#4AA8FF"], ["Cell", 420, 44, "#93D94A"], ["Ding", 420, 196, "#FFC93C"]];
    const dots = [];
    const talk = svg("svg", { viewBox: "0 0 480 240", role: "img", "aria-label": "Four browsers around one server. Each browser sends keys to the server and gets the world back." });
    for (const [name, x, y, c] of people) {
        const sx = x < 240 ? 190 : 290, sy = y < 120 ? 98 : 142, bx = x < 240 ? x + 48 : x - 48;
        talk.append(svg("path", { d: `M${bx} ${y}H${x < 240 ? 150 : 330}V${sy}H${sx}`, class: "cable", stroke: c }));
        const path = [[bx, y], [x < 240 ? 150 : 330, y], [x < 240 ? 150 : 330, sy], [sx, sy]];
        dots.push({ path, up: true, el: talk.appendChild(svg("rect", { width: 9, height: 9, fill: "#FFC23D" })), t: Math.random() });
        dots.push({ path: [...path].reverse(), el: talk.appendChild(svg("rect", { width: 9, height: 9, fill: "#5FE3FF" })), t: Math.random() });
        talk.append(svg("rect", { x: x - 48, y: y - 26, width: 96, height: 52, class: "plate" }), svg("rect", { x: x - 48, y: y + 20, width: 96, height: 6, fill: c }), text(x, y + 6, name));
    }
    talk.append(svg("rect", { x: 190, y: 72, width: 100, height: 96, class: "plate core" }), text(240, 108, "Server", { class: "dark" }), text(240, 132, "decides", { class: "dark thin" }));

    // 2: 30 updates and 60 frames in the same second
    const beat = svg("svg", { viewBox: "0 0 480 240", role: "img", "aria-label": `In half a second the server sends ${C.TICK_RATE / 2} updates and the screen draws 30 frames.` });
    beat.append(text(24, 46, "Server updates", { "text-anchor": "start" }), text(24, 156, "Drawn frames", { "text-anchor": "start" }));
    const X = (i, n) => 26 + (i / n) * 428;
    const ticks = Array.from({ length: 15 }, (_, i) => beat.appendChild(svg("rect", { x: X(i, 15), y: 62, width: 8, height: 40, class: "tick" })));
    const frames = Array.from({ length: 30 }, (_, i) => beat.appendChild(svg("rect", { x: X(i, 30), y: 172, width: 6, height: 40, class: "tick" })));
    const hand = beat.appendChild(svg("rect", { x: 0, y: 56, width: 3, height: 162, fill: "#FFFDF4" }));

    host.append(
        make("figure", {}, talk, make("figcaption", {}, "Browsers only send keys (amber). The server sends the world back to everyone (blue). Browsers never talk to each other.")),
        make("figure", {}, beat, make("figcaption", {}, `Half a second in slow motion. The server sends ${C.TICK_RATE} updates a second and the screen draws 60 or more, so the browser has to fill the gaps.`)));
    let clock = calm ? 1500 : 0;
    const paint = () => {
        const p = (clock / 5000) % 1;
        hand.setAttribute("x", X(p, 1));
        ticks.forEach((el, i) => el.classList.toggle("on", i / 15 <= p));
        frames.forEach((el, i) => el.classList.toggle("on2", i / 30 <= p));
        for (const d of dots) {
            const legs = d.path.slice(1).map((b, i) => Math.abs(b[0] - d.path[i][0]) + Math.abs(b[1] - d.path[i][1]));
            let left = ((clock / (d.up ? 1900 : 1100) + d.t) % 1) * legs.reduce((a, b) => a + b, 0), i = 0;
            while (left > legs[i] && i < legs.length - 1) left -= legs[i++];
            const a = d.path[i], b = d.path[i + 1], k = left / legs[i];
            d.el.setAttribute("x", a[0] + (b[0] - a[0]) * k - 4.5);
            d.el.setAttribute("y", a[1] + (b[1] - a[1]) * k - 4.5);
        }
    };
    paint();
    if (!calm) whileVisible(host, (dt) => { clock += Math.min(dt, 100); paint(); });
}

// ---------- one key press ----------
const STOPS = [
    [0, "The key goes down", "The browser reports a key. The game looks up what it means and remembers that you are holding it.", "client/input.js#press"],
    [0, "The newest key wins", "You may hold two arrows at once. The last one you pressed counts. Only a change is reported, not every repeat.", "client/input.js#emit"],
    [0, "Your Fizz moves already", "The browser doesn't wait. It moves your own character at once, with the same movement code the server uses.", "client/predict.js#createPredictor"],
    [1, "A small message leaves", `Just a few bytes of text: ${encode(MSG.INPUT, { dir: "right" })}`, "client/net.js#send"],
    [2, "The server reads it", "The WebSocket code unpacks the text, and the lobby hands the direction to the round you are in.", "server/lobby.js#handleInput"],
    [2, "The next tick moves you", `${C.TICK_RATE} times a second the server moves everybody a small step and checks walls, coils and bombs.`, "server/game.js#movePlayers"],
    [3, "The world goes out", "The server describes the world after this tick and sends it to all the browsers in the round.", "server/game.js#snapshot"],
    [4, "The others keep it for a moment", `Your friend's browser collects the updates and draws ${C.INTERP_DELAY_MS} milliseconds in the past. That way it always knows where you were going.`, "client/players.js#addSnapshot"],
    [4, "And you glide across their screen", "In every frame the loop calls the code that puts each character in place. Nothing else on the page is touched.", "client/loop.js#frame"],
];
export function tripDemo(box) {
    const PLACE = [10, 30, 50, 70, 90];
    let at = 0, playing = false, clock = 0;
    const spark = make("i", { class: "trip-spark" });
    const you = sprite("fizz", 2), far = sprite("fizz", 2);
    for (const s of [you, far]) setSprite(s, { dir: "right" });
    const map = make("div", { class: "trip-map", "aria-hidden": "true" }, make("div", { class: "trip-wire" }),
        make("div", { class: "trip-node" }, make("div", { class: "trip-screen" }, you), make("b", {}, "You")), make("div", { class: "trip-node core" }, make("div", { class: "trip-screen" }, make("i", { class: "trip-chip" })), make("b", {}, "Server")), make("div", { class: "trip-node" }, make("div", { class: "trip-screen" }, far), make("b", {}, "Your friend")), spark);
    const steps = make("ol", { class: "trip-steps" }, STOPS.map(([, t], i) => make("li", {}, make("button", { "aria-label": `Stop ${i + 1}: ${t}`, onclick: () => { play(false); go(i); } }, String(i + 1)))));
    const say = make("div", { class: "trip-text", "aria-live": "polite" });
    function go(i) {
        at = i;
        const [place, title, what, code] = STOPS[i];
        spark.style.left = PLACE[place] + "%";
        you.classList.toggle("walk", i >= 2);
        far.classList.toggle("walk", i >= 8);
        you.style.left = i >= 2 ? "44%" : "8%";
        far.style.left = i >= 8 ? "44%" : "8%";
        map.children[2].classList.toggle("busy", place === 2);
        [...steps.children].forEach((li, n) => { li.firstChild.setAttribute("aria-current", n === i ? "step" : "false"); li.classList.toggle("past", n < i); });
        say.replaceChildren(make("h4", {}, `${i + 1}. ${title}`), make("p", {}, what), codeBox(code, 10), codeLink(code));
        back.disabled = i === 0;
        next.textContent = i === STOPS.length - 1 ? "Press the key again" : "Next stop";
    }
    const back = button("Back", () => { play(false); go(at - 1); });
    const next = make("button", { class: "btn sm", onclick: () => { play(false); go((at + 1) % STOPS.length); } }, "Next stop");
    const auto = button("Play it", () => play(!playing));
    const play = (on) => { playing = on; clock = 0; auto.textContent = on ? "Stop" : "Play it"; if (on && at === STOPS.length - 1) go(0); };
    box.append(map, steps, say, make("div", { class: "row" }, next, back, auto));
    go(0);
    whileVisible(box, (dt) => { if (playing && (clock += Math.min(dt, 300)) > 2200) { clock = 0; if (at < STOPS.length - 1) go(at + 1); else play(false); } });
}

// ---------- two phones ----------
export function chatDemo(box) {
    const lobby = createLobby({ waitMs: 2 ** 31 - 1 }); // the room never starts a round here
    const log = make("div", { class: "wire-log", role: "log", "aria-label": "What travels over the wire" });
    const sent = new Set();
    function line(dir, name, raw) {
        const el = make("div", { class: "wire-line " + dir }, make("b", {}, dir === "up" ? `${name} to server` : `Server to ${name}`), make("code", {}, raw.length > 170 ? raw.slice(0, 170) + "\u2026" : raw));
        log.prepend(el);
        while (log.childElementCount > 40) log.lastChild.remove();
        if (!calm) el.animate([{ background: "#2B6157" }, { background: "transparent" }], 900);
    }
    function phone(name, char, hello) {
        const list = make("ol", { class: "phone-log", tabindex: "0", "aria-label": `${name}'s chat` });
        const input = make("input", { "aria-label": `Message from ${name}`, placeholder: "Say something", autocomplete: "off", value: hello });
        const on = { message: [], close: [] };
        const ws = {
            on: (t, fn) => on[t].push(fn),
            send(raw) {
                const m = decode(raw);
                if (m.type !== MSG.CHAT && m.type !== MSG.ERROR) return;
                line("down", name, raw);
                list.append(m.type === MSG.CHAT ? make("li", { class: m.from === name ? "mine" : "" }, make("b", {}, m.from), make("span", {}, m.text)) : make("li", { class: "refused" }, m.message));
                while (list.childElementCount > 40) list.firstChild.remove();
                list.scrollTop = list.scrollHeight;
            },
        };
        const up = (type, payload) => { const raw = encode(type, payload); if (type === MSG.CHAT) line("up", name, raw); on.message.forEach((fn) => fn(raw)); };
        lobby.connect(ws);
        up(MSG.JOIN, { nickname: name });
        const say = (t) => { up(MSG.CHAT, { text: t }); sent.add(name); if (sent.size === 2) light("chat"); };
        const form = make("form", { onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) say(input.value); input.value = ""; } }, input, make("button", { class: "btn sm" }, "Send"));
        const el = make("div", { class: "phone" }, make("div", { class: "phone-top" }, sprite(char, 1), make("b", {}, name)), list, form);
        el.say = say;
        return el;
    }
    const a = phone("Fizz", "fizz", "ready?"), b = phone("Prong", "prong", "always. gl!");
    box.append(make("div", { class: "phones" }, a, b), make("h4", {}, "On the wire, newest first"), log,
        make("div", { class: "row" }, button("Fizz sends 7 lines at once", () => { for (let i = 1; i <= 7; i++) a.say(`spam ${i}`); }), button("Prong sends some HTML", () => b.say('<img src=x onerror="alert(1)"> <b>hi</b>'))));
}
