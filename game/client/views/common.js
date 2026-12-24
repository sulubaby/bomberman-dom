// Small view helpers shared by every screen (all built with mini-framework's h()).
import { h } from "../../framework/index.js";
import { POWERUPS } from "../theme.js";

export const icon = (name, cls = "") => h("span", { class: `ic ic-${name} ${cls}`, "aria-hidden": "true" });

// a player figure: one of the fusebox characters, from a sprite sheet (client/assets/chars).
// look = { color, shape, char, bot }
//
//   .pod ─ .sh     shadow
//        ├ .spr    a window of one frame (32 px art, size --s in styles.css)
//        │  └ .sheet   the whole 4 x 5 sheet: columns = facing (down up left right), rows 0-3 =
//        │             walk frames, row 4 = cheer, cheer, hurt, knocked out. Facing picks the
//        │             column (left), walking steps through the rows with one transform animation.
//        └ name tag (board only)
// The board writes data-dir / data-moving / data-hit / data-ghost ... on .pod (client/players.js)
// and CSS picks the pose.
export function pod(look, { cls = "", tag = null, attrs = {} } = {}) {
    const vars = `--c: ${look.color}`;
    const style = attrs.style ? `${vars}; ${attrs.style}` : vars;
    return h("div", { class: `pod ${look.bot ? "bot" : ""} ch-${look.char || "fizz"} ${cls}`, ...attrs, style },
        h("i", { class: "sh" }),
        h("div", { class: "spr" }, h("i", { class: "sheet" })),
        tag);
}

// a character portrait, for cards and lists
export const face = (look, cls = "") => h("i", { class: `face ch-${look.char || "fizz"} ${cls}`, style: `--c: ${look.color}`, "aria-hidden": "true" });

export function brand(sub) {
    return h("div", { class: "brand" },
        h("div", { class: "brand-mark", "aria-hidden": "true" }),
        h("span", { class: "brand-name" }, "FUSEBOX"),
        sub && h("span", { class: "brand-sub" }, sub));
}

// sound / help / settings buttons
export function topActions(state, actions) {
    const on = state.settings.sound;
    return h("div", { class: "top-actions" },
        h("button", {
            type: "button", class: "iconbtn" + (on ? "" : " off"),
            "aria-label": on ? "Sound on (click to mute)" : "Sound off (click to turn on)",
            title: on ? "Mute" : "Unmute",
            onclick: () => actions.setSetting("sound", !on),
        }, icon(on ? "sound" : "mute")),
        h("button", { type: "button", class: "iconbtn", "aria-label": "How to play", title: "How to play", onclick: () => actions.openModal("help") }, icon("help")),
        h("button", { type: "button", class: "iconbtn", "aria-label": "Settings", title: "Settings (Esc)", onclick: () => actions.openModal("settings") }, icon("settings")));
}

// a power-up picture: --i is its column in client/assets/fx/powerups.png (same order as POWERUPS)
const PU_INDEX = Object.fromEntries(Object.keys(POWERUPS).map((k, i) => [k, i]));
export const puIcon = (type, attrs = {}) => h("i", { class: "pui", style: `--i: ${PU_INDEX[type] || 0}`, ...attrs });

export const kbd = (text) => h("kbd", {}, text);
