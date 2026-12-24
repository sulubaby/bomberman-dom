// Client entry: one store (mini-framework createStore), the views, and the glue between the
// network, the keyboard, sounds and effects.
//
//   server ──WebSocket──▶ onMessage ──▶ store.setState ──▶ view(state) ──▶ DOM (framework diff)
//                              │
//                              ├─▶ players.js: snapshots → smooth movement every frame (no render)
//                              ├─▶ predict.js: my own pod, moved the instant I press a key
//                              └─▶ events → sound.js (Web Audio) + fx.js (debris, shake, pop-ups)
import { h, createStore, createApp } from "../framework/index.js";
import { BOMB_FUSE_MS, DETONATOR_FUSE_MS, MAX_PLAYERS } from "../shared/constants.js";
import { MSG } from "../shared/protocol.js";
import { WALL, BLOCK, SPAWNS, spiralOrder } from "../shared/map.js";
import { makeRoster } from "../shared/roster.js";
import { connect } from "./net.js";
import { onFrame, countRender } from "./loop.js";
import { startPerfMeter } from "./perf.js";
import { startInput } from "./input.js";
import { addSnapshot, resetSnapshots, findElements, setMe, drawnPosition, flagPlayer, setSuddenAt } from "./players.js";
import { createPredictor } from "./predict.js";
import { play, setSound, setMusic, setMusicEnabled } from "./sound.js?v=2";
import * as fx from "./fx.js";
import { findRunners } from "./homeDemo.js";
import { loadSettings, saveSettings, DEFAULT_KEYS, loadNickname, saveNickname } from "./settings.js";
import { lookOf, POWERUPS, QUICK_CHAT } from "./theme.js";
import { homeView } from "./views/home.js";
import { lobbyView } from "./views/lobby.js";
import { gameView } from "./views/game.js";
import { resultsView } from "./views/results.js";
import { modalLayer } from "./views/modals.js";

// ---------- state ----------
const store = createStore({
    screen: "home",         // "home" | "lobby" | "game" | "results"
    conn: { status: "connecting", attempt: 0, everOpened: false },
    showReconnect: false,   // the "Reconnecting…" dialog (only after we had been in the room)
    me: null,               // { id, nickname } once joined
    nicknameDraft: loadNickname(),
    chatDraft: "",
    lobby: { players: [], phase: "waiting", mode: "ffa" },
    secondsLeft: null,      // whole seconds left in the current lobby timer
    round: 0,
    game: null,             // the round I'm playing (see GAME_START)
    result: null,           // the last GAME_OVER message
    messages: [],           // chat + join/leave + kill feed
    modal: null,            // null | "help" | "settings"
    settingsTab: "General",
    rebinding: null,        // action waiting for a new key
    settings: loadSettings(),
    ping: null,
    error: "",
});

const predictor = createPredictor();
let autoRejoin = null; // nickname to join again with after a reconnect

// ---------- lobby timer (smooth, but only one store update per second) ----------
let phaseEndsAt = null;
onFrame((dt, now) => {
    const left = phaseEndsAt === null ? null : Math.max(0, Math.ceil((phaseEndsAt - now) / 1000));
    const s = store.getState();
    if (left !== s.secondsLeft) {
        store.setState({ secondsLeft: left });
        if (s.lobby.phase === "countdown" && left !== null && left > 0 && left <= 3 && s.screen === "lobby") play("tick");
    }
});

// ---------- helpers ----------
// m.tag: a message with the same tag as the last one replaces it (e.g. someone clicking through modes)
function addMessage(m) {
    store.setState((s) => {
        const prev = s.messages[s.messages.length - 1];
        const base = m.tag && prev && prev.tag === m.tag ? s.messages.slice(0, -1) : s.messages;
        return { messages: [...base, m].slice(-60) };
    });
}

function lookByName(s, nickname) {
    if (s.game) {
        const p = s.game.players.find((x) => x.nickname === nickname);
        if (p) return p.look;
    }
    const r = makeRoster(s.lobby.players.slice(0, MAX_PLAYERS), s.lobby.mode).find((x) => x.nickname === nickname);
    return r ? lookOf(r) : { color: "#9DBDB0" };
}

