/* Stage maps: 13x13 chars, each char expands to a 2x2 sub-cell block.
   '.'=empty  B=brick  S=steel  W=water  T=forest  I=ice  E=eagle base   */

export const LEVELS: string[][] = [
  [
    ".............",
    ".BB..BBB..BB.",
    ".BB..B.B..BB.",
    ".BB..B.B..BB.",
    ".....B.B.....",
    ".BB.......BB.",
    ".BB.BBBBB.BB.",
    ".....B.B.....",
    ".BB..B.B..BB.",
    ".BB..B.B..BB.",
    ".BB.......BB.",
    ".....BBB.....",
    ".....BEB.....",
  ],
  [
    ".............",
    ".SS..BBB..SS.",
    ".S...B.B...S.",
    ".S.BBB.BBB.S.",
    ".....B.B.....",
    "BB.BB.S.BB.BB",
    ".....S.S.....",
    "BB.BB.S.BB.BB",
    ".....B.B.....",
    ".S.BBB.BBB.S.",
    ".S...B.B...S.",
    ".....BBB.....",
    ".....BEB.....",
  ],
  [
    ".............",
    ".BB..TTT..BB.",
    ".BB.TWWWT.BB.",
    ".....W.W.....",
    ".BBB.W.W.BBB.",
    ".....W.W.....",
    ".TT..W.W..TT.",
    ".T...W.W...T.",
    ".BBB.W.W.BBB.",
    ".....W.W.....",
    ".BB.TWWWT.BB.",
    ".....BBB.....",
    ".....BEB.....",
  ],
  [
    ".............",
    ".BB.IIIII.BB.",
    ".BB.I.B.I.BB.",
    "....I.B.I....",
    ".III..S..III.",
    ".I.S.....S.I.",
    ".I...BBB...I.",
    ".I.S.....S.I.",
    ".III..S..III.",
    "....I.B.I....",
    ".BB.I.B.I.BB.",
    ".....BBB.....",
    ".....BEB.....",
  ],
  [
    ".............",
    ".TT.BBBBB.TT.",
    ".TT.B...B.TT.",
    ".T..B.S.B..T.",
    "..TTB.S.BTT..",
    ".BB..SSS..BB.",
    "..TT.....TT..",
    ".BB..TTT..BB.",
    "..TT.B.B.TT..",
    ".T...B.B...T.",
    ".TT.......TT.",
    ".....BBB.....",
    ".....BEB.....",
  ],
  [
    ".............",
    "BB.BB.S.BB.BB",
    ".....S.S.....",
    ".BBB.S.S.BBB.",
    ".B.........B.",
    ".B.BBTTTTBB.B",
    "..S..TTT..S..",
    ".B.B..T..B.B.",
    ".B...BBB...B.",
    ".BBB.....BBB.",
    ".....SSS.....",
    ".....BBB.....",
    ".....BEB.....",
  ],
];

export const CHAR_TO_CELL: Record<string, number> = {
  B: 1,
  S: 2,
  W: 3,
  T: 4,
  I: 5,
};

export const GRID = 26; // 26x26 sub-cells
export const CELL = 16; // px per sub-cell

/** Expand a stage map into the 26x26 collision grid and stamp the eagle. */
export function buildCells(stage: number): Uint8Array {
  const map = LEVELS[(stage - 1) % LEVELS.length];
  const cells = new Uint8Array(GRID * GRID);
  for (let r = 0; r < 13; r++) {
    const row = map[r];
    for (let c = 0; c < 13; c++) {
      const t = CHAR_TO_CELL[row[c]];
      if (!t) continue;
      const r2 = r * 2;
      const c2 = c * 2;
      cells[r2 * GRID + c2] = t;
      cells[r2 * GRID + c2 + 1] = t;
      cells[(r2 + 1) * GRID + c2] = t;
      cells[(r2 + 1) * GRID + c2 + 1] = t;
    }
  }
  // eagle base occupies sub-cells (rows 24-25, cols 12-13)
  for (const r of [24, 25]) {
    for (const c of [12, 13]) {
      cells[r * GRID + c] = 6;
    }
  }
  return cells;
}

/** Cell indices forming the brick ring around the eagle (for the shovel). */
export function eagleRingCells(): number[] {
  const ring: number[] = [];
  for (let c = 11; c <= 14; c++) ring.push(23 * GRID + c);
  ring.push(24 * GRID + 11, 25 * GRID + 11, 24 * GRID + 14, 25 * GRID + 14);
  return ring;
}
