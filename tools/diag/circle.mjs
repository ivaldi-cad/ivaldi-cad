// A circle finished with Enter in its "Across" box, fifty times: mode "plain" in one sketch, mode "trip" after a trip to the old screen and a save each time.
import fs from "node:fs";
import { sketchTools, SCHEMA } from "@gerarden-cad/core";
import { begin, page, built, middleOf } from "./lib.mjs";
// WATCH=1: the page's debugger on, and a pause to read the stack after 1 s. This is the one that ran when Enter stuck. Its pause can itself hold the page.
// WATCH=2: debugger off; every key and focus event and every frame is written down, and read twice after 1 s; the stack only if the page does not answer.
// WATCH=3: as 2 with the debugger on, as in the run that stuck, but never paused. Never run yet; the one to hunt with.
const WATCH = process.env.WATCH ?? "3"; if (!["1", "2", "3"].includes(WATCH)) throw new Error("WATCH is 1, 2 or 3");
const [mode, N = "50"] = process.argv.slice(2), SLOW = 1000;
const on = await begin(), took = [], late = [];
try {
  const { who, p } = await page(on, { width: 1366, height: 768 }, "new"), item = `Circles ${mode} ${Date.now() % 1e6}`;
  const cdp = await who.newCDPSession(p); const watch2 = WATCH === "1" ? null : await who.newCDPSession(p); if (WATCH !== "2") await cdp.send("Debugger.enable");
  if (WATCH !== "1") await p.evaluate(() => { window.__ev = []; const lab = (e) => e?.getAttribute?.("aria-label") ?? e?.tagName ?? String(e); for (const k of ["keydown", "keyup", "focusin", "focusout", "blur"]) addEventListener(k, (e) => __ev.push([Math.round(performance.now()), k, e.key ?? "", lab(e.target)]), true); window.__beat = 0; const go = () => { __beat = performance.now(); requestAnimationFrame(go); }; go(); });
  const size = (l) => p.locator(".floats").getByLabel(l, { exact: true }), use = (id) => p.locator(`.bar [data-tool="${id}"]`).click();
  const drawn = [sketchTools.rectangle({ kind: "sketch", name: "Plate outline", plane: "top", at: [0, 0, 0], points: {}, items: {} }, [0, 0], [6, 4]).sketch, { kind: "extrude", name: "Plate", sketch: "Plate outline", distance: 1 }];
  await p.locator(".doc").click();
  await p.locator(".nx input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: item, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })) });
  await p.locator(".doc b", { hasText: item }).waitFor(); await built(p);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await p.locator('.rule [data-step="Plate outline"]').dblclick(); await p.locator(".tools .st").getByText(/loose/).waitFor(); await use("lock"); await p.locator(".tools .st").getByText("Sizes set").waitFor(); await use("finish");
  await use("plane"); await p.getByRole("button", { name: "Draw on the ground plane" }).press("Enter"); await p.locator(".tools.drawing").waitFor();
  const circles = () => p.locator(".over .shape.closed").count();
  p.setDefaultTimeout(8000);
  for (let i = 0; i < +N; i++) {
    globalThis.AT = `circle ${i + 1}`;
    if (!await size("Centre X").count()) await use("circle");
    await size("Centre X").fill(String(20 + (i % 10) * 3)); await size("Centre Y").fill(String(2 + Math.floor(i / 10) * 3)); await p.keyboard.press("Enter");
    await size("Across").waitFor(); await size("Across").fill("1-1/2");
    const lock = p.locator('.bar [data-tool="lock"]'); if (await lock.isEnabled()) await lock.click();
    await p.locator(".tools .st").getByText("Sizes set").waitFor().catch(() => late.push({ i, what: "sizes set never came" }));
    if (mode === "trip") {
      await use("oldscreen"); await p.locator(".app:not(.next)").waitFor();
      await p.getByRole("tab", { name: /^Parameters/ }).click();
      await p.getByLabel("Your name").fill("Test"); await p.getByLabel("Why").fill("Half way");
      const save = p.getByRole("button", { name: /^Save as/ });
      const [saved] = await Promise.all([p.waitForResponse("**/api/save"), save.click()]), a = await saved.json(); if (!a.ok) { late.push({ i, what: `save refused: ${a.refusal}` }); }
      await p.getByText("No changes").first().waitFor({ timeout: 6000 }).catch(async (e) => { console.log("AFTER SAVE", i, JSON.stringify(a).slice(0, 300), await p.locator("aside").first().innerText().then((t) => t.slice(-500))); await p.screenshot({ path: "out/gpu/save-stuck.png" }); throw e; });
      await p.getByRole("button", { name: "Try the new screen" }).click(); await size("Across").waitFor();
    }
    const n = await circles(), t = performance.now();
    await p.evaluate(() => { window.__ev0 = Math.round(performance.now()); }); let back = false; const press = size("Across").press("Enter").then(() => { back = true; });
    const slow = setTimeout(async () => { // the press has not come back: what is the page doing?
      if (WATCH === "1") {
        const stack = new Promise((ok) => cdp.once("Debugger.paused", (e) => ok(e.callFrames.slice(0, 12).map((f) => `${f.functionName || "?"}:${f.location.lineNumber}:${f.location.columnNumber}`))));
        cdp.send("Debugger.pause").catch(() => {}); const s = await Promise.race([stack, new Promise((ok) => setTimeout(() => ok("idle, no script ran in 2 s"), 2000))]);
        late.push({ i, what: "Enter not back in 1 s", back, stack: s }); console.log("LATE", JSON.stringify(late.at(-1), null, 1)); // printed at once: the run that stuck kept it to the end and lost it
        await cdp.send("Debugger.resume").catch(() => {}); return;
      }
      const ask = (what) => Promise.race([watch2.send("Runtime.evaluate", { expression: what, returnByValue: true }).then((r) => r.result.value), new Promise((ok) => setTimeout(() => ok("NO ANSWER in 2 s: the page is busy or stopped"), 2000))]);
      const look = () => ask(`JSON.stringify({ now: Math.round(performance.now()), lastFrame: Math.round(__beat), hasFocus: document.hasFocus(), visible: document.visibilityState, active: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName, stage: document.querySelector(".floats")?.dataset.stage, circles: document.querySelectorAll(".over .shape.closed").length, word: document.querySelector(".nx .word")?.textContent, ev: __ev.slice(-12) })`);
      const before = await ask("__ev0"); const one = await look(); await new Promise((ok) => setTimeout(ok, 2000)); const two = await look();
      let stack = "not asked"; if (WATCH === "2" && /NO ANSWER/.test(String(one))) { await watch2.send("Debugger.enable").catch(() => {}); const got = new Promise((ok) => watch2.once("Debugger.paused", (e) => ok(e.callFrames.slice(0, 10).map((f) => `${f.functionName || "?"}:${f.location.lineNumber}:${f.location.columnNumber}`)))); watch2.send("Debugger.pause").catch(() => {}); stack = await Promise.race([got, new Promise((ok) => setTimeout(() => ok("no script ran"), 2000))]); }
      late.push({ i, back, circlesBefore: n, before, one, two, stack }); console.log("LATE", JSON.stringify(late.at(-1), null, 1)); await p.screenshot({ path: "out/gpu/late.png", timeout: 3000 }).catch((e) => console.log("no picture:", e.message.split("\n")[0]));
    }, SLOW);
    await press.catch(async (e) => { console.log("STUCK at circle", i + 1, "of", N, "after", Math.round(performance.now() - t), "ms"); await new Promise((ok) => setTimeout(ok, 8000)); throw e; }); // the 8 s: the look at a page that does not answer takes longer than the press, and must be printed before the browser closes
    const pressed = performance.now() - t;
    await p.waitForFunction((n) => document.querySelector('.floats[data-stage="starts"], .floats[data-stage="rests"]') && document.querySelectorAll(".over .shape.closed").length >= n, n); clearTimeout(slow);
    took.push([Math.round(pressed), Math.round(performance.now() - t)]);
  }
  const [a, b] = [0, 1].map((k) => took.map((x) => x[k]));
  console.log(mode, "done", took.length, "| Enter came back, ms: middle", middleOf(a), "worst", Math.max(...a), "| circle there, ms: middle", middleOf(b), "worst", Math.max(...b), "| first five", b.slice(0, 5).join(" "), "last five", b.slice(-5).join(" "));
  console.log("late or refused:", JSON.stringify(late));
  fs.writeFileSync(`out/gpu/circle-${mode}.json`, JSON.stringify({ took, late })); await p.screenshot({ path: `out/gpu/circle-${mode}.png` });
} finally { await on.end(); }
