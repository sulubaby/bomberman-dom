// Screen 3: the round. Player cards | the arena | chat.
//
// The arena is drawn at its design size (744 x 648) and scaled to fit the window with one
// CSS transform (--k, set on resize). Inside, every cell and entity is 48 px, and anything
// that moves is positioned with translate(x * 100%, y * 100%) (2D: no layer for static things) of a one-cell element.
import { h } from "/framework/index.js";
import { WALL, BLOCK, SPAWNS } from "/shared/map.js";
import { BASE_SPEED, SPEED_STEP } from "/shared/constants.js";
import { brand, topActions, icon, pod, kbd } from "./common.js";
import { chatView } from "./chat.js";
import { FX_SLOTS } from "../fx.js";
import { POWERUPS, TEAMS, MODES_INFO } from "../theme.js";

// 2D translate on purpose: translate3d would give every static bomb/flame/power-up its own compositor layer
const at = (x, y) => `translate(${x * 100}%, ${y * 100}%)`;
export const ord = (n) => n + ({ 1: "st", 2: "nd", 3: "rd" }[n] || "th");

// which flame piece to draw in a cell, from its burning neighbours
function flameShapes(flames) {
    const set = new Set(flames.map((f) => `${f.x},${f.y}`));
    return flames.map((f) => {
        const l = set.has(`${f.x - 1},${f.y}`);
        const r = set.has(`${f.x + 1},${f.y}`);
        const u = set.has(`${f.x},${f.y - 1}`);
        const d = set.has(`${f.x},${f.y + 1}`);
        const horiz = l || r;
        const vert = u || d;
        let cls = "f-c";
        if (horiz && !vert) cls = l && r ? "f-h" : l ? "f-r" : "f-l";
        else if (vert && !horiz) cls = u && d ? "f-v" : u ? "f-d" : "f-u";
        return { ...f, cls };
    });
}

function boardView(state) {
    const { game, me } = state;
    const { map } = game;
    const cells = [];
    for (let i = 0; i < map.cells.length; i++) {
        const x = i % map.cols;
        const y = Math.floor(i / map.cols);
        const c = map.cells[i];
        let k = (x + y) % 2 ? "fb" : "fa";
        if (c === WALL) k = x === 0 || y === 0 || x === map.cols - 1 || y === map.rows - 1 ? "rim" : "wall";
        else if (c === BLOCK) k = "crate";
        else {
            // floor: shaded under a block above it (a cast shadow), and a few tufts of grass
            if (y > 0 && map.cells[i - map.cols] !== ".") k += " shade";
            if ((x * 7 + y * 13) % 11 === 0) k += " tuft";
        }
        cells.push(h("div", { class: "t " + k }));
    }
    const lookOf = (id) => (game.players.find((p) => p.id === id) || {}).look || { color: "#EEF1F8" };

    return h("div", { class: "board" },
        cells,
        h("div", { class: "layer" },
            state.settings.blastPreview && game.danger.map((d) => h("div", { class: "ent dz" + (d.soon ? " soon" : ""), style: `transform: ${at(d.x, d.y)}` }))),
        h("div", { class: "layer" },
            game.closing.map((c) => h("div", { key: `${c.x},${c.y}`, class: "ent dz closing", style: `transform: ${at(c.x, c.y)}` }))),
        h("div", { class: "layer" },
            game.powerups.map((u) => h("div", { key: `${u.x},${u.y}`, class: "ent pu", style: `transform: ${at(u.x, u.y)}`, title: POWERUPS[u.type].label },
                h("div", { class: "chip", style: `color: ${POWERUPS[u.type].color}` }, icon(u.type))))),
        h("div", { class: "layer" },
            flameShapes(game.flames).map((f) => h("div", { class: "ent fl " + f.cls, style: `transform: ${at(f.x, f.y)}` }, h("i")))),
        h("div", { class: "layer" },
            game.bombs.map((b) => h("div", {
                key: b.id,
                class: "ent bomb" + (b.sliding ? " sliding" : "") + (b.total > 5000 ? " long" : ""),
                style: `transform: ${at(b.x, b.y)}; --at: ${at(b.x, b.y)}; --c: ${lookOf(b.owner).color}`,
                "data-end": String(b.end),
                "data-total": String(b.total),
            },
            h("div", { class: "ring" }), h("div", { class: "fz" }, h("b")), h("div", { class: "fuse" }),
            h("div", { class: "ball" }), h("div", { class: "spark" })))),
        h("div", { class: "layer" },
            game.players.map((p) => {
                const mine = me && p.id === me.id;
                return pod(p.look, {
                    cls: "ent" + (mine ? " me" : ""),
                    attrs: { key: p.id, "data-id": String(p.id), style: `--c: ${p.look.color}; transform: ${at(SPAWNS[p.slot].x, SPAWNS[p.slot].y)}` },
                    tag: h("span", { class: "nt" }, mine ? "you" : p.nickname),
                });
            })),
        h("div", { class: "layer" },
            Array.from({ length: FX_SLOTS }, () => h("div", { class: "ent fx-slot" }, h("span")))));
}

