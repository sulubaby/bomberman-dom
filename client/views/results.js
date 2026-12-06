// Screen 4: results. Winner on the podium, standings, match stats, play again.
import { h } from "/framework/index.js";
import { CHAT_MAX } from "/shared/constants.js";
import { brand, icon, pod } from "./common.js";
import { lookOf, TEAMS, fmtTime } from "../theme.js";

const CONFETTI = ["#FFB547", "#4CC9F0", "#FF5D8F", "#A78BFA", "#3EE6A8", "#FFD166"];

// the headline for a GAME_OVER message, from my point of view
export function resultHeadline(result, me) {
    const myRow = me && result.standings.find((r) => r.id === me.id);
    if (result.mode === "coop") {
        if (!result.team) return { eyebrow: "Nobody survived", title: "Draw", line: "The bot went down with you." };
        return result.team.team === 0
            ? { eyebrow: "The bot is beaten", title: "You all win!", line: `${result.team.players.join(" & ")} took the bot down`, win: Boolean(myRow) }
            : { eyebrow: "Co-op", title: "The bot wins", line: "Regroup and try again." };
    }
    if (result.team) {
        const team = TEAMS[result.team.team];
        const mine = myRow && myRow.team === result.team.team;
        return { eyebrow: "Last team standing", title: `${team.name} wins`, line: result.team.players.join(" & "), color: team.color, win: mine };
    }
    if (!result.winner) return { eyebrow: "Nobody survived", title: "It's a draw", line: "The last players went out in the same blast." };
    const w = result.standings.find((r) => r.id === result.winner.id);
    const you = me && result.winner.id === me.id;
    return {
        eyebrow: "Last one standing",
        title: you ? "You win!" : `${result.winner.nickname} wins`,
        line: w ? `Finished with ${w.lives} of 3 lives and ${w.kos} ${w.kos === 1 ? "knockout" : "knockouts"}` : "",
        win: you,
    };
}

function note(r, result) {
    const bits = [];
    if (r.place === 1 && (r.alive || result.mode !== "ffa")) bits.push(r.alive ? `${r.lives} ${r.lives === 1 ? "life" : "lives"} left` : "Winner");
    else if (r.outAt !== null) bits.push(`Out at ${fmtTime(r.outAt)}`);
    else bits.push("Left");
    bits.push(`${r.bombs} bombs`, `${r.crates} crates`);
    return bits.join(" · ");
}

// the 1-2-3 podium: 2nd on the left, the winner in the middle (cheering), 3rd on the right
function podium3(result, winnerShown) {
    const top = result.standings.slice(0, 3);
    const order = [top[1], top[0], top[2]];
    return h("div", { class: "podium3", "aria-hidden": "true" },
        order.map((r, i) => {
            if (!r) return h("div", { class: "step empty" });
            const look = lookOf(r);
            const first = i === 1;
            const mood = first && winnerShown ? "cheer" : winnerShown ? "sad" : "";
            return h("div", { class: `step p${r.place} ${first ? "first" : ""}`, style: `--c: ${look.color}` },
                h("div", { class: "step-fig" },
                    first && winnerShown && h("div", { class: "crown" }),
                    pod(look, { cls: `podium-pod ${mood}`, attrs: { "data-dir": "down" } })),
                h("div", { class: "step-block" },
                    h("b", {}, String(r.place)),
                    h("span", {}, r.nickname)));
        }));
}

export function resultsView(state, actions) {
    const { result, me } = state;
    const head = resultHeadline(result, me);
    const top = result.standings[0];
    const heroLook = top ? lookOf(top) : null; // colours the headline
    const left = state.secondsLeft;
    const backIn = state.lobby.phase === "results" && left !== null ? `Back to the waiting room in ${left}s` : "Waiting room is open";
    const crates = result.standings.reduce((n, r) => n + r.crates, 0);
    const pickups = result.standings.reduce((n, r) => n + r.pickups, 0);
    const winnerShown = Boolean(result.winner || result.team);
    const confetti = winnerShown && !state.settings.reduceMotion
        ? Array.from({ length: 18 }, (_, i) => h("span", {
            class: "confetti", "aria-hidden": "true",
            style: `left: ${(i * 5.6 + (i % 3) * 0.9).toFixed(1)}%; background: ${CONFETTI[i % 6]}; animation-delay: ${-((i * 0.37) % 3.2).toFixed(2)}s`,
        }))
        : [];
    const inLobby = state.lobby.players.length;

    return h("div", { class: "screen screen-results" },
        confetti,
        h("header", { class: "topbar", style: "position: relative" },
            brand(`Round ${state.round} · results`),
            h("span", { style: "font-size: 14px; color: var(--muted)" }, backIn)),

        h("main", { class: "results-main" },
            h("section", { class: "podium" },
                podium3(result, winnerShown),
                h("div", { class: "results-title" },
                    h("p", { class: "eyebrow", style: `color: ${head.color || (heroLook ? heroLook.color : "var(--accent)")}` }, head.eyebrow),
                    h("h1", { class: "display" }, head.title),
                    h("p", {}, head.line))),

            h("section", { class: "results-side" },
                h("ol", { class: "standings", "aria-label": "Standings" },
                    result.standings.map((r) => {
                        const look = lookOf(r);
                        const you = me && r.id === me.id;
                        return h("li", { class: r.place === 1 ? "first" : "", style: `--c: ${look.color}` },
                            h("span", { class: "place" }, String(r.place)),
                            h("div", { class: "avatar", style: "display: grid; place-items: center; background: var(--bg)" }, pod(look)),
                            h("div", { class: "who" },
                                h("b", {}, r.nickname, you && h("span", { class: "tag" }, "YOU"), r.bot && h("span", { class: "tag" }, "BOT")),
                                h("span", {}, note(r, result))),
                            h("span", { class: "kos" }, h("span", { class: `shp ${look.shape}` }), `${r.kos} KO`));
                    })),
                h("div", { class: "tiles" },
                    h("div", { class: "tile" }, h("span", {}, "Match time"), h("b", {}, fmtTime(result.durationMs))),
                    h("div", { class: "tile" }, h("span", {}, "Crates cleared"), h("b", {}, String(crates))),
                    h("div", { class: "tile" }, h("span", {}, "Power-ups taken"), h("b", {}, String(pickups)))),
                h("div", { class: "results-actions" },
                    h("button", { type: "button", class: "btn", onclick: actions.backToLobby },
                        icon("replay"), "Play again", h("small", {}, `· ${inLobby} of 4 in`)),
                    h("button", { type: "button", class: "btn ghost", onclick: actions.leave }, "Change name")),
                h("form", { class: "chat-row", onsubmit: actions.sendChat },
                    h("label", { for: "chat-input", class: "sr-only" }, "Message"),
                    h("input", {
                        id: "chat-input", value: state.chatDraft, maxlength: CHAT_MAX, autocomplete: "off", placeholder: "Say gg…",
                        oninput: (e) => actions.setChatDraft(e.target.value),
                    }),
                    h("button", { type: "submit", class: "btn ghost sm" }, "Send")),
                state.messages.length > 0 && h("p", { class: "help", style: "margin: 0" },
                    (() => {
                        const m = [...state.messages].reverse().find((x) => x.kind === "chat");
                        return m ? `${m.from}: ${m.text}` : "";
                    })()))));
}
