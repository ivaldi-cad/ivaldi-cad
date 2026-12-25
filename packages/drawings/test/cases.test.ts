// The console's view sheets against the shop's Fusion set of Client D's Mae
// media console r7 (typed from it, awaiting Dave's sign-off): the same
// dimensions, the same values, on the same sides of the same views, at the
// same scales; never a dimension to a shelf (R78).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, caseGoods, SCHEMA, toSixteenths, type Design, type Part } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { caseFrontSheet, caseShapes, caseSideBackSheet, viewSheets, type Dim, type ViewSheet } from "@gerarden-cad/drawings";
import { CLIENT_C } from "../../core/test/client-c-bar.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const CLIENT_D = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/consoles/console.case.json"), "utf8")).params;

await initKernel();
const sheets = (params: Record<string, unknown>) => {
  const parts: Part[] = caseGoods.build(params).parts;
  const c = caseShapes(solids(parts), parts);
  const front = caseFrontSheet(c);
  return { parts, front, side: caseSideBackSheet(c, parts, front) };
};
const clientD = sheets(CLIENT_D);

// Client D's r7 sheet 2, typed from its dimension lines (tools/pdf_svg.py, the 0.72 pt lines): the value, the axis, where the
// dimension line runs, and the two ends along it, PDF points. The private test file proves the golden's text says the same.
type G = { value: number; axis: "h" | "v"; at: number; lo: number; hi: number };
const FRONT: G[] = [
  { value: 57, axis: "h", at: 646.9, lo: 201.5, hi: 1022.3 },
  { value: 17.25, axis: "v", at: 123.8, lo: 372.5, hi: 620.9 },
  { value: 15.75, axis: "v", at: 164.1, lo: 372.5, hi: 599.3 },
  { value: 55, axis: "h", at: 346.6, lo: 215.9, hi: 1007.9 },
  { value: 18, axis: "h", at: 326.5, lo: 482.3, hi: 741.5 },
  { value: 13, axis: "h", at: 322.9, lo: 766.7, hi: 953.9 },
  { value: 11.25, axis: "v", at: 1112.3, lo: 426.5, hi: 588.5 },
  { value: 4.75, axis: "v", at: 1069.1, lo: 440.9, hi: 509.3 },
  { value: 4.5, axis: "v", at: 1069.1, lo: 509.3, hi: 574.1 },
  { value: 2, axis: "v", at: 1059.8, lo: 372.5, hi: 401.3 },
];
// Client D's r7 sheet 3, the same way: the left side at 1:5 (x 104.5 to 392.4) and the back at 1:6. His pair is placed by
// hand (60 pt of room on the left, 24 on the right, the views almost touching their dimensions between); ours share the
// room equally, and his backer width is 10 pt under the floor where ours is one offset under, so ours sit within 40 pt
// across and 25 up and down of his (listed for Dave, not logged).
const SIDE: G[] = [
  { value: 20, axis: "h", at: 654.1, lo: 104.5, hi: 392.4 },
  { value: 1.5, axis: "v", at: 418.3, lo: 606.5, hi: 628.1 },
  { value: 18, axis: "h", at: 353.8, lo: 118.9, hi: 378.0 },
  { value: 2, axis: "v", at: 403.9, lo: 379.7, hi: 408.5 },
  { value: 12.25, axis: "v", at: 447.8, lo: 439.4, hi: 586.4 },
  { value: 48.5, axis: "h", at: 390.6, lo: 522.5, hi: 1104.5 },
];
const span = (d: Dim) => (d.axis === "h" ? [d.a[0], d.b[0]] : [d.a[1], d.b[1]]).sort((x, y) => x - y) as [number, number];
const words = (d: { value: number }) => { const s = toSixteenths(d.value); return s % 16 ? `${Math.floor(s / 16)} ${s % 16}/16` : String(s / 16); };

test("sheet 2, Client D's console: every dimension of his front at 1:5, the same values on the same sides, each within a few points of his", () => {
  assert.equal(clientD.front.scale, "1:5");
  assert.equal(clientD.front.dims.length, FRONT.length, clientD.front.dims.map((d) => `${d.axis} ${d.value}`).join(", "));
  for (const g of FRONT) {
    const d = clientD.front.dims.find((x) => x.axis === g.axis && Math.abs(x.value - g.value) < 1e-6 && Math.abs(span(x)[0] - g.lo) < 4);
    assert.ok(d, `${g.axis} ${words(g)} from ${g.lo}: ours are ${clientD.front.dims.filter((x) => x.axis === g.axis && Math.abs(x.value - g.value) < 1e-6).map((x) => span(x).map((n) => n.toFixed(1)).join("..")).join(", ") || "none"}`);
    assert.ok(Math.abs(span(d)[1] - g.hi) < 4, `${words(g)}: ends at ${span(d)[1].toFixed(1)}, his ${g.hi}`);
    assert.ok(Math.abs(d.at - g.at) < 12, `${words(g)}: line at ${d.at.toFixed(1)}, his ${g.at}`);
  }
});