const nameOf = (s, id) => {
    const p = s.game && s.game.players.find((x) => x.id === id);
    return p ? p.nickname : "someone";
};

let toastTimer = null;
function toast(text, color) {
    store.setState((s) => (s.game ? { game: { ...s.game, toast: { text, color, id: Date.now() } } } : {}));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => store.setState((s) => (s.game ? { game: { ...s.game, toast: null } } : {})), 2800);
}

// cells a bomb's flames will reach (same rules as the server's explode())
function dangerCells(map, bombs) {
    const out = new Map();
    for (const b of bombs) {
        out.set(`${b.x},${b.y}`, { x: b.x, y: b.y });
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            for (let n = 1; n <= b.range; n++) {
                const x = b.x + dx * n;
                const y = b.y + dy * n;
                const c = map.cells[y * map.cols + x];
                if (c === undefined || c === WALL) break;
                out.set(`${x},${y}`, { x, y, crate: c === BLOCK });
                if (c === BLOCK) break;
            }
        }
    }
    return [...out.values()];
}

// ---------- network ----------
const net = connect({
    onStatus(st) {
        const s = store.getState();
        const lost = st.status !== "online" && Boolean(s.me || autoRejoin);
        if (st.status === "offline" && s.me) {
            autoRejoin = s.me.nickname;
        }
        store.setState({
            conn: st,
            showReconnect: lost,
            ...(st.status === "offline" && s.me ? { me: null } : {}),
        });
        if (st.status === "online" && autoRejoin) {
            net.send(MSG.JOIN, { nickname: autoRejoin });
        }
    },
    onPing: (ms) => {
        if (store.getState().ping !== ms) store.setState({ ping: ms });
    },
    onMessage(msg) {
        switch (msg.type) {
            case MSG.WELCOME: return onWelcome(msg);
            case MSG.LOBBY: return onLobby(msg);
            case MSG.GAME_START: return onGameStart(msg);
            case MSG.STATE: return onState(msg);
            case MSG.GAME_OVER: return onGameOver(msg);
            case MSG.CHAT: return onChat(msg);
            case MSG.ERROR: return onError(msg);
            default: return undefined;
        }
    },
});

function onWelcome(msg) {
    saveNickname(msg.nickname);
    const back = autoRejoin !== null;
    autoRejoin = null;
    store.setState((s) => ({
        me: { id: msg.id, nickname: msg.nickname },
        screen: s.screen === "home" || back ? "lobby" : s.screen,
        game: back ? null : s.game,
        error: "",
        showReconnect: false,
    }));
    play("join");
}

function onLobby(msg) {
    phaseEndsAt = msg.remainingMs === null ? null : performance.now() + msg.remainingMs;
    const s = store.getState();
    // who came and went (only shown once I'm in the room)
    if (s.me) {
        const before = new Map(s.lobby.players.map((p) => [p.id, p.nickname]));
        const after = new Set(msg.players.map((p) => p.id));
        for (const p of msg.players) {
            if (!before.has(p.id) && p.id !== s.me.id) {
                addMessage({ kind: "sys", text: `${p.nickname} joined` });
                play("join", 300);
            }
        }
        for (const [id, nick] of before) {
            if (!after.has(id)) addMessage({ kind: "sys", text: `${nick} left` });
        }
        if (s.lobby.phase !== "filling" && msg.phase === "filling") addMessage({ kind: "sys", text: "20s timer started" });
        if (s.lobby.phase !== "countdown" && msg.phase === "countdown") {
            addMessage({ kind: "sys", text: msg.players.length >= (msg.mode === "coop" ? 3 : 4) ? "Room full · get ready" : "Match locked · get ready" });
        }
        if (s.lobby.mode !== msg.mode && s.lobby.players.length) {
            addMessage({ kind: "sys", tag: "mode", text: `Mode: ${({ ffa: "Free for all", teams: "Teams 2v2", coop: "Co-op vs Bot" })[msg.mode]}` });
        }
    }
    const changes = { lobby: { players: msg.players, phase: msg.phase, mode: msg.mode } };
    const back = ["waiting", "filling", "countdown"].includes(msg.phase);
    if (back && (s.screen === "results" || s.screen === "game")) {
        changes.screen = s.me ? "lobby" : "home";
        changes.game = null;
    }
    store.setState(changes);
}

