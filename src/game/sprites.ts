/* ------------------------------------------------------------------ */
/*  Pixel-art sprite factory — every asset is drawn procedurally      */
/* ------------------------------------------------------------------ */

export type TankKind = "player" | "basic" | "fast" | "power" | "armor";
export type PowerType = "star" | "tank" | "shovel" | "grenade" | "timer" | "shield";

const P = 2; // device px per sprite px

interface TankPalette {
  tread: string;
  treadLight: string;
  hull: string;
  hullLight: string;
  hullDark: string;
}

export const TANK_PALETTES: Record<TankKind, TankPalette> = {
  player: { tread: "#4a3a14", treadLight: "#d8a832", hull: "#f7c53c", hullLight: "#ffe9a8", hullDark: "#a87a1c" },
  basic: { tread: "#3f3f3f", treadLight: "#b5b5b5", hull: "#d8d8d8", hullLight: "#ffffff", hullDark: "#8a8a8a" },
  fast: { tread: "#1c4a52", treadLight: "#7adce8", hull: "#4fc4d8", hullLight: "#c8f4ff", hullDark: "#22798c" },
  power: { tread: "#521c14", treadLight: "#ff9a86", hull: "#f06a52", hullLight: "#ffc8b8", hullDark: "#9c2e1c" },
  armor: { tread: "#143a1c", treadLight: "#7ad88a", hull: "#3fae4c", hullLight: "#c8f4cc", hullDark: "#1c6e2a" },
};

const ARMOR_STAGES: TankPalette[] = [
  TANK_PALETTES.armor,
  { tread: "#3a3a14", treadLight: "#d8d87a", hull: "#b8c832", hullLight: "#f4f4c8", hullDark: "#6e7a1c" },
  { tread: "#4a2c14", treadLight: "#f0b87a", hull: "#f09030", hullLight: "#ffe0c0", hullDark: "#a05418" },
  { tread: "#8a8a8a", treadLight: "#ffffff", hull: "#e8e8e8", hullLight: "#ffffff", hullDark: "#b0b0b0" },
];

const FLASH_PALETTE: TankPalette = {
  tread: "#4a1008",
  treadLight: "#ff9a86",
  hull: "#f04838",
  hullLight: "#ffc8b8",
  hullDark: "#8c1a10",
};

const WHITE_PALETTE: TankPalette = {
  tread: "#cfcfcf",
  treadLight: "#ffffff",
  hull: "#f4f4f4",
  hullLight: "#ffffff",
  hullDark: "#dcdcdc",
};

const spriteCache = new Map<string, HTMLCanvasElement>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

function paintTankBase(pal: TankPalette, frame: number): HTMLCanvasElement {
  const [c, g] = makeCanvas(32, 32);
  const px = (x: number, y: number, w: number, h: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(x * P, y * P, w * P, h * P);
  };
  // treads
  px(1, 1, 3, 14, pal.tread);
  px(12, 1, 3, 14, pal.tread);
  for (let i = 0; i < 6; i++) {
    const y = 2 + i * 2 + frame;
    px(1, y, 3, 1, pal.treadLight);
    px(12, y, 3, 1, pal.treadLight);
  }
  // fenders
  px(4, 5, 1, 8, pal.hullDark);
  px(11, 5, 1, 8, pal.hullDark);
  // hull
  px(5, 4, 6, 11, pal.hullDark);
  px(6, 5, 4, 9, pal.hull);
  px(6, 5, 4, 1, pal.hullLight);
  px(6, 6, 1, 4, pal.hullLight);
  px(6, 12, 4, 1, pal.hullDark);
  // turret
  px(6, 7, 4, 4, pal.hullLight);
  px(7, 8, 2, 2, pal.hull);
  px(6, 7, 2, 1, "#ffffff");
  // barrel
  px(7, 0, 2, 7, pal.hullDark);
  px(7, 0, 2, 1, pal.hullLight);
  px(7, 1, 1, 4, pal.hull);
  return c;
}

