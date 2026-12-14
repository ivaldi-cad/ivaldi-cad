// The readable RS3 baselines (docs/rule-sets.md section 7, item 4; D-23): the sample designs' checks and shop files as
// the engine makes them on main, before RS3 moves Gerarden's rules into the set. Each RS3 step must make them again byte
// for byte (tests/rs3-baselines.test.ts), so the move changes no check code, check id, name or text and no shop file.
//
// The samples: every design the app opens that is not a saved one (designs() in the server), then the Client A cabinets
// and Client B's kitchen as the core tests build them. The engine has no check ids until RS3 step 2, so checkIdOf finds each
// check's id in the set's rules list by its code and name; step 2 replaces it with the engine's own and must agree.
//
// The baselines are remade only from main, at the start of a step, in a commit of their own that says why; never to make
// a step pass.
// Run: node tools/rs3-baselines.ts --write   (removes tests/fixtures/rs3 and writes it again)
import fs from "node:fs";
import path from "node:path";
import { SCHEMA, Refusal, bar, buildDesign, cabinet, consoleCase, cutList, intentOf, type Design } from "@gerarden-cad/core";
import { runChecks, type Check } from "@gerarden-cad/geom";
import { cutListCSV, laserPack, orderCSV, orderLists, sawList, sawListCSV } from "@gerarden-cad/shop";
import { designs } from "../packages/server/src/server.ts";
import { CLIENT_B_BASE, CLIENT_B_ISLAND, CLIENT_B_UPPER } from "../packages/core/test/client-b-kitchen.ts";
import { CLIENT_A } from "../packages/core/test/client-a-cabinets.ts";
import gerarden from "../packages/core/src/rules/gerarden.json" with { type: "json" };

export const BASELINE_DIR = path.resolve(import.meta.dirname, "../tests/fixtures/rs3");

export interface Sample { readonly label: string; readonly slug: string; readonly design: Design }

/** The label in lower case, each run of anything but a-z and 0-9 one hyphen, none at either end. */
const slugOf = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// The cabinets and the kitchen, as the core tests build them. The lit hutch has the driver and switch places of
// golden-client-a-hutch.test.ts (his hutch waits on our electrician for the real ones).
const BUILT: readonly (readonly [string, string, Record<string, unknown>])[] = [
  ["Client A base", cabinet.ID, CLIENT_A.base],
  ["Client A hutch", cabinet.ID, CLIENT_A.hutch],
  ["Client A hutch lit", cabinet.ID, { ...CLIENT_A.hutch, lights: { driver: { x: 84, y: 18, z: 2.5 }, switch: { x: 86, y: 6, z: 46 } } }],
  ["Client A tower", cabinet.ID, CLIENT_A.tower],
  ["Client A display", cabinet.ID, CLIENT_A.display],
  ["Client B base", bar.ID, CLIENT_B_BASE],
  ["Client B upper", consoleCase.ID, CLIENT_B_UPPER],
  ["Client B island", consoleCase.ID, CLIENT_B_ISLAND],
];

/** The 22 sample designs, in order: the app's designs that are not saved ones (by their names), then the eight built here. */
export function samples(): Sample[] {
  const out: Sample[] = designs().filter((e) => e.saved === undefined).map((e) => ({ label: e.name, slug: slugOf(e.name), design: e.design as Design }));
  for (const [label, template, params] of BUILT) {
    const design: Design = { schema: SCHEMA, customer: "Baseline", job: label, item: label, version: "v1", qty: 1, template, params: structuredClone(params), overrides: [] };
    out.push({ label, slug: slugOf(label), design });
  }
  return out;
}

/**
 * A check's id in Gerarden's set: the rule with its code and name. The two that share both (R31's overhang and R17's
 * gussets) are the leg table's on a leg table and the top's on any other piece. R43's N/A name, written when a piece has
 * no framed panels, is panel.fit's (checks.ts). Anything else is a check the set does not list, refused by name.
 */
export function checkIdOf(c: Check, template: string): string {
  const hits = gerarden.rules.filter((r) => r.code === c.rule && r.name === c.name);
  if (hits.length === 1) return hits[0]!.check;
  if (hits.length === 2 && hits.some((r) => r.check.startsWith("top.")) && hits.some((r) => r.check.startsWith("legtable."))) {
    const kind = template.startsWith("table.leg@") ? "legtable." : "top.";
    return hits.find((r) => r.check.startsWith(kind))!.check;
  }
  if (hits.length === 0 && c.rule === "R43" && c.name === "Panel = angle OD - 5/8") return "panel.fit";
  throw new Error(`Gerarden's rule set has no single check for ${c.rule} "${c.name}" on ${template}.`);
}