function onGameStart(msg) {
    const s = store.getState();
    resetSnapshots();
    predictor.reset();
    setMe(s.me ? s.me.id : null, predictor);
    const players = msg.players.map((p) => ({ ...p, look: lookOf(p) }));
    store.setState({
        screen: "game",
        round: s.round + 1,
        modal: s.modal === "help" ? null : s.modal,
        game: {
            players, map: msg.map, mode: msg.mode,
            bombs: [], flames: [], powerups: [], danger: [], hud: {},
            intro: 3, toast: null, fate: null, round: s.round + 1,
            spawned: false,
            sudden: false,      // sudden death on (walls closing in)
            suddenFlash: false, // the big "SUDDEN DEATH" title, for 2 s
            closing: [],        // the next cells the walls will drop on
        },
        messages: [...s.messages, { kind: "sys", text: `Round ${s.round + 1} · ${players.map((p) => p.nickname).join(", ")}` }].slice(-60),
    });
    play("tick");
    setSuddenAt(null);
}

// sudden death: the next few cells of the spiral that are not walls yet (they get a warning)
let spiral = [];
let closeIndex = -1;
function closingCells(map, from) {
    if (spiral.length !== (map.cols - 2) * (map.rows - 2)) spiral = spiralOrder(map.cols, map.rows);
    const out = [];
    for (let i = from; i < spiral.length && out.length < 3; i++) {
        const c = spiral[i];
        if (map.cells[c.y * map.cols + c.x] !== WALL) out.push(c);
    }
    return out;
}

let hudKey = "";
function onState(msg) {
    const s = store.getState();
    if (!s.game) return;
    addSnapshot(msg);
    const meId = s.me && s.me.id;
    const mine = msg.players.find((p) => p.id === meId);
    if (mine) predictor.onServer(mine);

    const game = { ...s.game };
    let changed = false;

    // the 3-2-1-GO intro
    if (msg.intro) {
        const n = Math.ceil(msg.intro / 1000);
        if (n !== game.intro) {
            game.intro = n;
            changed = true;
            play("tick");
        }
        predictor.setFrozen(true);
    } else if (typeof game.intro === "number") {
        game.intro = "GO";
        changed = true;
        play("go");
        setMusic(0);
        predictor.setFrozen(false);
        setTimeout(() => store.setState((st) => (st.game && st.game.intro === "GO" ? { game: { ...st.game, intro: null } } : {})), 700);
    }

    // world changes (applied right away: my own bomb must appear the moment I drop it)
    const now = performance.now();
    if (msg.bombs) {
        game.bombs = msg.bombs.map((b) => {
            const old = s.game.bombs.find((o) => o.id === b.id);
            const total = b.total || (b.fuse > BOMB_FUSE_MS ? DETONATOR_FUSE_MS : BOMB_FUSE_MS);
            return { ...b, total, end: old ? old.end : now + b.fuse };
        });
        changed = true;
    }
    if (msg.flames) { game.flames = msg.flames; changed = true; }
    if (msg.powerups) { game.powerups = msg.powerups; changed = true; }
    if (msg.cells) {
        const cells = [...game.map.cells];
        for (const [i, c] of msg.cells) cells[i] = c;
        game.map = { ...game.map, cells: cells.join("") };
        changed = true;
    }
    // sudden death: sd < 0 means it is on, and -sd - 1 is the next spiral cell to close
    if (typeof msg.sd === "number" && msg.sd < 0) {
        const next = -msg.sd - 1;
        if (next !== closeIndex || !game.sudden) {
            closeIndex = next;
            game.sudden = true;
            game.closing = closingCells(game.map, next);
            changed = true;
        }
    }
    if (msg.bombs || msg.cells) {
        game.danger = dangerCells(game.map, game.bombs);
        predictor.setWorld({ cols: game.map.cols, rows: game.map.rows, cells: game.map.cells, bombs: game.bombs });
    }

    // the player cards: only re-render when a number on them changed
    const key = msg.players.map((p) =>
        `${p.id}:${p.lives}:${p.alive}:${p.ghost}:${p.bombs}:${p.range}:${p.speed}:${p.bombPass}:${p.blockPass}:${p.detonator}:${p.bombPush}`).join("|");
    if (key !== hudKey) {
        hudKey = key;
        game.hud = Object.fromEntries(msg.players.map((p) => [p.id, p]));
        changed = true;
    }
    if (changed) store.setState({ game });
    if (msg.events) handleEvents(msg.events);
}

