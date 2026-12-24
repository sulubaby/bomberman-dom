// Lobby rules (TODO group C) and abuse limits (B6), with short timers.
// Real rules: 20 s wait once 2+ players, 10 s countdown, 4 players skip the wait.
import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../server/index.js";
import { MSG } from "../shared/protocol.js";
import { client, sleep } from "./helpers.js";

const FAST = { waitMs: 300, countdownMs: 300, resultsMs: 300 };

async function withServer(fn, lobby = FAST) {
    const { stop, port } = await startServer(0, { lobby });
    const clients = [];
    const join = async (nickname) => {
        const c = client(`ws://localhost:${port}/ws`);
        clients.push(c);
        await c.opened;
        if (nickname) {
            c.send(MSG.JOIN, { nickname });
            await c.next((m) => m.type === MSG.WELCOME || m.type === MSG.ERROR);
        }
        return c;
    };
    try {
        await fn(join);
    } finally {
        for (const c of clients) c.ws.close();
        await stop();
    }
}

const lobbyIn = (phase) => (m) => m.type === MSG.LOBBY && m.phase === phase;

test("one player waits with no timer", () => withServer(async (join) => {
    const a = await join("a");
    const lobby = await a.next((m) => lobbyIn("waiting")(m) && m.players.length === 1);
    assert.equal(lobby.remainingMs, null);
}));

test("a visitor who hasn't joined yet already sees the lobby (for the nickname screen)", () => withServer(async (join) => {
    await join("a");
    const visitor = await join();
    const lobby = await visitor.next((m) => m.type === MSG.LOBBY);
    assert.deepEqual(lobby.players.map((p) => p.nickname), ["a"]);
    visitor.send(MSG.PING, { t: 42 });
    assert.equal((await visitor.next((m) => m.type === MSG.PONG)).t, 42);
}));

test("2 players: 20 s wait, then 10 s countdown, then the game starts", () => withServer(async (join) => {
    const a = await join("a");
    const b = await join("b");

    const filling = await a.next(lobbyIn("filling"));
    assert.ok(filling.remainingMs > 0 && filling.remainingMs <= FAST.waitMs);

    const countdown = await a.next(lobbyIn("countdown"));
    assert.ok(countdown.remainingMs > 0 && countdown.remainingMs <= FAST.countdownMs);

    const startA = await a.next((m) => m.type === MSG.GAME_START);
    const startB = await b.next((m) => m.type === MSG.GAME_START);
    assert.deepEqual(startA, startB);
    assert.deepEqual(startA.players.map((p) => [p.nickname, p.slot]), [["a", 0], ["b", 1]]);
    assert.equal(startA.map.cells.length, startA.map.cols * startA.map.rows, "game start carries the map");

    const playing = await a.next(lobbyIn("playing"));
    assert.ok(playing.players.every((p) => p.inGame));
}));

test("4 players skip the wait and go straight to the countdown", () => withServer(async (join) => {
    const a = await join("a");
    await join("b");
    await join("c");
    await a.next(lobbyIn("filling"));
    await join("d");
    const countdown = await a.next(lobbyIn("countdown"));
    assert.equal(countdown.players.length, 4);
    const start = await a.next((m) => m.type === MSG.GAME_START);
    assert.equal(start.players.length, 4);
}, { waitMs: 60_000, countdownMs: 300, resultsMs: 300 }));

test("a 5th player is refused", () => withServer(async (join) => {
    for (const n of ["a", "b", "c", "d"]) await join(n);
    const e = await join();
    e.send(MSG.JOIN, { nickname: "e" });
    const err = await e.next((m) => m.type === MSG.ERROR);
    assert.match(err.message, /full/);
}, { waitMs: 60_000, countdownMs: 60_000, resultsMs: 300 }));

test("dropping below 2 players cancels the wait", () => withServer(async (join) => {
    const a = await join("a");
    const b = await join("b");
    await a.next(lobbyIn("filling"));
    b.ws.close();
    const back = await a.next(lobbyIn("waiting"));
    assert.equal(back.remainingMs, null);
    await sleep(FAST.waitMs + FAST.countdownMs + 100);
    assert.equal(a.seen((m) => m.type === MSG.GAME_START).length, 0);
}));

test("dropping below 2 players cancels the countdown", () => withServer(async (join) => {
    const a = await join("a");
    const b = await join("b");
    await a.next(lobbyIn("countdown"));
    b.ws.close();
    await a.next(lobbyIn("waiting"));
    await sleep(FAST.countdownMs + 100);
    assert.equal(a.seen((m) => m.type === MSG.GAME_START).length, 0);
}));

test("late joiner waits, game ends when one player is left, everyone returns to the lobby", () => withServer(async (join) => {
    const a = await join("a");
    const b = await join("b");
    await a.next((m) => m.type === MSG.GAME_START);

    // C8: arrives during the game: sees "playing", is not in the game
    const late = await join("late");
    const seen = await late.next((m) => lobbyIn("playing")(m) && m.players.length === 3);
    assert.deepEqual(seen.players.map((p) => [p.nickname, p.inGame]), [["a", true], ["b", true], ["late", false]]);
    assert.equal(late.seen((m) => m.type === MSG.GAME_START).length, 0);

    // B5 / I4: b leaves mid-game -> a wins
    b.ws.close();
    const over = await a.next((m) => m.type === MSG.GAME_OVER);
    assert.equal(over.winner.nickname, "a");
    assert.deepEqual(over.standings.map((r) => [r.nickname, r.place]), [["a", 1], ["b", 2]], "results come with standings");
    const overLate = await late.next((m) => m.type === MSG.GAME_OVER);
    assert.equal(overLate.winner.nickname, "a");
    await a.next(lobbyIn("results"));

    // C9: back to the lobby; a + late = 2 players, so the wait starts again
    const again = await a.next((m) => lobbyIn("filling")(m) && m.players.some((p) => p.nickname === "late"));
    assert.deepEqual(again.players.map((p) => [p.nickname, p.inGame]), [["a", false], ["late", false]]);
    const next = await late.next((m) => m.type === MSG.GAME_START);
    assert.equal(next.players.length, 2);
}));

