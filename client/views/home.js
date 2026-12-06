// Screen 1: pick a nickname.
import { h } from "/framework/index.js";
import { NICKNAME_MAX, MAX_PLAYERS } from "/shared/constants.js";
import { brand, topActions, icon, pod, kbd } from "./common.js";
import { PLAYER_LOOKS } from "../theme.js";

// the little arena on the right: 9x9 with a few crates in the middle; the 4 characters run
// laps around the outer corridor (client/homeDemo.js moves them every frame)
const MINI = (() => {
    const N = 9;
    const crates = ["3,2", "5,2", "2,3", "6,3", "3,4", "5,4", "2,5", "6,5", "3,6", "5,6"];
    const tiles = [];
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            let k = (x + y) % 2 ? "fb" : "fa";
            if (x === 0 || y === 0 || x === N - 1 || y === N - 1) k = "rim";
            else if (x % 2 === 0 && y % 2 === 0) k = "wall";
            else if (crates.includes(`${x},${y}`)) k = "crate";
            tiles.push(k);
        }
    }
    return tiles;
})();
const MINI_PODS = [[1, 1], [7, 1], [1, 7], [7, 7]];

function statusOf(state) {
    const { conn, lobby } = state;
    if (conn.status !== "online") {
        return conn.everOpened || conn.attempt > 0
            ? { dot: "bad", text: `Server unreachable · retrying (${Math.min(conn.attempt, 5)}/5)` }
            : { dot: "warn", text: "Connecting to the server…" };
    }
    const n = lobby.players.length;
    if (lobby.phase === "playing" || lobby.phase === "results") {
        return { dot: "warn", text: `Round in progress · ${n} ${n === 1 ? "player" : "players"} in the room` };
    }
    return { dot: "", text: `Server online · ${n} ${n === 1 ? "player" : "players"} in the waiting room` };
}

export function homeView(state, actions) {
    const status = statusOf(state);
    const offline = state.conn.status !== "online";
    const busy = !offline && (state.lobby.phase === "playing" || state.lobby.phase === "results");
    const full = !offline && state.lobby.players.length >= MAX_PLAYERS;
    const draft = state.nicknameDraft;
    const next = PLAYER_LOOKS[Math.min(state.lobby.players.length, MAX_PLAYERS - 1)];
    const shown = draft.trim() || "you";

    return h("div", { class: "screen screen-home" },
        h("header", { class: "topbar" },
            brand(),
            h("div", { class: "top-actions" },
                h("div", { class: "pill", role: "status" },
                    h("span", { class: `dot ${status.dot} live` }), status.text),
                topActions(state, actions))),

        h("main", { class: "home-main" },
            h("section", { class: "home-copy" },
                h("div", { style: "display: flex; flex-direction: column; gap: 16px" },
                    h("div", { class: "logo", "aria-label": "FUSEBOX" },
                        h("span", { class: "logo-bomb" }, h("i")), h("b", {}, "FUSE"), h("b", { class: "b2" }, "BOX")),
                    h("p", { class: "eyebrow" }, "2–4 players · 3 lives each"),
                    h("h1", { class: "display" }, "Last one", h("br"), "standing."),
                    h("p", { class: "lead" }, "Drop bombs, crack crates, grab power-ups and outlast everyone in the arena. Pick a name and you're in.")),

                h("form", { class: "join-card", onsubmit: actions.join, novalidate: true },
                    h("label", { for: "nick" }, "Your nickname"),
                    h("div", { class: "join-row" },
                        h("div", { class: "field" },
                            h("input", {
                                id: "nick",
                                class: state.error ? "bad" : offline ? "idle" : "",
                                value: draft,
                                maxlength: NICKNAME_MAX,
                                autocomplete: "off",
                                spellcheck: "false",
                                placeholder: "e.g. nova",
                                "aria-describedby": "nick-help",
                                "aria-invalid": state.error ? "true" : "false",
                                oninput: (e) => actions.setDraft(e.target.value),
                            }),
                            h("span", { class: "count" }, `${draft.length}/${NICKNAME_MAX}`)),
                        h("button", { type: "submit", class: "btn", disabled: offline || full || !draft.trim() },
                            offline ? "Connecting…" : full ? "Room is full" : busy ? "Join next round" : "Join game",
                            !offline && icon("arrow"))),
                    state.error && h("p", { class: "form-error", role: "alert" }, icon("alert"), state.error),
                    busy && h("p", { class: "notice", role: "status" },
                        "A round is running. Join now to wait in the room and chat; you'll be in the next round."),
                    offline && (state.conn.everOpened || state.conn.attempt > 0) && h("p", { class: "notice bad", role: "status" },
                        "Can't reach the game server. Check that it's running (npm start). We'll keep trying."),
                    full && h("p", { class: "notice", role: "status" }, "4 of 4 players are in. A spot opens when someone leaves."),
                    h("p", { id: "nick-help", class: "help" }, `1–${NICKNAME_MAX} characters. Your colour and corner are set by when you join.`)),

                h("ol", { class: "steps", "aria-label": "How to play" },
                    h("li", {}, h("span", { class: "n", style: "color: #3EE6A8" }, "01"), h("b", {}, "Drop bombs"), h("span", {}, "Blasts go in a cross and stop at walls.")),
                    h("li", {}, h("span", { class: "n", style: "color: #FFD166" }, "02"), h("b", {}, "Crack crates"), h("span", {}, "Some hide bombs, flames or speed.")),
                    h("li", {}, h("span", { class: "n", style: "color: #FF8A5C" }, "03"), h("b", {}, "Outlast"), h("span", {}, "3 lives each. Last one left wins."))),

                h("div", { class: "key-hints" },
                    h("span", {}, kbd("WASD"), " or arrows to move"),
                    h("span", {}, kbd("Space"), " drop a bomb"),
                    h("span", {}, kbd("Enter"), " chat"))),

            h("section", { class: "preview", "aria-label": "Arena preview" },
                h("div", { class: "mini-board", "aria-hidden": "true" },
                    MINI.map((k, i) => h("div", { class: `t ${k}` + (k.startsWith("f") && i >= 9 && MINI[i - 9] !== "fa" && MINI[i - 9] !== "fb" ? " shade" : "") })),
                    h("div", { class: "ent bomb", style: "transform: translate(176px, 176px); --c: transparent; animation: none" },
                        h("div", { class: "ball" }), h("div", { class: "fuse" }), h("div", { class: "spark" })),
                    MINI_PODS.map(([x, y], i) => pod(PLAYER_LOOKS[i], {
                        cls: "runner",
                        attrs: { "data-lap": String(i), "data-moving": "true", "data-dir": "right", style: `transform: translate(${x * 44}px, ${y * 44}px)` },
                    }))),
                h("div", { class: "appear" },
                    h("div", { style: "position: relative; width: 48px; height: 48px" }, pod(next)),
                    h("div", { class: "appear-text" },
                        h("small", {}, "You'll appear as"),
                        h("b", { style: `color: ${next.color}` }, shown))))));
}
