// The page: the embedded game, the cast and the art section. The rest is in parts.js, how.js, quiz.js.
import { ART, MUSIC, PALETTE, SCRIPTS } from "./data.js";
import { PLAYER_LOOKS } from "./game/client/theme.js";
import { BOT_THINK_MS } from "./game/server/bot.js";
import { $, make, sprite, setSprite, holdButton, keysOn, LAMPS, lampsLit, onLamp, calm } from "./lib.js";
import { startParts } from "./parts.js";
import { startHow } from "./how.js";
import { startLook } from "./look.js";
import { startBench } from "./bench.js";
import { startCode } from "./code.js";
import { startWire } from "./wire.js";
import { startQuiz } from "./quiz.js";

// ---------- the game ----------
// The game runs in a frame of its own (game/index.html). Page and frame only talk with postMessage.
export const game = {
    frame: null,
    listeners: new Set(),
    delay: 0,
    send(data) { this.frame?.contentWindow?.postMessage({ fusebox: true, ...data }, "*"); },
    start(scene, quiet = false) {
        this.stop();
        const frame = make("iframe", { src: `game/index.html?v=2#${scene}`, title: "Fusebox, the game", allow: "autoplay; fullscreen" });
        frame.addEventListener("load", () => { if (!quiet) { frame.focus({ preventScroll: true }); this.send({ cmd: "focus" }); } });
        this.frame = frame;
        $("poster").hidden = true;
        $("screen").append(frame);
        $("play-btns").hidden = false;
        $("pad").hidden = false;
        $("cabinet").classList.add("on");
        $("play-note").replaceChildren(...(scene === "watch"
            ? ["A robot holds your keys. Press a move key to take over."]
            : matchMedia("(pointer: coarse)").matches ? ["Use the buttons to walk and to drop a bomb."]
            : [make("kbd", {}, "WASD"), " or arrows move, ", make("kbd", {}, "Space"), " drops a bomb. Click the game if the keys don't answer."]));
        if (!quiet && innerWidth <= 760) $("cabinet").scrollIntoView({ block: "start", behavior: "instant" });
        this.emit({ kind: "start" });
    },
    stop() {
        this.frame?.remove();
        this.frame = null;
        $("poster").hidden = false;
        $("play-btns").hidden = true;
        $("pad").hidden = true;
        $("cabinet").classList.remove("on");
        this.emit({ kind: "stop" });
    },
    emit(data) { this.listeners.forEach((fn) => fn(data)); },
};
addEventListener("message", (e) => {
    if (!game.frame || e.source !== game.frame.contentWindow || !e.data?.fusebox) return;
    if (e.data.kind === "ready") game.send({ cmd: "delay", ms: game.delay });
    if (e.data.kind === "takeover") $("play-note").textContent = "You have the keys now. Move with WASD or the arrows, Space drops a bomb.";
    game.emit(e.data);
});
for (const b of document.querySelectorAll("[data-scene]")) b.onclick = () => game.start(b.dataset.scene);
$("change").onclick = () => { game.stop(); document.querySelector("[data-scene]").focus(); };
$("full").onclick = async () => {
    try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await $("cabinet").requestFullscreen();
        game.frame?.focus();
    } catch { $("play-note").textContent = "Full screen is not allowed here."; }
};
if (!document.fullscreenEnabled) $("full").hidden = true;
for (const b of $("pad").querySelectorAll("button")) holdButton(b, (down) => game.send({ cmd: "key", code: b.dataset.code, down }));
$("music-note").hidden = MUSIC;

if (ART.home) $("poster").style.setProperty("--scene", `url(${ART.home.src})`);
else $("poster").classList.add("plain");
if (ART.mark) document.querySelector(".mark").style.backgroundImage = `url(${ART.mark.src})`;