export interface TankSpriteOpts {
  armor?: number; // 0..3 stage for armor tanks
  flashOn?: boolean; // red flashing carrier
  white?: boolean; // hit flash
}

export function getTank(kind: TankKind, dir: number, frame: number, opts: TankSpriteOpts = {}): HTMLCanvasElement {
  const key = `${kind}|${dir}|${frame}|${opts.armor ?? 0}|${opts.flashOn ? 1 : 0}|${opts.white ? 1 : 0}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;

  let pal: TankPalette = TANK_PALETTES[kind];
  if (kind === "armor") pal = ARMOR_STAGES[Math.max(0, Math.min(3, opts.armor ?? 0))];
  if (opts.flashOn) pal = FLASH_PALETTE;
  if (opts.white) pal = WHITE_PALETTE;

  const baseKey = `base|${pal.hull}|${pal.tread}|${frame}`;
  let base = spriteCache.get(baseKey);
  if (!base) {
    base = paintTankBase(pal, frame);
    spriteCache.set(baseKey, base);
  }

  let out = base;
  if (dir !== 0) {
    const [c, g] = makeCanvas(32, 32);
    g.translate(16, 16);
    g.rotate((dir * Math.PI) / 2);
    g.drawImage(base, -16, -16);
    out = c;
  }
  spriteCache.set(key, out);
  return out;
}

/* ----------------------------- ASCII helper ----------------------------- */

function fromAscii(rows: string[], map: Record<string, string>, px = P): HTMLCanvasElement {
  const [c, g] = makeCanvas(rows[0].length * px, rows.length * px);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = map[row[x]];
      if (col) {
        g.fillStyle = col;
        g.fillRect(x * px, y * px, px, px);
      }
    }
  });
  return c;
}

/* ------------------------------- tiles ------------------------------- */

const BRICK_ROWS = [
  "lll.lll.",
  "bbb.bbb.",
  "ddd.ddd.",
  "........",
  ".lll.lll",
  ".bbb.bbb",
  ".ddd.ddd",
  "........",
];
const brickCanvas = fromAscii(BRICK_ROWS, {
  l: "#e0603c",
  b: "#ab3318",
  d: "#6e1a0a",
  ".": "#45100a",
});

const STEEL_ROWS = [
  "WLLLWLLL",
  "LLMMLLMM",
  "LLMDLLMD",
  "DDDDDDDD",
  "MDDDMDDD",
  "MMDDMMDD",
  "MMDDMMDD",
  "DDDDDDDD",
];
const steelCanvas = fromAscii(STEEL_ROWS, {
  W: "#ffffff",
  L: "#cfcfcf",
  M: "#9e9e9e",
  D: "#5f5f5f",
});

const FOREST_ROWS = [
  ".m..l..m",
  "mld.m.ml",
  ".mm.l.md",
  "l..mld..",
  ".ml..mm.",
  "m.md.l.m",
  ".l.mml..",
  "..m.l.md",
];
const forestCanvas = fromAscii(FOREST_ROWS, {
  d: "#0a5a20",
  m: "#16913a",
  l: "#3fd464",
});

const iceCanvas = (() => {
  const [c, g] = makeCanvas(16, 16);
  g.fillStyle = "#d6f0ff";
  g.fillRect(0, 0, 16, 16);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 8, 4, 2);
  g.fillRect(4, 4, 4, 2);
  g.fillRect(8, 0, 4, 2);
  g.fillRect(8, 12, 4, 2);
  g.fillRect(12, 8, 4, 2);
  g.fillStyle = "#a8d8f0";
  g.fillRect(0, 14, 16, 2);
  g.fillRect(14, 0, 2, 16);
  return c;
})();

const waterFrames = [0, 1].map((f) => {
  const [c, g] = makeCanvas(16, 16);
  g.fillStyle = "#1a3fc0";
  g.fillRect(0, 0, 16, 16);
  g.fillStyle = "#2854e0";
  g.fillRect(0, 4, 16, 2);
  g.fillRect(0, 11, 16, 2);
  for (let i = 0; i < 3; i++) {
    const y = 2 + i * 5;
    const x = ((i * 5 + f * 4) % 16) - 4;
    g.fillStyle = i % 2 ? "#b8e0ff" : "#58a0ff";
    g.fillRect(x, y, 6, 2);
    g.fillRect(x + 10, y, 4, 2);
    if (x + 14 < 16) g.fillRect(x + 14, y, 4, 2);
    if (x < 0) g.fillRect(x + 16, y, 4, 2);
  }
  return c;
});

export function drawTile(g: CanvasRenderingContext2D, type: number, x: number, y: number, time: number) {
  switch (type) {
    case 1:
      g.drawImage(brickCanvas, x, y);
      break;
    case 2:
      g.drawImage(steelCanvas, x, y);
      break;
    case 3:
      g.drawImage(waterFrames[Math.floor(time * 2.5) % 2], x, y);
      break;
    case 4:
      g.drawImage(forestCanvas, x, y);
      break;
    case 5:
      g.drawImage(iceCanvas, x, y);
      break;
  }
}

/* ------------------------------- eagle ------------------------------- */

const EAGLE_ROWS = [
  "................",
  ".G.....WW.....G.",
  ".GG...WGGW...GG.",
  ".GGG..WGGW..GGG.",
  ".GGGG.WGGW.GGGG.",
  ".GGGGGWGGWGGGGG.",
  "..GGGGGGGGGGGG..",
  "...GGGGGGGGGG...",
  "....GGGWWGGG....",
  "....GGGGGGGG....",
  ".....GGGGGG.....",
  "......GGGG......",
  "....ssssssss....",
  "...sSSSSSSSSs...",
  "..sSSSSSSSSSSs..",
  "................",
];
const EAGLE_DEAD_ROWS = [
  "................",
  "................",
  ".......gg.......",
  "..g...gGGg......",
  "..gg..gGGg..g...",
  "...gg.gGGg.gg...",
  "...gGGGGGGGGg...",
  "....gGGGGGGg....",
  ".....gGGGGg.....",
  "......gggg......",
  "....ssssssss....",
  "...sSs.ss.Ss....",
  "..sSs.ss.sSs....",
  "................",
  "................",
  "................",
];
const eagleMap = { G: "#f7b52c", W: "#ffe9a8", S: "#c9c9c9", s: "#6e6e6e" };
const eagleAlive = fromAscii(EAGLE_ROWS, eagleMap);
const eagleDead = fromAscii(EAGLE_DEAD_ROWS, { G: "#8c8c8c", W: "#b5b5b5", S: "#5f5f5f", s: "#3f3f3f", g: "#6e6e6e" });

export function getEagle(dead: boolean): HTMLCanvasElement {
  return dead ? eagleDead : eagleAlive;
}

/* ----------------------------- explosions ---------------------------- */

const EX_COLORS: Record<string, string> = {
  W: "#ffffff",
  Y: "#ffd94a",
  O: "#ff8c1a",
  R: "#e23b2e",
  y: "#ff8c1a",
  r: "#e23b2e",
  w: "#ffd94a",
};

const SMALL_EX = [
  [
    "................",
    ".......WW.......",
    "......WYYW......",
    ".......WW.......",
    "................",
    "................",
    "................",
    "................",
  ],
  [
    "....y..y........",
    "......wWw.......",
    "....yWYYYWy.....",
    "......WOYw......",
    "....y..Wy...y...",
    "................",
    "................",
    "................",
  ],
  [
    "..y.........y...",
    "....w.......w...",
    "................",
    "....w.......w...",
    "..y.........y...",
    "................",
    "................",
    "................",
  ],
];

const BIG_EX = [
  [
    "................",
    ".......WW.......",
    "......WYYW......",
    ".....WYYYYW.....",
    "....WWYYYYWW....",
    ".....WYYYYW.....",
    "......WYYW......",
    ".......WW.......",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  [
    "....y......y....",
    ".y...y.ww.y...y.",
    "..y..wWYYWw..y..",
    "...y.WYOOYW.y...",
    "....wYOOOOYw....",
    "..y..YOOOOY..y..",
    "....wYOOOOYw....",
    "...y.WYOOYW.y...",
    "..y..wWYYWw..y..",
    ".y...y.ww.y...y.",
    "....y......y....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  [
    "..r........r....",
    "......y.........",
    ".r..y.....y..r..",
    "....r.....r.....",
    "................",
    "..y..........y..",
    "....r.....r.....",
    ".r..y.....y..r..",
    "......y.........",
    "..r........r....",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
];

export function getExplosion(big: boolean, frame: number): HTMLCanvasElement {
  const key = `ex|${big ? 1 : 0}|${frame}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const c = fromAscii(big ? BIG_EX[frame] : SMALL_EX[frame], EX_COLORS);
  spriteCache.set(key, c);
  return c;
}

