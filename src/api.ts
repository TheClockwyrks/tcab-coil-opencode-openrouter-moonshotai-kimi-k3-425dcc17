/**
 * Coil — the window.__coil debugging and automation API (specs/instrumentation.md).
 * Installed once at boot; inert during normal play until something calls it.
 */

import { COMBO_WINDOW_S } from "./constants";
import type { Game } from "./game";
import type { Cell, Dir } from "./sim";

export interface CoilAPI {
  version: 1;
  reset(options?: { seed?: number }): void;
  step(ticks: number): void;
  snapshot(): Snapshot;
  setAutoStep(enabled: boolean): void;
  startRound(): void;
  setSnake(cells: Cell[], dir: Dir): void;
  setPellet(cell: Cell): void;
  setCombo(multiplier: number, windowSeconds: number): void;
  setScore(points: number): void;
  keyDown(code: string): void;
  keyUp(code: string): void;
  press(code: string): void;
}

export interface Snapshot {
  version: 1;
  screen: string;
  mode: "classic";
  score: number;
  best: number;
  combo: number;
  comboWindow: number;
  comboFraction: number;
  muted: boolean;
  ticks: number;
  simTime: number;
  dir: Dir;
  snake: Cell[];
  length: number;
  pellet: Cell | null;
  obstacles: [];
  menuIndex: number;
  ended: boolean;
  endReason: "dead" | "cleared" | null;
}

export function installApi(game: Game): CoilAPI {
  const api: CoilAPI = {
    version: 1,

    reset(options?: { seed?: number }): void {
      if (options !== undefined && (typeof options !== "object" || options === null)) {
        throw new Error("reset: options must be an object like { seed: 123 }");
      }
      if (options?.seed !== undefined && !Number.isFinite(options.seed)) {
        throw new Error("reset: seed must be a finite number");
      }
      game.reset(options?.seed);
    },

    step(ticks: number): void {
      if (typeof ticks !== "number" || !Number.isFinite(ticks) || !Number.isInteger(ticks) || ticks < 0) {
        throw new Error(`step: ticks must be a non-negative whole number, got ${String(ticks)}`);
      }
      game.step(ticks);
    },

    snapshot(): Snapshot {
      const s = game.sim;
      return {
        version: 1,
        screen: game.screen,
        mode: "classic",
        score: s.score,
        best: game.best,
        combo: s.combo,
        comboWindow: s.comboWindow,
        comboFraction: Math.max(0, Math.min(1, s.comboWindow / COMBO_WINDOW_S)),
        muted: game.audio.muted,
        ticks: s.ticks,
        simTime: s.simTime,
        dir: s.dir,
        snake: s.snake.map((c) => ({ col: c.col, row: c.row })),
        length: s.snake.length,
        pellet: s.pellet ? { col: s.pellet.col, row: s.pellet.row } : null,
        obstacles: [],
        menuIndex: game.menuIndex,
        ended: s.ended,
        endReason: s.endReason,
      };
    },

    setAutoStep(enabled: boolean): void {
      game.autoStep = Boolean(enabled);
    },

    startRound(): void {
      game.startRound();
    },

    setSnake(cells: Cell[], dir: Dir): void {
      game.setSnake(cells, dir);
    },

    setPellet(cell: Cell): void {
      game.setPellet(cell);
    },

    setCombo(multiplier: number, windowSeconds: number): void {
      game.setCombo(multiplier, windowSeconds);
    },

    setScore(points: number): void {
      game.setScore(points);
    },

    keyDown(code: string): void {
      game.handleKeyDown(String(code));
    },

    keyUp(code: string): void {
      game.handleKeyUp(String(code));
    },

    press(code: string): void {
      game.handleKeyDown(String(code));
      game.handleKeyUp(String(code));
    },
  };

  (window as unknown as { __coil: CoilAPI }).__coil = api;
  return api;
}
