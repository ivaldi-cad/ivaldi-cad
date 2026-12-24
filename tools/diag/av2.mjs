// Is it the page or my measuring? The same refused change, the same poll as size.mjs, with my hooks in the page or without them.
import { begin, pick, built, hook } from "./lib.mjs";
const hooked = process.argv[2] === "hooked", on = await begin(), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + " s", ...a);
try {
  const who = await on.browser.newContext({ viewport: { width: 1366, height: 768 } }), p = await who.newPage(); p.setDefaultTimeout(8000);
  if (hooked) await who.addInitScript(hook); else await who.addInitScript(() => { window.__m = { uploads: [], drawn: [], t0: null }; });
  let dead = false; p.on("crash", () => { dead = true; });
  await p.goto(`${on.url}?screen=old`); await built(p); await pick(p, "old", "Vanity Wall"); await p.getByRole("tab", { name: /^Parameters/ }).click();
  const box = p.locator("#param-H");
  for (const v of ["37", "38", "37", "38", "37"]) {
    if (dead) break; globalThis.AT = `${process.argv[2]} H ${v}`;
    await p.evaluate(() => { __m.uploads.length = 0; __m.drawn.length = 0; });
    await box.fill(v); await p.evaluate(() => { __m.t0 = performance.now(); }); await box.press("Enter");
    await p.waitForFunction(() => __m.uploads.some((u) => u[0] > __m.t0 && u[1] > 200) && performance.now() - __m.uploads.at(-1)[0] > 700 && !document.querySelector(".building")).catch((e) => say(v, e.message.split("\n")[0]));
  }
  say(process.argv[2], dead ? "CRASHED" : "lived");
} finally { await on.end(); }
