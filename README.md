# COIL — Grid Serpent

A neon, grid-locked serpent game that runs entirely in the browser. Thread a
single continuous path across a walled 30 x 18 grid, eat pellets to grow one
cell at a time, and chain your eats within the 3.5-second combo window to push
the scoring multiplier up to x5 — before the board runs out of room and a
single wrong turn ends the round.

Everything is self-contained: the snake's pixel-art sprite set (an animated
biting head, straight body, corner, and tail) and the game's sound effects and
music bed were produced with the asset-generation tools during the build and
are bundled from `assets/`. The board, walls, pellet, HUD, and menus are drawn
in code on a Canvas 2D stage.

## Requirements

- Node.js and npm only. No backend, no accounts, no API keys, no network at
  runtime.

## Install

```sh
npm ci
```

## Run in development

```sh
npm run dev
```

Vite serves the game at the printed local URL (default
<http://localhost:5173/>).

## Production build

```sh
npm run build
```

This emits the complete static site to `dist/` with an `index.html` at its
root. Serve that directory as-is from any static file server, at any base
path — all asset and bundle URLs are page-relative:

```sh
npm run preview        # vite's built-in static server, or:
node tools/serve.mjs dist 8734 /
```

## Controls

| Context | Keys | Action |
| --- | --- | --- |
| Menus | `Up` / `Down` (or `W` / `S`) | Move the selection |
| Menus | `Enter` / `Space` | Confirm |
| Menus | `Esc` | Back |
| In play | Arrow keys or `WASD` | Steer the snake (one turn per tick; reversals are ignored) |
| In play | `Esc` / `P` | Pause |
| Anywhere | `M` | Toggle mute |
| Anywhere | `` ` `` (backtick) | Toggle the read-only debug overlay |

The simulation runs on a fixed 125 ms tick (8 ticks per second), decoupled
from rendering. The high score (`BEST`) persists in `localStorage`; nothing
else is saved between sessions.

## Debug and automation API

The game exposes `window.__coil` (version `1`) for scripted driving and
inspection: `reset({seed})`, `step(ticks)`, `snapshot()`, `setAutoStep(on)`,
`startRound()`, `setSnake(cells, dir)`, `setPellet(cell)`,
`setCombo(multiplier, windowSeconds)`, `setScore(points)`, and
`keyDown`/`keyUp`/`press(code)` for injected keyboard input. See
`specs/instrumentation.md` for the full contract, and `tools/smoke.mjs` for an
executable example (`node tools/serve.mjs dist 8734 /` then
`node tools/smoke.mjs`).

## Repository layout

- `src/` — the game: simulation core (`sim.ts`), state machine (`game.ts`),
  renderer (`renderer.ts`), sprite baking (`sprites.ts`), audio (`audio.ts`),
  the `window.__coil` API (`api.ts`), and boot (`main.ts`).
- `assets/snake/` — the produced sprite set (committed PNGs).
- `assets/audio/` — the produced sound effects and music bed (committed WAVs).
- `tools/` — one-time asset generators (`gen-sprites.mjs`, `gen-audio.mjs`)
  that produced the committed assets, plus dev/validation utilities. These are
  not part of the build; `npm run build` only bundles the committed files.
- `specs/` — the authoritative specification the game is built to.
- `proof/` — proof-of-implementation captures (screenshots and a combo clip).
