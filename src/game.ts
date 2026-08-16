/**
 * Coil — the game state machine (specs/ui.md): title, how-to-play, playing,
 * paused, game over, and board cleared, plus input routing, the fixed-step
 * clock, the persistent high score, and the wiring between the simulation,
 * the renderer, and the audio.
 */

import { BEST_KEY, TICK_MS } from "./constants";
import { Rng } from "./rng";
import { Sim, type Cell, type Dir, type SimEvent } from "./sim";
import { AudioManager } from "./audio";

export type Screen = "title" | "howto" | "playing" | "paused" | "gameover" | "cleared";

export const TITLE_MENU = ["CLASSIC", "HOW TO PLAY"] as const;
export const PAUSE_MENU = ["RESUME", "RESTART", "QUIT TO MENU"] as const;
export const GAMEOVER_MENU = ["PLAY AGAIN", "MENU"] as const;

const STEER_KEYS: Record<string, Dir> = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};

const UP_KEYS = new Set(["ArrowUp", "KeyW"]);
const DOWN_KEYS = new Set(["ArrowDown", "KeyS"]);
const CONFIRM_KEYS = new Set(["Enter", "Space"]);

export class Game {
  screen: Screen = "title";
  sim: Sim;
  audio = new AudioManager();
  best = 0;
  autoStep = true;
  overlayOn = false;
  seed: number;

  menuIndex = 0;

  // Presentation-only effect timers (never touch the simulation).
  biteT = -1; // 0..1 while the head-bite animation plays
  deathT = -1; // 0..1 while the death flash/shake plays
  comboPopT = -1; // 0..1 while the combo readout pops
  private accumulator = 0;
  private lastFrameAt: number | null = null;

  constructor() {
    this.seed = (Math.random() * 0xffffffff) >>> 0;
    this.sim = new Sim(new Rng(this.seed));
    this.best = this.loadBest();
  }

