// Step 2.44d. Every view sheet gives the piece's overall width, depth and height, a wall unit's sheets its own sizes too, and
// no number stands on a line or on another number. The pieces are the supplied designs and the smallest and largest of each
// template; the sheets are read back from the PDF by a separate library, and every number is held against every line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import PDFDocument from "pdfkit";
import { buildDesign, dimensionSize, SCHEMA, v, worldBox, type Design, type DrawnPlate, type Part } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { designs } from "../../server/src/server.ts";
import { listenerFolders } from "../../server/src/journal.ts";
import { CLIENT_A } from "../../core/test/client-a-cabinets.ts";
import { CLIENT_B_BASE, CLIENT_B_ISLAND, CLIENT_B_UPPER } from "../../core/test/client-b-kitchen.ts";
import { VIEW_AREA, drawViewSheet, type ViewSheet } from "../src/beds.ts";
import { clearNumbers } from "../src/clear.ts";
import { DIM } from "../src/dims.ts";
import { plateSheet } from "../src/plates.ts";
import { approvalSet, shopDrawingSet, SET_TEMPLATES, viewSheets } from "../src/index.ts";
import { toView, type ViewDir } from "../src/views.ts";

const supplied = listenerFolders.run({ data: import.meta.dirname, backup: undefined }, designs).map((d) => d.design as Design);
const piece = (item: string, template: string, params: object): Design =>
  ({ schema: SCHEMA, customer: "House", job: "Sizes", item, version: "v1", qty: 1, template, params, overrides: [] }) as unknown as Design;
const PICKET = "bed.picket@1", PLATFORM = "bed.platform@1", CONSOLE = "case.console@1", BAR = "case.bar@1", CONFERENCE = "table.conference@1", LEG = "table.leg@1";
const bays = (n: number, w: number, more: (i: number) => object = () => ({})) => Array.from({ length: n }, (_, i) => ({ w, ...more(i) }));
const black = { finish: "black-matte" }, vanity = supplied.find((d) => d.params.wall_unit)!.params as { wall_unit: object };

// The smallest and the largest a template takes, up to a 24 ft stick, which takes 1:64; the console and the wall unit are at 1:48 (step 2.44c), and its kinds in between.
const made = [
  piece("smallest picket bed", PICKET, { ...black, size: "queen", rail_z: 1.75, head_h: 5.8125, foot_h: 5.8125 }),
  piece("low king picket bed", PICKET, { ...black, size: "king", rail_z: 1.75, head_h: 5.8125, foot_h: 5.8125 }),
  piece("low cal-king picket bed", PICKET, { ...black, size: "cal-king", rail_z: 1.75, head_h: 5.8125, foot_h: 5.8125 }),
  piece("largest picket bed", PICKET, { ...black, size: "cal-king", head_h: 288, foot_h: 288, pickets: 40, slats: 26 }),
  piece("smallest platform bed", PLATFORM, { ...black, size: "queen", head_h: 14.375, foot_h: 24.4375, rail_z: 1.75, head_mid_z: 3.75, slats: 2 }),
  piece("largest platform bed", PLATFORM, { ...black, size: "cal-king", head_h: 288, foot_h: 288, slats: 26 }),
  piece("smallest conference table", CONFERENCE, { ...black, size: "8ft", top_l: 80, top_w: 36, sub_l: 80 }),
  piece("largest conference table", CONFERENCE, { ...black, size: "12ft", top_l: v("CONF_TOP_MAX_L"), top_w: v("CONF_TOP_MAX_W"), sub_l: 140, sub_w: 27 }),
  piece("smallest leg table", LEG, { ...black, kind: "end", L: 21.1875, D: 16.4375, H: 5, legs: "2x2", lower: "none" }),
  piece("longest leg table", LEG, { ...black, kind: "sofa", L: 290, D: 40, H: 60, lower: "steel", top_t: 3 }),
  piece("tallest leg table", LEG, { ...black, kind: "sofa", L: 48, D: 18, H: 289, lower: "none" }),
  piece("leg table with a low spine", LEG, { ...black, kind: "coffee", lower: "stretcher", stretcher_z: 0.5 }),
  piece("smallest console", CONSOLE, { W: 17.1875, D: 8, H: 10.125, back: "closed", bays: [{ w: 7.1875 }] }),
  piece("largest console", CONSOLE, { W: 294, D: 294, H: 278, side_panels: "mesh", back: "closed", bays: [{ w: 284 }] }),
  piece("console of ten doors", CONSOLE, { W: 294, D: 30, H: 60, back: "closed", dividers: false, bays: bays(10, 26.6, (i) => ({ door: { hinge: i % 2 ? "L" : "R" } })) }),
  piece("base with two stacks of doors and drawers", CONSOLE, CLIENT_A.base), piece("standing hutch", CONSOLE, CLIENT_A.hutch),
  piece("tower", CONSOLE, CLIENT_A.tower), piece("hanging case", CONSOLE, CLIENT_A.display),
  piece("island on casters", CONSOLE, CLIENT_B_ISLAND), piece("kitchen upper", CONSOLE, CLIENT_B_UPPER),
  piece("case with a hutch", CONSOLE, { W: 45, D: 24, H: 36, back: "closed", bays: [{ w: 35 }], hutch: { d: 8, h: 72, shelves: [50, 60] } }),
  piece("largest case with a hutch", CONSOLE, { W: 294, D: 60, H: 60, back: "open", bays: [{ w: 284 }], hutch: { d: 30, h: 270, shelves: [100, 150, 200] } }),
  piece("wall unit without a crown", CONSOLE, { ...vanity, wall_unit: { ...vanity.wall_unit, crown: "none" } }),
  piece("wall unit of odd sizes", CONSOLE, { ...vanity, wall_unit: { d: 10.3, h: 96.4, mid: 80.7, bays: [{ w: 21, door: { hinge: "L" } }, { w: 14 }, { w: 28, door: { hinge: "R" } }] } }),
  piece("smallest wall unit", CONSOLE, { W: 24, D: 10, H: 20, back: "open", bays: [{ w: 14 }], wall_unit: { d: 5, h: 30, mid: 26, bays: [{ w: 14 }], crown: "none" } }),
  piece("largest wall unit", CONSOLE, { W: 294, D: 40, H: 60, back: "open", bays: [{ w: 284 }], wall_unit: { d: 40, h: 270, mid: 200, bays: bays(10, 26.6) } }),
  piece("wall unit of five narrow bays", CONSOLE, { W: 55.5, D: 24, H: 36, back: "open", bays: [{ w: 45.5 }], wall_unit: { d: 12, h: 104, mid: 90, bays: [7.1, 7.3, 7.5, 7.7, 7.9].map((w) => ({ w })) } }),
  piece("case of ten different doors with a wall unit", CONSOLE, { W: 294, D: 30, H: 60, back: "open", dividers: false, bays: bays(10, 0, (i) => ({ w: 24.35 + 0.5 * i, door: { hinge: i % 2 ? "R" : "L" } })), wall_unit: { d: 12, h: 104, mid: 90, bays: [{ w: 284 }] } }),
  piece("smallest bar", BAR, { W: 32, D: 10, H: 24, back: "open", bays: [{ w: 22, appliance: { kind: "fridge", w: 18, h: 16 } }] }),
  piece("largest bar", BAR, { W: 294, D: 60, H: 289, back: "open", dividers: true, side_panels: "mesh", bays: bays(8, 33.75) }),
  piece("bar with every kind of bay", BAR, CLIENT_B_BASE),
];

