// Dialogs drawn over any screen: Settings, How to play, and Reconnecting.
import { h } from "/framework/index.js";
import { BOMB_FUSE_MS, TICK_RATE } from "/shared/constants.js";
import { icon, kbd } from "./common.js";
import { POWERUPS, MODES_INFO } from "../theme.js";
import { keyLabel } from "../settings.js";
import { MAX_ATTEMPTS } from "../net.js";

const TOGGLES = [
    ["fps", "Show FPS meter", "Frame rate, worst frame and dropped frames in the corner"],
    ["blastPreview", "Blast preview", "Striped tiles where a bomb is about to hit"],
    ["shake", "Screen shake", "The arena shakes when bombs go off"],
    ["reduceMotion", "Reduce motion", "Stops bobbing, confetti, shake and blast flicker"],
    ["shapes", "Shape markers", "Shows ● ■ ▲ ◆ on players, not just colours"],
    ["chatSound", "Chat sound", "A soft tick when someone writes"],
    ["music", "Music", "A tune in the menus, and a beat during rounds that gets faster and harder in sudden death"],
];

const KEY_ROWS = [
    ["up", "Move up"], ["down", "Move down"], ["left", "Move left"], ["right", "Move right"],
    ["bomb", "Drop bomb"], ["detonate", "Detonate (with Detonator)"],
];

