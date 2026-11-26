// Sound effects, synthesised with the Web Audio API (no audio files to load).
//
// Browsers only allow audio after the player has pressed a key or clicked, so the AudioContext
// is created on the first gesture. Every sound is a few oscillators / a burst of noise with a
// volume envelope, scheduled on the audio thread (nothing runs in the animation frame).

let ctx = null;
let master = null;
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

function tone({ freq, to = freq, dur = 0.12, type = "sine", vol = 0.3, at = 0, attack = 0.005 }) {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
}

function noise({ dur = 0.3, vol = 0.5, filter = "lowpass", freq = 1200, to = freq, q = 0.7, at = 0 }) {
    const t = ctx.currentTime + at;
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
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
}

const SOUNDS = {
    place: () => { tone({ freq: 220, to: 110, dur: 0.09, type: "triangle", vol: 0.35 }); noise({ dur: 0.05, vol: 0.15, filter: "highpass", freq: 3000 }); },
    placeOther: () => tone({ freq: 180, to: 100, dur: 0.07, type: "triangle", vol: 0.15 }),
    boom: () => {
        noise({ dur: 0.65, vol: 0.9, freq: 1400, to: 120 });
        tone({ freq: 120, to: 35, dur: 0.5, type: "sine", vol: 0.8 });
        noise({ dur: 0.12, vol: 0.4, filter: "highpass", freq: 2500 });
    },
    crate: () => { noise({ dur: 0.18, vol: 0.35, filter: "bandpass", freq: 1600, to: 700, q: 2 }); tone({ freq: 300, to: 160, dur: 0.08, type: "square", vol: 0.06, at: 0.02 }); },
    pickup: () => [660, 880, 1320].forEach((f, i) => tone({ freq: f, dur: 0.1, type: "square", vol: 0.12, at: i * 0.06 })),
    pickupOther: () => tone({ freq: 880, dur: 0.07, type: "sine", vol: 0.08 }),
    hurt: () => { tone({ freq: 520, to: 130, dur: 0.32, type: "sawtooth", vol: 0.22 }); noise({ dur: 0.15, vol: 0.2, filter: "bandpass", freq: 900 }); },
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