test("sheet 3, Client D's console: the side at 1:5 with the top's depth and thickness, the frame depth and the side rail off the floor; the back at 1:6 with the backer and a cord hole", () => {
  const s = clientD.side;
  assert.equal(s.scale, "1:5");
  assert.equal(s.backScale, "1:6");
  const [side, back] = s.views.map((v) => v.place);
  // The two views split at the middle of the gap between them.
  const [vs, vb] = s.views;
  const split = (vs!.place.x + vs!.place.s * vs!.lines.box.u1 + vb!.place.x + vb!.place.s * vb!.lines.box.u0) / 2;
  const of = (left: boolean) => s.dims.filter((d) => {
    const x = d.axis === "h" ? (d.a[0] + d.b[0]) / 2 : d.at;
    return left ? x < split : x > split;
  }).map((d) => `${d.axis} ${words(d)}`).sort();
  assert.deepEqual(of(true), ["h 18", "h 20", "v 1 8/16", "v 2"].sort());
  assert.deepEqual(of(false), ["h 48 8/16", "v 12 4/16"].sort());
  assert.deepEqual(s.leaders!.map((l) => l.text), ["Ø2"]);
  for (const g of SIDE) {
    const d = s.dims.find((x) => x.axis === g.axis && Math.abs(x.value - g.value) < 1e-6)!;
    const [across, upDown] = g.axis === "h" ? [span(d)[0] - g.lo, d.at - g.at] : [d.at - g.at, span(d)[0] - g.lo];
    assert.ok(Math.abs(across) < 40 && Math.abs(upDown) < 25, `${words(g)}: ${across.toFixed(1)} across and ${upDown.toFixed(1)} up from his`);
  }
  // The side stands on the front's floor line; the back's middle is level with the side's, as his (both at 503.9).
  const f = clientD.front.views[0]!.place;
  assert.equal(side!.y, f.y);
  const mid = (v: (typeof s.views)[number]) => v.place.y + v.place.s * (v.lines.box.v0 + v.lines.box.v1) / 2;
  assert.ok(Math.abs(mid(s.views[0]!) - mid(s.views[1]!)) < 1e-6);
  assert.equal(side!.s, 72 / 5);
  assert.equal(back!.s, 72 / 6);
  // Side by side, the side on the left, nothing of one view over the other.
  const [ls, lb] = s.views;
  assert.ok(ls!.place.x + ls!.place.s * ls!.lines.box.u1 < lb!.place.x + lb!.place.s * lb!.lines.box.u0);
});

test("R78: never a dimension to a shelf, behind a door or in an open bay; the shelf heights and the ledgers are in the notes", () => {
  const p = { ...CLIENT_D, bays: CLIENT_D.bays.map((b: Record<string, unknown>, i: number) => ({ ...b, cord_hole: false, shelves: i === 0 ? [9] : i === 1 ? [7, 11] : [] })) };
  const r = sheets(p);
  const shelves = r.parts.filter((q) => q.role.startsWith("shelf."));
  assert.equal(shelves.length, 3);
  const P = r.front.views[0]!.place;
  const tops = [7, 9, 11].map((z) => P.y + P.s * z);
  for (const d of r.front.dims) if (d.axis === "v") for (const t of tops) assert.ok(Math.abs(d.a[1] - t) > 0.5 && Math.abs(d.b[1] - t) > 0.5, `a dimension ends at a shelf top: ${words(d)}`);
  assert.equal(r.side.leaders!.length, 0, "no cord hole, no leader: the backer's 3/16 screw holes are not called out");
  const notes = caseGoods.build(p).notes.join("\n");
  assert.match(notes, /Shelves: bay 1 at 9; bay 2 at 7, 11/);
  assert.match(notes, /Shelf ledgers: 1x1x1\/8 angle under each end of every shelf/);
});

