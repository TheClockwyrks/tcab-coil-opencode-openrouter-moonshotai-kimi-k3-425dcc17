/**
 * Coil — Canvas 2D renderer. Draws the board, walls, pellet, and HUD in code
 * (specs/assets.md) and the snake from the produced sprite set; implements the
 * title, how-to-play, pause, game-over, and board-cleared screens
 * (specs/ui.md) in the spec palette and monospace type.
 */

import {
  STAGE_W,
  STAGE_H,
  COLS,
  ROWS,
  CELL,
  BOARD_X,
  BOARD_Y,
  BOARD_W,
  BOARD_H,
  PALETTE,
  FONT,
  COMBO_WINDOW_S,
} from "./constants";
import type { Game } from "./game";
import { TITLE_MENU, PAUSE_MENU, GAMEOVER_MENU } from "./game";
import type { BakedSprites } from "./sprites";
import { VARIANT_SIZE, rotationForDir } from "./sprites";
import type { Cell, Dir } from "./sim";

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private sprites: BakedSprites | null = null;
  private time = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
  }

  setSprites(sprites: BakedSprites): void {
    this.sprites = sprites;
  }

  /** Fit the backing store to the window, preserving the 16:9 stage. */
  fit(): void {
    const ww = window.innerWidth;
    const wh = window.innerHeight;
    const scale = Math.min(ww / STAGE_W, wh / STAGE_H);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.style.width = `${Math.floor(STAGE_W * scale)}px`;
    this.canvas.style.height = `${Math.floor(STAGE_H * scale)}px`;
    this.canvas.width = Math.max(1, Math.round(STAGE_W * scale * dpr));
    this.canvas.height = Math.max(1, Math.round(STAGE_H * scale * dpr));
  }

  render(game: Game, nowMs: number): void {
    this.time = nowMs / 1000;
    const ctx = this.ctx;
    const scale = this.canvas.width / STAGE_W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.textBaseline = "alphabetic";

    // Stage background.
    ctx.fillStyle = PALETTE.stageBg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const inRound =
      game.screen === "playing" || game.screen === "paused" || game.screen === "gameover" || game.screen === "cleared";

    if (game.screen === "title" || game.screen === "howto") {
      this.drawBoard(0.4);
      this.drawTitleFurniture(game);
      if (game.screen === "title") this.drawTitle(game);
      else this.drawHowTo(game);
    } else if (inRound) {
      const shake = game.deathT >= 0 ? (1 - game.deathT) * 5 : 0;
      ctx.save();
      if (shake > 0) {
        ctx.translate(
          Math.sin(this.time * 91) * shake,
          Math.cos(this.time * 113) * shake,
        );
      }
      this.drawBoard(1);
      this.drawPellet(game, 1);
      this.drawSnake(game, 1);
      ctx.restore();
      this.drawHud(game);
      if (game.deathT >= 0) {
        ctx.fillStyle = `rgba(255, 92, 138, ${(0.22 * (1 - game.deathT)).toFixed(3)})`;
        ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);
      }
      if (game.screen === "paused") this.drawPause(game);
      else if (game.screen === "gameover") this.drawGameOver(game, "GAME OVER", "ROUND ENDED");
      else if (game.screen === "cleared") this.drawGameOver(game, "BOARD CLEARED", "ROUND COMPLETE");
    }

    if (game.overlayOn) this.drawOverlay(game);
  }

  // -------------------------------------------------------------------------
  // Board
  // -------------------------------------------------------------------------

  private drawBoard(alpha: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;

    // Wall frame: one rounded block, then the interior cut back over it.
    ctx.fillStyle = PALETTE.wall;
    this.roundRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 10);
    ctx.fill();

    // Interior field.
    const ix = BOARD_X + CELL;
    const iy = BOARD_Y + CELL;
    const iw = BOARD_W - CELL * 2;
    const ih = BOARD_H - CELL * 2;
    ctx.fillStyle = PALETTE.board;
    this.roundRect(ix, iy, iw, ih, 4);
    ctx.fill();

    // Faint per-cell grid so individual cells read.
    ctx.fillStyle = PALETTE.grid;
    for (let c = 1; c < COLS - 2; c++) ctx.fillRect(ix + c * CELL, iy, 1, ih);
    for (let r = 1; r < ROWS - 2; r++) ctx.fillRect(ix, iy + r * CELL, iw, 1);

    // Wall seams: subtle per-cell divisions along the frame.
    ctx.fillStyle = PALETTE.wallSeam;
    for (let c = 1; c < COLS; c++) {
      ctx.fillRect(BOARD_X + c * CELL, BOARD_Y, 1, CELL); // top row
      ctx.fillRect(BOARD_X + c * CELL, BOARD_Y + BOARD_H - CELL, 1, CELL); // bottom row
    }
    for (let r = 1; r < ROWS; r++) {
      ctx.fillRect(BOARD_X, BOARD_Y + r * CELL, CELL, 1); // left column
      ctx.fillRect(BOARD_X + BOARD_W - CELL, BOARD_Y + r * CELL, CELL, 1); // right column
    }

    // Inner rim highlight along the interior edge.
    ctx.strokeStyle = PALETTE.wallRim;
    ctx.globalAlpha = alpha * 0.55;
    ctx.lineWidth = 1;
    this.roundRect(ix - 0.5, iy - 0.5, iw + 1, ih + 1, 4);
    ctx.stroke();

    ctx.restore();
  }

  /** A dim, coiled display snake and pellet behind the title/how-to screens. */
  private drawTitleFurniture(game: Game): void {
    if (!this.sprites) return;
    // A small outward spiral, head first, sitting center-stage behind the menu.
    const coil: Cell[] = [
      { col: 14, row: 9 },
      { col: 15, row: 9 },
      { col: 15, row: 10 },
      { col: 14, row: 10 },
      { col: 13, row: 10 },
      { col: 13, row: 9 },
      { col: 13, row: 8 },
      { col: 14, row: 8 },
      { col: 15, row: 8 },
      { col: 16, row: 8 },
      { col: 16, row: 9 },
      { col: 16, row: 10 },
    ];
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.28;
    this.drawSnakePath(coil, "right", 0);
    ctx.restore();

    // A single dim pellet accent near the title.
    ctx.save();
    ctx.globalAlpha = 0.5;
    this.drawPelletDot(BOARD_X + 22.5 * CELL, BOARD_Y + 5.5 * CELL, 7);
    ctx.restore();
    void game;
  }

  // -------------------------------------------------------------------------
  // Snake
  // -------------------------------------------------------------------------

  private drawSnake(game: Game, alpha: number): void {
    if (!this.sprites) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    const frame = game.biteT < 0 ? 0 : Math.min(3, 1 + Math.floor(game.biteT * 3));
    this.drawSnakePath(game.sim.snake, game.sim.dir, frame);
    ctx.restore();
  }

  /** Draw a snake path (head first) from the produced sprite set. */
  private drawSnakePath(snake: Cell[], dir: Dir, headFrame: number): void {
    if (!this.sprites || snake.length === 0) return;
    const ctx = this.ctx;
    const half = VARIANT_SIZE / 2;

    const drawVariant = (variants: readonly HTMLCanvasElement[], rot: number, cell: Cell) => {
      const img = variants[rot & 3];
      const x = BOARD_X + cell.col * CELL + CELL / 2;
      const y = BOARD_Y + cell.row * CELL + CELL / 2;
      ctx.drawImage(img, x - half, y - half);
    };

    for (let i = snake.length - 1; i >= 0; i--) {
      const cell = snake[i];
      if (i === 0) {
        // Head: rotated to facing, animated bite frame.
        drawVariant(this.sprites.head[headFrame], rotationForDir(dir), cell);
      } else if (i === snake.length - 1) {
        // Tail: point faces away from the neck.
        const neck = snake[i - 1];
        const out = signDir(cell.col - neck.col, cell.row - neck.row);
        drawVariant(this.sprites.tail, rotationForDir(out), cell);
      } else {
        const prev = snake[i - 1]; // toward the head
        const next = snake[i + 1]; // toward the tail
        const toPrev = signDir(prev.col - cell.col, prev.row - cell.row);
        const toNext = signDir(next.col - cell.col, next.row - cell.row);
        if (toPrev === opposite(toNext)) {
          // Straight run: rotate the horizontal sprite to the run's axis,
          // keeping the scale chevrons pointing toward the head.
          drawVariant(this.sprites.body, rotationForDir(toPrev), cell);
        } else {
          // Bend: the authored corner connects WEST+SOUTH; pick the rotation
          // whose edge pair matches {toPrev, toNext}.
          drawVariant(this.sprites.corner, cornerRotation(toPrev, toNext), cell);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Pellet
  // -------------------------------------------------------------------------

  private drawPellet(game: Game, alpha: number): void {
    const pellet = game.sim.pellet;
    if (!pellet) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    const pulse = 1 + 0.14 * Math.sin(this.time * 5.2);
    this.drawPelletDot(BOARD_X + (pellet.col + 0.5) * CELL, BOARD_Y + (pellet.row + 0.5) * CELL, 8.5 * pulse);
    ctx.restore();
  }

  private drawPelletDot(x: number, y: number, r: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = "rgba(255, 92, 138, 0.8)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = PALETTE.pellet;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Bright core.
    ctx.fillStyle = "#ffd7e4";
    ctx.beginPath();
    ctx.arc(x - r * 0.22, y - r * 0.22, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  // -------------------------------------------------------------------------
  // HUD
  // -------------------------------------------------------------------------

  private drawHud(game: Game): void {
    const ctx = this.ctx;
    const dim = game.screen === "gameover" || game.screen === "cleared" ? 0.45 : 1;
    ctx.save();
    ctx.globalAlpha = dim;

    // Mode label, far left.
    ctx.fillStyle = PALETTE.textFaint;
    ctx.font = `500 17px ${FONT}`;
    ctx.textAlign = "left";
    this.letterSpaced("CLASSIC", 40, 66, 5);

    // Score, left.
    ctx.fillStyle = PALETTE.textDim;
    ctx.font = `500 16px ${FONT}`;
    this.letterSpaced("SCORE", 200, 44, 5);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 46px ${FONT}`;
    ctx.fillText(padScore(game.sim.score), 200, 92);

    // Best, right.
    ctx.fillStyle = PALETTE.textDim;
    ctx.font = `500 16px ${FONT}`;
    ctx.textAlign = "right";
    this.letterSpaced("BEST", 1080, 44, 5, "right");
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 46px ${FONT}`;
    ctx.fillText(padScore(game.best), 1080, 92);
    ctx.textAlign = "left";

    // Combo, centered — only while M >= 2.
    if (game.sim.combo >= 2) {
      const pop = game.comboPopT >= 0 ? 1 + 0.35 * (1 - game.comboPopT) : 1;
      ctx.save();
      ctx.translate(640, 62);
      ctx.scale(pop, pop);
      ctx.fillStyle = PALETTE.combo;
      ctx.shadowColor = "rgba(255, 210, 63, 0.7)";
      ctx.shadowBlur = 12;
      ctx.font = `700 30px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText(`x${game.sim.combo}`, 0, 0);
      ctx.restore();
      // Window bar draining from full to empty.
      const frac = Math.max(0, Math.min(1, game.sim.comboWindow / COMBO_WINDOW_S));
      const bw = 150;
      ctx.fillStyle = "#2a2f3c";
      this.roundRect(640 - bw / 2, 76, bw, 5, 2.5);
      ctx.fill();
      if (frac > 0) {
        ctx.fillStyle = PALETTE.combo;
        this.roundRect(640 - bw / 2, 76, Math.max(4, bw * frac), 5, 2.5);
        ctx.fill();
      }
    }

    // Mute indicator, far right — the two states read differently at a glance.
    ctx.font = `500 15px ${FONT}`;
    ctx.textAlign = "right";
    if (game.audio.muted) {
      ctx.fillStyle = PALETTE.textDim;
      ctx.fillText("MUTED [M]", 1240, 100);
    } else {
      ctx.fillStyle = PALETTE.textFaint;
      ctx.fillText("SOUND [M]", 1240, 100);
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Screens
  // -------------------------------------------------------------------------

  private drawTitle(game: Game): void {
    const ctx = this.ctx;

    // Soft panel over the board area.
    ctx.fillStyle = "rgba(15, 20, 32, 0.58)";
    this.roundRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(42, 53, 80, 0.8)";
    ctx.lineWidth = 1;
    this.roundRect(BOARD_X + 0.5, BOARD_Y + 0.5, BOARD_W - 1, BOARD_H - 1, 12);
    ctx.stroke();

    // Title.
    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.head;
    ctx.shadowColor = "rgba(94, 243, 140, 0.65)";
    ctx.shadowBlur = 26;
    ctx.font = `700 118px ${FONT}`;
    this.letterSpaced("COIL", 640, 258, 18, "center");
    ctx.shadowBlur = 0;

    // Tagline.
    ctx.fillStyle = PALETTE.textDim;
    ctx.font = `500 26px ${FONT}`;
    this.letterSpaced("GRID SERPENT", 640, 344, 12, "center");

    // Best.
    ctx.fillStyle = PALETTE.textFaint;
    ctx.font = `500 19px ${FONT}`;
    this.letterSpaced(`BEST ${padScore(game.best)}`, 640, 392, 5, "center");

    // Menu.
    this.drawMenu(TITLE_MENU, game.menuIndex, 478, 56);

    // Footer hints.
    ctx.fillStyle = PALETTE.textFaint;
    ctx.font = `500 15px ${FONT}`;
    this.letterSpaced("▲ ▼ MOVE", 496, 680, 3, "center");
    this.letterSpaced("ENTER SELECT", 762, 680, 3, "center");
    ctx.textAlign = "left";
  }

  private drawHowTo(_game: Game): void {
    const ctx = this.ctx;

    ctx.fillStyle = "rgba(15, 20, 32, 0.72)";
    this.roundRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(42, 53, 80, 0.8)";
    ctx.lineWidth = 1;
    this.roundRect(BOARD_X + 0.5, BOARD_Y + 0.5, BOARD_W - 1, BOARD_H - 1, 12);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.head;
    ctx.shadowColor = "rgba(94, 243, 140, 0.5)";
    ctx.shadowBlur = 16;
    ctx.font = `700 44px ${FONT}`;
    this.letterSpaced("HOW TO PLAY", 640, 210, 8, "center");
    ctx.shadowBlur = 0;

    ctx.font = `500 20px ${FONT}`;
    const rows: [string, string, number][] = [
      ["STEER", "ARROW KEYS / WASD", 268],
      ["PAUSE", "ESC / P", 306],
      ["MUTE", "M", 344],
    ];
    for (const [label, keys, y] of rows) {
      ctx.fillStyle = PALETTE.textFaint;
      this.letterSpaced(label, 470, y, 4, "right");
      ctx.fillStyle = PALETTE.text;
      this.letterSpaced(keys, 510, y, 3, "left");
    }

    ctx.fillStyle = PALETTE.textDim;
    ctx.font = `500 19px ${FONT}`;
    const lines = [
      "EAT PELLETS TO GROW AND SCORE.",
      "CHAIN EATS WITHIN 3.5 SECONDS TO RAISE",
      "THE COMBO MULTIPLIER, UP TO x5 — THE BAR",
      "UNDER IT DRAINS, AND AN EMPTY BAR RESETS IT.",
      "",
      "WALLS AND YOUR OWN BODY ARE FATAL.",
    ];
    lines.forEach((line, i) => {
      this.letterSpaced(line, 640, 420 + i * 30, 2, "center");
    });

    ctx.fillStyle = PALETTE.textFaint;
    ctx.font = `500 15px ${FONT}`;
    this.letterSpaced("ESC BACK", 640, 664, 3, "center");
    ctx.textAlign = "left";
  }

  private drawPause(game: Game): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(11, 14, 20, 0.62)";
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const px = 440;
    const py = 200;
    const pw = 400;
    const ph = 320;
    ctx.fillStyle = "rgba(15, 20, 32, 0.94)";
    this.roundRect(px, py, pw, ph, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.wall;
    ctx.lineWidth = 1;
    this.roundRect(px + 0.5, py + 0.5, pw - 1, ph - 1, 14);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.head;
    ctx.shadowColor = "rgba(94, 243, 140, 0.5)";
    ctx.shadowBlur = 14;
    ctx.font = `700 40px ${FONT}`;
    this.letterSpaced("PAUSED", 640, py + 82, 8, "center");
    ctx.shadowBlur = 0;

    this.drawMenu(PAUSE_MENU, game.menuIndex, py + 150, 48);
    ctx.textAlign = "left";
  }

  private drawGameOver(game: Game, heading: string, subline: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(11, 14, 20, 0.45)";
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const px = 360;
    const py = 150;
    const pw = 560;
    const ph = 420;
    ctx.fillStyle = "rgba(15, 20, 32, 0.93)";
    this.roundRect(px, py, pw, ph, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.wall;
    ctx.lineWidth = 1;
    this.roundRect(px + 0.5, py + 0.5, pw - 1, ph - 1, 14);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.textDim;
    ctx.font = `500 18px ${FONT}`;
    this.letterSpaced(subline, 640, py + 58, 6, "center");

    ctx.fillStyle = PALETTE.head;
    ctx.shadowColor = "rgba(94, 243, 140, 0.6)";
    ctx.shadowBlur = 20;
    ctx.font = `700 54px ${FONT}`;
    this.letterSpaced(heading, 640, py + 122, 6, "center");
    ctx.shadowBlur = 0;

    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 30px ${FONT}`;
    this.letterSpaced(`SCORE ${padScore(game.sim.score)}`, 640, py + 188, 4, "center");

    ctx.fillStyle = PALETTE.textDim;
    ctx.font = `500 21px ${FONT}`;
    this.letterSpaced(`BEST ${padScore(game.best)}`, 640, py + 232, 4, "center");

    this.drawMenu(GAMEOVER_MENU, game.menuIndex, py + 296, 52);
    ctx.textAlign = "left";
  }

  /** A vertical menu with the neon highlight on the selected item. */
  private drawMenu(items: readonly string[], selected: number, y0: number, lineH: number): void {
    const ctx = this.ctx;
    ctx.textAlign = "center";
    items.forEach((item, i) => {
      const y = y0 + i * lineH;
      if (i === selected) {
        ctx.fillStyle = PALETTE.head;
        ctx.shadowColor = "rgba(94, 243, 140, 0.55)";
        ctx.shadowBlur = 14;
        ctx.font = `700 29px ${FONT}`;
        this.letterSpaced(item, 640, y, 6, "center");
        ctx.shadowBlur = 0;
        const w = ctx.measureText(item).width + item.length * 6;
        ctx.fillText("▶", 640 - w / 2 - 56, y);
        ctx.fillText("◀", 640 + w / 2 + 56, y);
      } else {
        ctx.fillStyle = PALETTE.textDim;
        ctx.font = `500 27px ${FONT}`;
        this.letterSpaced(item, 640, y, 6, "center");
      }
    });
  }

  // -------------------------------------------------------------------------
  // Debug overlay (read-only; toggled with the backtick key)
  // -------------------------------------------------------------------------

  private drawOverlay(game: Game): void {
    const ctx = this.ctx;
    const s = game.sim;
    const head = s.snake[0];
    const lines = [
      `screen ${game.screen}   mode classic`,
      `score ${s.score}   best ${game.best}`,
      `combo x${s.combo}   window ${s.comboWindow.toFixed(2)}s`,
      `dir ${s.dir}   len ${s.snake.length}`,
      `head ${head ? `(${head.col},${head.row})` : "-"}   pellet ${s.pellet ? `(${s.pellet.col},${s.pellet.row})` : "null"}`,
      `ticks ${s.ticks}   sim ${s.simTime.toFixed(2)}s`,
      `autoStep ${game.autoStep ? "on" : "off"}   seed ${game.seed}`,
      `muted ${game.audio.muted ? "yes" : "no"}   ended ${s.ended} ${s.endReason ?? ""}`,
    ];
    ctx.save();
    ctx.font = `500 13px ${FONT}`;
    ctx.textAlign = "left";
    let w = 0;
    for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
    const x = BOARD_X + 42;
    const y = BOARD_Y + 42;
    ctx.fillStyle = "rgba(4, 7, 11, 0.85)";
    ctx.fillRect(x - 10, y - 16, w + 20, lines.length * 18 + 14);
    ctx.strokeStyle = "#22304a";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 10.5, y - 16.5, w + 21, lines.length * 18 + 15);
    ctx.fillStyle = "#9fb3c8";
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * 18));
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Draw text with letter spacing (canvas letterSpacing where supported). */
  private letterSpaced(
    text: string,
    x: number,
    y: number,
    spacing: number,
    align: CanvasTextAlign = "left",
  ): void {
    const ctx = this.ctx;
    const anyCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    const prev = anyCtx.letterSpacing;
    if (prev !== undefined) {
      anyCtx.letterSpacing = `${spacing}px`;
      ctx.textAlign = align;
      ctx.fillText(text, x, y);
      anyCtx.letterSpacing = "0px";
    } else {
      ctx.textAlign = align;
      ctx.fillText(text.split("").join(" "), x, y);
    }
  }
}

function padScore(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(4, "0");
}

function signDir(dx: number, dy: number): Dir {
  if (dx > 0) return "right";
  if (dx < 0) return "left";
  if (dy > 0) return "down";
  return "up";
}

function opposite(d: Dir): Dir {
  switch (d) {
    case "up":
      return "down";
    case "down":
      return "up";
    case "left":
      return "right";
    case "right":
      return "left";
  }
}

/**
 * The authored corner sprite connects the WEST and SOUTH edges. Rotation k
 * (x90deg CW) maps that pair to: k=0 {W,S}, k=1 {N,W}, k=2 {E,N}, k=3 {S,E}.
 */
function cornerRotation(a: Dir, b: Dir): number {
  const pair = new Set([a, b]);
  if (pair.has("left") && pair.has("down")) return 0;
  if (pair.has("up") && pair.has("left")) return 1;
  if (pair.has("right") && pair.has("up")) return 2;
  return 3; // {down, right}
}