type Box = [number, number, number, number, number, number];
const around = (bs: Box[]) => [0, 1, 2, 3, 4, 5].map((k) => (k % 2 ? Math.max : Math.min)(...bs.map((b) => b[k]!))) as Box;
const steel = (parts: Part[], role = /./) => parts.flatMap((p) => (p.shape !== "item" && role.test(p.role) ? [worldBox(p) as Box] : []));

/** Whether a size on one of the sheets runs between these two points, by its ends on the views from these sides and by its number. */
function sized(sheets: ViewSheet[], dirs: ViewDir[], along: 0 | 1 | 2, from: number, to: number): boolean {
  const p = (x: number) => [0, 1, 2].map((k) => (k === along ? x : 0)) as [number, number, number];
  return sheets.some((s) => s.views.some(({ lines, place }) => {
    if (!dirs.includes(lines.dir)) return false;
    const a = toView(lines.dir, p(from)), b = toView(lines.dir, p(to)), k = a[0] === b[0] ? 1 : 0, o = k ? place.y : place.x;
    const ends = [a[k], b[k]].map((x) => o + place.s * x).sort((x, y) => x - y);
    return s.dims.some((d) => d.axis === (k ? "v" : "h") && Math.abs(d.value - (to - from)) < 5e-5 && [d.a[k], d.b[k]].sort((x, y) => x - y).every((x, i) => Math.abs(x - ends[i]!) < 0.01));
  }));
}
const X = ["front", "back", "top"] as ViewDir[], Y = ["right", "top"] as ViewDir[], Z = ["front", "back", "right"] as ViewDir[];

