// The lobby: who is connected, nicknames, chat, the start timers, and starting/ending games.
// It is the single source of truth for players; see docs/EXPLANATION.md section 3 for the rules.
import {
    MODES, BOT_ID, MAX_PLAYERS, roomSize, MIN_PLAYERS, NICKNAME_MAX, CHAT_MAX,
    LOBBY_WAIT_MS, READY_COUNTDOWN_MS, RESULTS_MS, ROUND_INTRO_MS,
    MAX_MESSAGES_PER_SEC, CHAT_BURST, CHAT_WINDOW_MS,
} from "../shared/constants.js";
import { MSG, encode, decode } from "../shared/protocol.js";
import { createGame } from "./game.js";

// makeRoster lives in shared/ so the waiting room can show who will be where before the game
export { makeRoster } from "../shared/roster.js";
import { makeRoster } from "../shared/roster.js";

export function createLobby({
    waitMs = LOBBY_WAIT_MS,
    countdownMs = READY_COUNTDOWN_MS,
    resultsMs = RESULTS_MS,
    gameOptions = {},   // tests: passed to createGame (e.g. a fixed map or random)
} = {}) {
    const players = new Map(); // id -> { id, nickname, ws }
    const sockets = new Set(); // every open connection, joined or not (they all see the lobby)
    let nextId = 1;

    // phase machine: waiting -> filling -> countdown -> playing -> results -> waiting ...
    let phase = "waiting";
    let phaseEndsAt = null;
    let timer = null;
    let game = null;
    let mode = "ffa";   // picked by the players in the lobby, used for the next game

    // ---------- sending ----------
    function broadcast(type, payload) {
        const text = encode(type, payload);
        for (const p of players.values()) {
            p.ws.send(text);
        }
    }

    function publicPlayers() {
        return [...players.values()].map(({ id, nickname }) => ({
            id,
            nickname,
            inGame: Boolean(game && game.has(id)),
        }));
    }

    function lobbyMessage() {
        return encode(MSG.LOBBY, {
            players: publicPlayers(),
            max: fullAt(),
            phase,
            remainingMs: phaseEndsAt === null ? null : Math.max(0, phaseEndsAt - Date.now()),
            mode,
        });
    }

    // the lobby goes to every connection, so the nickname screen can say "2 players waiting"
    function broadcastLobby() {
        const text = lobbyMessage();
        for (const ws of sockets) ws.send(text);
    }

    // ---------- phases ----------
    function setPhase(next, ms = null, onEnd = null) {
        clearTimeout(timer);
        timer = null;
        phase = next;
        phaseEndsAt = ms === null ? null : Date.now() + ms;
        if (ms !== null) {
            timer = setTimeout(onEnd, ms);
        }
    }

    function startCountdown() {
        setPhase("countdown", countdownMs, () => {
            if (players.size >= minPlayers()) {
                startGame();
            } else {
                setPhase("waiting");
                broadcastLobby();
            }
        });
    }

    // co-op can be played alone (solo) against the bot
    const minPlayers = () => (mode === "coop" ? 1 : MIN_PLAYERS);
    // co-op has room for 3 humans (the bot takes the 4th corner)
    const fullAt = () => roomSize(mode);

    // Re-check the timer rules after anyone joins or leaves (not while a game runs).
    function update() {
        if (phase === "playing" || phase === "results") {
            broadcastLobby();
            return;
        }
        const n = players.size;
        if (n < minPlayers()) {
            if (phase !== "waiting") setPhase("waiting");
        } else if (n >= fullAt()) {
            if (phase !== "countdown") startCountdown();
        } else if (phase === "waiting") {
            setPhase("filling", waitMs, () => {
                startCountdown();
                broadcastLobby();
            });
        }
        broadcastLobby();
    }

    function startGame() {
        const roster = makeRoster([...players.values()].slice(0, MAX_PLAYERS), mode);

        const sendToGame = (type, payload) => {
            const text = encode(type, payload);
            for (const r of roster) {
                const p = players.get(r.id);
                if (p) p.ws.send(text);
            }
        };
        game = createGame(roster, { introMs: ROUND_INTRO_MS, ...gameOptions, onEnd: endGame, send: sendToGame });
        game.mode = mode;
        setPhase("playing");

        const text = encode(MSG.GAME_START, { players: roster, map: game.map, mode });
        for (const r of roster) {
            const p = players.get(r.id); // the bot has no connection
            if (p) p.ws.send(text);
        }
        broadcastLobby();
    }

    function endGame(winner, team = null, results = null) {
        // called by the game; finish on the next tick so the game's own call stack unwinds first
        const roster = game.players;
        queueMicrotask(() => {
            broadcast(MSG.GAME_OVER, {
                mode: game.mode,
                durationMs: results ? results.durationMs : 0,
                standings: results ? results.standings : [],
                winner: winner && { id: winner.id, nickname: winner.nickname },
                team: team === null ? null : {
                    team,
                    players: roster.filter((r) => r.team === team).map((r) => r.nickname),
                },
            });
            setPhase("results", resultsMs, () => {
                game = null;
                setPhase("waiting");
                update();
            });
            broadcastLobby();
        });
    }

    // ---------- messages ----------
    function handleJoin(ws, conn, msg) {
        if (conn.player) {
            return;
        }
        const nickname = typeof msg.nickname === "string" ? msg.nickname.replace(/\p{C}/gu, "").trim() : "";
        const fail = (message) => ws.send(encode(MSG.ERROR, { message }));

        if (nickname.length === 0 || nickname.length > NICKNAME_MAX) {
            return fail(`Nickname must be 1-${NICKNAME_MAX} characters.`);
        }
        if ([...players.values()].some((p) => p.nickname.toLowerCase() === nickname.toLowerCase())) {
            return fail("That nickname is taken.");
        }
        if (players.size >= fullAt()) {
            return fail(game
                ? "A game is in progress and the lobby is full. Try again soon."
                : mode === "coop" ? `The lobby is full: co-op is for up to ${fullAt()} players, plus the bot.`
                : "The lobby is full.");
        }

        const player = { id: nextId++, nickname, ws };
        players.set(player.id, player);
        conn.player = player;

        ws.send(encode(MSG.WELCOME, { id: player.id, nickname }));
        update();
    }

    function handleChat(ws, conn, msg) {
        if (!conn.player || typeof msg.text !== "string") {
            return;
        }
        const text = msg.text.trim().slice(0, CHAT_MAX);
        if (text.length === 0) {
            return;
        }

        const now = Date.now();
        conn.chatTimes = conn.chatTimes.filter((t) => now - t < CHAT_WINDOW_MS);
        if (conn.chatTimes.length >= CHAT_BURST) {
            ws.send(encode(MSG.ERROR, { message: "You're sending messages too fast." }));
            return;
        }
        conn.chatTimes.push(now);

        broadcast(MSG.CHAT, { from: conn.player.nickname, text, at: now });
    }

    function handleInput(conn, msg) {
        if (conn.player && game && phase === "playing") {
            game.setInput(conn.player.id, msg.dir ?? null);
        }
    }

    function handleMode(ws, conn, msg) {
        if (!conn.player || !MODES.includes(msg.mode)) return;
        if (phase === "playing" || phase === "results") return; // applies to the next game only
        // never switch to a mode that would leave someone in the room without a place
        if (players.size > roomSize(msg.mode)) {
            ws.send(encode(MSG.ERROR, { message: `Co-op is for up to ${roomSize(msg.mode)} players, plus the bot.` }));
            return;
        }
        mode = msg.mode;
        update(); // the minimum number of players depends on the mode
    }

    function handleBomb(conn) {
        if (conn.player && game && phase === "playing") {
            game.placeBomb(conn.player.id);
        }
    }

    function handleDetonate(conn) {
        if (conn.player && game && phase === "playing") {
            game.detonate(conn.player.id);
        }
    }

    // true if this connection is over the per-second message limit (message is then ignored)
    function overLimit(conn) {
        const now = Date.now();
        if (now - conn.windowStart >= 1000) {
            conn.windowStart = now;
            conn.windowCount = 0;
        }
        conn.windowCount++;
        return conn.windowCount > MAX_MESSAGES_PER_SEC;
    }

    // ---------- connections ----------
    function connect(ws) {
        const conn = { player: null, windowStart: 0, windowCount: 0, chatTimes: [] };
        sockets.add(ws);
        ws.send(lobbyMessage());

        ws.on("message", (text) => {
            if (overLimit(conn)) {
                return;
            }
            const msg = decode(text);
            if (!msg) {
                return;
            }
            switch (msg.type) {
                case MSG.JOIN: return handleJoin(ws, conn, msg);
                case MSG.CHAT: return handleChat(ws, conn, msg);
                case MSG.INPUT: return handleInput(conn, msg);
                case MSG.MODE: return handleMode(ws, conn, msg);
                case MSG.BOMB: return handleBomb(conn);
                case MSG.DETONATE: return handleDetonate(conn);
                case MSG.PING: return ws.send(encode(MSG.PONG, { t: msg.t }));
                default: return;
            }
        });

        ws.on("close", () => {
            sockets.delete(ws);
            if (!conn.player) {
                return;
            }
            players.delete(conn.player.id);
            if (game) {
                game.eliminate(conn.player.id);
            }
            update();
        });
    }

    return {
        connect,
        players,
        getPhase: () => phase,
        stop() {
            clearTimeout(timer);
            if (game) game.stop();
        },
    };
}
