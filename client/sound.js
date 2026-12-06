// Sound effects, synthesised with the Web Audio API (no audio files to load).
//
// Browsers only allow audio after the player has pressed a key or clicked, so the AudioContext
// is created on the first gesture. Every sound is a few oscillators / a burst of noise with a
// volume envelope, scheduled on the audio thread (nothing runs in the animation frame).

let ctx = null;
let master = null;
let musicBus = null;     // the match beat has its own volume, under the effects
let drive = null;        // soft distortion for the big hits (explosions, wall slams)
let noiseBuffer = null;
let enabled = true;
let volume = 0.7;
const lastPlayed = {}; // name -> time, so 6 crates breaking at once don't play 6 times

function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? volume : 0;
    // a gentle limiter so chain explosions don't clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.55;
    musicBus.connect(master);
    drive = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * 3);
    }
    drive.curve = curve;
    drive.connect(master);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
}

// first key press / click anywhere unlocks audio
for (const type of ["keydown", "pointerdown"]) {
    window.addEventListener(type, () => {
        if (ensure() && ctx.state === "suspended") ctx.resume();
    }, { capture: true });
}

export function setSound(on, vol) {
    enabled = on;
    volume = Math.max(0, Math.min(1, vol / 100));
    if (master) master.gain.setTargetAtTime(enabled ? volume : 0, ctx.currentTime, 0.02);
}

// out: where the sound goes (master by default; music and distorted hits use their own bus)
// at: seconds from now, or `when` an absolute AudioContext time (the music scheduler uses it)
function tone({ freq, to = freq, dur = 0.12, type = "sine", vol = 0.3, at = 0, attack = 0.005, out = master, when = null }) {
    const t = when ?? ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
}

function noise({ dur = 0.3, vol = 0.5, filter = "lowpass", freq = 1200, to = freq, q = 0.7, at = 0, out = master, when = null }) {
    const t = when ?? ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
}

