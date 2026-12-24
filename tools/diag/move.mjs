import fs from "node:fs";
import { begin, page, pick, middleOf } from "./lib.mjs";
const [W, H, ...names] = process.argv.slice(2), TRACE = process.env.TRACE === "1";
const on = await begin(), rows = [], SECS = 5;
const crash = (p, where) => p.on("crash", async () => { console.log("PAGE CRASHED", where()); setTimeout(() => process.exit(3), 3000).unref(); await on.end().catch(() => {}); process.exit(3); });
try {
  for (const s of ["new", "old"]) {
    const { who, p } = await page(on, { width: +W, height: +H }, s); let at = ""; crash(p, () => `${s} ${at} ${TRACE ? "traced" : "untraced"}`);
    await p.evaluate(() => { __m.long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => __m.long.push([e.startTime, e.duration]))).observe({ type: "longtask", buffered: false }); });
    for (const n of names) {
      await pick(p, s, n);
      const r = await p.locator(".view canvas").first().boundingBox(), c = { x: r.x + r.width / 2, y: r.y + r.height / 2 }, R = Math.min(r.width, r.height) * 0.22;
      for (const what of ["turn", "slide", "zoom"]) {
        at = globalThis.AT = `${s} ${n} ${what}`; await p.mouse.move(c.x, c.y);
        const button = s === "new" ? "middle" : what === "turn" ? "left" : "right";
        if (TRACE) await on.browser.startTracing(p, { categories: ["disabled-by-default-devtools.timeline"] });
        if (what === "turn" && s === "new") await p.keyboard.down("Shift");
        if (what !== "zoom") await p.mouse.down({ button });
        await p.evaluate(() => { __m.drawn.length = 0; __m.long.length = 0; }); let i = 0;
        if (what === "zoom") i = await p.evaluate(([x, y, ms]) => new Promise((ok) => { const c = document.querySelector(".view canvas"), t = performance.now(); let n = 0; const go = () => { if (performance.now() - t > ms) return ok(n); c.dispatchEvent(new WheelEvent("wheel", { deltaY: Math.floor(n++ / 40) % 2 ? 120 : -120, clientX: x, clientY: y, bubbles: true, cancelable: true })); requestAnimationFrame(go); }; requestAnimationFrame(go); }), [c.x, c.y, SECS * 1000]);
        else for (const t = Date.now(); Date.now() < t + SECS * 1000; i++) { const a = (Date.now() - t) / 1000 * Math.PI; await p.mouse.move(c.x + R * Math.sin(a), c.y + R * 0.6 * Math.sin(2 * a)); }
        const m = await p.evaluate(() => ({ drawn: [...__m.drawn], long: __m.long.map((x) => x[1]), calls: __m.calls, tris: __m.tris }));
        if (what !== "zoom") await p.mouse.up({ button });
        if (what === "turn" && s === "new") await p.keyboard.up("Shift");
        if (TRACE) await on.browser.stopTracing();
        const gaps = m.drawn.slice(1).map((t, k) => t - m.drawn[k]);
        rows.push({ size: `${W}x${H}`, design: n, what, screen: s, frames: gaps.length, middle: +middleOf(gaps).toFixed(1), worst: +Math.max(...gaps).toFixed(1), over17: gaps.filter((g) => g > 17).length, stopsOver50: m.long.length, longestStop: Math.max(0, ...m.long), calls: m.calls, tris: m.tris });
        await p.waitForTimeout(300);
      }
    }
    at = "closing"; await who.close();
  }
} finally { await on.end(); }
console.table(rows);
if (!TRACE) fs.appendFileSync("out/gpu/move.jsonl", rows.map((r) => JSON.stringify(r) + "\n").join(""));
