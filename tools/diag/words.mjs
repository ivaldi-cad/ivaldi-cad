// The third case of step S12 (GitHub, pull request 197, next.steps.browser.test.ts:60): a size is kept with Enter, and at once another one that
// cannot be read. Are the words said, and do they stay? The solver's answer to the first Enter is held back. words.mjs [ms, ms ...]
import { sketchTools, SCHEMA } from "@gerarden-cad/core";
import { begin, page, built } from "./lib.mjs";
const waits = process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [0, 50, 200, 1000], on = await begin();
try {
  for (const ms of waits) {
    const { who, p } = await page(on, { width: 1366, height: 768 }, "new"), item = `Words ${ms}`; p.setDefaultTimeout(8000);
    const size = (l) => p.locator(".floats").getByLabel(l, { exact: true }), use = (id) => p.locator(`.bar [data-tool="${id}"]`).click();
    const drawn = [sketchTools.rectangle({ kind: "sketch", name: "Plate outline", plane: "top", at: [0, 0, 0], points: {}, items: {} }, [0, 0], [6, 4]).sketch, { kind: "extrude", name: "Plate", sketch: "Plate outline", distance: 1 }];
    if (!await p.locator('[data-pane="panel"] input[type=file]').count()) await p.locator(".doc").click();
    await p.locator(".nx input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: item, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })) });
    await p.locator(".doc b", { hasText: item }).waitFor(); await built(p); await p.getByRole("button", { name: "Close Open and save" }).click();
    await use("plane"); await p.getByRole("button", { name: "Draw on the ground plane" }).press("Enter"); await p.locator(".tools.drawing").waitFor();
    await use("circle"); await size("Centre X").fill("20"); await size("Centre Y").fill("2"); await p.keyboard.press("Enter"); await size("Across").fill("1"); await p.keyboard.press("Enter");
    await p.keyboard.press("Escape"); await size("Place X").waitFor(); await size("Across").fill("3/4"); await p.keyboard.press("Enter"); await p.waitForTimeout(700); // all of before is answered
    await p.evaluate(() => {
      window.__w = []; const put = (what, x) => __w.push([Math.round(performance.now()), what, x]);
      let was = ""; new MutationObserver(() => { const t = document.querySelector(".nx .word")?.textContent ?? ""; if (t !== was) put("words", was = t); }).observe(document.querySelector(".nx .word"), { childList: true, characterData: true, subtree: true });
      addEventListener("keydown", (e) => put("key", `${e.key} in ${e.target.getAttribute("aria-label") ?? e.target.tagName}`), true);
      const f = window.fetch; window.fetch = async (...a) => { const mine = String(a[0]).includes("/api/solve"); if (mine) put("solver", "asked"); const r = await f(...a); if (mine) put("solver", "answered"); return r; };
    });
    if (ms) await p.route("**/api/solve", async (r) => { const got = await r.fetch(); await new Promise((ok) => setTimeout(ok, ms)); await r.fulfill({ response: got }); });
    await size("Place X").fill("4.5"); await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.querySelector('.floats [aria-label="Place X"]')?.value === "4-1/2");
    await size("Across").fill("about 2"); await p.keyboard.press("Enter"); await p.waitForTimeout(ms + 600);
    const { log, now, box } = await p.evaluate(() => ({ log: __w, now: document.querySelector(".nx .word").textContent, box: [document.querySelector('.floats [aria-label="Across"]').value, document.querySelector('.floats [aria-label="Across"]').getAttribute("aria-invalid")] })), t0 = log[0]?.[0] ?? 0;
    const said = log.some(([, w, x]) => w === "words" && /is not a size here/.test(x)), stays = /is not a size here/.test(now);
    console.log(`answer held ${ms} ms: ${said ? (stays ? "said, and it stays" : "SAID, THEN WIPED") : "NEVER SAID"} | the box now: "${box[0]}", marked wrong: ${box[1]}`);
    for (const [t, w, x] of log) console.log(`   ${String(t - t0).padStart(5)} ms  ${w}: ${x}`);
    await who.close();
  }
} finally { await on.end(); }
