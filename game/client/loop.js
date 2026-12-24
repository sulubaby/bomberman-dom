// The requestAnimationFrame loop and the performance meter.
//
// One loop for the whole client. Each frame:
//   1. measure how long since the last frame (dt)
//   2. call every registered frame callback with dt (game rendering will plug in here)
//   3. once per second, publish FPS / worst frame / dropped frames / framework renders
//
// A "dropped frame" is a frame that took longer than 1.5 x the display's normal frame time.

const callbacks = new Set();
let running = false;
let last = 0;

const stats = { fps: 0, worstMs: 0, dropped: 0, renders: 0 };
let renders = 0;
let frames = 0;
let windowStart = 0;
let worst = 0;
let dropped = 0;
let onStats = null;

function frame(now) {
    if (!running) {
        return;
    }
    const dt = last ? now - last : 0;
    last = now;

    for (const cb of callbacks) {
        cb(dt, now);
    }

    frames++;
    if (dt > worst) worst = dt;
    if (dt > (1000 / 60) * 1.5) dropped++;

    if (now - windowStart >= 1000) {
        stats.fps = Math.round((frames * 1000) / (now - windowStart));
        stats.worstMs = Math.round(worst * 10) / 10;
        stats.dropped = dropped;
        stats.renders = renders;
        renders = 0;
        frames = 0;
        worst = 0;
        dropped = 0;
        windowStart = now;
        if (onStats) onStats(stats);
    }

    requestAnimationFrame(frame);
}

export function startLoop(statsCallback) {
    if (running) return;
    running = true;
    onStats = statsCallback || null;
    requestAnimationFrame((now) => {
        last = now;
        windowStart = now;
        requestAnimationFrame(frame);
    });
}

export function onFrame(cb) {
    callbacks.add(cb);
    return () => callbacks.delete(cb);
}

// called after every mini-framework render, so the overlay can show renders per second
export function countRender() {
    renders++;
}

export function getStats() {
    return stats;
}
