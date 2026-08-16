#!/usr/bin/env node
/**
 * Coil — snake sprite generator.
 *
 * ONE-TIME asset production step. This script computes the pixel maps for the
 * snake sprite set and rasterizes them by driving the `draw` / `draw-sheet`
 * CLI tools (one drawing operation per run of pixels). The finished PNGs land
 * in /work/assets/snake/ and are committed; the game build only bundles those
 * files and never invokes this script.
 *
 * Usage: node tools/gen-sprites.mjs
 */

import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const W = 32;
const H = 32;

// ---------------------------------------------------------------------------
// Palette (sprite-local shades, consistent with specs/overview.md)
// ---------------------------------------------------------------------------
const C = {
  outline: "#0d5c31", // dark green outline
  body: "#2fd07a", // snake body (spec)
  bodyHi: "#55e596", // tube highlight
  bodyLo: "#23ad63", // tube shade
  chevron: "#14773f", // scale detail
  head: "#5ef38c", // snake head (spec)
  headHi: "#93f9b6",
  headLo: "#41d276",
  headEdge: "#0d5c31",
  dark: "#06280f", // mouth interior
  eyeW: "#eafff2",
  pupil: "#07130c",
  tongue: "#ff5c8a",
  fang: "#f4fff8",
};

// ---------------------------------------------------------------------------
// Pixel map helper
// ---------------------------------------------------------------------------
class Pix {
  constructor() {
    this.m = new Map(); // "x,y" -> color
  }
  set(x, y, color) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    this.m.set(`${x},${y}`, color);
  }
  get(x, y) {
    return this.m.get(`${x},${y}`);
  }
  has(x, y) {
    return this.m.has(`${x},${y}`);
  }
  rect(x0, y0, x1, y1, color) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, color);
  }
  /** Outline every filled pixel that touches transparency (4-connected). */
  outline(color) {
    const keys = [...this.m.keys()];
    const edge = [];
    for (const k of keys) {
      const [x, y] = k.split(",").map(Number);
      if (!this.has(x + 1, y) || !this.has(x - 1, y) || !this.has(x, y + 1) || !this.has(x, y - 1)) {
        edge.push([x, y]);
      }
    }
    for (const [x, y] of edge) this.set(x, y, color);
  }
  /** Run-length encode rows into fill-rect ops. */
  ops() {
    const byRow = new Map();
    for (const [k, color] of this.m) {
      const [x, y] = k.split(",").map(Number);
      if (!byRow.has(y)) byRow.set(y, []);
      byRow.get(y).push([x, color]);
    }
    const ops = [];
    for (const [y, cells] of [...byRow.entries()].sort((a, b) => a[0] - b[0])) {
      cells.sort((a, b) => a[0] - b[0]);
      let runStart = cells[0][0];
      let runColor = cells[0][1];
      let prev = cells[0][0];
      for (let i = 1; i <= cells.length; i++) {
        const cell = cells[i];
        if (!cell || cell[1] !== runColor || cell[0] !== prev + 1) {
          ops.push({ op: "fill_rect", x: runStart, y, width: prev - runStart + 1, height: 1, color: runColor });
          if (cell) {
            runStart = cell[0];
            runColor = cell[1];
            prev = cell[0];
          }
        } else {
          prev = cell[0];
        }
      }
    }
    return ops;
  }
}

// ---------------------------------------------------------------------------
// CLI driver
// ---------------------------------------------------------------------------
function run(tool, cwd, args) {
  execFileSync(tool, args, { cwd, stdio: ["ignore", "pipe", "inherit"] });
}

// ---------------------------------------------------------------------------
// Sprites
// ---------------------------------------------------------------------------

/** Straight body segment, authored horizontal. Tube cross-section y in [7,24]. */
function makeBody() {
  const p = new Pix();
  for (let x = 0; x < W; x++) {
    p.set(x, 7, C.outline);
    p.set(x, 8, C.bodyHi);
    p.set(x, 9, C.bodyHi);
    p.set(x, 10, C.bodyHi);
    for (let y = 11; y <= 21; y++) p.set(x, y, C.body);
    p.set(x, 22, C.bodyLo);
    p.set(x, 23, C.bodyLo);
    p.set(x, 24, C.outline);
  }
  // Scale chevrons pointing +x at columns 8, 16, 24.
  for (const cx of [8, 16, 24]) {
    for (let i = 0; i <= 3; i++) {
      p.set(cx + i, 12 + i, C.chevron);
      p.set(cx + i, 20 - i, C.chevron);
    }
  }
  return p;
}