const README = [
  "# RS3 baselines",
  "",
  "The sample designs' checks and shop files as the engine made them on `main` before RS3 started (docs/rule-sets.md section 7, item 4; D-23).",
  "RS3 moves Gerarden's shop rules out of the engine's code and into the rule set, a step at a time. Every step must make these files again",
  "byte for byte, so the move changes no check and no shop file. `tests/rs3-baselines.test.ts` compares them.",
  "",
  "One folder per sample design: the designs the app opens (`designs()` in packages/server/src/server.ts, saved designs left out), then the",
  "Client A cabinets (base, hutch, the hutch lit, tower, display) and Client B's kitchen (base, upper, island) as the core tests build them.",
  "",
  "Each folder holds:",
  "",
  "- `checks.txt`: the design's name and template, then each check in the engine's order: its check id, rule code, state and name, then",
  "  what was measured, what was expected and, when it names any, the parts. A design that will not build holds only `REFUSED:` and why.",
  "- `cut-list.csv`: the cut list.",
  "- `saw-list.csv`: the saw list.",
  "- `orders-steel.csv`: the steel list (Kyle and Tone).",
  "- `orders-bought.csv`: the buy list (Brandon).",
  "- `orders-electrical.csv`: the lights' parts (our electrician).",
  "- `laser/`: one DXF per laser part and `ProNest_Part_List.csv`. If the laser pack is refused, only `REFUSED.txt` with why.",
  "",
  "Check ids come from the rule set's `rules` list (packages/core/src/rules/gerarden.json) by rule code and name, until RS3 step 2 gives the",
  "engine its own.",
  "",
  "**These files are remade only from `main`, at the start of a step, in a commit of their own that says why; never to make a step pass.**",
  "A difference is a fault to find, not a file to rewrite.",
  "",
  "How: `node tools/rs3-baselines.ts --write` (it removes this folder and writes it again).",
  "",
].join("\n");

/** Every baseline file, by its path in BASELINE_DIR (folders split by /), and its text. */
export function baselineFiles(): Map<string, string> {
  const out = new Map<string, string>();
  const put = (rel: string, text: string) => {
    if (out.has(rel)) throw new Error(`Two baseline files would both be ${rel}.`);
    out.set(rel, text);
  };
  put("README.md", README);
  for (const s of samples()) {
    const at = (rel: string) => `${s.slug}/${rel}`;
    let b: ReturnType<typeof buildDesign>;
    try { b = buildDesign(s.design); } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      put(at("checks.txt"), `REFUSED: ${e.message}\n`);
      continue;
    }
    const template = b.design.template;
    const lines = [`${s.label} (${template})`];
    for (const c of runChecks(b.parts, intentOf(b.design))) {
      lines.push(`${checkIdOf(c, template)} | ${c.rule} | ${c.state} | ${c.name}`, `  measured: ${c.measured}`, `  expected: ${c.expected}`);
      if (c.parts?.length) lines.push(`  parts: ${c.parts.join("; ")}`);
    }
    put(at("checks.txt"), lines.join("\n") + "\n");
    const pieces = [{ design: b.design, parts: b.parts }];
    put(at("cut-list.csv"), cutListCSV(cutList(b.parts)));
    put(at("saw-list.csv"), sawListCSV(sawList(pieces)));
    const orders = orderLists(pieces);
    put(at("orders-steel.csv"), orderCSV(orders.kyleTone));
    put(at("orders-bought.csv"), orderCSV(orders.brandon));
    put(at("orders-electrical.csv"), orderCSV(orders.electrician));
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
    console.error("Usage: node tools/rs3-baselines.ts --write\nRemakes tests/fixtures/rs3 from this code. Only from main, at the start of an RS3 step, in a commit of its own that says why; never to make a step pass.");
    process.exit(2);
  }
  // Everything is made before the old folder goes, so a fault leaves it as it was.
  const files = baselineFiles();
  fs.rmSync(BASELINE_DIR, { recursive: true, force: true });
  let bytes = 0;
  for (const [rel, text] of files) {
    const f = path.join(BASELINE_DIR, ...rel.split("/"));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
    bytes += Buffer.byteLength(text);
  }
  console.log(`Wrote ${files.size} files (${Math.round(bytes / 1024)} KB) to ${path.relative(process.cwd(), BASELINE_DIR) || "."}.`);
}
