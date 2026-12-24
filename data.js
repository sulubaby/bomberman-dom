// written by build.mjs from the game folder, don't edit
export const MUSIC = true;
export const ART = {
    "home": {
        "src": "game/client/assets/scenes/home.png",
        "w": 480,
        "h": 270
    },
    "game": {
        "src": "game/client/assets/scenes/game.png",
        "w": 480,
        "h": 270
    },
    "results": {
        "src": "game/client/assets/scenes/results.png",
        "w": 480,
        "h": 270
    },
    "stage": {
        "src": "game/client/assets/scenes/stage.png",
        "w": 360,
        "h": 130
    },
    "logo": {
        "src": "game/client/assets/ui/logo.png",
        "w": 204,
        "h": 54
    },
    "mark": {
        "src": "game/client/assets/ui/mark.png",
        "w": 24,
        "h": 24
    },
    "panel": {
        "src": "game/client/assets/ui/panel.png",
        "w": 24,
        "h": 24
    },
    "button": {
        "src": "game/client/assets/ui/button.png",
        "w": 24,
        "h": 24
    },
    "life": {
        "src": "game/client/assets/ui/life.png",
        "w": 24,
        "h": 16
    }
};
export const PALETTE = [
    ["ink","#081614","cabinet (backgrounds, panels): bottle green"],
    ["night","#0D211F","cabinet (backgrounds, panels): bottle green"],
    ["deep","#12302D","cabinet (backgrounds, panels): bottle green"],
    ["board","#1A413B","cabinet (backgrounds, panels): bottle green"],
    ["board2","#1F4C45","cabinet (backgrounds, panels): bottle green"],
    ["moss","#2B6157","cabinet (backgrounds, panels): bottle green"],
    ["sage","#4F8A7B","cabinet (backgrounds, panels): bottle green"],
    ["mist","#9DBDB0","cabinet (backgrounds, panels): bottle green"],
    ["white","#FFFDF4","porcelain (solid walls, text)"],
    ["cream","#F7EED8","porcelain (solid walls, text)"],
    ["bone","#E2D3B2","porcelain (solid walls, text)"],
    ["clay","#B59F7C","porcelain (solid walls, text)"],
    ["umber","#6E5C48","porcelain (solid walls, text)"],
    ["peach","#FFB37A","copper (breakable coils, wires, trims)"],
    ["copper","#E07F42","copper (breakable coils, wires, trims)"],
    ["rust","#B4522A","copper (breakable coils, wires, trims)"],
    ["bark","#6F2E1E","copper (breakable coils, wires, trims)"],
    ["maroon","#3D1A18","copper (breakable coils, wires, trims)"],
    ["glow","#FFF1A8","lamp amber (accent)"],
    ["amber","#FFC23D","lamp amber (accent)"],
    ["honey","#D98A1F","lamp amber (accent)"],
    ["arc0","#FFFFFF","the blue arc (explosions only)"],
    ["arc1","#C9FBFF","the blue arc (explosions only)"],
    ["arc2","#5FE3FF","the blue arc (explosions only)"],
    ["arc3","#1C8BEA","the blue arc (explosions only)"],
    ["arc4","#123C8C","the blue arc (explosions only)"],
    ["red1","#FF9C86","players: light, base, dark"],
    ["red","#F0503C","players: light, base, dark"],
    ["red2","#A62A2F","players: light, base, dark"],
    ["blue1","#A5DBFF","players: light, base, dark"],
    ["blue","#4AA8FF","players: light, base, dark"],
    ["blue2","#2563B8","players: light, base, dark"],
    ["lime1","#D9F79A","players: light, base, dark"],
    ["lime","#93D94A","players: light, base, dark"],
    ["lime2","#4C8F2E","players: light, base, dark"],
    ["gold1","#FFF0A0","players: light, base, dark"],
    ["gold","#FFC93C","players: light, base, dark"],
    ["gold2","#C07F1C","players: light, base, dark"],
    ["steel1","#D3DEDE","players: light, base, dark"],
    ["steel","#9AA9AB","players: light, base, dark"],
    ["steel2","#5C6B70","players: light, base, dark"],
    ["steel3","#333F45","players: light, base, dark"],
    ["pink","#FF6F91","players: light, base, dark"]
];
export const SCRIPTS = [
    [
        "characters.py",
        "The FUSEBOX cast: Fizz (bulb), Prong (plug), Cell (battery), Ding (bell) and Breaker (the bot)."
    ],
    [
        "common.py",
        "Shared by every art script in this folder: the FUSEBOX palette and a few pixel helpers."
    ],
    [
        "effects.py",
        "The electric arc (explosions), the power-up badges, the one-shot effects and the life fuse."
    ],
    [
        "font.py",
        "Fusebox, our own pixel typeface, drawn here as text bitmaps."
    ],
    [
        "icons.py",
        "The interface icons: 12x12 pixel pictures written here as text, saved as CSS masks."
    ],
    [
        "scenes.py",
        "The big pictures: title / match / results backgrounds, the waiting-room shelf, the logo and the interface plates."
    ],
    [
        "tiles.py",
        "Board tiles (24x24, shown at 2x) and the bomb."
    ]
];
