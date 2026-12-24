import { begin, page, pick, built } from "./lib.mjs";
const on = await begin(), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + " s", ...a);
try {
  for (const [name, poll] of [["no polling", false], ["polling each frame", true]]) {
    const { who, p } = await page(on, { width: 1366, height: 768 }, "old"); p.setDefaultTimeout(5000); p.on("dialog", (d) => void d.accept());
    let dead = false; p.on("crash", () => { dead = true; say("page crashed:", name, globalThis.AT); });
    await pick(p, "old", "Vanity Wall"); await p.getByRole("tab", { name: /^Parameters/ }).click();
    const box = p.locator("#param-H"); say(name, "H is", await box.inputValue());
    for (const v of ["37", "38", "37", "38"]) {
      if (dead) break;
      globalThis.AT = `H ${v}`; await box.fill(v); await box.press("Enter");
      if (poll) await p.waitForFunction(() => window.never, null, { timeout: 5000 }).catch(() => {}); else await new Promise((ok) => setTimeout(ok, 2500));
      if (!dead) say("H", v, "| refused:", JSON.stringify((await p.locator(".refusal").allTextContents()).map((x) => x.slice(0, 160))), "| shown", await p.locator(".view").getAttribute("data-shown"));
    }
    await who.close().catch(() => {});
  }
} finally { await on.end(); }
