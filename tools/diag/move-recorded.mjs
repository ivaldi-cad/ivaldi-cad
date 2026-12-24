import fs from "node:fs";
import { begin, page, pick, middleOf } from "./lib.mjs";
const [W, H, ...names] = process.argv.slice(2);
const on = await begin(), rows = [];
const SECS = 5;
try {
  for (const s of ["new", "old"]) {
    const { who, p } = await page(on, { width: +W, height: +H }, s);
    for (const n of names) {
      await pick(p, s, n);
      const r = await p.locator(".view canvas").first().boundingBox();
      const c = { x: r.x + r.width * (s === "new" ? 0.5 : 0.5), y: r.y + r.height * 0.5 };
      const R = Math.min(r.width, r.height) * 0.22;
      for (const what of ["turn", "slide", "zoom"]) {
        await p.mouse.move(c.x, c.y);
        const button = s === "new" ? "middle" : what === "turn" ? "left" : "right";
        await on.browser.startTracing(p, { categories: ["disabled-by-default-devtools.timeline"] });
        if (what === "turn" && s === "new") await p.keyboard.down("Shift");
        if (what !== "zoom") await p.mouse.down({ button });
        const t0 = await p.evaluate(() => { __m.drawn.length = 0; __m.uploads.length = 0; return performance.now(); });
        let i = 0;
        if (what === 'zoom') i = await p.evaluate(([x, y, ms]) => new Promise((ok) => { const c = document.querySelector('.view canvas'), t = performance.now(); let n = 0; const go = () => { if (performance.now() - t > ms) return ok(n); c.dispatchEvent(new WheelEvent('wheel', { deltaY: Math.floor(n++ / 40) % 2 ? 120 : -120, clientX: x, clientY: y, bubbles: true, cancelable: true })); requestAnimationFrame(go); }; requestAnimationFrame(go); }), [c.x, c.y, SECS * 1000]);
        const till = Date.now() + (what === 'zoom' ? 0 : SECS * 1000);
        while (Date.now() < till) {
          const a = (Date.now() + SECS * 1000 - till) / 1000 * Math.PI; // half a round a second
          await p.mouse.move(c.x + R * Math.sin(a), c.y + R * 0.6 * Math.sin(2 * a));
          i++;
        }
        const m = await p.evaluate(() => ({ drawn: [...__m.drawn], calls: __m.calls, tris: __m.tris }));
        if (what === "slide" && s === "new") await p.screenshot({ path: `out/gpu/mid-${W}-${n.replace(/ /g, "")}.png` });
        if (what !== "zoom") await p.mouse.up({ button });
        if (what === "turn" && s === "new") await p.keyboard.up("Shift");
        const es = JSON.parse((await on.browser.stopTracing()).toString()).traceEvents;
        const main = new Set(es.filter((e) => e.name === "thread_name" && e.args.name === "CrRendererMain").map((e) => `${e.pid}:${e.tid}`));
        const tasks = es.filter((e) => e.name === "RunTask" && main.has(`${e.pid}:${e.tid}`) && e.dur).map((e) => e.dur / 1000);
        const gaps = m.drawn.slice(1).map((t, k) => t - m.drawn[k]);
        rows.push({ size: `${W}x${H}`, screen: s, design: n, what, inputs: i, frames: gaps.length, middle: +middleOf(gaps).toFixed(1), worst: +Math.max(...gaps).toFixed(1), over33: gaps.filter((g) => g > 33.4).length, longest: +Math.max(...tasks).toFixed(1), busyPct: Math.round(tasks.reduce((a, b) => a + b, 0) / (SECS * 10)), calls: m.calls, tris: m.tris });
        await p.waitForTimeout(400);
      }
    }
    await who.close();
  }
} finally { await on.end(); }
console.table(rows);
fs.appendFileSync("out/gpu/move.jsonl", rows.map((r) => JSON.stringify(r) + "\n").join(""));
// move.mjs exactly as it ran in crashes 1 to 3 (WHAT-HAPPENED.txt); this note is at the end so that the line numbers in the errors still fit.
// Its recording needs about 100 s for one design on the PC's 240 frames a second: give it no shorter limit than 300 s.
