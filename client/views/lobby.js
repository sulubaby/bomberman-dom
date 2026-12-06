// Screen 2: the waiting room (player slots, mode, the two timers, chat).
import { h } from "/framework/index.js";
import { MAX_PLAYERS, MIN_PLAYERS, LOBBY_WAIT_MS, READY_COUNTDOWN_MS } from "/shared/constants.js";
import { makeRoster } from "/shared/roster.js";
import { brand, topActions, icon, pod, kbd } from "./common.js";
import { chatView } from "./chat.js";
import { lookOf, MODES_INFO, POWERUPS, TEAMS, PLAYER_LOOKS } from "../theme.js";

const WAIT_S = LOBBY_WAIT_MS / 1000;
const READY_S = READY_COUNTDOWN_MS / 1000;

export function lobbyFacts(state) {
    const { lobby } = state;
    const coop = lobby.mode === "coop";
    const fullAt = coop ? MAX_PLAYERS - 1 : MAX_PLAYERS;
    const minAt = coop ? 1 : MIN_PLAYERS;
    return { coop, fullAt, minAt, n: lobby.players.length };
}

function slotsView(state) {
    const { lobby, me } = state;
    const { coop } = lobbyFacts(state);
    const roster = makeRoster(lobby.players.slice(0, MAX_PLAYERS), lobby.mode);
    const locked = lobby.phase === "countdown";
    const cards = [];
    for (let slot = 0; slot < MAX_PLAYERS; slot++) {
        const r = roster.find((x) => x.slot === slot);
        if (!r) {
            cards.push(h("div", { class: "slot empty" },
                h("span", { class: "slot-num" }, `P${slot + 1}`),
                h("div", { class: "ghost-box" }),
                h("span", {}, locked ? "Slot closed for this round" : "Waiting for a player…")));
            continue;
        }
        const look = lookOf(r);
        const you = me && r.id === me.id;
        const lp = lobby.players.find((p) => p.id === r.id);
        const sub = r.bot ? "Computer · " + look.corner
            : r.team === 0 || r.team === 1 ? `${look.name} · ${TEAMS[r.team].name}`
            : `Plays as ${look.name} · ${look.corner.toLowerCase()}`;
        cards.push(h("div", { class: "slot" + (you ? " you" : ""), style: `--c: ${look.color}` },
            h("span", { class: "slot-num" }, h("span", { class: `shp ${look.shape}` }), `P${slot + 1}`),
            you && h("span", { class: "tag-you" }, "YOU"),
            h("div", { class: "pedestal" }, pod(look, { cls: "big wave", attrs: { "data-dir": "down" } })),
            h("div", { class: "slot-name" },
                h("b", {}, r.nickname),
                h("small", {}, lp && lp.inGame ? "Playing a round" : sub))));
    }
    return h("section", { class: "slots", "aria-label": coop ? "Players and the bot" : "Players" }, cards);
}

function timersView(state) {
    const { lobby, secondsLeft } = state;
    const { n, fullAt, minAt } = lobbyFacts(state);
    const left = secondsLeft ?? 0;
    const filling = lobby.phase === "filling";
    const countdown = lobby.phase === "countdown";
    const s1 = filling ? (WAIT_S - left) / WAIT_S : countdown ? 1 : 0;
    const s2 = countdown ? (READY_S - left) / READY_S : 0;
    let s1Note = "Next";
    if (filling) s1Note = `${left}s left · starts now at ${fullAt}/${fullAt}`;
    else if (countdown) s1Note = n >= fullAt ? "Skipped: room is full" : "Done";
    else if (lobby.phase === "waiting") s1Note = n < minAt ? `Needs ${minAt - n} more ${minAt - n === 1 ? "player" : "players"}` : "Starting…";
    const clockColor = countdown ? "var(--accent)" : filling ? "var(--sky)" : "var(--line)";
    return h("section", { class: "timers", "aria-label": "Start timers" },
        h("div", { class: "stage s1" + (filling || lobby.phase === "waiting" ? " active" : "") },
            h("div", { class: "stage-top" }, h("b", {}, `1 · Waiting for players (${WAIT_S}s)`), h("span", {}, s1Note)),
            h("div", { class: "track" }, h("i", { style: `transform: scaleX(${s1})` }))),
        h("div", { class: "stage s2" + (countdown ? " active" : "") },
            h("div", { class: "stage-top" }, h("b", {}, `2 · Get ready (${READY_S}s)`), h("span", {}, countdown ? `${left}s to go` : "Next")),
            h("div", { class: "track" }, h("i", { style: `transform: scaleX(${s2})` }))),
        h("div", { class: "clock" + (countdown && left <= 3 ? " urgent" : ""), style: `--clock: ${clockColor}`, role: "timer", "aria-live": "off" },
            h("b", {}, filling || countdown ? String(left) : "–"),
            h("small", {}, "seconds")));
}