function handleEvents(events) {
    const s = store.getState();
    const meId = s.me && s.me.id;
    const pos = (id) => drawnPosition(id);
    const colorOf = (id) => {
        const p = s.game.players.find((x) => x.id === id);
        return p ? p.look.color : "#F7EED8";
    };
    let booms = 0;
    let slams = 0;
    for (const ev of events) {
        switch (ev.e) {
            case "bomb":
                play(ev.id === meId ? "place" : "placeOther");
                flagPlayer(ev.id, "throw", 260);
                break;
            case "boom":
                booms++;
                fx.blast(ev.x, ev.y, booms > 1);
                break;
            case "crate":
                fx.debris(ev.x, ev.y);
                play("crate", 70);
                break;
            case "pickup": {
                const info = POWERUPS[ev.type];
                if (ev.id === meId) {
                    fx.popup(ev.x, ev.y, info.short, info.color);
                    play("pickup");
                } else {
                    play("pickupOther");
                }
                fx.sparkle(ev.x, ev.y, info.color);
                break;
            }
            case "hit": {
                const victim = nameOf(s, ev.id);
                const killer = nameOf(s, ev.by);
                const p = pos(ev.id);
                if (p) fx.poof(p.x, p.y, colorOf(ev.id));
                flagPlayer(ev.id, "hit", 420);
                if (ev.id === meId) fx.shake(1.5);
                const self = ev.by === ev.id;
                const what = ev.lives > 0
                    ? (self ? `${victim} caught their own blast · ${ev.lives} left` : `${victim} lost a life to ${killer} · ${ev.lives} left`)
                    : (self ? `${victim} blew themselves up · out of lives` : `${victim} was knocked out by ${killer}`);
                addMessage({ kind: "feed", icon: ev.lives > 0 ? "flames" : "skull", text: what });
                toast(ev.id === meId ? (ev.lives > 0 ? `You lost a life · ${ev.lives} left` : "Out of lives · you're a ghost") : what, colorOf(ev.id));
                if (ev.id === meId) {
                    play(ev.lives > 0 ? "hurt" : "out");
                    if (ev.lives <= 0) setFate({ kind: "ghost", by: self ? null : killer });
                } else {
                    play("hurtOther");
                }
                break;
            }
            case "revive":
                addMessage({ kind: "feed", icon: "heart", text: `${nameOf(s, ev.id)} is back with 1 life` });
                play("revive");
                if (ev.id === meId) setFate(null);
                break;
            case "gone": {
                addMessage({ kind: "feed", icon: "ghost", text: `${nameOf(s, ev.id)}'s ghost was caught by ${nameOf(s, ev.by)}` });
                if (ev.id === meId) {
                    const stillIn = Object.values(store.getState().game.hud).filter((p) => p.id !== meId && (p.alive || p.ghost)).length;
                    setFate({ kind: "out", place: stillIn + 1, by: ev.by === meId ? null : nameOf(s, ev.by) });
                    play("out");
                }
                break;
            }
            case "left":
                addMessage({ kind: "feed", icon: "back", text: `${nameOf(s, ev.id)} left the round` });
                break;
            case "warn":
                setSuddenAt(performance.now() + ev.inMs);
                toast(`Sudden death in ${Math.round(ev.inMs / 1000)}s · the walls will close in`, "#F0503C");
                addMessage({ kind: "feed", icon: "clock", text: `Sudden death in ${Math.round(ev.inMs / 1000)} seconds` });
                play("alarm");
                setMusic(1);
                break;
            case "sudden":
                setSuddenAt(null);
                store.setState((st) => (st.game ? { game: { ...st.game, sudden: true, suddenFlash: true } } : {}));
                setTimeout(() => store.setState((st) => (st.game ? { game: { ...st.game, suddenFlash: false } } : {})), 2200);
                addMessage({ kind: "feed", icon: "skull", text: "Sudden death · walls are closing in, bombs are faster and stronger" });
                play("siren");
                setMusic(2);
                fx.shake(2);
                break;
            case "close":
                fx.slam(ev.x, ev.y);
                slams++;
                break;
            case "crushed": {
                const p = pos(ev.id);
                if (p) fx.poof(p.x, p.y, colorOf(ev.id));
                addMessage({ kind: "feed", icon: "skull", text: `${nameOf(s, ev.id)} was crushed by the walls` });
                toast(ev.id === meId ? "Crushed by the walls · you're out" : `${nameOf(s, ev.id)} was crushed`, colorOf(ev.id));
                play("crushed");
                if (ev.id === meId) {
                    const stillIn = Object.values(store.getState().game.hud).filter((x) => x.id !== meId && x.alive).length;
                    setFate({ kind: "out", place: stillIn + 1, by: null, crushed: true });
                }
                break;
            }
            default:
                break;
        }
    }
    if (booms) {
        const first = events.find((e) => e.e === "boom");
        fx.boomWord(first.x, first.y, booms);
        play(booms > 1 ? "bigBoom" : "boom", 60);
        fx.shake(booms);
    } else if (slams) {
        play("slam", 60);
        fx.shake(0.35);
    }
}