/**
 * Corner segment connecting the WEST edge to the SOUTH edge.
 * Quarter-annulus centered on the bottom-left cell corner so its edge
 * cross-sections exactly match the straight body (y in [7,24] at x=0,
 * x in [7,24] at y=31).
 */
function makeCorner() {
  const p = new Pix();
  const cx = 0;
  const cy = 32;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - cx;
      const dy = cy - (y + 0.5);
      const d = Math.hypot(dx, dy);
      if (d < 7.5 || d > 24.5) continue;
      let color = C.body;
      if (d >= 23.5 || d <= 8.5) color = C.outline;
      else if (d >= 20.5) color = C.bodyHi; // outer-edge highlight (matches tube top)
      else if (d <= 10.5) color = C.bodyLo; // inner-edge shade
      p.set(x, y, color);
    }
  }
  // Scale mark: a short arc at mid-radius across the bend.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - cx;
      const dy = cy - (y + 0.5);
      const d = Math.hypot(dx, dy);
      const theta = (Math.atan2(dy, dx) * 180) / Math.PI; // 0 = east, 90 = north
      if (d >= 14.5 && d <= 17.5 && theta >= 30 && theta <= 60) {
        p.set(x, y, C.chevron);
      }
    }
  }
  return p;
}

/** Tail segment, authored facing +x: full tube at the left edge, tapering to a point. */
function makeTail() {
  const p = new Pix();
  for (let x = 0; x < W; x++) {
    // Half-height of the tube at this column.
    let h;
    if (x <= 6) h = 8.5;
    else h = 8.5 * (1 - (x - 6) / 22.5);
    if (h < 0.6) break;
    const yTop = Math.ceil(15.5 - h - 0.5);
    const yBot = Math.floor(15.5 + h - 0.5);
    for (let y = yTop; y <= yBot; y++) {
      let color = C.body;
      if (y === yTop || y === yBot) color = C.outline;
      else if (y <= yTop + 2 && h > 3) color = C.bodyHi;
      else if (y >= yBot - 1 && h > 3) color = C.bodyLo;
      p.set(x, y, color);
    }
  }
  // Junction columns match the straight body exactly.
  for (let x = 0; x <= 6; x++) {
    p.set(x, 7, C.outline);
    p.set(x, 8, C.bodyHi);
    p.set(x, 9, C.bodyHi);
    p.set(x, 10, C.bodyHi);
    for (let y = 11; y <= 21; y++) p.set(x, y, C.body);
    p.set(x, 22, C.bodyLo);
    p.set(x, 23, C.bodyLo);
    p.set(x, 24, C.outline);
  }
  return p;
}

/**
 * Head silhouettes. Authored facing +x (right). The back edge (x=0) matches
 * the body tube cross-section (y in [7,24]) so head and neck join seamlessly.
 * Returns a map of row -> [xStart, xEnd] inclusive.
 */
function headRows() {
  return {
    5: [11, 21],
    6: [8, 24],
    7: [0, 25],
    8: [0, 27],
    9: [0, 28],
    10: [0, 29],
    11: [0, 30],
    12: [0, 30],
    13: [0, 30],
    14: [0, 30],
    15: [0, 30],
    16: [0, 30],
    17: [0, 30],
    18: [0, 30],
    19: [0, 30],
    20: [0, 30],
    21: [0, 29],
    22: [0, 28],
    23: [0, 27],
    24: [0, 25],
    25: [8, 24],
    26: [11, 21],
  };
}

function fillHead(p, rows, { jawShift = 0 } = {}) {
  // jawShift: pixels with x >= 12 and y != 15.5 split apart (upper up, lower down).
  for (const [yStr, [x0, x1]] of Object.entries(rows)) {
    const y = Number(yStr);
    for (let x = x0; x <= x1; x++) {
      let yy = y;
      if (jawShift > 0 && x >= 12) {
        if (y <= 15) yy = y - jawShift;
        else if (y >= 16) yy = y + jawShift;
      }
      let color = C.head;
      if (y <= 9) color = C.headHi;
      else if (y >= 22) color = C.headLo;
      p.set(x, yy, color);
    }
  }
}

