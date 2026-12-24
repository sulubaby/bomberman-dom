// Sound: our own effects (made by tools/sound/effects.py) and music from the "Ninja Adventure"
// pack (CC0, see client/assets/).
//
//   effects  short .wav files, decoded once into AudioBuffers and played through Web Audio
//            (cheap, overlapping, exact timing). Each name can have variants that alternate.
//   music    one <audio> element per track, looped and streamed (decoding whole songs into
//            memory would cost tens of MB). Switching tracks fades the old one out and the new
//            one in.
//
// Browsers only allow audio after the player has pressed a key or clicked: the AudioContext is
// resumed and the current track started on the first gesture. Nothing here runs per frame.

const SFX_DIR = "/client/assets/sfx/";
const MUSIC_DIR = "/client/assets/music/";

// name -> [file, volume] (several entries = variants, played in turn)
const SOUNDS = {
    place: [["place", 0.7]],
    placeOther: [["place", 0.3]],
    boom: [["boom", 0.8], ["boom2", 0.8], ["boom3", 0.8]],
    bigBoom: [["bigBoom", 0.95], ["bigBoom2", 0.95]],
    slam: [["slam", 0.5]],
    crushed: [["crushed", 0.8]],
    alarm: [["alarm", 0.6]],
    siren: [["siren", 0.8]],
    crate: [["crate", 0.4], ["crate2", 0.4]],
    pickup: [["pickup", 0.7]],
    pickupOther: [["pickupOther", 0.3]],
    hurt: [["hurt", 0.9]],
    hurtOther: [["hurtOther", 0.4]],
    out: [["out", 0.8]],
    revive: [["revive", 0.6]],
    tick: [["tick", 0.6]],
    go: [["go", 0.75]],
    win: [["win", 0.8]],
    lose: [["lose", 0.7]],
    chat: [["chat", 0.4]],
    join: [["join", 0.6]],
    click: [["click", 0.5]],
    deny: [["deny", 0.6]],
};

// music: what plays where. "menu" = home + waiting room, levels 0/1 = a round, 2 = sudden death
const TRACKS = { menu: "menu", 0: "match", 1: "match", 2: "sudden", results: "results" };
const MUSIC_VOL = 0.45;

let ctx = null;
let master = null;
let enabled = true;
let volume = 0.7;
let musicOn = true;
const buffers = {};        // file -> AudioBuffer
const turn = {};           // name -> next variant index
const lastPlayed = {};     // name -> ms, so 6 crates breaking at once don't play 6 times

function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? volume : 0;
    const comp = ctx.createDynamicsCompressor(); // keeps chain explosions from clipping
    comp.threshold.value = -8;
    comp.ratio.value = 5;
    master.connect(comp).connect(ctx.destination);
    loadAll();
    return ctx;
}

function loadAll() {
    const files = new Set(Object.values(SOUNDS).flat().map(([f]) => f));
    for (const f of files) {
        fetch(SFX_DIR + f + ".wav")
            .then((r) => r.arrayBuffer())
            .then((data) => ctx.decodeAudioData(data))
            .then((buf) => { buffers[f] = buf; })
            .catch(() => {}); // a missing sound is just silent
    }
}

// first key press / click anywhere unlocks audio and starts the music that should be playing
for (const type of ["keydown", "pointerdown"]) {
    window.addEventListener(type, () => {
        if (ensure() && ctx.state === "suspended") ctx.resume();
        if (want && !playing) startTrack(want);
    }, { capture: true });
}

export function setSound(on, vol) {
    enabled = on;
    volume = Math.max(0, Math.min(1, vol / 100));
    if (master) master.gain.setTargetAtTime(enabled ? volume : 0, ctx.currentTime, 0.02);
    for (const el of Object.values(players)) el.volume = musicVolume();
}

// play a named sound (minGapMs: skip if the same sound played less than that ago)
export function play(name, minGapMs = 40) {
    if (!enabled || !ensure() || ctx.state !== "running") return;
    const list = SOUNDS[name];
    if (!list) return;
    const now = performance.now();
    if (lastPlayed[name] && now - lastPlayed[name] < minGapMs) return;
    lastPlayed[name] = now;
    const i = (turn[name] || 0) % list.length;
    turn[name] = i + 1;
    const [file, vol] = list[i];
    const buf = buffers[file];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.96 + Math.random() * 0.08; // a little variety
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(master);
    src.start();
}

// ---------- music ----------
const players = {};   // track -> <audio>
let want = null;      // the track that should be playing
let playing = null;   // the track actually playing
const fades = new Map();

const musicVolume = () => (enabled ? volume * MUSIC_VOL : 0);

function audioFor(track) {
    if (!players[track]) {
        const el = new Audio(MUSIC_DIR + track + ".ogg");
        el.loop = true;
        el.preload = "auto";
        el.volume = 0;
        players[track] = el;
    }
    return players[track];
}

// volume ramp on an <audio> element (a 50 ms timer, not the animation frame)
function fade(el, to, ms, then) {
    clearInterval(fades.get(el));
    const from = el.volume;
    const t0 = performance.now();
    const id = setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
        if (k === 1) {
            clearInterval(id);
            fades.delete(el);
            if (then) then();
        }
    }, 50);
    fades.set(el, id);
}

function startTrack(track) {
    if (playing === track) return;
    if (playing) {
        const old = players[playing];
        fade(old, 0, 600, () => old.pause());
    }
    playing = track;
    const el = audioFor(track);
    if (track !== "menu") el.currentTime = 0; // a round always starts at the top of its song
    el.play().then(() => fade(el, musicVolume(), 700)).catch(() => { playing = null; }); // blocked until a gesture
}

// lvl: "menu", "results", 0, 1, 2, or null to stop
export function setMusic(lvl) {
    if (lvl === null || lvl === undefined || !musicOn) {
        want = null;
        if (playing) {
            const old = players[playing];
            fade(old, 0, 500, () => old.pause());
            playing = null;
        }
        return;
    }
    want = TRACKS[lvl] || "menu";
    startTrack(want);
}

export function setMusicEnabled(on) {
    musicOn = on;
    if (!on) setMusic(null);
}

export const musicLevel = () => playing;
