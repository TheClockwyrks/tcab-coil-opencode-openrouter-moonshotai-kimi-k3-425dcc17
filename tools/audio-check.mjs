#!/usr/bin/env node
/** Audio verification: wavs decode in-browser, cues play without errors. */
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://127.0.0.1:8734/";
const browser = await chromium.launch({
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

await page.goto(url, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__coil !== undefined);

// 1. Every bundled wav decodes with the Web Audio API.
const decoded = await page.evaluate(async () => {
  const ctx = new AudioContext();
  const urls = [...document.querySelectorAll("script")].length; // noop to keep TS happy
  const assetUrls = await (async () => {
    // Pull the actual asset URLs the bundle resolved (they are hashed); fetch
    // the JS bundle and extract the wav paths.
    const scriptUrl = document.querySelector("script").src;
    const js = await fetch(scriptUrl).then((r) => r.text());
    const matches = [...js.matchAll(/new URL\(`([A-Za-z0-9_-]+\.wav)`/g)].map((m) => m[1]);
    return [...new Set(matches)].map((f) => new URL(f, scriptUrl).href);
  })();
  const out = {};
  for (const u of assetUrls) {
    try {
      const buf = await fetch(u).then((r) => r.arrayBuffer());
      const audio = await ctx.decodeAudioData(buf);
      out[u] = `${audio.duration.toFixed(2)}s ${audio.numberOfChannels}ch`;
    } catch (e) {
      out[u] = `DECODE FAILED: ${e}`;
    }
  }
  return out;
});
console.log("decoded wavs:", decoded);

// 2. Drive the game through a full round with sound on; no errors may occur.
await page.evaluate(() => {
  window.__coil.press("Enter"); // unlock audio + start round
});
await page.waitForTimeout(500);
await page.evaluate(() => {
  window.__coil.setAutoStep(false);
  window.__coil.setSnake(
    [
      { col: 10, row: 10 },
      { col: 9, row: 10 },
      { col: 8, row: 10 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 11, row: 10 });
  window.__coil.step(1); // eat cue
  window.__coil.setPellet({ col: 12, row: 10 });
  window.__coil.step(1); // combo-up cue
  window.__coil.setSnake(
    [
      { col: 28, row: 1 },
      { col: 27, row: 1 },
      { col: 26, row: 1 },
    ],
    "right",
  );
  window.__coil.step(1); // death cue
});
await page.waitForTimeout(800);
console.log("page errors after full sound pass:", errors.length ? errors : "none");
await browser.close();
process.exit(errors.length ? 1 : 0);
