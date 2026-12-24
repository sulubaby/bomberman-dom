// Smoke tests for the server: static files, path safety, WebSocket join + chat.
// Run all:      npm test
// Run one:      node --test --test-name-pattern="chat" test/server.test.js
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { startServer } from "../server/index.js";
import { MSG } from "../shared/protocol.js";
import { client as makeClient } from "./helpers.js";

let stop;
let base;
let wsUrl;

before(async () => {
    const started = await startServer(0); // 0 = any free port
    stop = started.stop;
    base = `http://localhost:${started.port}`;
    wsUrl = `ws://localhost:${started.port}/ws`;
});

after(() => {
    return stop();
});

// raw GET so the path is sent exactly as written (fetch would normalize "..")
function rawGet(path) {
    return new Promise((ok, fail) => {
        const req = request(`${base}${path}`, { method: "GET", path }, (res) => {
            res.resume();
            res.on("end", () => ok(res.statusCode));
        });
        req.on("error", fail);
        req.end();
    });
}

const client = () => makeClient(wsUrl);

test("serves the client page and framework", async () => {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /id="app"/);

    const fw = await fetch(`${base}/framework/index.js`);
    assert.equal(fw.status, 200);
    assert.match(fw.headers.get("content-type"), /javascript/);

    const shared = await fetch(`${base}/shared/constants.js`);
    assert.equal(shared.status, 200);
});

test("serves byte ranges (music streaming)", async () => {
    const full = await fetch(`${base}/client/assets/music/menu.ogg`);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get("content-type"), "audio/ogg");
    const size = (await full.arrayBuffer()).byteLength;
    const part = await fetch(`${base}/client/assets/music/menu.ogg`, { headers: { Range: "bytes=10-19" } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), `bytes 10-19/${size}`);
    assert.equal((await part.arrayBuffer()).byteLength, 10);
    const bad = await fetch(`${base}/client/assets/music/menu.ogg`, { headers: { Range: `bytes=${size + 5}-` } });
    assert.equal(bad.status, 416);
});

test("does not serve files outside the public folders", async () => {
    assert.equal(await rawGet("/package.json"), 404);
    assert.equal(await rawGet("/server/index.js"), 404);
    assert.equal(await rawGet("/client/../server/index.js"), 404);
    assert.equal(await rawGet("/client/%2e%2e/server/index.js"), 404);
});

test("two players join and chat over WebSocket", async () => {
    const a = client();
    const b = client();
    await Promise.all([a.opened, b.opened]);

    a.send(MSG.JOIN, { nickname: "alice" });
    const welcome = await a.next((m) => m.type === MSG.WELCOME);
    assert.equal(welcome.nickname, "alice");

    b.send(MSG.JOIN, { nickname: "ALICE" });
    const taken = await b.next((m) => m.type === MSG.ERROR);
    assert.match(taken.message, /taken/);

    b.send(MSG.JOIN, { nickname: "bob" });
    await b.next((m) => m.type === MSG.WELCOME);
    const lobby = await a.next((m) => m.type === MSG.LOBBY && m.players.length === 2);
    assert.deepEqual(lobby.players.map((p) => p.nickname), ["alice", "bob"]);

    b.send(MSG.CHAT, { text: "hello world" });
    const got = await a.next((m) => m.type === MSG.CHAT);
    assert.equal(got.from, "bob");
    assert.equal(got.text, "hello world");

    b.ws.close();
    const after = await a.next((m) => m.type === MSG.LOBBY && m.players.length === 1);
    assert.equal(after.players[0].nickname, "alice");
    a.ws.close();
});

test("handles a large (16-bit length) message", async () => {
    const a = client();
    await a.opened;
    a.send(MSG.JOIN, { nickname: "carol" });
    await a.next((m) => m.type === MSG.WELCOME);
    a.send(MSG.CHAT, { text: "x".repeat(150) + " ".repeat(5000) });
    const got = await a.next((m) => m.type === MSG.CHAT);
    assert.equal(got.text.length, 150);
    a.ws.close();
});

test("a WebSocket request with a broken address doesn't crash the server", async () => {
    const { connect } = await import("node:net");
    await new Promise((ok, fail) => {
        const socket = connect(new URL(base).port, "localhost", () => {
            socket.write("GET // HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: a\r\n\r\n");
        });
        let reply = "";
        socket.on("data", (d) => { reply += d; });
        socket.on("end", () => { socket.destroy(); reply.startsWith("HTTP/1.1 400") ? ok() : fail(new Error(reply)); });
        socket.on("error", fail);
    });
});
