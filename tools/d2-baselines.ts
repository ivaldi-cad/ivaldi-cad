// The readable D2 baselines: every drawn plate and member path as the engine makes it at the base of D2, before the
// sketcher. No golden design and no RS3 sample has a drawn list, so nothing else pins the drawn code byte for byte.
// Every D2 step must make these files again (tests/d2-baselines.test.ts). Mirrors tools/rs3-baselines.ts.
//
// Remade only at the base of a D2 step, in a commit of its own that says why; never to make a step pass.
// Run: node tools/d2-baselines.ts --write   (removes tests/fixtures/d2 and writes it again)
import fs from "node:fs";
import path from "node:path";
import { SCHEMA, Refusal, buildDesign, cutList, intentOf, rectFrame, type Design } from "@gerarden-cad/core";
import { runChecks } from "@gerarden-cad/geom";
import { cutListCSV, laserPack, orderCSV, orderLists, sawList, sawListCSV } from "@gerarden-cad/shop";

export const D2_DIR = path.resolve(import.meta.dirname, "../tests/fixtures/d2");
const KING_BED = path.resolve(import.meta.dirname, "../goldens/beds/codey-king-v1r2.design.json");

/** The drawn list every sample carries: each plate feature, member option and a rectFrame, 13 parts in all. */
export const ZOO: readonly unknown[] = [
  { kind: "plate", name: "Front Plate", stock: "sheet 11ga", plane: "front", at: [10, 2, 6], w: 4, h: 4, r: 0.25,
    holes: [{ x: 0.5, y: 0.5, d: 0.375 }, { x: 3.5, y: 0.5, d: 0.375 }, { x: 0.5, y: 3.5, d: 0.375 }, { x: 3.5, y: 3.5, d: 0.375 }],
    slots: [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.1875 }] },
  { kind: "plate", name: "Top Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 20], w: 6, h: 4, chamfer: 0.5, holes: [{ x: 3, y: 2, d: 0.5 }] },
  { kind: "member", name: "Leg", stock: "tube 1x1 16ga", from: [0, 30, 0], to: [0, 30, 24] },
  { kind: "plate", name: "Side Plate", stock: "sheet 11ga", plane: "side", at: [30, 0, 0], w: 5, h: 3, toward: true, notches: [{ edge: "bottom", at: 2.5, w: 1, depth: 0.5 }] },
  { kind: "plate", name: "Tab", stock: "sheet 11ga", plane: "front", at: [40, 0, 0], w: 2, h: 3, shape: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3, r: 1 }, { x: 0, y: 3, r: 1 }], holes: [{ x: 1, y: 2, d: 0.5 }] },
  { kind: "plate", name: "Shelf", stock: "walnut 3/4", plane: "top", at: [0, 10, 30], w: 24, h: 12, grain: "lengthwise" },
  { kind: "plate", name: "Screen", stock: "mesh #9 1/8", plane: "front", at: [50, 0, 0], w: 20, h: 30 },
  { kind: "plate", name: "Red Plate", stock: "plate 1/4", plane: "front", at: [80, 0, 0], w: 3, h: 3, finish: "powder-coat", color: "red", assembly: "Brackets" },
  { kind: "member", name: "Rail", stock: "angle 1x1x1/8", from: [40, 30, 0], to: [64, 30, 0], turn: 90, ends: ["45 long top", "45 long top"] },
  ...rectFrame({ name: "Frame", stock: "tube 1x1 16ga", plane: "front", at: [100, 0, 0], w: 20, h: 16 }),
];

/** The zoo as the design's own drawn type (the list is `unknown` so the engine's checkDrawn is what judges it). */
const DRAWN = ZOO as unknown as Design["drawn"];

export interface DrawnSample { readonly label: string; readonly slug: string; readonly design: Design }

/** The label in lower case, each run of anything but a-z and 0-9 one hyphen, none at either end. */
const slugOf = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** The two samples: the zoo on the blank template, then the zoo on the king bed. */
export function drawnSamples(): DrawnSample[] {
  const blank: Design = { schema: SCHEMA, customer: "Baseline", job: "Drawn zoo", item: "Drawn zoo", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: DRAWN };
  const king = { ...(JSON.parse(fs.readFileSync(KING_BED, "utf8")) as Design), drawn: DRAWN };
  return [
    { label: "Drawn zoo blank", slug: slugOf("Drawn zoo blank"), design: blank },
    { label: "Drawn zoo king bed", slug: slugOf("Drawn zoo king bed"), design: king },
  ];
}

