// Keyboard (and touch buttons) → what the player wants.
//
// Keys go through mini-framework's event system (addHandler on <body>; key events from any
// focused element bubble up to it). Keys typed into an input (the chat) are ignored for the
// game, so chatting never moves the player.
//
// The held direction is reported on every change: the client predicts its own movement from
// it right away (client/predict.js) and the server gets the same direction (INPUT message).
import { addHandler } from "../framework/index.js";

function isTyping(target) {
    return target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
}

// keys: { up: [codes], down, left, right, bomb, detonate }  (from settings)
// on: { direction(dir|null), bomb(), detonate(), chat(), escape(), quick(n), any() }
export function startInput(getKeys, on) {
    const held = []; // held directions, newest last: the newest one wins
    let current = null;
    let capture = null; // key rebinding: the next key press goes here

    function emit() {
        const dir = held.length ? held[held.length - 1] : null;
        if (dir !== current) {
            current = dir;
            on.direction(dir);
        }
    }

    function actionOf(code) {
        const keys = getKeys();
        for (const action in keys) {
            if (keys[action].includes(code)) return action;
        }
        return null;
    }

    function press(dir) {
        if (!held.includes(dir)) held.push(dir);
        emit();
    }
    function release(dir) {
        const i = held.indexOf(dir);
        if (i !== -1) held.splice(i, 1);
        emit();
    }

    addHandler(document.body, "keydown", (e) => {
        if (capture) {
            e.preventDefault();
            const fn = capture;
            capture = null;
            fn(e.code === "Escape" ? null : e.code);
            return;
        }
        if (e.code === "Escape") {
            on.escape(e);
            return;
        }
        if (isTyping(e.target)) return;
        if (e.code === "Enter") {
            e.preventDefault();
            on.chat();
            return;
        }
        if (/^Digit[1-4]$/.test(e.code) && !e.repeat) {
            on.quick(Number(e.code.slice(5)) - 1);
            return;
        }
        const action = actionOf(e.code);
        if (!action) return;
        e.preventDefault(); // arrows and Space would scroll the page
        if (action === "bomb") {
            if (!e.repeat) on.bomb(); // holding the key doesn't machine-gun bombs
        } else if (action === "detonate") {
            if (!e.repeat) on.detonate();
        } else {
            press(action);
        }
    });

    addHandler(document.body, "keyup", (e) => {
        const action = actionOf(e.code);
        if (action && action !== "bomb" && action !== "detonate") release(action);
    });

    // switching windows while holding a key would never send the keyup: let go of everything
    window.addEventListener("blur", () => {
        held.length = 0;
        emit();
    });

    return {
        press,
        release,
        releaseAll() {
            held.length = 0;
            emit();
        },
        // the next key pressed is passed to fn (null if Escape): used by "Change key" in settings
        captureNextKey(fn) {
            capture = fn;
        },
    };
}