function setFate(fate) {
    store.setState((s) => (s.game ? { game: { ...s.game, fate } } : {}));
}

let resultsTimer = null;
function onGameOver(msg) {
    const s = store.getState();
    const played = s.me && msg.standings.some((r) => r.id === s.me.id);
    store.setState({ result: msg });
    setMusic(null);
    setSuddenAt(null);
    if (!played) {
        const text = msg.winner ? `${msg.winner.nickname} won the round` : msg.team ? `${msg.team.players.join(" & ")} won the round` : "The round ended in a draw";
        addMessage({ kind: "sys", text });
        return;
    }
    const mineRow = msg.standings.find((r) => r.id === s.me.id);
    const won = (msg.winner && msg.winner.id === s.me.id) || (msg.team && mineRow && mineRow.team === msg.team.team);
    // let the last explosion play out, then the podium
    clearTimeout(resultsTimer);
    resultsTimer = setTimeout(() => {
        if (store.getState().screen === "game") {
            store.setState({ screen: "results" });
            play(won ? "win" : "lose");
        }
    }, 1400);
}

function onChat(msg) {
    const s = store.getState();
    addMessage({ kind: "chat", from: msg.from, text: msg.text, color: lookByName(s, msg.from).color });
    if (s.settings.chatSound && (!s.me || msg.from !== s.me.nickname)) play("chat", 120);
}

let errorTimer = null;
function onError(msg) {
    const s = store.getState();
    if (s.screen === "home") {
        store.setState({ error: msg.message });
        play("deny");
        clearTimeout(errorTimer);
        errorTimer = setTimeout(() => {
            if (store.getState().error === msg.message) store.setState({ error: "" });
        }, 5000);
    } else {
        addMessage({ kind: "sys", tag: "err:" + msg.message, text: msg.message }); // repeats collapse into one
    }
    if (autoRejoin) {
        // couldn't get back in (name taken by now, room full...): back to the start
        autoRejoin = null;
        store.setState({ screen: "home", showReconnect: false, game: null, error: msg.message });
    }
}

