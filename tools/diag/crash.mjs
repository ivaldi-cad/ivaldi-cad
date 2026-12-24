import { begin, page, pick, middleOf } from "./lib.mjs";
const on = await begin();
const bcdp = await on.browser.newBrowserCDPSession();
const zoom = (p, ms, every) => p.evaluate(([ms, every]) => new Promise((ok) => { const c = document.querySelector(".view canvas"), r = c.getBoundingClientRect(), t = performance.now(); let n = 0; __m.drawn.length = 0; const go = () => { if (performance.now() - t > ms) return ok({ n, drawn: __m.drawn.length, heap: performance.memory?.usedJSHeapSize }); c.dispatchEvent(new WheelEvent("wheel", { deltaY: Math.floor(n++ / every) % 2 ? 120 : -120, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true })); requestAnimationFrame(go); }; requestAnimationFrame(go); }), [ms, every]);
try {
  for (const [s, trace] of [["old", false], ["new", false], ["old", true], ["new", true]]) {
    const { who, p } = await page(on, { width: 1366, height: 768 }, s);
    let crashed = false; p.on("crash", () => { crashed = true; });
    await pick(p, s, "Bed King");
    if (trace) await on.browser.startTracing(p, { categories: ["disabled-by-default-devtools.timeline"] });
    try { console.log(s, trace ? "traced" : "plain", JSON.stringify(await Promise.race([zoom(p, 4000, 40), new Promise((_, no) => setTimeout(() => no(new Error("no answer in 9 s")), 9000))]))); } catch (e) { console.log(s, trace ? "traced" : "plain", "FAILED", e.message.split("\n")[0], "crashed:", crashed); }
    if (trace) { try { const b = await on.browser.stopTracing(); console.log("trace MB", (b.length / 1e6).toFixed(1)); } catch (e) { console.log("trace FAILED", e.message.split("\n")[0], "crashed:", crashed); } }
    await who.close().catch(() => {});
  }
} finally { await on.end(); }