function modesView(state, actions) {
    const locked = state.lobby.phase === "playing" || state.lobby.phase === "results";
    return h("section", { class: "modes", role: "group", "aria-label": "Game mode (applies to the next round)" },
        Object.entries(MODES_INFO).map(([m, info]) =>
            h("button", {
                type: "button",
                class: "mode" + (state.lobby.mode === m ? " selected" : ""),
                "aria-pressed": String(state.lobby.mode === m),
                disabled: locked,
                onclick: () => actions.setMode(m),
            },
            h("span", { class: "ic-wrap" }, icon(info.icon)),
            h("span", {}, h("b", {}, info.label), info.text))));
}

function headline(state) {
    const { lobby } = state;
    const { n, coop } = lobbyFacts(state);
    switch (lobby.phase) {
        case "countdown": return [`Match locked · ${n} ${n === 1 ? "player" : "players"}${coop ? " + bot" : ""}`, "Get ready."];
        case "playing": return ["Round in progress", "Next round soon"];
        case "results": return ["Round over", "Back in a moment"];
        case "filling": return ["Waiting for players", "Room is filling up"];
        default: return [coop ? "Solo or co-op" : "Waiting for players", n <= 1 && !coop ? "Invite a friend" : "Room is filling up"];
    }
}

export function lobbyView(state, actions) {
    const { n, fullAt } = lobbyFacts(state);
    const [eyebrow, title] = headline(state);
    return h("div", { class: "screen screen-lobby" },
        h("header", { class: "topbar" },
            brand("Waiting room"),
            h("div", { class: "top-actions" },
                topActions(state, actions),
                h("button", { type: "button", class: "leave", onclick: actions.leave }, icon("back"), "Leave"))),

        h("div", { class: "lobby-body" },
            h("main", { class: "lobby-main" },
                h("section", { class: "lobby-head" },
                    h("div", { style: "display: flex; flex-direction: column; gap: 6px" },
                        h("p", { class: "eyebrow" }, eyebrow),
                        h("h1", { class: "display" }, title)),
                    h("div", { class: "counter", "aria-label": `${n} of ${fullAt} players` },
                        h("b", { "data-count": String(n) }, String(n)),
                        h("span", {}, `/${fullAt}`),
                        h("small", {}, "players"))),
                slotsView(state),
                modesView(state, actions),
                timersView(state),
                h("section", { class: "pu-strip", "aria-label": "Power-ups" },
                    ["bombs", "flames", "speed"].map((k) => h("div", { class: "pu-card" },
                        h("span", { class: "pu-icon" }, h("i", { class: "pui", style: `--i: ${Object.keys(POWERUPS).indexOf(k)}` })),
                        h("span", {}, h("b", {}, POWERUPS[k].label), POWERUPS[k].text)))),
                h("section", { class: "controls-row" },
                    h("b", {}, "Controls"),
                    h("span", {}, kbd("W"), kbd("A"), kbd("S"), kbd("D"), " or arrows · move"),
                    h("span", {}, kbd("Space"), " drop bomb"),
                    h("span", {}, kbd("Enter"), " open chat"),
                    h("span", {}, kbd("Esc"), " settings"))),
            chatView(state, actions, { title: "Room chat", sub: `${n} online`, placeholder: "Say something…" })));
}

export { PLAYER_LOOKS };