test("chat is limited to 5 messages per 5 seconds", () => withServer(async (join) => {
    const a = await join("a");
    for (let i = 0; i < 6; i++) a.send(MSG.CHAT, { text: "spam " + i });
    const err = await a.next((m) => m.type === MSG.ERROR);
    assert.match(err.message, /too fast/);
    await sleep(100);
    assert.equal(a.seen((m) => m.type === MSG.CHAT).length, 5);
}));

test("more than 60 messages a second are ignored", () => withServer(async (join) => {
    const a = await join();
    for (let i = 0; i < 70; i++) a.sendRaw("{\"type\":\"noop\"}");
    a.send(MSG.JOIN, { nickname: "a" });
    await sleep(200);
    assert.equal(a.seen((m) => m.type === MSG.WELCOME).length, 0, "join inside the flood is dropped");
    await sleep(1000);
    a.send(MSG.JOIN, { nickname: "a" });
    await a.next((m) => m.type === MSG.WELCOME);
}));

test("bonus teams: players pick the mode in the lobby; the game starts 2v2 and reports the winning team", () => withServer(async (join) => {
    const a = await join("a");
    const b = await join("b");
    const c = await join("c");
    a.send(MSG.MODE, { mode: "teams" });
    await c.next((m) => m.type === MSG.LOBBY && m.mode === "teams");
    a.send(MSG.MODE, { mode: "nonsense" }); // ignored
    const d = await join("d");
    const start = await d.next((m) => m.type === MSG.GAME_START);
    assert.equal(start.mode, "teams");
    assert.deepEqual(start.players.map((p) => [p.nickname, p.team]), [["a", 0], ["b", 1], ["c", 0], ["d", 1]]);
    b.ws.close();
    d.ws.close(); // team 1 is gone
    const over = await a.next((m) => m.type === MSG.GAME_OVER);
    assert.equal(over.winner, null);
    assert.deepEqual(over.team, { team: 0, players: ["a", "c"] });
    const lobby = await a.next((m) => m.type === MSG.LOBBY && m.phase === "results");
    assert.equal(lobby.mode, "teams", "the mode stays for the next game");
}, { waitMs: 60_000, countdownMs: 200, resultsMs: 300 }));

test("bonus co-op: one player can start a solo game against the bot; the bot winning ends it", () => withServer(async (join) => {
    const a = await join("a");
    a.send(MSG.MODE, { mode: "coop" });
    await a.next((m) => m.type === MSG.LOBBY && m.mode === "coop" && m.phase === "filling");
    const start = await a.next((m) => m.type === MSG.GAME_START);
    assert.equal(start.mode, "coop");
    assert.deepEqual(start.players.map((p) => [p.nickname, p.team, p.slot]), [["a", 0, 0], ["Breaker", 1, 3]]);
    assert.ok(start.players[1].bot);
    const state = await a.next((m) => m.type === MSG.STATE);
    assert.equal(state.players.length, 2, "the bot is in the snapshots");
}, { waitMs: 200, countdownMs: 200, resultsMs: 300 }));

test("bonus co-op: 3 players fill the game (the bot is the 4th)", () => withServer(async (join) => {
    const a = await join("a");
    a.send(MSG.MODE, { mode: "coop" });
    await a.next((m) => m.type === MSG.LOBBY && m.mode === "coop");
    await join("b");
    await join("c");
    await a.next((m) => m.type === MSG.LOBBY && m.phase === "countdown");
}, { waitMs: 60_000, countdownMs: 60_000, resultsMs: 300 }));

test("bonus co-op: a 4th person is refused (the bot has the 4th corner)", () => withServer(async (join) => {
    const a = await join("a");
    a.send(MSG.MODE, { mode: "coop" });
    await a.next((m) => m.type === MSG.LOBBY && m.mode === "coop" && m.max === 3);
    await join("b");
    await join("c");
    const d = await join();
    d.send(MSG.JOIN, { nickname: "d" });
    const err = await d.next((m) => m.type === MSG.ERROR);
    assert.match(err.message, /full/);
}, { waitMs: 60_000, countdownMs: 60_000, resultsMs: 300 }));

test("the room can't switch to co-op with 4 people in it", () => withServer(async (join) => {
    const a = await join("a");
    for (const n of ["b", "c", "d"]) await join(n);
    a.send(MSG.MODE, { mode: "coop" });
    const err = await a.next((m) => m.type === MSG.ERROR);
    assert.match(err.message, /up to 3/);
    const start = await a.next((m) => m.type === MSG.GAME_START);
    assert.equal(start.mode, "ffa");
    assert.equal(start.players.length, 4);
}));

test("a nickname of only invisible characters is refused", () => withServer(async (join) => {
    const a = await join();
    a.send(MSG.JOIN, { nickname: "\u200b\u200b" });
    const err = await a.next((m) => m.type === MSG.ERROR);
    assert.match(err.message, /1-16/);
}));
