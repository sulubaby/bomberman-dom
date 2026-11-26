// Who looks like what. Colours are split so they stay easy to tell apart (also for colour-blind
// players: every player also has a shape marker, and the two teams differ in lightness).
//
//   slot (= corner)   colour            shape      corner
//   0                 amber   #FFB547   circle     top-left
//   1                 sky     #4CC9F0   square     top-right
//   2                 rose    #FF5D8F   triangle   bottom-left
//   3                 violet  #A78BFA   diamond    bottom-right
//
// Teams mode: Team Amber (left corners) and Team Sky (right corners), so team-mates share a
// colour family and keep their own shape. Co-op: the bot is a grey robot.

export const PLAYER_LOOKS = [
    { color: "#FFB547", shape: "circle", corner: "Top-left" },
    { color: "#4CC9F0", shape: "square", corner: "Top-right" },
    { color: "#FF5D8F", shape: "triangle", corner: "Bottom-left" },
    { color: "#A78BFA", shape: "diamond", corner: "Bottom-right" },
];

export const TEAMS = [
    { name: "Team Amber", colors: ["#FFB547", "#FF8A5C"], color: "#FFB547" },
    { name: "Team Sky", colors: ["#4CC9F0", "#7B9CFF"], color: "#4CC9F0" },
];

export const BOT_COLOR = "#9AA3AD";

// r = { slot, team, bot } (a roster entry)
export function lookOf(r) {
    const base = PLAYER_LOOKS[r.slot] || PLAYER_LOOKS[0];
    if (r.bot) return { ...base, color: BOT_COLOR, shape: "square", bot: true };
    if (r.team === 0 || r.team === 1) {
        // team-mates: same family, the first one in the bright shade
        const team = TEAMS[r.team];
        const nth = r.slot < 2 ? 0 : 1;
        return { ...base, color: team.colors[nth] };
    }
    return base;
}

export const POWERUPS = {
    bombs: { label: "Bombs +1", short: "+1 BOMB", text: "Carry one more bomb at a time", color: "#FF8A5C" },
    flames: { label: "Flames +1", short: "+1 FLAME", text: "Blast reaches one tile further", color: "#FFD166" },
    speed: { label: "Speed", short: "SPEED UP", text: "Move faster through the arena", color: "#3EE6A8" },
    oneUp: { label: "1 Up", short: "+1 LIFE", text: "An extra life (up to 5)", color: "#F25F5C" },
    bombPass: { label: "Bomb Pass", short: "BOMB PASS", text: "Walk through bombs", color: "#7B9CFF" },
    blockPass: { label: "Block Pass", short: "BLOCK PASS", text: "Walk through crates (not walls)", color: "#C9915A" },
    detonator: { label: "Detonator", short: "DETONATOR", text: "Press E to set off your bombs", color: "#FF5D8F" },
    bombPush: { label: "Bomb Push", short: "BOMB PUSH", text: "Walk into a bomb to send it sliding", color: "#A78BFA" },
};

export const MODES_INFO = {
    ffa: { label: "Free for all", text: "Everyone for themselves. Last pod standing wins.", icon: "swords" },
    teams: { label: "Teams 2v2", text: "Amber vs Sky. Last team with a pod left wins.", icon: "team" },
    coop: { label: "Co-op vs Bot", text: "1–3 players against the computer. Beat it together.", icon: "bot" },
};

export const QUICK_CHAT = ["gg", "nice!", "run!", "oops"];

export const fmtTime = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
