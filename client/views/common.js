// Small view helpers shared by every screen (all built with mini-framework's h()).
import { h } from "/framework/index.js";

export const icon = (name, cls = "") => h("span", { class: `ic ic-${name} ${cls}`, "aria-hidden": "true" });

// a player figure: a little person (a robot for the bot), drawn with plain divs.
// look = { color, shape, bot }
//
//   .pod ─ .sh shadow (the name tag, if any, comes last, over the hair)
//        └ .bd  body bounce (walk bounce; idle breathing only on .big lobby figures)
//            └ .fig  facing: mirrored for "left"
//                ├ .ar.b         back arm
//                ├ .tr           shirt in the player's colour, with the shape marker
//                ├ .ar.f         front arm (throws the bomb)
//                ├ .hd           head: .hb hair behind, .hr hair / hat, .vs eyes, .acc accessory
//                ├ .hit          white flash when hit
//                └ .lgs          both legs (::before/::after); last, so nothing painted later overlaps
//                                its animated layer (overlap would promote more layers)
// The board writes data-dir / data-moving / data-hit / data-throw on .pod (client/players.js),
// and CSS picks the pose. Every animation is a transform or opacity change.
export function pod(look, { cls = "", tag = null, attrs = {} } = {}) {
    const vars = `--c: ${look.color}` + (look.skin ? `; --skin: ${look.skin}; --hair: ${look.hair}` : "");
    const style = attrs.style ? `${vars}; ${attrs.style}` : vars;
    return h("div", { class: `pod ${look.bot ? "bot" : ""} ch-${look.char || "plain"} ${cls}`, ...attrs, style },
        h("div", { class: "sh" }),
        h("div", { class: "bd" },
            h("div", { class: "fig" },
                h("i", { class: "ar b" }),
                h("div", { class: "tr" }, h("span", { class: `mk ${look.shape}` })),
                h("i", { class: "ar f" }),
                h("div", { class: "hd" },
                    h("i", { class: "hb" }), h("i", { class: "hr" }), h("div", { class: "vs" }, h("i"), h("i")), h("i", { class: "acc" })),
                h("i", { class: "hit" }),
                h("i", { class: "lgs" }))),
        tag);
}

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
