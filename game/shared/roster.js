// Who plays where (shared: the server uses it to start a game, the waiting room to preview it).
import { MAX_PLAYERS, BOT_ID } from "./constants.js";

// Who plays where. Free-for-all: one corner each, in join order.
// Teams: players alternate between team 0 (left corners: slots 0, 2) and team 1 (right corners:
// slots 1, 3), so 4 players make 2v2 (and 3 players 2v1).
// Co-op: up to 3 humans (team 0) against the bot (team 1) in the last free corner.
export function makeRoster(list, mode) {
    if (mode === "coop") {
        const humans = list.slice(0, MAX_PLAYERS - 1)
            .map((p, slot) => ({ id: p.id, nickname: p.nickname, slot, team: 0 }));
        return [...humans, { id: BOT_ID, nickname: "Breaker", slot: MAX_PLAYERS - 1, team: 1, bot: true }];
    }
    if (mode !== "teams") {
        return list.map((p, slot) => ({ id: p.id, nickname: p.nickname, slot, team: null }));
    }
    const corners = [[0, 2], [1, 3]];
    return list.map((p, i) => {
        const team = i % 2;
        return { id: p.id, nickname: p.nickname, slot: corners[team][Math.floor(i / 2)], team };
    });
}