// ---------- the cast ----------
const seat = (i) => [["Seat", String(i + 1)], ["Starts", PLAYER_LOOKS[i].corner.toLowerCase()], ["Marker", PLAYER_LOOKS[i].shape]];
const CAST = [
    { id: "fizz", name: "Fizz", who: "A light bulb with a hot head. Fizz lights up first and thinks later, usually while standing next to a bomb.", facts: seat(0) },
    { id: "prong", name: "Prong", who: "A wall plug. Prong's two metal ears pick up every hum in the cabinet, and Prong complains about most of them.", facts: seat(1) },
    { id: "cell", name: "Cell", who: "A battery. Cell saves energy, walks in straight lines and has never once been in a hurry.", facts: seat(2) },
    { id: "ding", name: "Ding", who: "An alarm bell, round and loud. Ding can't keep a secret, so everyone knows where Ding is.", facts: seat(3) },
    { id: "breaker", name: "Breaker", who: "The grumpy circuit breaker. Breaker is the computer player in co-op, and would like everybody to switch off.", facts: [["Played by", "server/bot.js"], ["Thinks", `every ${BOT_THINK_MS} ms`], ["Seat", "4, in co-op"]] },
];
const POSES = [["Walk", null], ["Cheer", 0], ["Hurt", 2], ["Out", 3]];
let who = 0;
let dir = "down";
let pose = null;
function showCast() {
    const c = CAST[who];
    const s = $("hero-sprite");
    setSprite(s, { name: c.id, pose });
    if (pose === null) setSprite(s, { dir });
    s.classList.toggle("walk", pose === null);
    s.classList.toggle("cheer", pose === 0);
    $("bio-name").textContent = c.name;
    $("bio-text").textContent = c.who;
    $("bio-facts").replaceChildren(...c.facts.map(([k, v]) => make("div", {}, make("dt", {}, k), make("dd", {}, v))));
    $("cast-list").querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", i === who));
    $("stage-keys").querySelectorAll("[data-pose]").forEach((b, i) => b.setAttribute("aria-pressed", POSES[i][1] === pose));
}
const turn = (d) => { dir = d; pose = null; showCast(); };
$("cast-list").append(...CAST.map((c, i) => make("button", { onclick: () => { who = i; showCast(); } }, sprite(c.id, 2, "walk"), make("span", {}, c.name))));
$("stage-keys").append(
    make("div", { class: "turn" }, ["left", "up", "down", "right"].map((d) => make("button", { class: "key " + d, "aria-label": `Face ${d}`, onclick: () => turn(d) }, make("i")))),
    make("div", { class: "poses" }, POSES.map(([label, p]) => make("button", { class: "chip", "data-pose": label, onclick: () => { pose = p; showCast(); } }, label))));
keysOn($("stage"), { dir: (d) => d && turn(d) });
showCast();
$("walkers").append(...CAST.map((c, i) => { const s = sprite(c.id, 3, "walk"); setSprite(s, { dir: i === 4 ? "down" : i < 2 ? "right" : "left" }); return s; }));

// ---------- the art ----------
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const letterOf = Object.fromEntries(PALETTE.map(([name], i) => [name, LETTERS[i]]));
const hex = Object.fromEntries(PALETTE);
const N = 12;
const BULB = [
    "....kkkk....", "..kkRRRRkk..", ".kRRRggRRrk.", ".kRwgyygrrk.", "kRRRgRRgrrrk", "kRRRRggRrrrk",
    ".kRRrrrrrdk.", ".kkrrrrrdkk.", "..kkccccok..", "...kcooook..", "...kccccok..", "....kkkkk...",
];
const BULB_KEY = { k: "ink", R: "red1", r: "red", d: "red2", g: "glow", y: "amber", w: "white", c: "copper", o: "rust" };
const bulb = () => BULB.flatMap((r) => [...r].map((c) => BULB_KEY[c] || null));
let pixels = bulb();
let colour = "amber";
let cursor = 0;
let erasing = false;
const pix = $("pix");
pix.append(...pixels.map(() => make("i")));
function drawPix() {
    [...pix.children].forEach((el, i) => {
        el.style.background = pixels[i] ? hex[pixels[i]] : "";
        el.classList.toggle("cur", i === cursor);
    });
    const rows = [];
    for (let y = 0; y < N; y++) rows.push(pixels.slice(y * N, y * N + N).map((c) => (c ? letterOf[c] : ".")).join(""));
    $("pix-text").textContent = rows.join("\n");
}
const paint = (i) => { cursor = i; pixels[i] = erasing ? null : colour; drawPix(); };
const under = (e) => [...pix.children].indexOf(document.elementFromPoint(e.clientX, e.clientY));
pix.addEventListener("pointerdown", (e) => { const i = under(e); if (i >= 0) { pix.dataset.on = 1; paint(i); } });
addEventListener("pointermove", (e) => { if (pix.dataset.on) { const i = under(e); if (i >= 0) paint(i); } });
for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => delete pix.dataset.on);
pix.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -N, ArrowDown: N }[e.key];
    if (step) { cursor = (cursor + step + N * N) % (N * N); drawPix(); } else if (e.key === " ") paint(cursor); else return;
    e.preventDefault();
});
const setEraser = (on) => { erasing = on; $("pix-erase").setAttribute("aria-pressed", on); };
$("pix-erase").onclick = () => setEraser(!erasing);
$("pix-clear").onclick = () => { pixels.fill(null); drawPix(); };
$("pix-reset").onclick = () => { pixels = bulb(); drawPix(); };
const groups = new Map();
for (const [name, value, group] of PALETTE) groups.set(group, [...(groups.get(group) || []), [name, value]]);
$("palette").append(...[...groups].map(([group, list]) => make("div", { class: "pal" },
    make("p", {}, group.charAt(0).toUpperCase() + group.slice(1)),
    make("div", { class: "swatches" }, list.map(([name, value]) => make("button", {
        "data-name": name, "aria-pressed": name === colour, "aria-label": `${name}, ${value}`,
        onclick: () => {
            colour = name;
            setEraser(false);
            document.querySelectorAll(".swatches button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.name === name));
        },
    }, make("i", { style: `background:${value}` }), make("b", {}, `${letterOf[name]} ${name}`), make("span", {}, value)))))));
drawPix();
$("scripts").append(...SCRIPTS.map(([file, what]) => make("div", {}, make("dt", {}, file), make("dd", {}, what))));
const SCENES = [["home", "The home screen"], ["game", "Behind a round"], ["results", "The results"], ["stage", "The waiting room stage"]];
$("scenes").append(...SCENES.filter(([k]) => ART[k]).map(([k, text]) => make("figure", {}, make("img", { src: ART[k].src, alt: text, loading: "lazy", width: ART[k].w, height: ART[k].h }), make("figcaption", {}, `${text}, ${ART[k].w} x ${ART[k].h} pixels`))));

// ---------- the fuse panel ----------
const SURGE_AT = 5; // lamps needed for the power surge round
const panel = $("panel-list");
function showPanel() {
    const n = lampsLit.size;
    $("lamps").replaceChildren(...LAMPS.map(([id]) => make("i", { class: lampsLit.has(id) ? "on" : "" })));
    $("lamp-count").textContent = `${n} of ${LAMPS.length} lamps`;
    const open = n >= SURGE_AT;
    $("surge").disabled = !open;
    $("surge").textContent = open ? "Power surge" : `Power surge (light ${SURGE_AT} lamps)`;
    panel.replaceChildren(make("p", {}, n === LAMPS.length ? "Every lamp is lit. The whole cabinet thanks you." : `Each lamp is something to try on this page. ${open ? "The power surge round is open: every broken coil leaves a power-up." : `${SURGE_AT} lamps open a special round, the power surge.`}`),
        make("ul", {}, LAMPS.map(([id, text, at]) => make("li", { class: lampsLit.has(id) ? "on" : "" }, make("i"), make("a", { href: "#" + at, onclick: () => togglePanel(false) }, text)))));
}
function togglePanel(on) {
    panel.hidden = !on;
    $("panel-tab").setAttribute("aria-expanded", String(on));
}
$("panel-tab").onclick = () => togglePanel(panel.hidden);
addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { togglePanel(false); $("panel-tab").focus(); } });
document.addEventListener("click", (e) => { if (!$("panel").contains(e.target)) togglePanel(false); });
let noteTimer = null;
onLamp.add((id) => {
    showPanel();
    document.querySelector(".lamp-note")?.remove();
    const n = lampsLit.size;
    const note = make("p", { class: "lamp-note", role: "status" }, make("i"), n === LAMPS.length ? "All the lamps are lit!" : n === SURGE_AT ? "Five lamps! The power surge round is open, up at the top." : `Lamp lit: ${LAMPS.find((l) => l[0] === id)[1].toLowerCase()}`);
    $("panel").prepend(note);
    if (!calm) $("lamps").children[LAMPS.findIndex((l) => l[0] === id)].animate([{ transform: "scale(3)" }, { transform: "scale(1)" }], { duration: 600, easing: "ease-out" });
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => note.remove(), 4200);
});
showPanel();

