// Who looks like what. Colours are split so they stay easy to tell apart (also for colour-blind
// players: every player also has a shape marker, and the two teams differ in lightness).
//
//   slot (= corner)   character         colour            shape      corner
//   0                 Fizz, a bulb      red     #FF6B55   circle     top-left
//   1                 Prong, a plug     blue    #4AA8FF   square     top-right
//   2                 Cell, a battery   lime    #93D94A   triangle   bottom-left
//   3                 Ding, a bell      gold    #FFC93C   diamond    bottom-right
//
// Teams mode: Team Copper (left corners) and Team Glass (right corners), so team-mates share a
// colour family and keep their own shape. Co-op: the bot is Breaker, a grumpy steel circuit breaker.

// `char` is the picture in client/assets/chars (drawn by tools/art/characters.py): a walk sheet
// with cheer / hurt / knocked-out poses, and a face for the cards.
export const PLAYER_LOOKS = [
    { color: "#FF6B55", shape: "circle", corner: "Top-left", char: "fizz", name: "Fizz" },
    { color: "#4AA8FF", shape: "square", corner: "Top-right", char: "prong", name: "Prong" },
    { color: "#93D94A", shape: "triangle", corner: "Bottom-left", char: "cell", name: "Cell" },
    { color: "#FFC93C", shape: "diamond", corner: "Bottom-right", char: "ding", name: "Ding" },
];

export const TEAMS = [
    { name: "Team Copper", colors: ["#E07F42", "#FFB37A"], color: "#E07F42" },
    { name: "Team Glass", colors: ["#5FE3FF", "#C9FBFF"], color: "#5FE3FF" },
];

export const BOT_COLOR = "#D3DEDE";

// r = { slot, team, bot } (a roster entry)
export function lookOf(r) {
    const base = PLAYER_LOOKS[r.slot] || PLAYER_LOOKS[0];
    if (r.bot) return { ...base, color: BOT_COLOR, shape: "square", bot: true, char: "breaker", name: "Breaker" };
    if (r.team === 0 || r.team === 1) {
        // team-mates: same family, the first one in the bright shade
        const team = TEAMS[r.team];
        const nth = r.slot < 2 ? 0 : 1;
        return { ...base, color: team.colors[nth] };
    }
    return base;
}

export const POWERUPS = {
    bombs: { label: "Bombs +1", short: "+1 BOMB", text: "Carry one more bomb at a time", color: "#E07F42" },
    flames: { label: "Longer arc", short: "+1 ARC", text: "Your blast reaches one tile further", color: "#5FE3FF" },
    speed: { label: "Speed", short: "SPEED UP", text: "Move faster through the arena", color: "#93D94A" },
    oneUp: { label: "1 Up", short: "+1 LIFE", text: "One extra fuse, so one more life (up to 5)", color: "#FFC23D" },
    bombPass: { label: "Bomb Pass", short: "BOMB PASS", text: "Walk through bombs", color: "#9DBDB0" },
    blockPass: { label: "Coil Pass", short: "COIL PASS", text: "Walk through coils (not walls)", color: "#FFB37A" },
    detonator: { label: "Detonator", short: "DETONATOR", text: "Press E to set off your bombs", color: "#FF6B55" },
    bombPush: { label: "Bomb Push", short: "BOMB PUSH", text: "Walk into a bomb to send it sliding", color: "#A5DBFF" },
};

export const MODES_INFO = {
    ffa: { label: "Free for all", text: "Everyone for themselves. Last one standing wins.", short: "Last one standing.", icon: "swords" },
    teams: { label: "Teams 2v2", text: "Copper vs Glass. Last team with someone left wins.", short: "Copper vs Glass.", icon: "team" },
    coop: { label: "Co-op vs Bot", text: "1–3 players against Breaker, the bot. Beat it together.", short: "All against Breaker.", icon: "bot" },
};

export const QUICK_CHAT = ["gg", "nice!", "run!", "oops"];

export const fmtTime = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
