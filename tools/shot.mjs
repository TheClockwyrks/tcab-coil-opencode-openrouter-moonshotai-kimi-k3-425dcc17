#!/usr/bin/env node
/** Quick screenshot tool for visual iteration. Usage: node tools/shot.mjs <url> <outdir> */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const url = process.argv[2] ?? "http://127.0.0.1:8734/";
const out = process.argv[3] ?? "/tmp/opencode/shots";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(url, { waitUntil: "load" });
await page.waitForFunction(() => window.__coil !== undefined);
await page.waitForTimeout(600);

await page.screenshot({ path: `${out}/01-title.png` });

// How to play
await page.evaluate(() => {
  window.__coil.press("ArrowDown");
  window.__coil.press("Enter");
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/02-howto.png` });
await page.evaluate(() => window.__coil.press("Escape"));

// Gameplay: a shaped round with a combo going
await page.evaluate(() => {
  window.__coil.reset({ seed: 42 });
  window.__coil.startRound();
  window.__coil.setSnake(
    [
      { col: 12, row: 12 },
      { col: 12, row: 13 },
      { col: 13, row: 13 },
      { col: 14, row: 13 },
      { col: 14, row: 14 },
      { col: 15, row: 14 },
      { col: 16, row: 14 },
      { col: 17, row: 14 },
    ],
    "up",
  );
  window.__coil.setPellet({ col: 4, row: 15 });
  window.__coil.setCombo(5, 2.4);
  window.__coil.setScore(180);
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/03-gameplay.png` });

// Bite frame mid-animation
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 10, row: 8 },
      { col: 9, row: 8 },
      { col: 8, row: 8 },
      { col: 7, row: 8 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 11, row: 8 });
  window.__coil.step(1);
});
await page.waitForTimeout(120);
await page.screenshot({ path: `${out}/04-bite.png` });

// Pause
await page.evaluate(() => window.__coil.press("Escape"));
await page.waitForTimeout(150);
await page.screenshot({ path: `${out}/05-pause.png` });
await page.evaluate(() => window.__coil.press("Escape"));

// Game over
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 28, row: 1 },
      { col: 27, row: 1 },
      { col: 26, row: 1 },
    ],
    "right",
  );
  window.__coil.step(1);
});
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/06-gameover.png` });

// Debug overlay
await page.evaluate(() => {
  window.__coil.press("Enter"); // play again
  window.__coil.press("Backquote");
  window.__coil.step(12);
});
await page.waitForTimeout(150);
await page.screenshot({ path: `${out}/07-overlay.png` });

await browser.close();
console.log("shots written to", out);