function playerCard(p, stats, state) {
    const mine = state.me && p.id === state.me.id;
    const s = stats || { lives: 3, alive: true, bombs: 1, range: 1, speed: BASE_SPEED };
    const out = !s.alive && !s.ghost;
    const lifeText = out ? "Out" : s.ghost ? "Ghost" : `${s.lives} ${s.lives === 1 ? "life left" : "lives"}`;
    const hearts = [];
    for (let i = 1; i <= Math.max(3, s.lives); i++) hearts.push(icon("heart", i <= s.lives ? "on" : ""));
    const teamName = p.team === 0 || p.team === 1 ? (state.game.mode === "coop" ? null : TEAMS[p.team].name.replace("Team ", "")) : null;
    const extras = ["bombPass", "blockPass", "detonator", "bombPush"].filter((k) => s[k]);
    return h("div", {
        class: "card" + (mine ? " me" : "") + (out ? " dead" : ""),
        style: `--c: ${p.look.color}`,
        "data-card": String(p.id),
    },
    h("div", { class: "card-top" },
        h("div", { class: "avatar" }, pod(p.look)),
        h("div", { class: "card-id" },
            h("b", {}, p.nickname, mine && h("span", { class: "tag" }, "YOU"), p.bot && h("span", { class: "tag" }, "BOT")),
            h("small", {}, h("span", { class: `shp ${p.look.shape}`, style: "background: var(--c)" }), `P${p.slot + 1}`,
                h("span", {}, "· " + (teamName ? teamName + " · " : "") + lifeText)))),
    h("div", { class: "card-bottom" },
        h("div", { class: "hearts", "aria-label": lifeText }, hearts),
        h("div", { class: "stats" },
            h("span", { class: "b", title: "Bombs at once" }, icon("bombs"), String(s.bombs)),
            h("span", { class: "f", title: "Flame range" }, icon("flames"), String(s.range)),
            h("span", { class: "s", title: "Speed level" }, icon("speed"), String(Math.round((s.speed - BASE_SPEED) / SPEED_STEP) + 1)))),
    extras.length > 0 && h("div", { class: "extras" },
        extras.map((k) => h("span", { title: POWERUPS[k].label, style: `color: ${POWERUPS[k].color}` }, icon(k)))),
    s.ghost && mine && h("span", { class: "ghost-note" }, "Touch a living player to come back. Flames end you for good."));
}

function overlays(state, actions) {
    const { game } = state;
    const meP = state.me && game.players.find((p) => p.id === state.me.id);
    const out = [];
    if (game.toast) {
        out.push(h("div", { class: "toast", role: "status" },
            h("span", { class: "dot", style: `background: ${game.toast.color}` }), game.toast.text));
    }
    if (game.intro !== null) {
        const go = game.intro === "GO";
        out.push(h("div", { class: "overlay dim" },
            h("div", { class: "num" + (go ? " go" : "") }, go ? "GO!" : String(game.intro)),
            !go && meP && h("div", { class: "hint-box" },
                h("b", {}, `You start ${meP.look.corner.toLowerCase()}`),
                h("span", {}, "Two free cells around every corner, so your first bomb is safe"))));
    }
    if (game.fate && game.fate.kind === "ghost") {
        out.push(h("div", { class: "banner top", role: "status" },
            icon("ghost"),
            h("div", { class: "banner-text" },
                h("b", {}, "You're a ghost"),
                h("span", {}, "Touch a living player to come back with 1 life. A flame ends you for good."))));
    }
    if (game.suddenFlash) {
        out.push(h("div", { class: "overlay sd-title" },
            h("div", { class: "num sd" }, "SUDDEN DEATH"),
            h("div", { class: "hint-box" },
                h("b", {}, "The walls are closing in"),
                h("span", {}, "Bombs are faster and reach one cell further. Get to the middle!"))));
    }
    if (game.fate && game.fate.kind === "out") {
        out.push(h("div", { class: "banner", role: "status" },
            h("div", { class: "avatar" }, meP && pod(meP.look)),
            h("div", { class: "banner-text" },
                h("b", {}, `You're out · ${ord(game.fate.place)} place`),
                h("span", {}, (game.fate.crushed ? "The walls got you. " : game.fate.by ? `Caught by ${game.fate.by}'s blast. ` : "") + "Keep watching, the chat stays open.")),
            h("button", { type: "button", class: "btn ghost sm", onclick: actions.backToLobby }, "Leave")));
    }
    return out;
}

