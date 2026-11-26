// Small view helpers shared by every screen (all built with mini-framework's h()).
import { h } from "/framework/index.js";

export const icon = (name, cls = "") => h("span", { class: `ic ic-${name} ${cls}`, "aria-hidden": "true" });

// a pod (player figure). look = { color, shape, bot }
export function pod(look, { cls = "", tag = null, attrs = {} } = {}) {
    return h("div", { class: `pod ${look.bot ? "bot" : ""} ${cls}`, style: `--c: ${look.color}`, ...attrs },
        h("div", { class: "sh" }),
        h("div", { class: "bd" },
            h("div", { class: "vs" }, h("i"), h("i")),
            h("span", { class: `mk ${look.shape}` })),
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
