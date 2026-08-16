#!/usr/bin/env node
/** Verify a webm by playing it in Chromium and grabbing frames. */
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";

const [videoPath, outDir] = [process.argv[2], process.argv[3] ?? "/tmp/opencode/vframes"];
mkdirSync(outDir, { recursive: true });
const b64 = readFileSync(videoPath).toString("base64");

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.setContent(`<body style="margin:0;background:#000"><video id="v" width="1280" height="720" style="width:1280px;height:720px"></video></body>`);
const duration = await page.evaluate(async (data) => {
  const v = document.getElementById("v");
  v.src = `data:video/webm;base64,${data}`;
  await new Promise((res, rej) => {
    v.onloadedmetadata = res;
    v.onerror = () => rej(new Error("video load failed"));
  });
  return v.duration;
}, b64);
console.log("duration:", duration.toFixed(2), "s");

for (const t of [0.5, 2, 4, 6, Math.max(0.5, duration - 0.5)]) {
  await page.evaluate(
    async ({ data, t }) => {
      const v = document.getElementById("v");
      v.src = `data:video/webm;base64,${data}`;
      await new Promise((res) => (v.onloadedmetadata = res));
      v.currentTime = t;
      await new Promise((res) => (v.onseeked = res));
    },
    { data: b64, t },
  );
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${outDir}/frame-${t.toFixed(1)}s.png` });
}
await browser.close();
console.log("frames in", outDir);
