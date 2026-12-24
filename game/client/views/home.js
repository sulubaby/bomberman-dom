// Screen 1: pick a nickname.
import { h } from "../../framework/index.js";
import { NICKNAME_MAX, MAX_PLAYERS, roomSize } from "../../shared/constants.js";
import { topActions, icon, pod, face, kbd } from "./common.js";
import { PLAYER_LOOKS, lookOf } from "../theme.js";

const RUNNERS = [...PLAYER_LOOKS, lookOf({ slot: 3, bot: true })];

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
    const fullAt = roomSize(state.lobby.mode);
    const full = !offline && state.lobby.players.length >= fullAt;
    const draft = state.nicknameDraft;
    const next = PLAYER_LOOKS[Math.min(state.lobby.players.length, MAX_PLAYERS - 1)];

    return h("div", { class: "screen screen-home" },
        h("header", { class: "topbar" },
            h("div", { class: "pill", role: "status" },
                h("span", { class: `dot ${status.dot} live` }), status.text),
            topActions(state, actions)),

        h("main", { class: "home-main" },
            h("h1", { class: "sr-only" }, "FUSEBOX"),
            h("div", { class: "logo", "aria-hidden": "true" }),
            h("p", { class: "lead" }, "The lights are out, and the parts in the old fusebox want a fight. 2 to 4 players, 3 fuses each. Last one plugged in wins."),

            h("form", { class: "join-card", style: `--c: ${next.color}`, onsubmit: actions.join, novalidate: true },
                h("div", { class: "join-top" },
                    h("div", { class: "avatar" }, face(next)),
                    h("div", { class: "join-fields" },
                        h("label", { for: "nick" }, "Your nickname (you play as ", h("b", {}, next.name), ")"),
                        h("div", { class: "join-row" },
                            h("div", { class: "field" },
                                h("input", {
                                    id: "nick",
                                    class: state.error ? "bad" : "",
                                    value: draft,
                                    maxlength: NICKNAME_MAX,
                                    autocomplete: "off",
                                    spellcheck: "false",
                                    placeholder: "e.g. nova",
                                    "aria-invalid": state.error ? "true" : "false",
                                    oninput: (e) => actions.setDraft(e.target.value),
                                }),
                                h("span", { class: "count" }, `${draft.length}/${NICKNAME_MAX}`)),
                            h("button", { type: "submit", class: "btn", disabled: offline || full || !draft.trim() },
                                offline ? "Connecting…" : full ? "Room is full" : busy ? "Join next" : "Plug in")))),
                state.error && h("p", { class: "form-error", role: "alert" }, icon("alert"), state.error),
                busy && h("p", { class: "notice", role: "status" },
                    "A round is running. Join now to wait in the room and chat; you'll be in the next round."),
                offline && (state.conn.everOpened || state.conn.attempt > 0) && h("p", { class: "notice bad", role: "status" },
                    "Can't reach the game server. Check that it's running (npm start). We'll keep trying."),
                full && h("p", { class: "notice", role: "status" }, `${state.lobby.players.length} of ${fullAt} players are in. A spot opens when someone leaves.`)),

            h("div", { class: "key-hints" },
                h("span", {}, kbd("WASD"), " or arrows move"),
                h("span", {}, kbd("Space"), " drops a bomb"),
                h("span", {}, kbd("Enter"), " chats"))),

        // the cast runs along the copper street, chased by Breaker (client/homeDemo.js moves them every frame)
        h("div", { class: "street", "aria-hidden": "true" },
            RUNNERS.map((look, i) => pod(look, {
                cls: "runner",
                attrs: { "data-lap": String(i), "data-moving": "true", "data-dir": "right", style: "transform: translateX(-200px)" },
            }))));
}
