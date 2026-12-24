// Every WebSocket message is JSON: { type: <one of these>, ...payload }.
// C = sent by the client, S = sent by the server.

export const MSG = {
    // client -> server
    JOIN: "join",        // C { nickname }
    CHAT: "chat",        // C { text }   /  S { from, text, at }
    MODE: "mode",        // C { mode: "ffa" | "teams" }  pick the mode for the next game (in the lobby)
    INPUT: "input",      // C { dir: "up" | "down" | "left" | "right" | null }  (only when it changes)
    BOMB: "bomb",        // C {}  drop a bomb where I stand
    DETONATE: "detonate", // C {}  set off my bombs now (only with the Detonator power-up)
    PING: "ping",        // C { t }  latency check; the server answers PONG with the same t
    PONG: "pong",        // S { t }

    // server -> client
    WELCOME: "welcome",  // S { id, nickname }
    LOBBY: "lobby",      // S (to every connection, joined or not) { players: [{ id, nickname, inGame }], max, phase, remainingMs, mode }
                         //   phase: "waiting" | "filling" (20 s) | "countdown" (10 s) | "playing" | "results"
                         //   remainingMs: time left in "filling"/"countdown"/"results", else null
    GAME_START: "gameStart", // S (to the players in the game) { players: [{ id, nickname, slot, team }], map: { cols, rows, cells }, mode }
                             //   team: 0 or 1 in "teams" mode, else null
                             //   map format: shared/map.js
    STATE: "state",          // S (to the players in the game, every tick)
                             //   { t, players: [{ id, x, y, dir, moving, alive, lives, invincible, bombs, range, speed,
                             //                 bombPass, blockPass, detonator }],
                             //     bombs?: [{ id, x, y, sliding, owner, range, fuse (ms left) }], flames?: [{ x, y }],
                             //     cells?: [[index, char]], powerups?: [{ x, y, type }],   type: see POWERUP_POOL
                             //     intro?: ms left of the "3, 2, 1, GO" freeze,
                             //     events?: [{ e, ... }] what happened this tick:
                             //       bomb {x,y,id} · boom {x,y,id} · crate {x,y} · pickup {id,type,x,y}
                             //       hit {id,by,lives} · revive {id} · gone {id,by} (ghost burned) · left {id}
                             //       warn {inMs} · sudden · close {x,y,n} (a wall dropped) · crushed {id} }
                             //   sd: ms until sudden death (> 0), or -(next spiral index + 1) once it runs
                             //   bombs also carry total (the fuse they started with); the bomb event carries from {x,y}
                             //   t = ms since the game started; x/y in cells (cell centre = whole number)
                             //   bombs/flames/powerups are only sent on ticks where they changed;
                             //   cells = map cells that changed this tick (a block destroyed)
    GAME_OVER: "gameOver",   // S (to everyone) { winner: { id, nickname } | null, team: { team, players: [nickname] } | null,
                             //   mode, durationMs, standings: [{ id, nickname, slot, team, bot, place, alive, lives,
                             //   kos, bombs, crates, pickups, outAt, killedBy }] (best first) }
                             //   free-for-all: winner (null = draw); teams: team (null = draw)
    ERROR: "error",      // S { message }
};

export function encode(type, payload = {}) {
    return JSON.stringify({ type, ...payload });
}

export function decode(text) {
    try {
        const msg = JSON.parse(text);
        if (msg && typeof msg.type === "string") {
            return msg;
        }
    } catch {
        // fall through
    }
    return null;
}
