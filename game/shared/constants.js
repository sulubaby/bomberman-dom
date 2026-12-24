// Shared by the server (Node) and the client (browser, served at /shared/).
// Keep this file free of Node-only or browser-only APIs.

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const LIVES = 3;

export const NICKNAME_MAX = 16;
export const CHAT_MAX = 200;

// lobby timers (milliseconds)
export const LOBBY_WAIT_MS = 20_000;   // wait for more players once 2+ are in
export const READY_COUNTDOWN_MS = 10_000; // "get ready" countdown before the game

// map (cells). Odd sizes so the classic wall pattern (walls on even/even) leaves corridors.
export const MAP_COLS = 15;
export const MAP_ROWS = 13;

// server simulation rate. The client renders at the display rate (60fps+) with requestAnimationFrame.
export const TICK_RATE = 30;
export const RESULTS_MS = 10_000;       // results screen before everyone goes back to the lobby
export const ROUND_INTRO_MS = 3_000;    // "3, 2, 1, GO": the map is shown frozen before a round

// abuse limits (per connection)
export const MAX_MESSAGES_PER_SEC = 60; // anything above is ignored
export const CHAT_BURST = 5;            // at most 5 chat messages...
export const CHAT_WINDOW_MS = 5_000;    // ...per 5 seconds

// movement (cells per second)
export const BASE_SPEED = 3.5;
export const SPEED_STEP = 0.75;  // added by each Speed power-up
export const MAX_SPEED = 6.5;

// the client draws the world this far in the past, so it always has two snapshots to blend
export const INTERP_DELAY_MS = 80;

// bombs
export const BOMB_FUSE_MS = 3000;
export const FLAME_MS = 500;           // how long flames stay on screen (and hurt)
export const START_BOMBS = 1;          // bombs a player can have on the map at once
export const START_RANGE = 1;          // flame length in cells
export const RESPAWN_INVINCIBLE_MS = 2000; // after losing a life

// power-ups
export const POWERUP_CHANCE = 0.3;      // chance that a destroyed block leaves one
export const POWERUP_TYPES = ["bombs", "flames", "speed"];
// bonus power-ups (TODO group M)
export const BONUS_POWERUPS = ["oneUp", "bombPass", "blockPass", "detonator", "bombPush"];
// what a destroyed block can drop: the 3 basic ones are 3x as likely as each bonus one
export const POWERUP_POOL = [...POWERUP_TYPES, ...POWERUP_TYPES, ...POWERUP_TYPES, ...BONUS_POWERUPS];
export const MAX_LIVES = 5;

// game modes, picked in the lobby
export const MODES = ["ffa", "teams", "coop"]; // everyone for themselves | 2v2 | humans vs the bot
// how many people fit: in co-op the bot takes the 4th corner
export const roomSize = (mode) => (mode === "coop" ? MAX_PLAYERS - 1 : MAX_PLAYERS);
export const BOT_ID = -1;             // 1 Up can't go above this
export const PUSH_CELL_MS = 120;        // a pushed bomb slides one cell every 120 ms
export const DETONATOR_FUSE_MS = 10_000; // with a Detonator, bombs wait for the key (or this long)

// sudden death: stops rounds from dragging on (see server/game.js "sudden death")
export const SUDDEN_DEATH_MS = 120_000;   // round time when walls start closing in
export const SUDDEN_WARN_MS = 10_000;     // players are warned this long before
export const CLOSE_CELL_MS = 280;         // one more cell turns to wall every 280 ms
export const SUDDEN_FUSE_MS = 2000;       // bombs placed in sudden death go off faster...
export const SUDDEN_RANGE_BONUS = 1;      // ...and reach one cell further
