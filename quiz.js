import * as C from "./game/shared/constants.js";
import { $, make , light } from "./lib.js";

const sec = (ms) => ms / 1000;
// [question, answers (the first is right), why, file]
const QUESTIONS = [
    ["Who decides that a player got hit?", ["The server", "The browser of the player who got hit", "The browser of the player who dropped the bomb"],
        "Browsers only say what the player wants to do. The server moves everyone, counts down the bombs and takes the lives, so nobody can cheat by changing their own page.", "server/game.js, applyDamage()"],
    ["What does the browser send while you hold the right arrow?", ["One message with the direction, when it changes", "Your new position, 60 times a second", "Every key press and repeat"],
        "It sends { type: \"input\", dir: \"right\" } once, and dir: null when you let go. It never sends a position.", "client/input.js and shared/protocol.js"],
    ["Two players are in the room and nobody else comes. How long until the round is locked and starts?", [`${sec(C.LOBBY_WAIT_MS)} s of waiting, then ${sec(C.READY_COUNTDOWN_MS)} s to get ready`, `${sec(C.READY_COUNTDOWN_MS)} seconds in total`, "It waits until four players are in"],
        `The wait gives others time to join. If a fourth player arrives, the rest of the wait is skipped and the ${sec(C.READY_COUNTDOWN_MS)} second countdown starts at once.`, "server/lobby.js, update()"],
    [`The server only updates ${C.TICK_RATE} times a second. Why do the other players still move smoothly?`, ["Each frame is drawn between two server updates", "The browser asks for more updates", "CSS transitions fill the gaps"],
        `The browser draws the others ${C.INTERP_DELAY_MS} ms in the past, so it nearly always has two updates to blend. This is called interpolation.`, "client/players.js"],
    ["Why does your own character react at once, even on a slow connection?", ["The browser runs the same movement code itself, then checks with the server", "The server handles your keys first", "Your own messages skip the queue"],
        "This is prediction. The movement code is shared, so both sides nearly always agree. If they are more than 1.1 tiles apart, the browser jumps to the server's position.", "client/predict.js and shared/movement.js"],
    ["What counts as a dropped frame in the FPS meter?", ["A frame that took more than 25 ms", "Any second under 60 frames", "A frame with no movement in it"],
        "At 60 frames a second each frame has about 16.7 ms. The loop counts a frame as dropped when it takes more than 1.5 times that, so 25 ms.", "client/loop.js"],
    ["Why are positions not kept in the framework's store?", ["Each store change redraws the view, which is too much work for every frame", "The store can't hold numbers", "The server doesn't allow it"],
        "Things that change now and then go through the store: bombs, lives, chat. Movement is written straight to style.transform in the animation loop.", "client/players.js and framework/index.js"],
    [`What happens after ${sec(C.SUDDEN_DEATH_MS) / 60} minutes of play?`, ["Walls close in along a spiral until someone wins", "The round ends in a draw", "Everyone loses one life"],
        `One more tile turns to wall every ${C.CLOSE_CELL_MS} ms, from the outer ring to the middle. New bombs also go off faster and reach further.`, "server/game.js and spiralOrder() in shared/map.js"],
    ["Which library handles the WebSockets on the server?", ["None, the project has its own", "ws", "Socket.IO"],
        "It is written by hand on top of Node's http module: the handshake, reading and writing frames, ping and close.", "server/websocket.js"],
    ["What stops someone from flooding the chat?", [`A limit of ${C.CHAT_BURST} messages in ${sec(C.CHAT_WINDOW_MS)} seconds`, "A captcha", "Nothing, it is only for friends"],
        `The server checks the limit for each connection. It also ignores everything above ${C.MAX_MESSAGES_PER_SEC} messages a second, whatever the type.`, "server/lobby.js, handleChat() and overLimit()"],
];

export function startQuiz() {
    const box = $("quiz-box");
    let n = 0;
    let right = 0;
    function ask(focus = true) {
        if (n === QUESTIONS.length) {
            light("quiz");
            const text = right === n ? "All of them. You know this game inside out." : right >= n * 0.7 ? "Nicely done. The demos in How it works cover the ones you missed." : "The demos in How it works cover all of these. Have another go.";
            box.replaceChildren(make("p", { class: "count" }, "Done"), make("h3", { tabindex: "-1" }, `${right} of ${n} right`), make("p", {}, text),
                make("button", { class: "btn", onclick: () => { n = right = 0; ask(); } }, "Start again"));
            box.querySelector("h3").focus({ preventScroll: true });
            return;
        }
        const [q, answers, why, file] = QUESTIONS[n];
        const why_ = make("div", { class: "why", "aria-live": "polite" });
        // the right answer moves around, but the same way each time
        const order = answers.map((a, i) => [a, i]);
        for (let i = 0; i < (n * 2 + 1) % 3; i++) order.push(order.shift());
        const buttons = order.map(([text, i]) => make("button", {
            class: "answer", onclick(e) {
                if (i === 0) right++;
                buttons.forEach((b, j) => { b.disabled = true; if (order[j][1] === 0) b.classList.add("yes"); });
                if (i !== 0) e.currentTarget.classList.add("no");
                why_.append(make("p", {}, make("b", {}, i === 0 ? "Right. " : "Not quite. "), why), make("p", { class: "file" }, "Look in ", make("code", {}, file)),
                    make("button", { class: "btn", onclick: () => { n++; ask(); } }, n + 1 === QUESTIONS.length ? "See the result" : "Next question"));
                why_.querySelector("button").focus({ preventScroll: true });
            },
        }, text));
        box.replaceChildren(make("p", { class: "count" }, `Question ${n + 1} of ${QUESTIONS.length}`), make("h3", { tabindex: "-1" }, q), make("div", { class: "answers" }, buttons), why_);
        if (focus) box.querySelector("h3").focus({ preventScroll: true });
    }
    ask(false);
}
