/**
 * Coil — boot: build the game, install the debug API, load the produced
 * assets, wire the keyboard, and run the render loop (rendering is decoupled
 * from the fixed-step simulation; specs/movement.md).
 */

import { Game } from "./game";
import { Renderer } from "./renderer";
import { installApi } from "./api";
import { loadSprites } from "./assets";
import { bakeSprites } from "./sprites";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const game = new Game();
const renderer = new Renderer(canvas);

// The debug API goes up first so automation can drive the game immediately.
installApi(game);

game.audio.init();

// Load the produced sprite set, then bake rotations + glow variants.
loadSprites()
  .then((set) => renderer.setSprites(bakeSprites(set)))
  .catch((err) => console.error("sprite load failed", err));

// Keyboard input (the debug API's key operations share this same path).
window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (
    e.code.startsWith("Arrow") ||
    e.code === "Space" ||
    e.code === "Enter" ||
    e.code === "Backquote"
  ) {
    e.preventDefault();
  }
  game.handleKeyDown(e.code);
});
window.addEventListener("keyup", (e) => game.handleKeyUp(e.code));

// Fit the stage to the window, on load and on every resize.
const fit = () => renderer.fit();
window.addEventListener("resize", fit);
fit();

// Render loop: drawing only; the simulation advances in fixed ticks via
// game.frame() (autoStep) or the debug API's step() (manual clock).
function loop(nowMs: number): void {
  game.frame(nowMs);
  renderer.render(game, nowMs);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
