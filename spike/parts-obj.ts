// OBJ of a built design for a quick shaded preview (inches, Z up): one object
// per part, from the part model itself (true tube walls, true angle L, plates,
// straps, wood). Mitres are not cut. Not the Phase 4 studio.
// node spike/parts-obj.ts <template id> '<params json>' <out.obj>
import fs from "node:fs";
import { TEMPLATES, toWorld, stock, localSize, type Part, type Vec3 } from "../packages/core/src/index.ts";

const [, , template, paramsJson, out] = process.argv;
const t = TEMPLATES[template!];
if (!t || !out) throw new Error("usage: node spike/parts-obj.ts <template> '<params>' <out.obj>");
const { parts } = t(JSON.parse(paramsJson!));

type Geo = Exclude<Part, { shape: "item" }>;
/** Local boxes [x0,x1,y0,y1,z0,z1] that make up a part. */
function boxes(p: Geo): number[][] {
  const [a, b, c] = localSize(p);
  const s = stock(p.stock);
  if (p.shape === "linear" && s.kind === "tube") {
    const w = s.wall;
    return [[0, a, 0, b, 0, w], [0, a, 0, b, c - w, c], [0, a, 0, w, w, c - w], [0, a, b - w, b, w, c - w]];
  }
  if (p.shape === "linear" && s.kind === "angle") return [[0, a, 0, b, 0, s.t], [0, a, 0, s.t, s.t, c]];
  return [[0, a, 0, b, 0, c]];
}

const lines = ["# Gerarden CAD preview, inches, Z up"];
let base = 1;
for (const p of parts.filter((x): x is Geo => x.shape !== "item")) {
  const mtl = p.stock.startsWith("walnut") ? "walnut" : p.stock.startsWith("pine") ? "wood" : "steel";
  lines.push(`o ${`${p.assembly} / ${p.name}`.replace(/\s+/g, "_")}`, `usemtl ${mtl}`);
  for (const [x0, x1, y0, y1, z0, z1] of boxes(p)) {
    for (const x of [x0!, x1!]) for (const y of [y0!, y1!]) for (const z of [z0!, z1!]) {
      const w: Vec3 = toWorld(p.place, [x, y, z]);
      lines.push(`v ${w[0]} ${w[1]} ${w[2]}`);
    }
    // corners: index = 4*ix + 2*iy + iz
    const q = (i: number, j: number, k: number, l: number) => lines.push(`f ${base + i} ${base + j} ${base + k} ${base + l}`);
    q(0, 1, 3, 2); q(4, 6, 7, 5); q(0, 4, 5, 1); q(2, 3, 7, 6); q(0, 2, 6, 4); q(1, 5, 7, 3);
    base += 8;
  }
}
fs.writeFileSync(out, lines.join("\n") + "\n");
console.log(`wrote ${out}: ${parts.length} parts`);
