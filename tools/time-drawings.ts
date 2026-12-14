// Times a full shop drawing set for every design the app opens, step by step, so the slow step is a number
// (14 Dec 2026, Dave: "shop drawings at lightning speed"). node tools/time-drawings.ts
import { buildDesign } from "../packages/core/src/index.ts";
import { initKernel, solids } from "../packages/brep/src/index.ts";
import { hasShopSet, renderCover, shopDrawingSet } from "../packages/drawings/src/index.ts";
import { designs } from "../packages/server/src/server.ts";

const ms = (t: number) => Math.round(performance.now() - t);
let t = performance.now();
await initKernel();
console.log(`kernel load (once): ${ms(t)} ms`);
console.log("| Design | Parts | build | solids | cover | set (with solids, cover given) | total |\n|---|---|---|---|---|---|---|");
for (const { name, design } of designs()) {
  const d = design as Parameters<typeof buildDesign>[0];
  if (!hasShopSet(d.template)) continue;
  const T = performance.now();
  t = performance.now(); const b = buildDesign(d); const a = ms(t);
  t = performance.now(); solids(b.parts); const s = ms(t);
  t = performance.now(); const cover = await renderCover(d); const c = ms(t);
  t = performance.now(); let p: number | string; try { await shopDrawingSet(d, { drawn: "Timing", date: "12/14/2026", cover }); p = ms(t); } catch (e) { p = `FAILS: ${(e as Error).message.slice(0, 60)}`; }
  console.log(`| ${name} | ${b.parts.length} | ${a} | ${s} | ${c} | ${p} | ${ms(T)} |`);
}