// ---------- actions (called by the views) ----------
const actions = {
    join(e) {
        e.preventDefault();
        const nickname = store.getState().nicknameDraft.trim();
        if (nickname) net.send(MSG.JOIN, { nickname });
    },
    setDraft: (v) => store.setState({ nicknameDraft: v, error: "" }),
    setChatDraft: (v) => store.setState({ chatDraft: v }),
    sendChat(e) {
        e.preventDefault();
        const text = store.getState().chatDraft.trim();
        if (text) {
            net.send(MSG.CHAT, { text });
            store.setState({ chatDraft: "" });
        }
        // in a round, sending gives the keys back to the game
        if (store.getState().screen === "game" && document.activeElement) document.activeElement.blur();
    },
    quickChat(i) {
        if (store.getState().me) net.send(MSG.CHAT, { text: QUICK_CHAT[i] });
    },
    setMode(mode) {
        play("click");
        net.send(MSG.MODE, { mode });
    },
    leave() {
        autoRejoin = null;
        input.releaseAll();
        store.setState({ me: null, screen: "home", game: null, modal: null, messages: [], showReconnect: false });
        net.restart();
    },
    backToLobby() {
        store.setState((s) => ({ screen: s.me ? "lobby" : "home" }));
    },
    openModal: (modal) => { play("click"); store.setState({ modal, settingsTab: "General", rebinding: null }); },
    closeModal: () => store.setState({ modal: null, rebinding: null }),
    setSettingsTab: (settingsTab) => store.setState({ settingsTab, rebinding: null }),
    setSetting(key, value) {
        const settings = { ...store.getState().settings, [key]: value };
        saveSettings(settings);
        store.setState({ settings });
        applySettings(settings);
        if (key === "sound" && value) play("click");
    },
    rebind(action) {
        store.setState({ rebinding: action });
        input.captureNextKey((code) => {
            const s = store.getState();
            if (code) {
                // a key belongs to one action only
                const keys = Object.fromEntries(Object.entries(s.settings.keys).map(([a, codes]) => [a, codes.map((c) => (c === code ? null : c))]));
                keys[action] = [code, s.settings.keys[action][0] === code ? s.settings.keys[action][1] : s.settings.keys[action][0]];
                actions.setSetting("keys", keys);
            }
            store.setState({ rebinding: null });
        });
    },
    resetKeys: () => actions.setSetting("keys", DEFAULT_KEYS),
    retryNow: () => net.retryNow(),
    touchDir: (dir, down) => (down ? input.press(dir) : input.release(dir)),
    bomb: () => sendBomb(),
};

function inRound() {
    const s = store.getState();
    return s.screen === "game" && s.game;
}

function sendBomb() {
    if (inRound()) net.send(MSG.BOMB);
}

// ---------- keyboard ----------
const input = startInput(() => store.getState().settings.keys, {
    direction(dir) {
        predictor.setInput(dir);
        if (inRound()) net.send(MSG.INPUT, { dir });
    },
    bomb: sendBomb,
    detonate() {
        if (inRound()) net.send(MSG.DETONATE);
    },
    chat() {
        const el = document.getElementById("chat-input");
        if (el && store.getState().me) {
            input.releaseAll();
            el.focus();
        }
    },
    escape(e) {
        const s = store.getState();
        const typing = e.target && e.target.tagName === "INPUT";
        if (s.modal) actions.closeModal();
        else if (typing) e.target.blur();
        else if (s.screen !== "home") actions.openModal("settings");
    },
    quick(i) {
        const s = store.getState();
        if (s.me && (s.screen === "game" || s.screen === "lobby")) actions.quickChat(i);
    },
});

