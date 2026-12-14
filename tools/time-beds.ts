// Times the engine on the real bed templates (Phase 2: re-time on real parts,
// build each solid once). Writes docs/phase2/timing.md.
// node tools/time-beds.ts [power note]
import fs from "node:fs";
import path from "node:path";
import { bedPlatform, buildDesign, type Part } from "../packages/core/src/index.ts";
import { isSolid, mesh, runChecks } from "../packages/geom/src/index.ts";
import { initKernel, solids, step } from "../packages/brep/src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const picket = (f: string) => { const d = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds", f), "utf8")); return { parts: buildDesign(d).parts, template: d.template as string }; };
const BEDS: [string, () => { parts: Part[]; template: string }][] = [
  ["Picket king (Codey v1 r2)", () => picket("codey-king-v1r2.design.json")],
  ["Picket queen (Codey v1 r2)", () => picket("codey-queen-v1r2.design.json")],
  ["Platform king", () => ({ parts: bedPlatform.build({ size: "king", finish: "black-matte" }).parts, template: bedPlatform.ID })],
  ["Platform queen", () => ({ parts: bedPlatform.build({ size: "queen", finish: "black-matte" }).parts, template: bedPlatform.ID })],
];
const ms = (t: number) => (performance.now() - t).toFixed(0);
let t = performance.now();
await initKernel();
const rows = [`Kernel load (once): ${ms(t)} ms. Drawings (hidden-line views) come in Phase 3 and the vanity wall in Phase 5; each will be timed here when it exists.`];
const table = ["| Bed | Parts | Part model | Screen meshes | All checks | Exact solids | STEP | Peak memory |", "|---|---|---|---|---|---|---|---|"];
for (const [name, make] of BEDS) {
  t = performance.now(); const { parts, template } = make(); const a = ms(t);
  t = performance.now(); parts.filter(isSolid).map(mesh); const b = ms(t);
  t = performance.now(); runChecks(parts, { template }); const c = ms(t);
  t = performance.now(); const built = solids(parts); const d = ms(t);
  t = performance.now(); await step(built).text(); const e = ms(t);
  table.push(`| ${name} | ${parts.length} | ${a} ms | ${b} ms | ${c} ms | ${d} ms | ${e} ms | ${(process.memoryUsage().rss / 2 ** 20).toFixed(0)} MB |`);
}
const note = process.argv[2] ?? "power not recorded";
const out = [`# Engine timing on the beds (${new Date().toISOString().slice(0, 10)})`, "",
  `Office PC (i7-10750H, 16 GB), Node ${process.version}, ${note}. One run, one solid per part, built once. Limit for the vanity wall (Phase 0): 30 s and 2 GB.`, "",
  ...rows, "", ...table, ""].join("\n");
fs.mkdirSync(path.join(ROOT, "docs/phase2"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "docs/phase2/timing.md"), out);
console.log(out);