test("a drawer console: the face width once and each face's height on the right (Client E's coffee bar)", () => {
  const r = sheets({ W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" });
  const vs = r.front.dims.filter((d) => d.axis === "v").map(words);
  for (const f of ["6 8/16", "9 8/16", "13"]) assert.ok(vs.includes(f), `face ${f}: ${vs.join(", ")}`);
  assert.ok(r.front.dims.some((d) => d.axis === "h" && Math.abs(d.value - 35.5) < 1e-6), "the face width, the opening + 1/2");
  assert.equal(r.side.leaders!.length, 0, "an open back has no backer and no cord hole");
});

// Step 2.44h: the shop's sheet, its note and the customer's line give one height, also with a part under the floor.
test("a leg let down under the floor counts in the height on the front and the side, and in the note over them", () => {
  const plain = { W: 48, D: 20, H: 36, back: "closed", bays: [{ w: 38 }] };
  for (const [template, params, high, toe] of [["case.console@1", plain, 36, 2], ["case.console@1", { ...plain, hutch: { d: 8, h: 72, shelves: [50] } }, 72, 2], ["case.bar@1", CLIENT_C, 36, 0]] as const) {
    const heights = (dz: number) => {
      const b = buildDesign({ schema: SCHEMA, customer: "House", job: "Sizes", item: "Case", version: "v1", qty: 1, template, params, overrides: dz ? [{ part: "frame.leg.FL", move: [0, 0, dz], why: "test" }] : [] } as Design);
      const built = solids(b.parts), { sheets, notes } = viewSheets(b.design, b.parts, b.notes, built, "Shop drawing sets");
      for (const s of built) s.shape.delete();
      return { note: / x ([\d/ -]+) H overall\./.exec(notes[0]![0]!)![1], customer: / x ([\d/-]+)" H\.$/.exec(b.customer!.spec[0]!)![1], sheets: sheets.map((s) => new Set(s.dims.filter((d) => d.axis === "v").map((d) => Math.round(d.value * 1e4) / 1e4))) };
    };
    for (const dz of [0, -4]) {
      const h = heights(dz), all = high - dz, at = `${template} ${high} ${dz}`;
      assert.deepEqual([h.note, h.customer], [String(all), String(all)], at);
      const [front, side] = h.sheets as [Set<number>, Set<number>];
      for (const v of [all, 34.5 - dz]) assert.ok(front.has(v), `${at}: ${v} is not on the front: ${[...front].join(", ")}`);
      // The side gives its bottom rail's height off the floor, where it stands off it.
      if (toe - dz) assert.ok(side.has(toe - dz), `${at}: ${toe - dz} is not on the side: ${[...side].join(", ")}`);
    }
  }
});

// The review of step 2.44h: the front measures from the floor to the top of everything and to the top of the legs, and a bed's two
// boards from the bed's floor, as the shop's note and the customer's line do.
test("the heights on the front, and on a bed's boards, are the note's and the customer's, whichever part was moved", () => {
  const inches = (s: string) => { const [, whole, n, d] = /^(\d+)(?:-(\d+)\/(\d+))?$/.exec(s)!; return Number(whole) + (n ? Number(n) / Number(d) : 0); };
  const plain = { W: 48, D: 20, H: 36, back: "closed", bays: [{ w: 38 }] }, [CASE, BAR, BED] = ["case.console@1", "case.bar@1", "bed.picket@1"];
  const T: [string, Record<string, unknown>, string, number, number[]][] = [
    [CASE, plain, "top.slab", -40, [40, 40]], [CASE, plain, "top.slab", 1, [37, 34.5]], [CASE, plain, "face.rail.bottom", 40, [44, 34.5]], [CASE, plain, "frame.leg.BL", 0.5, [36, 35]],
    [BAR, CLIENT_C, "top.slab", -40, [40, 40]], [BAR, CLIENT_C, "top.slab", 1, [37, 34.5]], [BED, { size: "king", finish: "gold-satin" }, "footboard.post.L", -5, [49, 27]],
  ];
  for (const [template, params, part, dz, high] of T) {
    const at = `${template} ${part} ${dz}`, bed = template === BED;
    const b = buildDesign({ schema: SCHEMA, customer: "House", job: "Sizes", item: "Piece", version: "v1", qty: 1, template, params, overrides: [{ part, move: [0, 0, dz], why: "test" }] } as Design);
    const built = solids(b.parts), { sheets } = viewSheets(b.design, b.parts, b.notes, built, "Shop drawing sets");
    for (const s of built) s.shape.delete();
    const said = (re: RegExp, l: string) => re.exec(l)!.slice(1).map(inches);
    assert.deepEqual(bed ? [said(/^\w+: ([\d/-]+) tall/, b.notes[0]!)[0], said(/^\w+: ([\d/-]+) tall/, b.notes[1]!)[0]] : said(/ x ([\d/-]+) H; frame .* x ([\d/-]+); inside/, b.notes[0]!), high, at);
    assert.deepEqual(said(bed ? /headboard ([\d/-]+)" tall, footboard ([\d/-]+)" tall/ : / x ([\d/-]+)" H\.$/, b.customer!.spec[0]!), bed ? high : high.slice(0, 1), at);
    for (const sheet of bed ? sheets : sheets.slice(0, 1)) {
      const up = sheet.dims.filter((d) => d.axis === "v").map((d) => Math.round(d.value * 1e4) / 1e4);
      for (const v of high) assert.ok(up.includes(v), `${at}: ${v} is not on the sheet: ${up.join(", ")}`);
      assert.ok(up.every((v) => v > 0), `${at}: a height of nothing: ${up.join(", ")}`);
    }
  }
});

export type { Design, ViewSheet };
