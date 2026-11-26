// Entry point: one HTTP server that serves the client files and upgrades /ws to a WebSocket.
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createStaticHandler } from "./static.js";
import { attachWebSocket } from "./websocket.js";
import { createLobby } from "./lobby.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// options are for tests: shorter timers ({ lobby: { waitMs, countdownMs, resultsMs }, heartbeatMs })
export function startServer(port = 8080, options = {}) {
    const lobby = createLobby(options.lobby);
    const server = createServer(createStaticHandler(ROOT));
    const sockets = attachWebSocket(server, "/ws", (ws) => lobby.connect(ws), { heartbeatMs: options.heartbeatMs });

    // stop everything: timers, WebSockets, HTTP keep-alive connections, the listener
    function stop() {
        lobby.stop();
        sockets.closeAll();
        server.closeAllConnections();
        return new Promise((ok) => server.close(() => ok()));
    }

    return new Promise((ok) => {
        server.listen(port, () => ok({ server, lobby, stop, port: server.address().port }));
    });
}

// run directly: `node server/index.js`
const isMain = process.argv[1]
    && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
    const { port } = await startServer(Number(process.env.PORT) || 8080);
    console.log(`bomberman-dom running on http://localhost:${port}`);
}