const python = promisify(execFile), TOOLS = path.join(import.meta.dirname, "../../../tools");
const read = async (...a: string[]) => JSON.parse((await python("python", [path.join(TOOLS, a[0]!), ...a.slice(1)], { encoding: "utf8", maxBuffer: 2 ** 28 })).stdout);
const pdf = async (sheets: ViewSheet[], file: string) => {
  const doc = new PDFDocument({ size: [1224, 792], margin: 0, autoFirstPage: false });
  const done = new Promise((ok) => doc.pipe(fs.createWriteStream(file)).on("finish", ok));
  for (const s of sheets) { doc.addPage(); drawViewSheet(doc, s); }
  doc.end();
  await done;
};
type Run = { text: string; x: number; y: number; size: number };
const ruler = new PDFDocument({ autoFirstPage: false }).font("Helvetica");
/** What is wrong with a page's numbers: on one another, on a line, or off the drawing area. */
function faults(runs: Run[], lines: [number, number, number, number, number][]): string[] {
  // Each text as the box of its figures, just over half a point in: figures, bars and arrows are drawn that close on purpose.
  const boxes = runs.map((r) => ({ t: r.text, x0: r.x + 0.55, x1: r.x + ruler.fontSize(r.size).widthOfString(r.text) - 0.55, y0: r.y + 0.5, y1: r.y + 0.716 * r.size - 0.5 }));
  return boxes.flatMap((a, i) => {
    const at = `"${a.t}" at ${a.x0.toFixed(0)}, ${a.y0.toFixed(0)}`, out: string[] = [];
    if (a.x0 < VIEW_AREA.x0 || a.x1 > VIEW_AREA.x1 || a.y0 < VIEW_AREA.y0 || a.y1 > VIEW_AREA.y1) out.push(`${at} is off the drawing area`);
    for (const b of boxes.slice(i + 1)) if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) out.push(`${at} is on "${b.t}"`);
    const hit = lines.filter(([x0, y0, x1, y1]) => {
      let lo = 0, hi = 1; // the part of the line inside the box
      for (const [p, d, l, h] of [[x0, x1 - x0, a.x0, a.x1], [y0, y1 - y0, a.y0, a.y1]] as const) {
        if (Math.abs(d) < 1e-9) { if (p <= l || p >= h) return false; continue; }
        lo = Math.max(lo, Math.min((l - p) / d, (h - p) / d)); hi = Math.min(hi, Math.max((l - p) / d, (h - p) / d));
      }
      return lo < hi;
    });
    if (hit.length) out.push(`${at} is on ${hit.length} lines`);
    return out;
  });
}

test("the supplied designs and these pieces are of every template with a shop layout", () => {
  for (const some of [supplied, made]) assert.deepEqual(new Set(some.map((d) => d.template)), new Set(SET_TEMPLATES));
});

await initKernel();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "view-sizes-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
for (const [i, d] of [...supplied, ...made].entries()) {
  test(`${d.item}: the sheets give its overall sizes, and no number stands on a line or a number`, async (t) => {
    const { design, parts, notes } = buildDesign(d), built = solids(parts);
    const { sheets } = viewSheets(design, parts, notes, built, "Shop drawing sets");
    for (const b of built) b.shape.delete();
    // 1:64 is for what finds no clear place at 1:48: this one did before there was a 1:64 (step 2.44c).
    if (d.item === "largest wall unit") assert.deepEqual(sheets.map((s) => s.scale), ["1:48", "1:48"]);
    await t.test("overall width, depth and height", () => {
      const [x0, x1, y0, y1, , z1] = around(steel(parts)); // the height is off the floor, as the note says it
      assert.deepEqual({ width: sized(sheets, X, 0, x0, x1), depth: sized(sheets, Y, 1, y0, y1), height: sized(sheets, Z, 2, 0, z1) }, { width: true, depth: true, height: true }, `${x1 - x0} x ${y1 - y0} x ${z1}`);
    });
    const unit = design.params.wall_unit ? "wall" : design.params.hutch ? "hutch" : undefined;
    if (unit) await t.test(`the ${unit}'s own sizes`, () => {
      const [x0, x1, y0, y1, , z1] = around(steel(parts, new RegExp(`^${unit}\\.post\\.`)));
      const own: Record<string, boolean> = { width: sized(sheets, X, 0, x0, x1), depth: sized(sheets, Y, 1, y0, y1), height: sized(sheets, Z, 2, 0, z1) };
      if (unit === "wall") {
        own["mid rail"] = sized(sheets, Z, 2, 0, around(steel(parts, /^wall\.rail\.mid\.front$/))[4]);
        const stiles = steel(parts, /^wall\.(stile\.[LR]|divider\.\d+)$/).sort((a, b) => a[0] - b[0]);
        // Equal bays have their width once, as the case's own.
        const bays = stiles.slice(1).map((s, k) => [stiles[k]![1], s[0]] as const);
        bays.forEach(([from, to], k) => { own[`bay ${k + 1}`] = bays.some(([a, b]) => Math.abs(b - a - (to - from)) < 5e-5 && sized(sheets, X, 0, a, b)); });
        assert.equal(stiles.length, 1 + (design.params.wall_unit as { bays: unknown[] }).bays.length);
      }
      assert.deepEqual(Object.entries(own).filter(([, on]) => !on).map(([k]) => k), [], "not on a sheet");
    });
    await t.test("each number is clear of every line and number", async () => {
      const file = path.join(dir, `${i}.pdf`);
      await pdf(sheets, file);
      const [pages, ...lines] = await Promise.all([read("pdf_runs.py", file), ...sheets.map((_, k) => read("pdf_svg.py", file, String(k), "-"))]) as [{ runs: Run[] }[], ...[number, number, number, number, number][][]];
      const numbers = pages.map((p) => p.runs.filter((r) => Math.abs(r.size - DIM.size) < 0.02));
      numbers.forEach((runs, k) => assert.ok(runs.length >= sheets[k]!.dims.length, `sheet ${k + 2}: every size is on the paper`));
      assert.deepEqual(numbers.flatMap((runs, k) => faults(runs, lines[k]!).map((f) => `sheet ${k + 2}: ${f}`)), []);
    });
  });
}

