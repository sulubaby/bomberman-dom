// The chat panel (waiting room, game and results). Messages are { kind: "chat" | "sys" | "feed",
// from, color, text }: "sys" = joins / leaves, "feed" = the kill feed during a round.
import { h } from "/framework/index.js";
import { CHAT_MAX } from "/shared/constants.js";
import { icon } from "./common.js";
import { QUICK_CHAT } from "../theme.js";

export function chatView(state, actions, { title, sub, placeholder, inline = false, quick = false, cls = "" }) {
    const msgs = state.messages;
    return h("aside", { class: "chat " + cls, "aria-label": "Chat" },
        h("div", { class: "chat-head" }, h("b", {}, title), h("span", {}, sub)),
        h("ol", { class: "chat-log", "aria-live": "polite" },
            msgs.length === 0 && h("li", { class: "chat-empty" }, "No messages yet. Say hi!"),
            msgs.map((m) => {
                if (m.kind === "sys") return h("li", { class: "sys" }, m.text);
                if (m.kind === "feed") return h("li", { class: "sys feed" }, icon(m.icon || "flames"), m.text);
                return h("li", { class: "msg" + (inline ? " inline" : "") },
                    h("b", { style: `color: ${m.color}` }, m.from), inline ? " " : null, h("span", {}, m.text));
            })),
        h("form", { class: "chat-form", onsubmit: actions.sendChat },
            quick && h("div", { class: "quick", "aria-label": "Quick chat" },
                QUICK_CHAT.map((t, i) => h("button", { type: "button", class: "qc", onclick: () => actions.quickChat(i) },
                    t, h("small", {}, String(i + 1))))),
            h("label", { for: "chat-input", class: "sr-only" }, "Message"),
            h("div", { class: "chat-row" },
                h("input", {
                    id: "chat-input",
                    value: state.chatDraft,
                    maxlength: CHAT_MAX,
                    autocomplete: "off",
                    placeholder,
                    oninput: (e) => actions.setChatDraft(e.target.value),
                }),
                h("button", { type: "submit", class: "send", "aria-label": "Send message" }, icon("send"))),
            quick && h("span", { class: "chat-hint" }, "Keys 1–4 send a quick line without leaving the game. Esc stops typing.")));
}