/* --------------------------- power-up icons -------------------------- */

const POWER_ICONS: Record<PowerType, string[]> = {
  star: [
    "...YY...",
    "...YY...",
    ".YYYYYY.",
    "YYYYYYYY",
    ".YYYYYY.",
    "..YYYY..",
    ".YY..YY.",
    "........",
  ],
  shield: [
    ".wwwww..",
    "wwwwwww.",
    "wwwwwww.",
    "wwwwwww.",
    "........",
    "gggggggg",
    "........",
    "........",
  ],
  shovel: [
    "......bb",
    ".....bb.",
    "....bb..",
    "...bb...",
    "..GG....",
    ".GGGG...",
    ".GGGG...",
    "..GG....",
  ],
  grenade: [
    "....gg..",
    "...g....",
    "..dddd..",
    ".dDdddd.",
    ".dDdddd.",
    ".dddddd.",
    "..dddd..",
    "........",
  ],
  timer: [
    "..wwww..",
    ".w....w.",
    "w..ww..w",
    "w..w...w",
    "w......w",
    ".w....w.",
    "..wwww..",
    "........",
  ],
  tank: [],
};

const POWER_COLORS: Record<string, string> = {
  Y: "#ffd94a",
  w: "#f4f4f4",
  g: "#9e9e9e",
  G: "#cfcfcf",
  b: "#b0722a",
  d: "#3f7a2c",
  D: "#7ad88a",
};

