// The cause of the Enter that does not come back (step S12), with the time of the key set on purpose and one thing changed in each case.
// The page is "frozen" when it answers no question for 3 s. cause.mjs [case, case ...]
import { sketchTools, SCHEMA } from "@gerarden-cad/core";
import { begin, page, built } from "./lib.mjs";
const limit = (ms, work) => Promise.race([work.then((v) => v ?? "came back", (e) => `error: ${e.message.split("\n")[0]}`), new Promise((ok) => setTimeout(() => ok("FROZEN"), ms))]);
const CASES = {
  "1 trip, saved, Enter at once": { trip: true, save: true, wait: 0 },
  "2 trip, not saved, Enter at once": { trip: true, save: false, wait: 0 },
  "3 trip, saved, Enter 150 ms later": { trip: true, save: true, wait: 150 },
  "4 trip, not saved, Enter 150 ms later": { trip: true, save: false, wait: 150 },
  "5 no trip, Enter": { wait: 0 },
  "6 no trip, Enter and Delete at once": { wait: 0, then: "Delete" },
  "7 no trip, a rectangle's width typed, effects on time": { rect: true },
  "8 no trip, a rectangle's width typed, effects 300 ms late": { rect: true, slow: true },
};
const only = process.argv.slice(2), on = await begin();
try {
  for (const [name, v] of Object.entries(CASES)) {
    if (only.length && !only.includes(name[0])) continue;
    const { who, p } = await page(on, { width: 1366, height: 768 }, "new"), item = `Cause ${name[0]} ${Date.now() % 1e6}`; p.setDefaultTimeout(8000);
    let asked = 0; p.on("request", (r) => { if (r.url().endsWith("/api/solve")) asked++; });
    const size = (l) => p.locator(".floats").getByLabel(l, { exact: true }), use = (id) => p.locator(`.bar [data-tool="${id}"]`).click();
    const drawn = [sketchTools.rectangle({ kind: "sketch", name: "Plate outline", plane: "top", at: [0, 0, 0], points: {}, items: {} }, [0, 0], [6, 4]).sketch, { kind: "extrude", name: "Plate", sketch: "Plate outline", distance: 1 }];
    if (!await p.locator('[data-pane="panel"] input[type=file]').count()) await p.locator(".doc").click();
    await p.locator(".nx input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: item, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })) });
    await p.locator(".doc b", { hasText: item }).waitFor(); await built(p); await p.getByRole("button", { name: "Close Open and save" }).click();
    const outline = async () => { await p.locator('.rule [data-step="Plate outline"]').dblclick(); await p.locator(".tools .st").getByText(/loose/).waitFor(); await use("lock"); await p.locator(".tools .st").getByText("Sizes set").waitFor(); };
    await outline(); let act;
    if (v.rect) {
      await p.waitForTimeout(500); // everything of before is done
      // A slow computer: what Preact does after a frame (a frame, or 35 ms, then a timer) comes 300 ms late; the solver's answer does not.
      if (v.slow) await p.evaluate(() => { const raf = requestAnimationFrame.bind(window), st = setTimeout.bind(window); window.requestAnimationFrame = (f) => raf(() => st(() => f(performance.now()), 300)); window.setTimeout = (f, ms, ...a) => st(f, ms === 35 ? 335 : ms, ...a); });
      await size("Width").fill("7"); act = p.evaluate(() => { document.querySelector('.floats [aria-label="Width"]').dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
    } else {
      await use("finish"); await use("plane"); await p.getByRole("button", { name: "Draw on the ground plane" }).press("Enter"); await p.locator(".tools.drawing").waitFor();
      await use("circle"); await size("Centre X").fill("20"); await size("Centre Y").fill("2"); await p.keyboard.press("Enter"); await size("Across").waitFor(); await size("Across").fill("1-1/2"); await p.waitForTimeout(500);
      if (v.trip) await use("oldscreen"), await p.locator(".app:not(.next)").waitFor();
      if (v.save) {
        await p.getByRole("tab", { name: /^Parameters/ }).click(); await p.getByLabel("Your name").fill("Test"); await p.getByLabel("Why").fill("Half way");
        const [r] = await Promise.all([p.waitForResponse("**/api/save"), p.getByRole("button", { name: /^Save as/ }).click()]), a = await r.json(); if (!a.ok) throw new Error(a.refusal); await p.getByText("No changes").first().waitFor();
      }
      await p.waitForTimeout(500);
      act = p.evaluate(async (v) => {
        const box = () => document.querySelector('.floats [aria-label="Across"]'), key = (at, k) => at.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
        // An observer is called in the same turn as the redraw that brought the box: what Preact runs after a frame has not run yet.
        if (v.trip) await new Promise((ok) => { const o = new MutationObserver(() => { if (box()) { o.disconnect(); ok(); } }); o.observe(document.body, { childList: true, subtree: true }); [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Try the new screen").click(); });
        if (v.wait) await new Promise((ok) => setTimeout(ok, v.wait));
        key(box(), "Enter"); if (!v.then) return;
        for (let i = 0; i < 1000 && box(); i++) await null; key(document.body, v.then);
      }, v);
    }
    const before = asked, one = await limit(3000, act); await new Promise((ok) => setTimeout(ok, 700)); const two = await limit(3000, p.evaluate(() => `${document.querySelectorAll(".over .shape.closed").length} shapes, ${document.querySelector(".tools .st")?.textContent}`));
    console.log(`${name}: ${one === "FROZEN" || two === "FROZEN" ? "FROZEN" : "fine"} | the key: ${one} | after: ${two} | questions to the solver since: ${asked - before}`);
    await limit(4000, who.close());
  }
} finally { await limit(5000, on.end()); process.exit(); }
