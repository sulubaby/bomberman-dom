// Player settings, remembered in this browser (localStorage). Everything works without it:
// if storage is blocked the defaults are used and nothing is saved.

const KEY = "fusebox.settings.v1";

export const DEFAULT_KEYS = {
    up: ["KeyW", "ArrowUp"],
    down: ["KeyS", "ArrowDown"],
    left: ["KeyA", "ArrowLeft"],
    right: ["KeyD", "ArrowRight"],
    bomb: ["Space", "KeyJ"],
    detonate: ["KeyE", "KeyK"],
};

export const DEFAULTS = {
    sound: true,        // master switch (the speaker button)
    volume: 70,         // 0-100
    fps: true,          // FPS meter in the corner
    reduceMotion: false, // no screen shake, bobbing, confetti or flicker
    shapes: true,       // shape markers on players
    chatSound: true,    // a soft tick on new chat messages
    music: true,        // menu tune + the match beat (it speeds up in sudden death)
    blastPreview: true, // striped tiles where a bomb is about to hit
    shake: true,        // screen shake on explosions
    keys: DEFAULT_KEYS,
};

export function loadSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
        return { ...DEFAULTS, ...saved, keys: { ...DEFAULT_KEYS, ...(saved.keys || {}) } };
    } catch {
        return { ...DEFAULTS };
    }
}

export function saveSettings(settings) {
    try {
        localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
        // storage blocked: settings last until the tab closes
    }
}

// "KeyW" -> "W", "ArrowUp" -> "↑", "Space" -> "Space"
export function keyLabel(code) {
    if (!code) return "–";
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    const arrows = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
    return arrows[code] || code;
}

// nickname, so a reconnect (or the next visit) can fill it in
const NICK = "fusebox.nickname";
export function loadNickname() {
    try { return localStorage.getItem(NICK) || ""; } catch { return ""; }
}
export function saveNickname(name) {
    try { localStorage.setItem(NICK, name); } catch { /* ignore */ }
}
