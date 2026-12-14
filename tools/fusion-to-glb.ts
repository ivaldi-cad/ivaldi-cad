// Turns a Fusion model, exported body by body (bodies.json: name, component,
// appearance, triangle mesh in inches), into a GLB our render pipeline takes:
// each Fusion appearance mapped to one house look (packages/render fusion.ts),
// the model moved into our frame, and the job (customer, item, version, side,
// framing box) written into the file so tools/render.ts can render it. For
// render tests against Fusion's own pictures only (HANDOFF 4.5e): never a
// golden, and the geometry is Fusion's, unchanged.
// Usage: node tools/fusion-to-glb.ts <bodies.json> --customer <name> --item <item> --version <v> --y0 head|foot
//          --side front|back --frame WxDxH [--out file.glb]
import fs from "node:fs";
import path from "node:path";
import { LOOKS } from "@gerarden-cad/geom";
import { convertFusion, glbBounds, meshGlb, parseFrameSize, type FusionExport, type FusionY0, type Side } from "@gerarden-cad/render";

const USAGE = "Usage: node tools/fusion-to-glb.ts <bodies.json> --customer <name> --item <item> --version <v> --y0 head|foot --side front|back --frame WxDxH [--out file.glb]";
const args = process.argv.slice(2);
const flags: Record<string, string> = {};
const files: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (a.startsWith("--")) {
    const v = args[++i];
    if (v === undefined) { console.error(`${a} needs a value.\n${USAGE}`); process.exit(2); }
    flags[a.slice(2)] = v;
  } else files.push(a);
}
const need = ["customer", "item", "version", "y0", "side", "frame"];
const unknown = Object.keys(flags).filter((k) => ![...need, "out"].includes(k));
const missing = need.filter((k) => !flags[k]);
if (files.length !== 1 || unknown.length || missing.length) {
  console.error((unknown.length ? `Unknown option --${unknown[0]}.\n` : missing.length ? `Missing --${missing.join(", --")}.\n` : "") + USAGE);
  process.exit(2);
}
const y0 = flags.y0 as FusionY0, side = flags.side as Side;
if (!["head", "foot"].includes(y0) || !["front", "back"].includes(side)) { console.error(`--y0 is head or foot, --side front or back.\n${USAGE}`); process.exit(2); }

try {
  const frame = parseFrameSize(flags.frame!);
  const file = files[0]!;
  const src = JSON.parse(fs.readFileSync(file, "utf8")) as FusionExport;
  const c = convertFusion(src, y0, Object.keys(LOOKS));
  const name = `${flags.customer} - ${flags.item} ${flags.version}`;
  const bytes = meshGlb(c.meshes, name, LOOKS, {
    customer: flags.customer, item: flags.item, version: flags.version, side, frame,
    source: { program: "Autodesk Fusion", document: src.document, fusionVersion: src.fusionVersion, exported: src.exported },
    mapping: c.mapping, leftOut: c.leftOut, ...(c.mattress ? { mattress: c.mattress } : {}),
    note: "Render test only, never a golden: Fusion's geometry unchanged, turned into our frame, with house looks.",
  });
  const out = path.resolve(flags.out ?? path.join(path.dirname(path.dirname(path.resolve(file))), `${path.basename(path.dirname(path.dirname(path.resolve(file))))}.glb`));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, bytes);
  const b = glbBounds(bytes);
  const size = [0, 1, 2].map((k) => (b.max[k]! - b.min[k]!).toFixed(2)).join(" x ");
  console.log(`${name}: ${c.meshes.length} bodies from ${src.document} (Fusion version ${src.fusionVersion ?? "?"})`);
  console.log(`  size ${size} in; framing box ${frame.join(" x ")} in (stated for this job)`);
  for (const m of c.mapping) console.log(`  ${String(m.bodies).padStart(3)} x "${m.appearance}" -> ${m.look ?? "left out"}${m.fellBack ? " (fallback)" : ""}: ${m.why}`);
  if (c.leftOut.length) console.log(`  left out: ${c.leftOut.join("; ")}`);
  const live = c.meshes.filter((m) => m.extras?.liveEdge);
  for (const m of live) console.log(`  live edge (${m.extras!.liveEdge}): ${m.group} / ${m.name}`);
  if (c.mattress) console.log(`  reference mattress kept for --mattress (never a body): ${c.mattress.min.map((v) => v.toFixed(2)).join(", ")} to ${c.mattress.max.map((v) => v.toFixed(2)).join(", ")} in`);
  console.log(`  wrote ${out}`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
