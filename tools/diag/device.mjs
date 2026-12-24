import { begin, page, device, pick } from "./lib.mjs";
const on = await begin();
try {
  console.log("server pid", on.server.pid, on.url);
  for (const s of ["new", "old"]) {
    const { who, p } = await page(on, { width: 1366, height: 768 }, s);
    console.log(s, await device(p), await p.evaluate(() => navigator.userAgent.match(/(Headless)?Chrome\/\d+/)[0]));
    for (const n of ["Bed King", "Conference", "Vanity Wall"]) { await pick(p, s, n); console.log(s, n, await p.evaluate(() => ({ calls: __m.calls, tris: __m.tris, buffers: __m.buffers, shown: document.querySelector(".view").dataset.shown }))); await p.screenshot({ path: `out/gpu/${s}-${n.replace(/ /g, "")}.png` }); }
    await who.close();
  }
} finally { await on.end(); }