function addHeadBase(p) {
  p.outline(C.headEdge);
  // Eye: white horseshoe + dark pupil.
  p.set(22, 10, C.eyeW);
  p.set(23, 10, C.eyeW);
  p.set(24, 10, C.eyeW);
  p.set(22, 11, C.eyeW);
  p.set(23, 11, C.pupil);
  p.set(24, 11, C.pupil);
  p.set(22, 12, C.eyeW);
  p.set(23, 12, C.pupil);
  p.set(24, 12, C.pupil);
  // Nostril.
  p.set(27, 13, C.dark);
}

function makeHeadRest() {
  const p = new Pix();
  fillHead(p, headRows());
  addHeadBase(p);
  // Closed mouth line.
  for (let x = 21; x <= 29; x++) p.set(x, 17, C.dark);
  p.set(20, 16, C.dark);
  return p;
}

function makeHeadHalfOpen() {
  const p = new Pix();
  fillHead(p, headRows(), { jawShift: 1 });
  // Mouth interior between the parted jaws.
  p.rect(20, 14, 29, 18, C.dark);
  addHeadBase(p);
  return p;
}

function makeHeadOpen() {
  const p = new Pix();
  fillHead(p, headRows(), { jawShift: 2 });
  // Mouth interior.
  p.rect(18, 13, 29, 19, C.dark);
  // Fangs hanging from the upper jaw.
  p.set(23, 14, C.fang);
  p.set(26, 14, C.fang);
  // Forked tongue.
  p.rect(22, 16, 29, 17, C.tongue);
  p.set(30, 15, C.tongue);
  p.set(31, 14, C.tongue);
  p.set(30, 18, C.tongue);
  p.set(31, 19, C.tongue);
  addHeadBase(p);
  return p;
}

function makeHeadChomp() {
  const p = new Pix();
  fillHead(p, headRows());
  addHeadBase(p);
  // Squeezed-shut mouth: thicker dark line.
  for (let x = 20; x <= 29; x++) {
    p.set(x, 16, C.dark);
    p.set(x, 17, C.dark);
  }
  // Squint eye (">").
  p.set(22, 10, C.pupil);
  p.set(23, 11, C.pupil);
  p.set(24, 11, C.pupil);
  p.set(22, 12, C.pupil);
  return p;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
const root = resolve(new URL("..", import.meta.url).pathname);
const outDir = join(root, "assets", "snake");
const scratch = join(root, "tools", ".scratch");

mkdirSync(outDir, { recursive: true });
mkdirSync(join(outDir, "head"), { recursive: true });

const singles = [
  ["body", makeBody()],
  ["corner", makeCorner()],
  ["tail", makeTail()],
];

for (const [name, pix] of singles) {
  const dir = join(scratch, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "draw.config.json"),
    JSON.stringify(
      { width: W, height: H, background: "transparent", actions: "actions.json", preview: "canvas.png", layers: "layers.json" },
      null,
      2,
    ),
  );
  run("draw", dir, ["init"]);
  for (const op of pix.ops()) {
    run("draw", dir, [
      "fill-rect",
      "--x", String(op.x),
      "--y", String(op.y),
      "--width", String(op.width),
      "--height", String(op.height),
      "--color", op.color,
    ]);
  }
  copyFileSync(join(dir, "canvas.png"), join(outDir, `${name}.png`));
  console.log(`wrote assets/snake/${name}.png (${pix.ops().length} ops)`);
}

// Head sheet: 4 frames via draw-sheet.
{
  const frames = [makeHeadRest(), makeHeadHalfOpen(), makeHeadOpen(), makeHeadChomp()];
  const dir = join(scratch, "head");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "draw.config.json"),
    JSON.stringify(
      {
        width: W,
        height: H,
        background: "transparent",
        frames: [0, 1, 2, 3],
        actions: "frames/{frame}.actions.json",
        preview: "frames/{frame}.png",
        layers: "layers.json",
      },
      null,
      2,
    ),
  );
  run("draw-sheet", dir, ["init"]);
  frames.forEach((pix, fi) => {
    for (const op of pix.ops()) {
      run("draw-sheet", dir, [
        "fill-rect",
        "--frame", String(fi),
        "--x", String(op.x),
        "--y", String(op.y),
        "--width", String(op.width),
        "--height", String(op.height),
        "--color", op.color,
      ]);
    }
    copyFileSync(join(dir, "frames", `${fi}.png`), join(outDir, "head", `${fi}.png`));
    console.log(`wrote assets/snake/head/${fi}.png (${pix.ops().length} ops)`);
  });
}

console.log("done");
