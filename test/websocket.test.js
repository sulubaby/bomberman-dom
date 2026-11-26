// WebSocket heartbeat (TODO B4): dead clients are dropped, live ones stay.
import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "node:net";
import { startServer } from "../server/index.js";
import { MSG } from "../shared/protocol.js";
import { client, sleep } from "./helpers.js";

const HEARTBEAT = 100;

test("a client that never answers pings is dropped and leaves the lobby", async () => {
    const { stop, port } = await startServer(0, { heartbeatMs: HEARTBEAT });
    try {
        const watcher = client(`ws://localhost:${port}/ws`);
        await watcher.opened;
        watcher.send(MSG.JOIN, { nickname: "watcher" });

        // a raw TCP client: does the handshake and sends one masked "join" frame, then goes silent
        const sock = connect(port, "localhost");
        await new Promise((ok) => sock.once("connect", ok));
        sock.resume(); // read (and ignore) what the server sends, so we notice when it hangs up
        sock.write("GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
            + "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n");
        const payload = Buffer.from(JSON.stringify({ type: MSG.JOIN, nickname: "zombie" }));
        const mask = Buffer.from([1, 2, 3, 4]);
        const masked = Buffer.from(payload.map((b, i) => b ^ mask[i & 3]));
        sock.write(Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, masked]));
        const closed = new Promise((ok) => sock.once("close", ok));

        await watcher.next((m) => m.type === MSG.LOBBY && m.players.some((p) => p.nickname === "zombie"));
        await closed; // dropped by the server after a missed pong
        const after = await watcher.next((m) => m.type === MSG.LOBBY && m.players.length === 1);
        assert.equal(after.players[0].nickname, "watcher");
        watcher.ws.close();
    } finally {
        await stop();
    }
});

test("a normal client (answers pings automatically) stays connected", async () => {
    const { stop, port } = await startServer(0, { heartbeatMs: HEARTBEAT });
    try {
        const c = client(`ws://localhost:${port}/ws`);
        await c.opened;
        let closed = false;
        c.ws.addEventListener("close", () => { closed = true; });
        await sleep(HEARTBEAT * 6);
        assert.equal(closed, false);
        c.send(MSG.JOIN, { nickname: "alive" });
        await c.next((m) => m.type === MSG.WELCOME);
        c.ws.close();
    } finally {
        await stop();
    }
});
