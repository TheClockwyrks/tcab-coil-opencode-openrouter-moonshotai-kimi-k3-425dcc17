/**
 * Coil — the deterministic simulation core (specs/movement.md, specs/board.md,
 * specs/combo.md). Pure of any rendering, canvas, or wall-clock dependency:
 * the game advances only by calling tick(), one fixed 125 ms step at a time.
 */

import {
  COLS,
  ROWS,
  INNER_COL_MIN,
  INNER_COL_MAX,
  INNER_ROW_MIN,
  INNER_ROW_MAX,
  TICK_S,
  COMBO_WINDOW_S,
  COMBO_MAX,
} from "./constants";
import type { Rng } from "./rng";

export type Dir = "up" | "down" | "left" | "right";

export interface Cell {
  col: number;
  row: number;
}

export const DIR_VEC: Record<Dir, Cell> = {
  up: { col: 0, row: -1 },
  down: { col: 0, row: 1 },
  left: { col: -1, row: 0 },
  right: { col: 1, row: 0 },
};

export type SimEvent =
  | { type: "eat"; cell: Cell; combo: number }
  | { type: "combo-up"; combo: number }
  | { type: "death"; cell: Cell }
  | { type: "cleared" };

const TURN_QUEUE_MAX = 2;

export class Sim {
  snake: Cell[] = []; // head first, tail last
  dir: Dir = "right";
  pellet: Cell | null = null;
  score = 0;
  combo = 1;
  comboWindow = 0; // seconds of sim-time left; 0 = closed
  ticks = 0;
  simTime = 0;
  ended = false;
  endReason: "dead" | "cleared" | null = null;
  turnQueue: Dir[] = [];

  constructor(private rng: Rng) {}

  /** Begin a fresh round: snake at its start position, first pellet placed. */
  startRound(): void {
    this.snake = [
      { col: 15, row: 8 },
      { col: 14, row: 8 },
      { col: 13, row: 8 },
    ];
    this.dir = "right";
    this.pellet = null;
    this.score = 0;
    this.combo = 1;
    this.comboWindow = 0;
    this.ticks = 0;
    this.simTime = 0;
    this.ended = false;
    this.endReason = null;
    this.turnQueue = [];
    this.spawnPellet();
  }

  /** Buffer a turn request (specs/movement.md: at most two held). */
  queueTurn(dir: Dir): void {
    if (this.turnQueue.length < TURN_QUEUE_MAX) this.turnQueue.push(dir);
  }

  clearTurns(): void {
    this.turnQueue = [];
  }

  /**
   * Spawn a pellet on a uniformly random valid cell (an interior cell not
   * occupied by the snake or the current pellet). Returns false when no valid
   * cell remains (the board-cleared win condition).
   */
  spawnPellet(): boolean {
    const occupied = new Set<number>();
    for (const c of this.snake) occupied.add(c.row * COLS + c.col);
    if (this.pellet) occupied.add(this.pellet.row * COLS + this.pellet.col);
    const free: Cell[] = [];
    for (let row = INNER_ROW_MIN; row <= INNER_ROW_MAX; row++) {
      for (let col = INNER_COL_MIN; col <= INNER_COL_MAX; col++) {
        if (!occupied.has(row * COLS + col)) free.push({ col, row });
      }
    }
    if (free.length === 0) {
      this.pellet = null;
      return false;
    }
    this.pellet = free[this.rng.int(free.length)];
    return true;
  }

  /**
   * Advance the simulation by exactly one fixed tick, following the order of
   * operations in specs/movement.md. Returns the events the tick produced.
   */
  tick(): SimEvent[] {
    const events: SimEvent[] = [];
    if (this.ended) return events;

    this.ticks += 1;
    this.simTime += TICK_S;

    // 1. Apply input: take the oldest buffered turn and apply it only if it
    //    is a valid perpendicular turn against the current direction.
    const req = this.turnQueue.shift();
    if (req !== undefined) {
      const horizontal = this.dir === "left" || this.dir === "right";
      const valid = horizontal ? req === "up" || req === "down" : req === "left" || req === "right";
      if (valid) this.dir = req;
    }

    // 2. Advance the head.
    const d = DIR_VEC[this.dir];
    const head = this.snake[0];
    const newHead: Cell = { col: head.col + d.col, row: head.row + d.row };

    // 3. Resolve collision against the new head cell, before the tail is
    //    resolved. The tail rule: on a normal tick the tail vacates its cell;
    //    on a growth tick the full body (tail included) stays solid.
    const eating = this.pellet !== null && newHead.col === this.pellet.col && newHead.row === this.pellet.row;
    const hitWall =
      newHead.col === 0 || newHead.col === COLS - 1 || newHead.row === 0 || newHead.row === ROWS - 1;
    const solidEnd = eating ? this.snake.length : this.snake.length - 1; // exclusive of tail on a normal tick
    let hitBody = false;
    for (let i = 1; i < solidEnd; i++) {
      if (this.snake[i].col === newHead.col && this.snake[i].row === newHead.row) {
        hitBody = true;
        break;
      }
    }
    if (hitWall || hitBody) {
      this.ended = true;
      this.endReason = "dead";
      events.push({ type: "death", cell: newHead });
      return events;
    }

    // 4. Eat or move.
    this.snake.unshift(newHead);
    if (!eating) this.snake.pop();

    // 5. Resolve food.
    if (eating) {
      if (this.comboWindow > 0) {
        if (this.combo < COMBO_MAX) {
          this.combo += 1;
          events.push({ type: "combo-up", combo: this.combo });
        }
      } else {
        this.combo = 1;
      }
      this.score += 10 * this.combo;
      this.comboWindow = COMBO_WINDOW_S;
      events.push({ type: "eat", cell: newHead, combo: this.combo });
      if (!this.spawnPellet()) {
        // No valid cell remains: the board-cleared win condition.
        this.ended = true;
        this.endReason = "cleared";
        events.push({ type: "cleared" });
        return events;
      }
    }

    // 6. Advance timers.
    if (this.comboWindow > 0) {
      this.comboWindow -= TICK_S;
      if (this.comboWindow <= 0) {
        this.comboWindow = 0;
        this.combo = 1;
      }
    }

    return events;
  }
}