const README = [
  "# D2 baselines",
  "",
  "Every drawn plate and member path, as the engine made it at the base of D2 before the sketcher. No golden design and no RS3 sample has a",
  "drawn list, so nothing else pinned the drawn code byte for byte. Every D2 step must make these files again byte for byte;",
  "`tests/d2-baselines.test.ts` compares them.",
  "",
  "Two samples, each carrying the same drawn list of 13 parts (every plate feature, member option and a rectFrame): the zoo on blank@1 and the",
  "zoo on the king bed (goldens/beds/codey-king-v1r2.design.json).",
  "",
  "Each folder holds:",
  "",
  "- `parts.json`: the drawn parts (role starts with `drawn.`) in full: ids, roles, names, places, outlines, holes and key order.",
  "- `checks.txt`: the design's name and template, then each check: rule code, state and name, then measured, expected and, when it names any, the parts.",
  "  A design that will not build holds only `REFUSED:` and why.",
  "- `cut-list.csv`, `saw-list.csv`, `orders-steel.csv`: the cut list, the saw list and the steel list.",
  "- `laser/`: one DXF per laser part and `ProNest_Part_List.csv`. If the laser pack is refused, only `REFUSED.txt` with why.",
  "",
  "**These files are remade only at the base of a D2 step, in a commit of their own that says why; never to make a step pass.**",
  "A difference is a fault to find, not a file to rewrite.",
  "",
  "How: `node tools/d2-baselines.ts --write` (it removes this folder and writes it again).",
  "",
].join("\n");

/** Every baseline file, by its path in D2_DIR (folders split by /), and its text. */
export function d2Files(): Map<string, string> {
  const out = new Map<string, string>();
  const put = (rel: string, text: string) => {
    if (out.has(rel)) throw new Error(`Two baseline files would both be ${rel}.`);
    out.set(rel, text);
  };
  put("README.md", README);
  for (const s of drawnSamples()) {
    const at = (rel: string) => `${s.slug}/${rel}`;
    let b: ReturnType<typeof buildDesign>;
    try { b = buildDesign(s.design); } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      put(at("checks.txt"), `REFUSED: ${e.message}\n`);
      continue;
    }
    put(at("parts.json"), JSON.stringify(b.parts.filter((p) => p.role.startsWith("drawn.")), null, 2) + "\n");
    const lines = [`${s.label} (${b.design.template})`];
    for (const c of runChecks(b.parts, intentOf(b.design))) {
      lines.push(`${c.rule} | ${c.state} | ${c.name}`, `  measured: ${c.measured}`, `  expected: ${c.expected}`);
      if (c.parts?.length) lines.push(`  parts: ${c.parts.join("; ")}`);
    }
    put(at("checks.txt"), lines.join("\n") + "\n");
    const pieces = [{ design: b.design, parts: b.parts }];
    put(at("cut-list.csv"), cutListCSV(cutList(b.parts)));
    put(at("saw-list.csv"), sawListCSV(sawList(pieces)));
    put(at("orders-steel.csv"), orderCSV(orderLists(pieces).kyleTone));
    let pack: ReturnType<typeof laserPack>;
    try { pack = laserPack(pieces); } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      put(at("laser/REFUSED.txt"), `${e.message}\n`);
      continue;
    }
    for (const f of pack.files) put(at(`laser/${f.name}`), f.text);
    put(at("laser/ProNest_Part_List.csv"), pack.csv);
  }
  return out;
}

if (process.argv[1] === import.meta.filename) {
  if (process.argv.slice(2).join(" ") !== "--write") {
    console.error("Usage: node tools/d2-baselines.ts --write\nRemakes tests/fixtures/d2 from this code. Only at the base of a D2 step, in a commit of its own that says why; never to make a step pass.");
    process.exit(2);
  }
  // Everything is made before the old folder goes, so a fault leaves it as it was.
  const files = d2Files();
  fs.rmSync(D2_DIR, { recursive: true, force: true });
  let bytes = 0;
  for (const [rel, text] of files) {
    const f = path.join(D2_DIR, ...rel.split("/"));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
    bytes += Buffer.byteLength(text);
  }
  console.log(`Wrote ${files.size} files (${Math.round(bytes / 1024)} KB) to ${path.relative(process.cwd(), D2_DIR) || "."}.`);
}