const SOUNDS = {
    place: () => {
        // a quick toss (whoosh) and the bomb landing (thunk)
        noise({ dur: 0.12, vol: 0.18, filter: "bandpass", freq: 900, to: 2600, q: 1.5 });
        tone({ freq: 220, to: 90, dur: 0.1, type: "triangle", vol: 0.4, at: 0.1 });
        noise({ dur: 0.05, vol: 0.15, filter: "highpass", freq: 3000, at: 0.1 });
    },
    placeOther: () => tone({ freq: 180, to: 100, dur: 0.07, type: "triangle", vol: 0.15 }),
    boom: () => {
        // crack + body + a distorted sub drop + a rumbling tail
        noise({ dur: 0.08, vol: 0.6, filter: "highpass", freq: 2500 });
        noise({ dur: 0.7, vol: 0.9, freq: 1800, to: 110 });
        tone({ freq: 140, to: 32, dur: 0.6, type: "sine", vol: 0.9, out: drive });
        tone({ freq: 70, to: 28, dur: 0.9, type: "triangle", vol: 0.5 });
        noise({ dur: 1.2, vol: 0.25, freq: 300, to: 60, at: 0.08 });
    },
    bigBoom: () => {
        // several bombs at once: everything bigger and longer
        noise({ dur: 0.1, vol: 0.7, filter: "highpass", freq: 2000 });
        noise({ dur: 1.0, vol: 1, freq: 2200, to: 80 });
        tone({ freq: 160, to: 25, dur: 0.9, type: "sawtooth", vol: 0.5, out: drive });
        tone({ freq: 90, to: 25, dur: 1.2, type: "sine", vol: 0.9 });
        noise({ dur: 1.8, vol: 0.35, freq: 400, to: 50, at: 0.1 });
    },
    slam: () => {
        // a wall drops in sudden death: heavy stone thud
        tone({ freq: 95, to: 38, dur: 0.28, type: "square", vol: 0.35, out: drive });
        noise({ dur: 0.22, vol: 0.45, freq: 700, to: 120 });
    },
    crushed: () => {
        tone({ freq: 70, to: 30, dur: 0.6, type: "sawtooth", vol: 0.5, out: drive });
        noise({ dur: 0.5, vol: 0.6, filter: "bandpass", freq: 500, to: 150, q: 1.2 });
        [600, 450, 300].forEach((f, i) => tone({ freq: f, to: f / 2, dur: 0.12, type: "square", vol: 0.1, at: 0.05 + i * 0.07 }));
    },
    alarm: () => {
        // "sudden death soon": two-tone alarm, 3 times
        for (let i = 0; i < 3; i++) {
            tone({ freq: 880, dur: 0.16, type: "square", vol: 0.14, at: i * 0.4 });
            tone({ freq: 660, dur: 0.16, type: "square", vol: 0.14, at: i * 0.4 + 0.18 });
        }
    },
    siren: () => {
        // sudden death starts: a rising siren and an impact
        tone({ freq: 220, to: 880, dur: 1.4, type: "sawtooth", vol: 0.18, attack: 0.2 });
        tone({ freq: 110, to: 440, dur: 1.4, type: "square", vol: 0.1, attack: 0.2 });
        tone({ freq: 120, to: 30, dur: 0.8, type: "sine", vol: 0.9, at: 1.3, out: drive });
        noise({ dur: 0.9, vol: 0.6, freq: 1500, to: 80, at: 1.3 });
    },
    crate: () => { noise({ dur: 0.18, vol: 0.35, filter: "bandpass", freq: 1600, to: 700, q: 2 }); tone({ freq: 300, to: 160, dur: 0.08, type: "square", vol: 0.06, at: 0.02 }); },
    pickup: () => [660, 880, 1320].forEach((f, i) => tone({ freq: f, dur: 0.1, type: "square", vol: 0.12, at: i * 0.06 })),
    pickupOther: () => tone({ freq: 880, dur: 0.07, type: "sine", vol: 0.08 }),
    hurt: () => {
        tone({ freq: 620, to: 110, dur: 0.38, type: "sawtooth", vol: 0.26, out: drive });
        noise({ dur: 0.18, vol: 0.3, filter: "bandpass", freq: 900 });
        tone({ freq: 90, to: 40, dur: 0.3, type: "sine", vol: 0.6 });
    },
    hurtOther: () => tone({ freq: 400, to: 160, dur: 0.22, type: "triangle", vol: 0.15 }),
    out: () => { tone({ freq: 392, to: 55, dur: 0.9, type: "sawtooth", vol: 0.22 }); tone({ freq: 196, to: 40, dur: 0.9, type: "sine", vol: 0.3 }); },
    revive: () => [392, 523, 659, 784].forEach((f, i) => tone({ freq: f, dur: 0.14, type: "triangle", vol: 0.18, at: i * 0.07 })),
    tick: () => tone({ freq: 880, dur: 0.07, type: "sine", vol: 0.2 }),
    go: () => { tone({ freq: 1320, dur: 0.35, type: "square", vol: 0.15 }); tone({ freq: 660, dur: 0.35, type: "triangle", vol: 0.2 }); },
    win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone({ freq: f, dur: i === 5 ? 0.5 : 0.14, type: "square", vol: 0.13, at: i * 0.12 })),
    lose: () => [392, 330, 262, 196].forEach((f, i) => tone({ freq: f, dur: 0.22, type: "triangle", vol: 0.18, at: i * 0.16 })),
    chat: () => tone({ freq: 1250, to: 1500, dur: 0.05, type: "sine", vol: 0.08 }),
    join: () => { tone({ freq: 600, dur: 0.08, type: "sine", vol: 0.12 }); tone({ freq: 900, dur: 0.1, type: "sine", vol: 0.12, at: 0.07 }); },
    click: () => tone({ freq: 700, dur: 0.03, type: "sine", vol: 0.08 }),
    deny: () => tone({ freq: 180, dur: 0.12, type: "square", vol: 0.08 }),
};