function touchControls(actions) {
    const btn = (dir, label, area) => h("button", {
        type: "button", "aria-label": label, style: `grid-area: ${area}`,
        onpointerdown: (e) => { e.preventDefault(); actions.touchDir(dir, true); },
        onpointerup: () => actions.touchDir(dir, false),
        onpointerleave: () => actions.touchDir(dir, false),
        onpointercancel: () => actions.touchDir(dir, false),
    }, icon("back", "dir-" + dir));
    return h("div", { class: "touch", "aria-label": "Touch controls" },
        h("div", { class: "dpad" },
            btn("up", "Up", "1 / 2"), btn("left", "Left", "2 / 1"), btn("right", "Right", "2 / 3"), btn("down", "Down", "3 / 2")),
        h("button", { type: "button", class: "touch-bomb", onpointerdown: (e) => { e.preventDefault(); actions.bomb(); } }, "BOMB"));
}

export function gameView(state, actions) {
    const { game } = state;
    const meP = state.me && game.players.find((p) => p.id === state.me.id);
    const spectating = game.fate && game.fate.kind === "out";
    const modeLabel = MODES_INFO[game.mode] ? MODES_INFO[game.mode].label : "";
    return h("div", { class: "screen screen-game" },
        h("header", { class: "topbar game-top" },
            h("div", { class: "brand" },
                h("div", { class: "brand-mark", style: "width: 34px; height: 34px; font-size: 20px" }, icon("logo")),
                h("span", { class: "brand-name", style: "font-size: 20px" }, "FUSEBOX"),
                h("span", { class: "round-info" }, `Round ${game.round} · ${modeLabel} · ${game.players.length} players`),
                spectating && h("span", { class: "badge" }, "SPECTATING")),
            h("div", { class: "timebox" + (game.sudden ? " sudden" : ""), title: "Round time" }, icon("clock"), h("b", { "data-live": "clock" }, "0:00"),
                game.sudden ? h("span", { class: "sd-tag" }, "SUDDEN DEATH") : h("span", { class: "sd-tag soon", "data-live": "sd" })),
            h("div", { class: "top-actions" },
                h("span", { class: "ping", title: "Round trip to the server" },
                    h("span", { class: "dot " + (state.ping === null ? "warn" : state.ping > 80 ? "warn" : "") }),
                    state.ping === null ? "– ms" : `${state.ping} ms`),
                topActions(state, actions))),

        h("div", { class: "game-body" },
            h("aside", { class: "cards", "aria-label": "Players" },
                game.players.map((p) => playerCard(p, game.hud[p.id], state))),
            h("div", { class: "arena-col" },
                h("div", { class: "arena-slot" },
                    h("section", { class: "arena" + (game.sudden ? " sudden" : ""), "aria-label": "Arena" },
                        // lamps come first and sit under the board: painted before the moving players,
                        // so the browser never has to give them layers of their own (overlap)
                        ["tl", "tr", "bl", "br"].map((c) => h("i", { class: "lamp lamp-" + c, "aria-hidden": "true" })),
                        h("div", { class: "arena-shake" }, boardView(state)),
                        game.sudden && h("div", { class: "sd-glow", "aria-hidden": "true" }),
                        overlays(state, actions))),
                h("div", { class: "game-keys" },
                    h("span", {}, kbd("WASD"), " / arrows move"),
                    h("span", {}, kbd("Space"), " bomb"),
                    meP && game.hud[meP.id] && game.hud[meP.id].detonator && h("span", {}, kbd("E"), " detonate"),
                    h("span", {}, kbd("Enter"), " chat"),
                    h("span", {}, kbd("1–4"), " quick chat")),
                touchControls(actions)),
            chatView(state, actions, { title: "Chat", sub: "Game keeps running", placeholder: "Press Enter to chat", inline: true, quick: true, cls: "game-chat" })));
}