// ---------- settings that live outside the store ----------
function applySettings(st) {
    setSound(st.sound, st.volume);
    document.body.classList.toggle("no-shapes", !st.shapes);
    document.body.classList.toggle("reduce-motion", st.reduceMotion);
    document.getElementById("perf").classList.toggle("hidden", !st.fps);
    fx.setFxOptions({ motion: !st.reduceMotion, shake: st.shake });
    setMusicEnabled(st.music && st.sound);
    const now = store.getState();
    if (st.music && st.sound) {
        if (now.screen !== "game") setMusic(now.screen === "results" ? "results" : "menu");
        else if (now.game && now.game.intro === null) setMusic(now.game.sudden ? 2 : 0);
    }
}
applySettings(store.getState().settings);

// ---------- arena size: fit the window ----------
function fitArena() {
    const wide = window.innerWidth > 1100;
    const w = wide ? window.innerWidth - 48 - 264 - 300 - 44 : window.innerWidth - 32;
    const hgt = wide ? window.innerHeight - 32 - 56 - 14 - 14 - 32 - 10 : window.innerHeight * 0.8;
    const k = Math.max(0.42, Math.min(1.6, w / 744, hgt / 648));
    document.documentElement.style.setProperty("--k", k.toFixed(3));
}
window.addEventListener("resize", fitArena);
fitArena();

// ---------- view ----------
function view(state) {
    let screen;
    if (state.screen === "lobby" && state.me) screen = lobbyView(state, actions);
    else if (state.screen === "game" && state.game) screen = gameView(state, actions);
    else if (state.screen === "results" && state.result) screen = resultsView(state, actions);
    else screen = homeView(state, actions);
    return h("div", { class: "app" }, screen, modalLayer(state, actions));
}

// things to do after the framework updated the DOM (cheap: a few querySelector calls)
let last = { screen: null, msgs: 0, intro: null, toast: null, count: null, gameRound: 0 };
function afterRender(state) {
    countRender();
    const root = document.getElementById("app");
    document.body.classList.toggle("on-game", state.screen === "game");
    document.body.dataset.screen = state.screen; // picks the background scene
    findElements(root);
    fx.findFxElements(root);
    findRunners(root);

    const log = root.querySelector(".chat-log");
    if (log && (state.messages.length !== last.msgs || state.screen !== last.screen)) log.scrollTop = log.scrollHeight;

    if (state.screen !== last.screen) {
        // menus get the menu tune; the game screen is quiet through the countdown, then the beat starts at GO
        setMusic(state.screen === "game" ? null : state.screen === "results" ? "results" : "menu");
        if (state.screen === "home") {
            const nick = document.getElementById("nick");
            if (nick) nick.focus();
        } else if (document.activeElement && document.activeElement.id === "nick") {
            document.activeElement.blur();
        }
    }

    const game = state.game;
    if (game) {
        if (game.intro !== last.intro) {
            const num = root.querySelector(".num");
            if (num) num.animate([{ transform: "scale(1.4)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: 0.3 }, { transform: "scale(1)", opacity: 1 }], { duration: 900, easing: "cubic-bezier(.2,.8,.3,1)" });
        }
        const t = game.toast && game.toast.id;
        if (t && t !== last.toast) {
            const el = root.querySelector(".toast");
            if (el) el.animate([{ transform: "translate(-50%, -12px)", opacity: 0 }, { transform: "translate(-50%, 0)", opacity: 1 }], { duration: 220, easing: "ease-out" });
        }
        last.toast = t;
        last.intro = game.intro;
        if (game.round !== last.gameRound) {
            last.gameRound = game.round;
            for (const p of game.players) fx.spawnPing(SPAWNS[p.slot].x, SPAWNS[p.slot].y, p.look.color);
        }
    }

    const count = root.querySelector(".counter b");
    if (count && count.dataset.count !== last.count) {
        if (last.count !== null) count.animate([{ transform: "scale(1.35)", color: "#FFF1A8" }, { transform: "scale(1)" }], { duration: 400, easing: "cubic-bezier(.2,1.6,.4,1)" });
        last.count = count.dataset.count;
    }

    last.screen = state.screen;
    last.msgs = state.messages.length;
}

createApp({ root: document.getElementById("app"), store, view, afterRender });
startPerfMeter(document.getElementById("perf"));