export function getPowerIcon(type: PowerType): HTMLCanvasElement {
  const key = `pw|${type}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  let c: HTMLCanvasElement;
  if (type === "tank") {
    const src = getTank("player", 0, 0);
    const [cv, g] = makeCanvas(16, 16);
    g.drawImage(src, 0, 0, 32, 32, 0, 0, 16, 16);
    c = cv;
  } else {
    c = fromAscii(POWER_ICONS[type], POWER_COLORS);
  }
  spriteCache.set(key, c);
  return c;
}

export function drawPowerupBox(g: CanvasRenderingContext2D, x: number, y: number, type: PowerType, time: number) {
  const phase = Math.floor(time * 6) % 2;
  g.fillStyle = phase ? "#e23b2e" : "#8c1a12";
  g.fillRect(x, y, 32, 32);
  g.fillStyle = phase ? "#ff7a62" : "#e23b2e";
  g.fillRect(x + 2, y + 2, 28, 2);
  g.fillRect(x + 2, y + 2, 2, 28);
  g.fillStyle = "#000000";
  g.fillRect(x + 4, y + 4, 24, 24);
  g.drawImage(getPowerIcon(type), x + 8, y + 8, 16, 16);
}

/* ------------------------- dynamic fx drawing ------------------------ */

export function drawSpawnFlash(g: CanvasRenderingContext2D, cx: number, cy: number, t: number) {
  const phase = Math.floor(t * 12) % 4;
  const lens = [14, 8, 14, 4];
  const L = lens[phase];
  g.fillStyle = phase % 2 ? "#39c5cf" : "#ffffff";
  g.fillRect(cx - 2, cy - L, 4, L * 2);
  g.fillRect(cx - L, cy - 2, L * 2, 4);
  g.fillStyle = "#ffffff";
  g.fillRect(cx - 2, cy - 2, 4, 4);
  if (L > 8) {
    g.fillStyle = "#9ff3ff";
    const d = L >> 1;
    g.fillRect(cx - d - 2, cy - d - 2, 4, 4);
    g.fillRect(cx + d - 2, cy - d - 2, 4, 4);
    g.fillRect(cx - d - 2, cy + d - 2, 4, 4);
    g.fillRect(cx + d - 2, cy + d - 2, 4, 4);
  }
}

export function drawShieldRing(g: CanvasRenderingContext2D, cx: number, cy: number, t: number) {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + t * 7;
    const sx = Math.round((cx + Math.cos(a) * 22) / 2) * 2;
    const sy = Math.round((cy + Math.sin(a) * 22) / 2) * 2;
    g.fillStyle = i % 2 ? "#ffffff" : "#39c5cf";
    g.fillRect(sx - 2, sy - 2, 4, 4);
  }
}

export function drawBullet(g: CanvasRenderingContext2D, x: number, y: number, dir: number) {
  const v = dir === 0 || dir === 2;
  // dark outline
  g.fillStyle = "#1a1a1a";
  g.fillRect(v ? x - 3 : x - 4, v ? y - 4 : y - 3, v ? 6 : 8, v ? 8 : 6);
  // white body
  g.fillStyle = "#f4f4f4";
  g.fillRect(v ? x - 2 : x - 3, v ? y - 3 : y - 2, v ? 4 : 6, v ? 6 : 4);
  // gold tip toward travel direction
  g.fillStyle = "#ffd94a";
  const tx = dir === 1 ? x + 1 : dir === 3 ? x - 3 : x - 2;
  const ty = dir === 2 ? y + 1 : dir === 0 ? y - 3 : y - 2;
  g.fillRect(tx, ty, 4, 4);
}

/* ------------------------- panel mini icons -------------------------- */

export function scaleSprite(src: HTMLCanvasElement, size: number): HTMLCanvasElement {
  const [c, g] = makeCanvas(size, size);
  g.drawImage(src, 0, 0, src.width, src.height, 0, 0, size, size);
  return c;
}

export function drawFlagIcon(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = "#9e9e9e";
  g.fillRect(x + 2, y, 2, 14);
  g.fillStyle = "#f7b52c";
  g.fillRect(x + 4, y + 1, 8, 6);
  g.fillStyle = "#e23b2e";
  g.fillRect(x + 5, y + 2, 4, 4);
  g.fillStyle = "#6e6e6e";
  g.fillRect(x, y + 14, 8, 2);
}

export function drawSpeakerIcon(g: CanvasRenderingContext2D, x: number, y: number, muted: boolean) {
  g.fillStyle = muted ? "#6e6e6e" : "#f7b52c";
  g.fillRect(x, y + 4, 4, 6);
  g.fillRect(x + 4, y + 2, 4, 10);
  if (muted) {
    g.fillStyle = "#e23b2e";
    g.fillRect(x + 9, y + 3, 3, 3);
    g.fillRect(x + 12, y + 6, 3, 3);
    g.fillRect(x + 9, y + 9, 3, 3);
  } else {
    g.fillStyle = "#39c5cf";
    g.fillRect(x + 10, y + 2, 2, 2);
    g.fillRect(x + 12, y + 5, 2, 4);
    g.fillRect(x + 10, y + 10, 2, 2);
  }
}

/* Legend painters used by the React side panels */
export function paintLegendTank(kind: TankKind, armorStage = 0): HTMLCanvasElement {
  return scaleSprite(getTank(kind, 0, 0, { armor: armorStage }), 48);
}
export function paintLegendPower(type: PowerType): HTMLCanvasElement {
  const src = getPowerIcon(type);
  const [c, g] = makeCanvas(48, 48);
  g.fillStyle = "#e23b2e";
  g.fillRect(0, 0, 48, 48);
  g.fillStyle = "#000";
  g.fillRect(6, 6, 36, 36);
  g.drawImage(src, 12, 12, 24, 24);
  return c;
}