// out of the way while the buttons of the game are on screen
new IntersectionObserver(([e]) => $("panel").classList.toggle("away", e.isIntersecting)).observe(document.querySelector("#cabinet .bar"));

// ---------- the sounds ----------
let sound = null, soundKey = null;
function stopSound() {
    sound?.pause();
    soundKey?.setAttribute("aria-pressed", "false");
    sound = soundKey = null;
}
function soundButton([path, name]) {
    const key = make("button", { class: "chip", "aria-pressed": "false", onclick: () => {
        const again = soundKey === key;
        stopSound();
        if (again && path.startsWith("music")) return;
        sound = new Audio(`game/client/assets/${path}?v=2`);
        soundKey = key;
        sound.volume = path.startsWith("music") ? 0.5 : 0.7;
        sound.onended = stopSound;
        key.setAttribute("aria-pressed", "true");
        sound.play().catch(() => {});
    } }, name);
    return key;
}
$("songs").append(...[["menu", "Menu"], ["match", "Round"], ["sudden", "Sudden death"], ["results", "Results"]].map(([f, n]) => soundButton([`music/${f}.mp3`, n])));
$("sounds").append(...[["boom", "Bomb"], ["bigBoom", "Big bomb"], ["place", "Drop a bomb"], ["crate", "Coil breaks"], ["pickup", "Power-up"], ["hurt", "Hit"], ["out", "Out"], ["revive", "Ghost returns"], ["alarm", "Alarm"], ["siren", "Siren"], ["crushed", "Crushed"], ["go", "Go"], ["win", "Win"], ["lose", "Lose"]].map(([f, n]) => soundButton([`sfx/${f}.wav`, n])));
// the game brings its own music, so the page goes quiet when a round is started
document.querySelectorAll("[data-scene]").forEach((b) => b.addEventListener("click", stopSound));

startParts();
startLook();
startBench();
startHow(game);
startQuiz();
startCode();
startWire();
// the sections above were filled in just now, so a link to one of them has to be followed again
if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