// play a named sound (minGapMs: skip if the same sound played less than that ago)
export function play(name, minGapMs = 40) {
    if (!enabled || !ensure() || ctx.state !== "running") return;
    const now = ctx.currentTime * 1000;
    if (lastPlayed[name] && now - lastPlayed[name] < minGapMs) return;
    lastPlayed[name] = now;
    SOUNDS[name]();
}

// ---------- match music ----------
// A small drum-and-bass loop made of the same oscillators and noise. It is scheduled a little
// ahead on the audio clock by a 100 ms timer (the standard Web Audio "lookahead" pattern), so it
// never runs inside the animation frame and never drifts.
//
//   level 0  normal round   112 bpm  kick, bass
//   level 1  warning        128 bpm  + hats, snare
//   level 2  sudden death   150 bpm  + 16th hats, minor arpeggio, every beat kicks
let musicOn = true;
let musicTimer = null;
let level = 0;
let nextNote = 0; // AudioContext time of the next 16th note
let step16 = 0;
const BPM = [112, 128, 150];
const BASS = [55, 55, 65.41, 49]; // A1 A1 C2 G1, one per bar
const ARP = [220, 261.63, 329.63, 392, 329.63, 261.63, 220, 196];

function scheduleStep(when) {
    const out = musicBus;
    const beat = step16 % 4 === 0;
    const bar = Math.floor(step16 / 16) % 4;
    const s = step16 % 16;
    // kick: on 1 and 3 (every beat in sudden death)
    if ((level === 2 && beat) || s === 0 || s === 8 || (level >= 1 && s === 10)) {
        tone({ freq: 150, to: 40, dur: 0.18, type: "sine", vol: 0.7, out, when });
    }
    // snare on 2 and 4
    if (level >= 1 && (s === 4 || s === 12)) {
        noise({ dur: 0.14, vol: 0.35, filter: "bandpass", freq: 1800, q: 0.8, out, when });
        tone({ freq: 190, dur: 0.06, type: "triangle", vol: 0.15, out, when });
    }
    // hats
    if ((level === 1 && s % 2 === 0) || level === 2) {
        noise({ dur: 0.03, vol: s % 4 === 2 ? 0.16 : 0.08, filter: "highpass", freq: 7000, out, when });
    }
    // bass: eighth notes
    if (s % 2 === 0) {
        const f = BASS[bar] * (level === 2 && s % 4 === 2 ? 2 : 1);
        tone({ freq: f, dur: 0.11, type: level === 2 ? "sawtooth" : "triangle", vol: level === 2 ? 0.16 : 0.22, out, when });
    }
    // sudden death: a tense arpeggio on top
    if (level === 2) {
        tone({ freq: ARP[s % 8] * (bar % 2 ? 1.0595 : 1), dur: 0.07, type: "square", vol: 0.045, out, when });
    }
}

function scheduler() {
    if (!ctx || ctx.state !== "running") return;
    const sixteenth = 60 / BPM[level] / 4;
    if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
    while (nextNote < ctx.currentTime + 0.25) {
        scheduleStep(nextNote);
        nextNote += sixteenth;
        step16 = (step16 + 1) % 64;
    }
}

// start / change / stop the match music. lvl: 0, 1 or 2, or null to stop
export function setMusic(lvl) {
    if (lvl === null || !musicOn) {
        clearInterval(musicTimer);
        musicTimer = null;
        return;
    }
    level = Math.max(0, Math.min(2, lvl));
    if (!musicTimer && ensure()) {
        step16 = 0;
        nextNote = 0;
        musicTimer = setInterval(scheduler, 100);
    }
}

export function setMusicEnabled(on) {
    musicOn = on;
    if (!on) setMusic(null);
}

export const musicLevel = () => (musicTimer ? level : null);
