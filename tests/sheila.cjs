// Run with Playwright and Chromium installed, against the local server or a deployed URL.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const url = process.argv[2] || "http://localhost:5173/sheila-platformer.html";

async function test(browser) {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  const state = () => page.evaluate(() => JSON.parse(render_game_to_text()));
  const step = ms => page.evaluate(ms => advanceTime(ms), ms);
  async function load() {
    await page.goto(url);
    await page.waitForSelector("#start-btn:enabled");
    await step(0);
    await page.keyboard.press("Enter");
    assert.equal((await state()).mode, "playing");
  }

  // Replay a route with ordinary inputs, including box and moving pillow landings.
  async function run(stop, jumps = [500, 935, 1020, 1320, 1405, 1760, 1845, 2240, 2590, 2675, 3045, 3530, 3620, 3945, 4300, 4390, 4770, 4850, 5100, 5490, 5810, 5900, 6210]) {
    return page.evaluate(({ stop, jumps }) => {
      function key(code, down) {
        window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code }));
      }
      function tap(code) {
        key(code, true);
        key(code, false);
      }
      key("ArrowRight", true);
      let lastX = 0;
      for (let i = 0; i < 1800; i++) {
        const s = JSON.parse(render_game_to_text());
        const p = s.player;
        if (p.x < lastX - 7) throw Error("Unexpected move backwards at " + lastX);
        lastX = p.x;
        if (p.x >= stop || s.mode !== "playing") break;
        if (p.x >= jumps[0]) {
          tap("Space");
          jumps.shift();
        }
        if (!p.scratchCooldown && s.visibleEnemies.some(e =>
          e.x - p.x < 66 && e.x >= p.x - 15 && Math.abs(e.y - p.y - 24) < 25)) tap("KeyB");
        advanceTime(1000 / 60);
      }
      key("ArrowRight", false);
      return JSON.parse(render_game_to_text());
    }, { stop, jumps });
  }

  await load();
  await run(730);
  await step(360);
  const before = await state();
  assert.equal(before.player.support, "table");
  await page.keyboard.press("p");
  await step(600);
  await page.click("#start-btn");
  assert.deepEqual(await state(), before);
  await page.keyboard.press("Space");
  await step(200);
  assert.ok((await state()).boxes[0].hit);
  await step(500);
  assert.equal((await state()).player.support, "table");
  await load();
  const mid = await run(3450);
  assert.equal(mid.checkpoint, true);
  assert.equal((await run(4200, [])).mode, "lost");
  await page.click("#start-btn");
  assert.equal((await state()).player.support, "rug");
  assert.equal((await state()).player.health, 3);
  await load();
  const win = await run(6600);
  assert.equal(win.mode, "win");
  assert.ok(win.treats > 0 && win.score > 0 && win.bestTime > 0);
  await page.keyboard.press("r");
  const reset = await state();
  assert.equal(reset.score, 0);
  assert.equal(reset.checkpoint, false);
  assert.equal(reset.bestScore, win.score);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.reload();
  await page.waitForSelector("#start-btn:enabled");
  await step(0);
  assert.equal((await state()).bestScore, win.score);
  assert.equal(await page.locator(".touch-controls").isVisible(), false);
  await page.tap("#start-btn");
  for (const key of ["jump", "jump", "scratch"]) {
    await page.tap("#touch-" + key);
    await step(100);
  }
  const mobile = await state();
  assert.equal(mobile.player.jumpsUsed, 2);
  assert.ok(mobile.player.scratching);
  await page.tap("#pause-btn");
  assert.equal((await state()).mode, "paused");
  await page.tap("#start-btn");
  assert.deepEqual(await state(), mobile);
  assert.deepEqual(errors, []);
  console.log("Passed", url, win.score, win.elapsed);
}

(async () => {
  const browser = await chromium.launch();
  try {
    await test(browser);
  } finally {
    await browser.close();
  }
})();
