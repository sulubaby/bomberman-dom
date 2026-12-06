// Small view helpers shared by every screen (all built with mini-framework's h()).
import { h } from "/framework/index.js";

export const icon = (name, cls = "") => h("span", { class: `ic ic-${name} ${cls}`, "aria-hidden": "true" });

// a player figure: a pixel-art ninja (a robot for the bot) from a walk sprite sheet.
// look = { color, shape, char, bot }
//
//   .pod ─ .sh     shadow
//        ├ .spr    a 48 x 48 window onto the sheet (16 px art drawn 3x, pixelated)
//        │  └ .sheet   the whole 4 x 4 walk sheet: columns = facing (down up left right),
//        │             rows = the 4 walk frames. Facing picks the column (left), walking
//        │             steps through the rows with one transform animation.
//        └ name tag (board only)
// The board writes data-dir / data-moving / data-hit / data-ghost ... on .pod (client/players.js)
// and CSS picks the pose.
export function pod(look, { cls = "", tag = null, attrs = {} } = {}) {
    const vars = `--c: ${look.color}`;
    const style = attrs.style ? `${vars}; ${attrs.style}` : vars;
    return h("div", { class: `pod ${look.bot ? "bot" : ""} ch-${look.char || "red"} ${cls}`, ...attrs, style },
        h("i", { class: "sh" }),
        h("div", { class: "spr" }, h("i", { class: "sheet" })),
        tag);
}

// a character portrait (the pack's 38 x 38 face set), for cards and lists
export const face = (look, cls = "") => h("i", { class: `face ch-${look.char || "red"} ${cls}`, style: `--c: ${look.color}`, "aria-hidden": "true" });

export function brand(sub) {
    return h("div", { class: "brand" },
        h("div", { class: "brand-mark" }, icon("logo")),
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

export const kbd = (text) => h("kbd", {}, text);
