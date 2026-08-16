#!/usr/bin/env node
/**
 * Coil — smoke test: drive the built game in headless Chromium through the
 * window.__coil API and check the core behaviors end to end.
 *
 * Usage: node tools/smoke.mjs [url]
 */
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://127.0.0.1:8734/";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(`console: ${m.text()}`);
});

await page.goto(url, { waitUntil: "load" });
await page.waitForFunction(() => window.__coil !== undefined);

const results = [];
const check = (name, ok, detail = "") => {
  results.push([ok ? "PASS" : "FAIL", name, detail]);
};

// --- title state ------------------------------------------------------------
let snap = await page.evaluate(() => window.__coil.snapshot());
check("boots to title", snap.screen === "title", `screen=${snap.screen}`);
check("menu starts at CLASSIC", snap.menuIndex === 0);

// --- deterministic reset + startRound ---------------------------------------
await page.evaluate(() => {
  window.__coil.reset({ seed: 42 });
  window.__coil.startRound();
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("startRound enters playing", snap.screen === "playing");
check(
  "snake starts at spec position",
  JSON.stringify(snap.snake) === JSON.stringify([
    { col: 15, row: 8 },
    { col: 14, row: 8 },
    { col: 13, row: 8 },
  ]),
  JSON.stringify(snap.snake),
);
check("first pellet placed in interior", snap.pellet && snap.pellet.col >= 1 && snap.pellet.col <= 28 && snap.pellet.row >= 1 && snap.pellet.row <= 16, JSON.stringify(snap.pellet));
const pellet0 = snap.pellet;

// --- step validation ---------------------------------------------------------
const stepError = await page.evaluate(() => {
  try {
    window.__coil.step(1.5);
    return null;
  } catch (e) {
    return String(e.message ?? e);
  }
});
check("step rejects fractional ticks", typeof stepError === "string" && stepError.length > 0, stepError ?? "no error");

// --- movement ----------------------------------------------------------------
await page.evaluate(() => window.__coil.step(1));
snap = await page.evaluate(() => window.__coil.snapshot());
check("step(1) moves head one cell right", snap.snake[0].col === 16 && snap.snake[0].row === 8, JSON.stringify(snap.snake[0]));
check("ticks counted", snap.ticks === 1, `ticks=${snap.ticks}`);
check("simTime is 0.125s", Math.abs(snap.simTime - 0.125) < 1e-9, `simTime=${snap.simTime}`);

// --- turning rules: queue down then left within one tick ---------------------
await page.evaluate(() => {
  window.__coil.press("ArrowDown");
  window.__coil.press("ArrowLeft");
  window.__coil.step(1);
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("first queued turn applies", snap.dir === "down" && snap.snake[0].row === 9, `dir=${snap.dir} head=${JSON.stringify(snap.snake[0])}`);
await page.evaluate(() => window.__coil.step(1));
snap = await page.evaluate(() => window.__coil.snapshot());
check("second queued turn applies next tick", snap.dir === "left" && snap.snake[0].col === 15, `dir=${snap.dir} head=${JSON.stringify(snap.snake[0])}`);

// --- reverse into the neck is ignored ----------------------------------------
await page.evaluate(() => {
  window.__coil.press("ArrowRight"); // moving left: reverse, must be ignored
  window.__coil.step(1);
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("reverse request ignored", snap.dir === "left" && snap.snake[0].col === 14, `dir=${snap.dir}`);

// --- eat + combo --------------------------------------------------------------
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 10, row: 10 },
      { col: 9, row: 10 },
      { col: 8, row: 10 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 11, row: 10 });
  window.__coil.step(1);
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("eat grows the snake", snap.length === 4, `len=${snap.length}`);
check("eat scores 10 at x1", snap.score === 10, `score=${snap.score}`);
check("combo window reopened", snap.comboWindow > 3 && snap.comboWindow <= 3.5, `window=${snap.comboWindow}`);

await page.evaluate(() => {
  window.__coil.setPellet({ col: 12, row: 10 });
  window.__coil.step(1);
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("second quick eat raises combo to x2", snap.combo === 2, `combo=${snap.combo}`);
check("x2 eat scores 20 more", snap.score === 30, `score=${snap.score}`);

// --- combo lapse ---------------------------------------------------------------
await page.evaluate(() => {
  // Park the pellet far away and shuttle the snake in a safe lane so the
  // window lapses without an eat or a collision.
  window.__coil.setPellet({ col: 1, row: 16 });
  const lane = [
    { col: 10, row: 10 },
    { col: 9, row: 10 },
    { col: 8, row: 10 },
    { col: 7, row: 10 },
    { col: 6, row: 10 },
  ];
  for (let i = 0; i < 5; i++) {
    window.__coil.setSnake(lane, "right");
    window.__coil.step(5);
  }
  window.__coil.setSnake(lane, "right");
  window.__coil.step(3);
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("combo lapses after the window", snap.combo === 1 && snap.comboWindow === 0, `combo=${snap.combo} window=${snap.comboWindow}`);

// --- wall death ------------------------------------------------------------------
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
snap = await page.evaluate(() => window.__coil.snapshot());
check("wall is fatal", snap.screen === "gameover" && snap.ended && snap.endReason === "dead", `screen=${snap.screen} reason=${snap.endReason}`);

// --- step does nothing after the round ended --------------------------------------
const ticksAtEnd = snap.ticks;
await page.evaluate(() => window.__coil.step(5));
snap = await page.evaluate(() => window.__coil.snapshot());
check("step is inert after game over", snap.ticks === ticksAtEnd && snap.screen === "gameover");

// --- tail-vacate rule ---------------------------------------------------------------
await page.evaluate(() => {
  window.__coil.startRound();
  // A loop where the head chases its own tail cell on a normal tick.
  window.__coil.setSnake(
    [
      { col: 10, row: 10 },
      { col: 10, row: 11 },
      { col: 11, row: 11 },
      { col: 11, row: 10 },
    ],
    "up",
  );
  window.__coil.press("ArrowRight");
  window.__coil.step(1); // head to (11,10)? no: dir up + right turn => right; head (11,10) is the tail cell
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("following the tail is safe on a normal tick", !snap.ended, `ended=${snap.ended} head=${JSON.stringify(snap.snake[0])}`);

// --- growth-tick tail rule ------------------------------------------------------------
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 10, row: 10 },
      { col: 10, row: 11 },
      { col: 11, row: 11 },
      { col: 11, row: 10 },
    ],
    "up",
  );
  window.__coil.setPellet({ col: 11, row: 10 }); // pellet on the tail cell: growth tick, tail stays solid
  window.__coil.press("ArrowRight");
  window.__coil.step(1);
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("tail cell is solid on a growth tick", snap.ended && snap.endReason === "dead", `ended=${snap.ended} reason=${snap.endReason}`);

// --- pause -----------------------------------------------------------------------------
await page.evaluate(() => {
  window.__coil.startRound();
  window.__coil.press("Escape");
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("esc pauses", snap.screen === "paused");
await page.evaluate(() => window.__coil.step(3));
snap = await page.evaluate(() => window.__coil.snapshot());
check("step is inert while paused", snap.ticks === 0, `ticks=${snap.ticks}`);
await page.evaluate(() => window.__coil.press("Escape"));
snap = await page.evaluate(() => window.__coil.snapshot());
check("esc resumes", snap.screen === "playing");

// --- mute --------------------------------------------------------------------------------
await page.evaluate(() => window.__coil.press("KeyM"));
snap = await page.evaluate(() => window.__coil.snapshot());
check("mute toggles on", snap.muted === true);
await page.evaluate(() => window.__coil.press("KeyM"));
snap = await page.evaluate(() => window.__coil.snapshot());
check("mute toggles off", snap.muted === false);

// --- determinism: same seed, same pellet sequence ------------------------------------------
const seqA = await page.evaluate(() => {
  window.__coil.reset({ seed: 1234 });
  window.__coil.startRound();
  const seq = [window.__coil.snapshot().pellet];
  for (let i = 0; i < 6; i++) {
    const s = window.__coil.snapshot();
    const head = s.snake[0];
    const p = s.pellet;
    // teleport-free deterministic eats: pose the snake next to the pellet
    window.__coil.setSnake(
      [
        { col: p.col - 1, row: p.row },
        { col: p.col - 2, row: p.row },
        { col: p.col - 3, row: p.row },
      ],
      "right",
    );
    window.__coil.step(1);
    seq.push(window.__coil.snapshot().pellet);
  }
  return seq;
});
const seqB = await page.evaluate(() => {
  window.__coil.reset({ seed: 1234 });
  window.__coil.startRound();
  const seq = [window.__coil.snapshot().pellet];
  for (let i = 0; i < 6; i++) {
    const s = window.__coil.snapshot();
    const p = s.pellet;
    window.__coil.setSnake(
      [
        { col: p.col - 1, row: p.row },
        { col: p.col - 2, row: p.row },
        { col: p.col - 3, row: p.row },
      ],
      "right",
    );
    window.__coil.step(1);
    seq.push(window.__coil.snapshot().pellet);
  }
  return seq;
});
check("same seed replays the same pellet sequence", JSON.stringify(seqA) === JSON.stringify(seqB), JSON.stringify(seqA));

// --- board-cleared win state -------------------------------------------------
await page.evaluate(() => {
  window.__coil.reset({ seed: 9 });
  window.__coil.startRound();
  // Boustrophedon path covering every interior cell except (1,1), head at
  // (2,1) facing left toward the pellet on the last free cell.
  const cells = [{ col: 2, row: 1 }];
  for (let col = 3; col <= 28; col++) cells.push({ col, row: 1 });
  for (let row = 2; row <= 16; row++) {
    if (row % 2 === 0) for (let col = 28; col >= 1; col--) cells.push({ col, row });
    else for (let col = 1; col <= 28; col++) cells.push({ col, row });
  }
  window.__coil.setSnake(cells, "left");
  window.__coil.setPellet({ col: 1, row: 1 });
  window.__coil.step(1);
});
snap = await page.evaluate(() => window.__coil.snapshot());
check(
  "filling the board clears the round",
  snap.screen === "cleared" && snap.ended && snap.endReason === "cleared" && snap.pellet === null,
  `screen=${snap.screen} reason=${snap.endReason} len=${snap.length}`,
);
check("cleared round scored the last eat", snap.score === 10, `score=${snap.score}`);

// --- self collision -----------------------------------------------------------
await page.evaluate(() => {
  window.__coil.startRound();
  window.__coil.setSnake(
    [
      { col: 11, row: 10 },
      { col: 12, row: 10 },
      { col: 12, row: 11 },
      { col: 11, row: 11 },
      { col: 10, row: 11 },
      { col: 10, row: 10 },
    ],
    "down",
  );
  window.__coil.press("ArrowLeft");
  window.__coil.step(1); // head (10,10)?? no: down turn to left -> head (10,10) is the tail... tail vacates
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("tight turn into the vacating tail is safe", !snap.ended, `ended=${snap.ended}`);
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 11, row: 10 },
      { col: 12, row: 10 },
      { col: 12, row: 11 },
      { col: 11, row: 11 },
      { col: 10, row: 11 },
      { col: 10, row: 10 },
      { col: 10, row: 9 },
    ],
    "down",
  );
  window.__coil.press("ArrowLeft");
  window.__coil.step(1); // head to (10,10): a body segment (not the tail) -> fatal
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("running into the body is fatal", snap.ended && snap.endReason === "dead", `ended=${snap.ended}`);

// --- API validation ------------------------------------------------------------
const apiErrors = await page.evaluate(() => {
  const out = {};
  const tries = {
    "step(-1)": () => window.__coil.step(-1),
    'step("3")': () => window.__coil.step("3"),
    "setSnake([])": () => window.__coil.setSnake([], "right"),
    "setSnake bad dir": () => window.__coil.setSnake([{ col: 5, row: 5 }], "sideways"),
    "setPellet bad": () => window.__coil.setPellet({ col: 1.5, row: 2 }),
    "setCombo bad": () => window.__coil.setCombo(NaN, 2),
    "setScore bad": () => window.__coil.setScore(-5),
  };
  for (const [name, fn] of Object.entries(tries)) {
    try {
      fn();
      out[name] = "NO ERROR";
    } catch (e) {
      out[name] = "ok";
    }
  }
  return out;
});
for (const [name, result] of Object.entries(apiErrors)) {
  check(`API rejects ${name}`, result === "ok", result);
}

// --- menu navigation via injected keys ------------------------------------------------------
await page.evaluate(() => {
  window.__coil.reset({ seed: 7 });
  window.__coil.press("ArrowDown");
});
snap = await page.evaluate(() => window.__coil.snapshot());
check("menu moves down to HOW TO PLAY", snap.menuIndex === 1);
await page.evaluate(() => window.__coil.press("Enter"));
snap = await page.evaluate(() => window.__coil.snapshot());
check("enter opens how-to-play", snap.screen === "howto");
await page.evaluate(() => window.__coil.press("Escape"));
snap = await page.evaluate(() => window.__coil.snapshot());
check("esc returns to title", snap.screen === "title");
await page.evaluate(() => window.__coil.press("Enter"));
snap = await page.evaluate(() => window.__coil.snapshot());
check("enter starts CLASSIC", snap.screen === "playing");

check("no page errors", errors.length === 0, errors.join(" | "));

for (const [status, name, detail] of results) {
  console.log(`${status}  ${name}${detail ? `  — ${detail}` : ""}`);
}
const failed = results.filter(([s]) => s === "FAIL").length;
console.log(failed === 0 ? `\nALL ${results.length} CHECKS PASSED` : `\n${failed} CHECKS FAILED`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
