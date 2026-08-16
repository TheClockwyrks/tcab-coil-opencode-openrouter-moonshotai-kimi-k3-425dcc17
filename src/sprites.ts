/**
 * Coil — sprite variant pre-rendering. Each produced sprite is authored in one
 * canonical orientation; here we bake the four 90-degree rotations the game
 * needs, each with its neon glow pre-rendered into a padded offscreen canvas,
 * so per-frame drawing is a single nearest-neighbor drawImage.
 */

import { CELL } from "./constants";
import type { SpriteSet } from "./assets";

const GLOW_PAD = 10; // padding around the 32px sprite for the glow bleed
export const VARIANT_SIZE = CELL + GLOW_PAD * 2;

/** [canvas, rotation k*90deg CW] variants, index 0..3. */
export type Variants = [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];

export interface BakedSprites {
  body: Variants;
  corner: Variants;
  tail: Variants;
  head: Variants[]; // per animation frame
}

function bakeOne(img: HTMLImageElement, glowColor: string): Variants {
  const variants: HTMLCanvasElement[] = [];
  for (let k = 0; k < 4; k++) {
    const cv = document.createElement("canvas");
    cv.width = VARIANT_SIZE;
    cv.height = VARIANT_SIZE;
    const ctx = cv.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    const c = VARIANT_SIZE / 2;
    // Pass 1: glow — the sprite drawn with a colored shadow halo.
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate((k * Math.PI) / 2);
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 11;
    ctx.drawImage(img, -CELL / 2, -CELL / 2, CELL, CELL);
    ctx.drawImage(img, -CELL / 2, -CELL / 2, CELL, CELL); // second pass strengthens the halo
    ctx.restore();
    // Pass 2: crisp sprite core.
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate((k * Math.PI) / 2);
    ctx.drawImage(img, -CELL / 2, -CELL / 2, CELL, CELL);
    ctx.restore();
    variants.push(cv);
  }
  return variants as Variants;
}

export function bakeSprites(set: SpriteSet): BakedSprites {
  return {
    body: bakeOne(set.body, "rgba(47, 208, 122, 0.62)"),
    corner: bakeOne(set.corner, "rgba(47, 208, 122, 0.62)"),
    tail: bakeOne(set.tail, "rgba(47, 208, 122, 0.62)"),
    head: set.head.map((img) => bakeOne(img, "rgba(94, 243, 140, 0.68)")),
  };
}

/** Rotation index mapping an authored +x-facing sprite to a direction. */
export function rotationForDir(dir: "right" | "down" | "left" | "up"): number {
  switch (dir) {
    case "right":
      return 0;
    case "down":
      return 1;
    case "left":
      return 2;
    case "up":
      return 3;
  }
}
