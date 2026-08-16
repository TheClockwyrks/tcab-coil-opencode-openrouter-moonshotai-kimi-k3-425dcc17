/**
 * Coil — shared constants: stage geometry, grid, palette, timing.
 * All positions are logical pixels on the fixed 1280x720 stage (specs/overview.md).
 */

export const STAGE_W = 1280;
export const STAGE_H = 720;

export const COLS = 30;
export const ROWS = 18;
export const CELL = 32;
export const BOARD_X = 160;
export const BOARD_Y = 120;
export const BOARD_W = COLS * CELL; // 960
export const BOARD_H = ROWS * CELL; // 576

// Interior playable area (inside the one-cell wall border).
export const INNER_COL_MIN = 1;
export const INNER_COL_MAX = COLS - 2; // 28
export const INNER_ROW_MIN = 1;
export const INNER_ROW_MAX = ROWS - 2; // 16

export const TICK_MS = 125; // 8 ticks per second, constant
export const TICK_S = TICK_MS / 1000;
export const COMBO_WINDOW_S = 3.5;
export const COMBO_MAX = 5;

export const PALETTE = {
  stageBg: "#0b0e14",
  board: "#0f1420",
  grid: "#161c28",
  wall: "#2a3550",
  wallSeam: "#232c42",
  wallRim: "#3a4a6e",
  head: "#5ef38c",
  body: "#2fd07a",
  pellet: "#ff5c8a",
  combo: "#ffd23f",
  text: "#e6edf3",
  textDim: "#8a94a6",
  textFaint: "#4a5567",
} as const;

export const FONT = 'ui-monospace, "Cascadia Mono", "JetBrains Mono", Menlo, Consolas, "Liberation Mono", monospace';

export const BEST_KEY = "coil.best";