test("a view that runs off the drawing area is never taken for a clear sheet", () => {
  const box = { u0: 0, v0: 0, u1: 10, v1: 10 }, sheet = (x: number) => ({ views: [{ lines: { dir: "front" as const, paths: [], box }, place: { x, y: VIEW_AREA.y0, s: 1 } }], dims: [], scale: "1:48" });
  assert.equal(clearNumbers(sheet(VIEW_AREA.x1 - 9), VIEW_AREA), undefined);
  assert.deepEqual(clearNumbers(sheet(VIEW_AREA.x1 - 10), VIEW_AREA), sheet(VIEW_AREA.x1 - 10));
});

test("a piece whose sizes find no clear place at any scale is refused in plain words, never drawn wrong", () => {
  // Nine bays, no two alike, over a unit so tall that only the smallest scale takes its view: no room for their rows of sizes.
  const w = [7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9], W = 67.5 + 8 * 2; // CAD: the bays and the stiles between them
  const { design, parts, notes } = buildDesign(piece("nine bays", CONSOLE, { W: W + 10, D: 24, H: 36, back: "open", bays: [{ w: W }], wall_unit: { d: 12, h: 270, mid: 200, bays: w.map((x) => ({ w: x })) } }));
  const built = solids(parts);
  assert.throws(() => viewSheets(design, parts, notes, built, "Shop drawing sets"), { name: "Refusal", message: "nine bays (94-1/2 W x 36 D x 273-3/4 H overall) cannot be drawn. The front does not fit a drawing sheet at any standard scale, even 1:64. Make it smaller, or as more than one piece." });
  for (const b of built) b.shape.delete();
});

// 12.0000496 prints as 12 and 12.000051 as 12 [12.0001]: they are 0.0000014 apart, and two sizes on paper.
test("two sizes that print differently each stand on the sheet: the bays of a case, the holes of a plate", () => {
  const near = [12.0000496, 12.000051], texts = ["12", "12 [12.0001]"];
  const { design, parts, notes } = buildDesign(piece("near twins", CONSOLE, { W: 49, D: 24, H: 36, back: "open", dividers: false, bays: [...near, 10.9998994].map((w) => ({ w })) }));
  const built = solids(parts), front = viewSheets(design, parts, notes, built, "Shop drawing sets").sheets[0]!;
  for (const b of built) b.shape.delete();
  const plate = plateSheet([{ name: "Plate", w: 20, h: 10, holes: near.map((x, i) => ({ x, y: 3 + 4 * i, d: 1 })) } as unknown as DrawnPlate]);
  for (const s of [front, plate]) assert.deepEqual(s.dims.map((d) => dimensionSize(d.value)).filter((t) => t.startsWith("12")).sort(), texts);
});

test("the shop set and the approval set of the console with a wall unit print its sizes", async () => {
  const d = supplied.find((x) => x.params.wall_unit)!, png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC", "base64");
  for (const [name, set] of [["shop", shopDrawingSet], ["approval", approvalSet]] as const) {
    const file = path.join(dir, `${name}.pdf`);
    fs.writeFileSync(file, await set(d, { drawn: "Test", date: "12/25/2026", cover: png }));
    const texts = ((await read("pdf_runs.py", file, "1", "2")) as { runs: Run[] }[]).map((p) => p.runs.filter((r) => r.y > VIEW_AREA.y0).map((r) => r.text));
    // Across the front: the unit, its bays and the whole. Up it: the mid rail, the posts and the whole, 107-3/4. The side: the unit's depth and the whole.
    for (const n of ["78", "75", "26", "11", "90", "104", "107", "77", "36"]) assert.ok(texts[0]!.includes(n), `${name}, sheet 2: ${n}`);
    for (const n of ["12", "36", "24"]) assert.ok(texts[1]!.includes(n), `${name}, sheet 3: ${n}`);
  }
});
