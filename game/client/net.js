// The WebSocket connection: JSON in, JSON out, plus
//   - automatic reconnect (1 s, 2 s, 3 s... up to MAX_ATTEMPTS tries, or "retry now")
//   - a ping every 2 s to measure the round trip (shown in the HUD)
import { MSG, encode, decode } from "../shared/protocol.js";

export const MAX_ATTEMPTS = 5;

// onStatus({ status: "connecting" | "online" | "offline", attempt })
export function connect({ onMessage, onStatus, onPing }) {
    let socket = null;
    let attempt = 0;
    let retryTimer = null;
    let pingTimer = null;
    let everOpened = false;
    let generation = 0; // a socket we replaced on purpose must not trigger reconnects

    function open() {
        clearTimeout(retryTimer);
        const scheme = location.protocol === "https:" ? "wss" : "ws";
        const gen = ++generation;
        socket = new WebSocket(`${scheme}://${location.host}/ws`);
        onStatus({ status: "connecting", attempt, everOpened });

        socket.addEventListener("open", () => {
            if (gen !== generation) return;
            attempt = 0;
            everOpened = true;
            onStatus({ status: "online", attempt, everOpened });
            clearInterval(pingTimer);
            const ping = () => send(MSG.PING, { t: performance.now() });
            ping();
            pingTimer = setInterval(ping, 2000);
        });
        socket.addEventListener("close", () => {
            if (gen !== generation) return;
            clearInterval(pingTimer);
            attempt++;
            onStatus({ status: "offline", attempt, everOpened });
            if (attempt <= MAX_ATTEMPTS) {
                retryTimer = setTimeout(open, Math.min(attempt, 3) * 1000);
            }
        });
        socket.addEventListener("message", (event) => {
            if (gen !== generation) return;
            const msg = decode(event.data);
            if (!msg) return;
            if (msg.type === MSG.PONG) {
                onPing(Math.round(performance.now() - msg.t));
                return;
            }
            onMessage(msg);
        });
    }

    function send(type, payload) {
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(encode(type, payload));
        }
    }

    open();

    return {
        send,
        retryNow() {
            attempt = Math.min(attempt, MAX_ATTEMPTS - 1);
            if (socket.readyState === WebSocket.CLOSED) {
                attempt = 0;
                open();
            }
        },
        // leave: drop the connection and start a fresh one (back to the nickname screen)
        restart() {
            attempt = 0;
            clearInterval(pingTimer);
            const old = socket;
            open(); // bumps the generation first, so the old socket's close is ignored
            old.close();
        },
    };
}
