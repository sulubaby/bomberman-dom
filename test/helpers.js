// Shared test helpers: a WebSocket client that records every message it gets.
import { encode, decode } from "../shared/protocol.js";

export function client(url) {
    const ws = new WebSocket(url);
    const inbox = [];
    const waiters = [];
    ws.addEventListener("message", (e) => {
        const msg = decode(e.data);
        const w = waiters.find((x) => x.match(msg));
        if (w) {
            waiters.splice(waiters.indexOf(w), 1);
            w.ok(msg);
        } else {
            inbox.push(msg);
        }
    });
    return {
        ws,
        opened: new Promise((ok) => ws.addEventListener("open", ok)),
        closed: new Promise((ok) => ws.addEventListener("close", ok)),
        send: (type, payload) => ws.send(encode(type, payload)),
        sendRaw: (text) => ws.send(text),
        // resolve with the first message (already received or future) that matches
        next(match, timeoutMs = 3000) {
            const found = inbox.find(match);
            if (found) {
                inbox.splice(inbox.indexOf(found), 1);
                return Promise.resolve(found);
            }
            return new Promise((ok, fail) => {
                const w = { match, ok: (m) => { clearTimeout(t); ok(m); } };
                const t = setTimeout(() => {
                    waiters.splice(waiters.indexOf(w), 1);
                    fail(new Error("timed out waiting for a message"));
                }, timeoutMs);
                waiters.push(w);
            });
        },
        // everything received so far that matches (without consuming)
        seen: (match) => inbox.filter(match),
    };
}

export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
