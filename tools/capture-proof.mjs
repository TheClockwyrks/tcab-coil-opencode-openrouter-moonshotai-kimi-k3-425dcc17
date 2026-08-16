#!/usr/bin/env node
/**
 * Coil — proof-of-implementation captures (specs/proof.md). Serves the
 * production build, drives it with the project-local Playwright, and writes:
 *   proof/title.png, proof/gameplay.png, proof/game-over.png, proof/combo.webm
 *
 * Usage: node tools/capture-proof.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { mkdirSync, renameSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const proofDir = join(root, "proof");
const videoTmp = join(root, "tools", ".scratch", "video");
mkdirSync(proofDir, { recursive: true });
mkdirSync(videoTmp, { recursive: true });

const base = process.argv[2] ?? "http://127.0.0.1:8734/";
const browser = await chromium.launch({ args: ["--no-sandbox"] });

const BEST = 640;
const seedBest = `(function(){try{localStorage.setItem("coil.best","${BEST}")}catch(e){}})()`;

// ---------------------------------------------------------------------------
// proof/title.png — the title menu on load
// ---------------------------------------------------------------------------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(seedBest);
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__coil !== undefined);
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(proofDir, "title.png") });
  await page.close();
  console.log("proof/title.png");
}

// ---------------------------------------------------------------------------
// proof/gameplay.png — a live round mid-play
// ---------------------------------------------------------------------------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(seedBest);
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__coil !== undefined);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    window.__coil.reset({ seed: 42 });
    window.__coil.startRound();
    window.__coil.setScore(170);
    window.__coil.setCombo(5, 2.1);
    window.__coil.setSnake(
      [
        { col: 11, row: 12 },
        { col: 11, row: 13 },
        { col: 12, row: 13 },
        { col: 13, row: 13 },
        { col: 13, row: 14 },
        { col: 14, row: 14 },
        { col: 15, row: 14 },
        { col: 16, row: 14 },
        { col: 17, row: 14 },
      ],
      "up",
    );
    window.__coil.setPellet({ col: 4, row: 15 });
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(proofDir, "gameplay.png") });
  await page.close();
  console.log("proof/gameplay.png");
}

// ---------------------------------------------------------------------------
// proof/game-over.png — the game-over screen after a finished round
// ---------------------------------------------------------------------------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(seedBest);
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__coil !== undefined);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    window.__coil.reset({ seed: 42 });
    window.__coil.startRound();
    window.__coil.setScore(170);
    window.__coil.setSnake(
      [
        { col: 24, row: 12 },
        { col: 23, row: 12 },
        { col: 22, row: 12 },
        { col: 21, row: 12 },
        { col: 20, row: 12 },
        { col: 19, row: 12 },
      ],
      "right",
    );
    window.__coil.setPellet({ col: 25, row: 12 });
    window.__coil.step(1); // eat: score 180
    window.__coil.step(4); // ride into the right wall
  });
  await page.waitForTimeout(500);
  const snap = await page.evaluate(() => window.__coil.snapshot());
  if (snap.screen !== "gameover") throw new Error(`expected gameover, got ${snap.screen}`);
  await page.screenshot({ path: join(proofDir, "game-over.png") });
  await page.close();
  console.log("proof/game-over.png  (score", snap.score + ")");
}

// ---------------------------------------------------------------------------
// proof/combo.webm — an active round with the combo rising past x2 and the
// window bar visibly draining
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videoTmp, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__coil !== undefined);
  await page.waitForTimeout(600);

  // Start the round through the real input path, then let it play in real time.
  await page.evaluate(() => {
    window.__coil.press("Enter");
    window.__coil.setAutoStep(true);
    // First pellet: 9 cells ahead of the starting head (the loop's corner).
    window.__coil.setPellet({ col: 24, row: 8 });
  });

  // Driver: patrol a rectangular loop (rows 8/14, cols 4/24), placing pellets
  // ~12 ticks ahead on the loop path so the combo climbs past x2 while the
  // window bar visibly drains between eats.
  const t0 = Date.now();
  let lastScore = 0;
  while (Date.now() - t0 < 8000) {
    const s = await page.evaluate(() => window.__coil.snapshot());
    if (s.screen !== "playing") break;
    const head = s.snake[0];
    const dir = s.dir;
    // Steer the rectangular loop.
    if (dir === "right" && head.col >= 24) await page.evaluate(() => window.__coil.press("ArrowDown"));
    else if (dir === "down" && head.row >= 14) await page.evaluate(() => window.__coil.press("ArrowLeft"));
    else if (dir === "left" && head.col <= 4) await page.evaluate(() => window.__coil.press("ArrowUp"));
    else if (dir === "up" && head.row <= 8) await page.evaluate(() => window.__coil.press("ArrowRight"));
    // Place the next pellet ahead along the loop path after each eat.
    if (s.score !== lastScore) {
      lastScore = s.score;
      await page.evaluate(() => {
        const s2 = window.__coil.snapshot();
        const h = s2.snake[0];
        const d = s2.dir;
        const n = 12;
        let col = h.col;
        let row = h.row;
        let remaining = n;
        let dd = d;
        // Walk the loop path n cells forward from the head.
        while (remaining > 0) {
          if (dd === "right") {
            const room = 24 - col;
            const go = Math.min(room, remaining);
            col += go;
            remaining -= go;
            if (remaining > 0) dd = "down";
          } else if (dd === "down") {
            const room = 14 - row;
            const go = Math.min(room, remaining);
            row += go;
            remaining -= go;
            if (remaining > 0) dd = "left";
          } else if (dd === "left") {
            const room = col - 4;
            const go = Math.min(room, remaining);
            col -= go;
            remaining -= go;
            if (remaining > 0) dd = "up";
          } else {
            const room = row - 8;
            const go = Math.min(room, remaining);
            row -= go;
            remaining -= go;
            if (remaining > 0) dd = "right";
          }
        }
        window.__coil.setPellet({ col, row });
      });
    }
    await page.waitForTimeout(90);
  }
  const finalSnap = await page.evaluate(() => window.__coil.snapshot());
  console.log(`combo clip: combo=x${finalSnap.combo} score=${finalSnap.score} len=${finalSnap.length}`);

  await context.close(); // finalizes the video
  const videos = readdirSync(videoTmp).filter((f) => f.endsWith(".webm"));
  if (videos.length === 0) throw new Error("no video recorded");
  renameSync(join(videoTmp, videos[0]), join(proofDir, "combo.webm"));
  console.log("proof/combo.webm");
}

await browser.close();
console.log("proof captures complete");