  private loadBest(): number {
    try {
      const raw = window.localStorage.getItem(BEST_KEY);
      const n = raw === null ? 0 : Number.parseInt(raw, 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch {
      return 0;
    }
  }

  private saveBest(): void {
    try {
      window.localStorage.setItem(BEST_KEY, String(this.best));
    } catch {
      /* storage unavailable — the game still runs */
    }
  }

  // -------------------------------------------------------------------------
  // Round lifecycle
  // -------------------------------------------------------------------------

  /** Begin a round, exactly as choosing CLASSIC from the title menu. */
  startRound(): void {
    this.sim.startRound();
    this.screen = "playing";
    this.menuIndex = 0;
    this.accumulator = 0;
    this.biteT = -1;
    this.deathT = -1;
    this.comboPopT = -1;
  }

  quitToTitle(): void {
    this.screen = "title";
    this.menuIndex = 0;
    this.accumulator = 0;
  }

  /** Reset to the initial title state; reseeds pellet randomness. */
  reset(seed?: number): void {
    this.seed = seed === undefined ? (Math.random() * 0xffffffff) >>> 0 : seed >>> 0;
    this.sim = new Sim(new Rng(this.seed));
    this.screen = "title";
    this.menuIndex = 0;
    this.accumulator = 0;
    this.biteT = -1;
    this.deathT = -1;
    this.comboPopT = -1;
    this.autoStep = false; // reset() re-arms manual stepping
  }

  // -------------------------------------------------------------------------
  // The clock
  // -------------------------------------------------------------------------

  /** Feed a rendered frame's elapsed wall time; advances the sim in whole
   *  fixed ticks when autoStep is on and a round is live. */
  frame(nowMs: number): void {
    if (this.lastFrameAt === null) this.lastFrameAt = nowMs;
    let dt = nowMs - this.lastFrameAt;
    this.lastFrameAt = nowMs;
    if (dt > 500) dt = 500; // tab-back jumps never burst
    if (dt < 0) dt = 0;

    // Presentation timers run on wall time and never advance the sim.
    if (this.biteT >= 0) {
      this.biteT += dt / 340;
      if (this.biteT >= 1) this.biteT = -1;
    }
    if (this.deathT >= 0) {
      this.deathT += dt / 480;
      if (this.deathT >= 1) this.deathT = -1;
    }
    if (this.comboPopT >= 0) {
      this.comboPopT += dt / 260;
      if (this.comboPopT >= 1) this.comboPopT = -1;
    }

    if (this.autoStep && this.screen === "playing" && !this.sim.ended) {
      this.accumulator += dt;
      while (this.accumulator >= TICK_MS) {
        this.accumulator -= TICK_MS;
        this.runTick();
        if (this.sim.ended || this.screen !== "playing") {
          this.accumulator = 0;
          break;
        }
      }
    }
  }

  /** Run one real tick and consume its events. */
  private runTick(): void {
    const events = this.sim.tick();
    this.consumeEvents(events);
  }

  /** Advance exactly `ticks` ticks immediately (the debug API's step()). */
  step(ticks: number): void {
    this.autoStep = false;
    if (this.screen !== "playing") return;
    for (let i = 0; i < ticks; i++) {
      if (this.sim.ended) break;
      this.runTick();
    }
  }

  private consumeEvents(events: SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case "eat":
          this.biteT = 0;
          this.audio.play("eat");
          if (this.sim.score > this.best) {
            this.best = this.sim.score;
            this.saveBest();
          }
          break;
        case "combo-up":
          this.comboPopT = 0;
          this.audio.play("combo");
          break;
        case "death":
          this.deathT = 0;
          this.audio.play("death");
          this.screen = "gameover";
          this.menuIndex = 0;
          break;
        case "cleared":
          this.screen = "cleared";
          this.menuIndex = 0;
          break;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Input — one shared path for the real keyboard and the debug API.
  // -------------------------------------------------------------------------

  handleKeyDown(code: string): void {
    this.audio.unlock();

    if (code === "KeyM") {
      this.audio.setMuted(!this.audio.muted);
      return;
    }
    if (code === "Backquote") {
      this.overlayOn = !this.overlayOn;
      return;
    }

    switch (this.screen) {
      case "title":
        if (UP_KEYS.has(code)) this.moveMenu(-1, TITLE_MENU.length);
        else if (DOWN_KEYS.has(code)) this.moveMenu(1, TITLE_MENU.length);
        else if (CONFIRM_KEYS.has(code)) this.confirmTitle();
        break;
      case "howto":
        if (code === "Escape" || CONFIRM_KEYS.has(code)) {
          this.screen = "title";
          this.menuIndex = 0;
        }
        break;
      case "playing": {
        const dir = STEER_KEYS[code];
        if (dir) this.sim.queueTurn(dir);
        else if (code === "Escape" || code === "KeyP") {
          this.screen = "paused";
          this.menuIndex = 0;
        }
        break;
      }
      case "paused":
        if (UP_KEYS.has(code)) this.moveMenu(-1, PAUSE_MENU.length);
        else if (DOWN_KEYS.has(code)) this.moveMenu(1, PAUSE_MENU.length);
        else if (CONFIRM_KEYS.has(code)) this.confirmPause();
        else if (code === "Escape" || code === "KeyP") this.screen = "playing";
        break;
      case "gameover":
      case "cleared":
        if (UP_KEYS.has(code)) this.moveMenu(-1, GAMEOVER_MENU.length);
        else if (DOWN_KEYS.has(code)) this.moveMenu(1, GAMEOVER_MENU.length);
        else if (CONFIRM_KEYS.has(code)) this.confirmGameOver();
        else if (code === "Escape") this.quitToTitle();
        break;
    }
  }

  handleKeyUp(_code: string): void {
    // All bindings are one-shot actions on key-down; nothing to release.
  }

  private moveMenu(delta: number, length: number): void {
    this.menuIndex = (this.menuIndex + delta + length) % length;
  }

  private confirmTitle(): void {
    if (this.menuIndex === 0) this.startRound();
    else {
      this.screen = "howto";
      this.menuIndex = 0;
    }
  }

  private confirmPause(): void {
    switch (this.menuIndex) {
      case 0:
        this.screen = "playing";
        break;
      case 1:
        this.startRound();
        break;
      case 2:
        this.quitToTitle();
        break;
    }
  }

  private confirmGameOver(): void {
    if (this.menuIndex === 0) this.startRound();
    else this.quitToTitle();
  }

  // -------------------------------------------------------------------------
  // Debug-API control operations (route through the real systems).
  // -------------------------------------------------------------------------

  setSnake(cells: Cell[], dir: Dir): void {
    if (!Array.isArray(cells) || cells.length === 0) throw new Error("setSnake: cells must be a non-empty array");
    for (const c of cells) {
      if (!c || !Number.isInteger(c.col) || !Number.isInteger(c.row)) {
        throw new Error("setSnake: each cell must be an integer {col, row}");
      }
    }
    if (!(dir in STEER_KEYS_VALUES)) throw new Error(`setSnake: invalid dir "${dir}"`);
    if (this.screen !== "playing" || this.sim.ended) return;
    this.sim.snake = cells.map((c) => ({ col: c.col, row: c.row }));
    this.sim.dir = dir;
    this.sim.clearTurns();
    this.biteT = -1;
  }

  setPellet(cell: Cell): void {
    if (!cell || !Number.isInteger(cell.col) || !Number.isInteger(cell.row)) {
      throw new Error("setPellet: cell must be an integer {col, row}");
    }
    if (this.screen !== "playing" || this.sim.ended) return;
    this.sim.pellet = { col: cell.col, row: cell.row };
  }

  setCombo(multiplier: number, windowSeconds: number): void {
    if (!Number.isFinite(multiplier) || !Number.isFinite(windowSeconds)) {
      throw new Error("setCombo: multiplier and windowSeconds must be finite numbers");
    }
    this.sim.combo = Math.min(5, Math.max(1, Math.round(multiplier)));
    this.sim.comboWindow = Math.max(0, windowSeconds);
  }

  setScore(points: number): void {
    if (!Number.isFinite(points) || points < 0) throw new Error("setScore: points must be a non-negative number");
    this.sim.score = Math.floor(points);
  }
}

const STEER_KEYS_VALUES: Record<Dir, true> = { up: true, down: true, left: true, right: true };