function settingsDialog(state, actions) {
    const { settings, settingsTab } = state;
    const tab = (name) => h("button", {
        type: "button", class: "tab" + (settingsTab === name ? " on" : ""), "aria-pressed": String(settingsTab === name),
        onclick: () => actions.setSettingsTab(name),
    }, name);

    let body;
    if (settingsTab === "Controls") {
        body = KEY_ROWS.map(([action, label]) => {
            const codes = settings.keys[action];
            const waiting = state.rebinding === action;
            return h("div", { class: "row" },
                h("b", { style: "font-weight: 600" }, label),
                h("div", { class: "keyset" },
                    h("span", { class: "k" }, keyLabel(codes[0])),
                    h("span", { class: "k" }, keyLabel(codes[1])),
                    h("button", { type: "button", class: "chg" + (waiting ? " wait" : ""), onclick: () => actions.rebind(action) },
                        waiting ? "Press a key…" : "Change")));
        });
        body.push(h("div", { class: "row", style: "box-shadow: none" },
            h("span", { class: "help" }, "Enter opens chat · 1–4 quick chat · Esc settings"),
            h("button", { type: "button", class: "chg", onclick: actions.resetKeys }, "Reset keys")));
    } else if (settingsTab === "About") {
        body = h("div", { class: "about" },
            h("p", {}, h("b", {}, "Connection. "), state.ping === null ? "Measuring…" : `${state.ping} ms to the server`, `, ${TICK_RATE} updates a second.`),
            h("p", {}, h("b", {}, "Controls. "), "Your own character moves the instant you press a key (the game predicts it with the same rules as the server, then double-checks)."),
            h("p", {}, h("b", {}, "Rendering. "), "60 fps target. The board is plain DOM drawn by mini-framework, moved with transforms. No canvas."),
            h("p", {}, h("b", {}, "Build. "), "mini-framework, a hand-written WebSocket server, zero dependencies."));
    } else {
        body = [
            h("div", { class: "row" },
                h("div", { class: "row-text" }, h("b", {}, "Volume"), h("span", {}, "Bombs, pickups and knockouts")),
                h("div", { class: "vol" },
                    h("input", {
                        type: "range", min: "0", max: "100", step: "5", value: String(settings.volume), "aria-label": "Volume",
                        oninput: (e) => actions.setSetting("volume", Number(e.target.value)),
                    }),
                    h("span", {}, `${settings.volume}%`))),
            h("div", { class: "row" },
                h("div", { class: "row-text" }, h("b", {}, "Sound effects"), h("span", {}, "Also the speaker button at the top")),
                h("button", {
                    type: "button", class: "sw" + (settings.sound ? " on" : ""), role: "switch", "aria-checked": String(settings.sound),
                    "aria-label": "Sound effects", onclick: () => actions.setSetting("sound", !settings.sound),
                }, h("i"))),
            ...TOGGLES.map(([key, label, hint]) => h("div", { class: "row" },
                h("div", { class: "row-text" }, h("b", {}, label), h("span", {}, hint)),
                h("button", {
                    type: "button", class: "sw" + (settings[key] ? " on" : ""), role: "switch", "aria-checked": String(Boolean(settings[key])),
                    "aria-label": label, onclick: () => actions.setSetting(key, !settings[key]),
                }, h("i")))),
        ];
    }
    const inRound = state.screen === "game";
    return h("section", { class: "dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "set-title" },
        h("header", { class: "dialog-head" },
            h("h2", { id: "set-title" }, "Settings"),
            h("button", { type: "button", class: "iconbtn", "aria-label": "Close settings", onclick: actions.closeModal }, icon("close"))),
        h("nav", { class: "tabs", "aria-label": "Settings sections" }, tab("General"), tab("Controls"), tab("About")),
        h("div", { class: "dialog-body" }, body),
        h("footer", { class: "dialog-foot" },
            state.me && h("button", { type: "button", class: "btn ghost sm", onclick: actions.leave }, inRound ? "Leave match" : "Leave room"),
            h("button", { type: "button", class: "btn sm", onclick: actions.closeModal }, inRound ? "Back to game" : "Done")));
}

// the 7 x 5 "reading a blast" picture
const DEMO = [
    "..#.#..",
    "...F...",
    "+FFBFF.",
    "...F..S",
    "..#+#..",
].map((row) => [...row].map((c) => ({ ".": "fa", "#": "wall", "+": "crate", F: "fire", B: "bombc", S: "safe" })[c]));

function helpDialog(state, actions) {
    const keys = state.settings.keys;
    return h("section", { class: "dialog wide", role: "dialog", "aria-modal": "true", "aria-labelledby": "help-title" },
        h("header", { class: "dialog-head" },
            h("h2", { id: "help-title" }, "How to play"),
            h("button", { type: "button", class: "iconbtn", "aria-label": "Close", onclick: actions.closeModal }, icon("close"))),
        h("div", { class: "help-grid" },
            h("div", { class: "help-col" },
                h("h3", {}, "The round"),
                h("div", { class: "hstep" }, h("span", { class: "n" }, "1"), h("span", {}, h("b", {}, "Start in a corner. "), "Each corner has room to drop a first bomb and step aside.")),
                h("div", { class: "hstep" }, h("span", { class: "n" }, "2"), h("span", {}, h("b", {}, "Break crates. "), "Grey walls never break. Crates sometimes drop a power-up.")),
                h("div", { class: "hstep" }, h("span", { class: "n" }, "3"), h("span", {}, h("b", {}, "Get hit, lose a life. "), "You flash and get a short shield. After 3 you become a ghost: touch a player to come back.")),
                h("div", { class: "hstep" }, h("span", { class: "n" }, "4"), h("span", {}, h("b", {}, "Last one standing wins.")))),
            h("div", { class: "help-col" },
                h("h3", {}, "Reading a blast"),
                h("div", { class: "blast-demo", "aria-hidden": "true" }, DEMO.flat().map((k) => h("div", { class: k }))),
                h("p", {}, `Bombs go off after ${BOMB_FUSE_MS / 1000}s. Flames run in a cross, as far as the bomb's range. Walls block them. A crate stops them and breaks. Striped tiles show where a bomb is about to hit. `,
                    h("span", { style: "color: var(--accent)" }, "Green"), " marks a safe cell.")),
            h("div", { class: "help-col" },
                h("h3", {}, "Keys"),
                h("div", { class: "keys-list" },
                    h("span", {}, "Move", h("span", {}, h("span", { class: "k" }, "WASD"), h("span", { class: "k" }, "Arrows"))),
                    h("span", {}, "Drop bomb", h("span", { class: "k" }, keyLabel(keys.bomb[0]))),
                    h("span", {}, "Detonate", h("span", { class: "k" }, keyLabel(keys.detonate[0]))),
                    h("span", {}, "Chat", h("span", { class: "k" }, "Enter")),
                    h("span", {}, "Quick chat", h("span", { class: "k" }, "1–4")),
                    h("span", {}, "Settings", h("span", { class: "k" }, "Esc"))),
                h("h3", { style: "margin-top: 6px" }, "When it starts"),
                h("p", {}, "At 4 players, a 10s countdown starts right away. With 2–3 players, the room waits 20s for more, then counts down 10s. Co-op vs Bot can start with just you."))),
        h("div", { class: "help-col" },
            h("h3", {}, "Power-ups"),
            h("div", { class: "pu-list" }, Object.entries(POWERUPS).map(([k, p]) => h("div", { class: "pu-card" },
                h("span", { class: "pu-icon", style: `color: ${p.color}` }, icon(k)),
                h("span", {}, h("b", {}, p.label), p.text))))),
        h("div", { class: "help-col" },
            h("h3", {}, "Modes"),
            h("p", {}, Object.values(MODES_INFO).map((m, i) => [i > 0 ? " · " : "", h("b", { style: "color: var(--text)" }, m.label), ": ", m.text]))),
        h("footer", { class: "dialog-foot" },
            h("button", { type: "button", class: "btn sm", onclick: actions.closeModal }, "Got it")));
}

function reconnectDialog(state, actions) {
    const { attempt } = state.conn;
    const gaveUp = attempt > MAX_ATTEMPTS;
    return h("section", { class: "dialog reconnect", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "rc-title" },
        h("div", { class: "reconnect-head" },
            gaveUp ? icon("wifi") : h("div", { class: "spin" }),
            h("b", { id: "rc-title" }, gaveUp ? "Can't reach the server" : "Reconnecting…")),
        h("p", {}, gaveUp
            ? "The game server isn't answering. Check that it's still running (npm start), then try again."
            : `Lost the connection to the server. Attempt ${Math.max(1, attempt)} of ${MAX_ATTEMPTS}. You'll rejoin the room as ${state.me ? state.me.nickname : "before"}; a round in progress continues without you.`),
        h("div", { class: "results-actions" },
            h("button", { type: "button", class: "btn", onclick: actions.retryNow }, "Retry now"),
            h("button", { type: "button", class: "btn ghost", onclick: () => location.reload() }, "Reload")));
}

export function modalLayer(state, actions) {
    if (state.showReconnect) {
        return h("div", { class: "backdrop" }, reconnectDialog(state, actions));
    }
    if (!state.modal) return null;
    return h("div", {
        class: "backdrop",
        onclick: (e) => { if (e.target.classList.contains("backdrop")) actions.closeModal(); },
    }, state.modal === "help" ? helpDialog(state, actions) : settingsDialog(state, actions));
}

export { kbd };
