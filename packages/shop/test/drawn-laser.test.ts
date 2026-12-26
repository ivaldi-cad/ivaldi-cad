// END-RESULT step 1: a plate drawn from scratch goes out to the laser like any template part.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, drawnParts, Refusal } from "@gerarden-cad/core";
import { laserPack } from "@gerarden-cad/shop";
import { looseEnds } from "./dxf-read.ts";

const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8"));
const PLATE = {
  kind: "plate", name: "Mounting Plate 4x4", stock: "sheet 11ga", plane: "front", at: [10, 2, 6], w: 4, h: 4, r: 0.25,
  holes: [{ x: 0.5, y: 0.5, d: 0.375 }, { x: 3.5, y: 0.5, d: 0.375 }, { x: 0.5, y: 3.5, d: 0.375 }, { x: 3.5, y: 3.5, d: 0.375 }],
  slots: [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.1875 }],
};
const pack = (plate: unknown) => {
  const design = { ...structuredClone(king), drawn: [plate] };
  return laserPack([{ design, parts: buildDesign(design).parts }]);
};

test("a drawn plate gets its own laser file, with its four holes and its slot, at the design's quantity", () => {
  const before = laserPack([{ design: king, parts: buildDesign(king).parts }]).files.length;
  const p = pack(PLATE);
  assert.equal(p.files.length, before + 1);
  const f = p.files.find((x) => x.part === "Mounting Plate 4x4");
  assert.ok(f, "file for the drawn plate");
  assert.equal(f.qty, king.qty);
  assert.match(f.name, /^Mounting Plate 4x4 4 x 4 - 11ga - QTY \d+\.dxf$/);
  assert.equal(f.text.match(/^CIRCLE$/gm)?.length, 4);
  assert.match(p.csv, /Mounting Plate 4x4/);
});

// Danish puts "Aa" behind Z. The files and the list Kyle gets are in the English order on every computer (step 4.17d).
test("the laser files and the ProNest list keep their order on a computer in another language", (t) => {
  const sorted = String.prototype.localeCompare, names = ["Zinc Plate", "Aa Rail", "Cap Plate"];
  const order = () => {
    const design = { ...structuredClone(king), drawn: names.map((name) => ({ ...PLATE, name })) }, p = laserPack([{ design, parts: buildDesign(design).parts }]);
    return { files: p.files.map((f) => f.name), csv: p.csv };
  };
  const english = order();
  t.mock.method(String.prototype, "localeCompare", function (this: string, other: string, language: string = "da", how?: Intl.CollatorOptions) { return sorted.call(this, other, language, how); });
  assert.ok("Aa Rail".localeCompare("Zinc Plate") > 0, "the computer is in Danish");
  assert.deepEqual(order(), english);
  assert.deepEqual(english.files.map((f) => names.find((n) => f.startsWith(n))).filter(Boolean), ["Aa Rail", "Cap Plate", "Zinc Plate"]);
});

test("a drawn plate whose steel is too thin to cut writes no laser files", () => {
  assert.throws(() => pack({ ...PLATE, holes: [{ x: 0.2, y: 2, d: 0.375 }], slots: [] }), (e: unknown) => e instanceof Refusal && /too thin|under the .* the laser can cut/.test((e as Error).message));
});

// END-RESULT B9: a chamfered plate with a notch: its edge from the outline, its holes still CIRCLEs, the thin web still checked.
test("a chamfered plate with a notch: the laser file has the chamfers and the notch as lines, its holes as circles", () => {
  const plate = { ...PLATE, name: "Chamfer Plate", r: 0, chamfer: 0.5, slots: [], notches: [{ edge: "top", at: 2, w: 1, depth: 0.75 }] };
  const f = pack(plate).files.find((x) => x.part === "Chamfer Plate");
  assert.ok(f, "file for the drawn plate");
  assert.equal(f.text.match(/^CIRCLE$/gm)?.length, 4, "the four holes");
  // Four sides, four chamfers, and the notch's three sides plus the top edge in two pieces: 4 + 4 + 3 + 1 lines.
  assert.equal(f.text.match(/^LINE$/gm)?.length, 12);
  assert.equal(f.text.match(/^ARC$/gm), null, "no arcs: the corners are chamfered");
  // A hole too close to the notch is refused for its thin web, as on any plate.
  assert.throws(() => pack({ ...plate, holes: [{ x: 2, y: 3.05, d: 0.375 }] }), (e: unknown) => e instanceof Refusal && /under the .* the laser can cut/.test((e as Error).message));
});

// END-RESULT B9: a plate drawn corner by corner: its straight edges LINEs, its rounded corners true ARCs, the thin web checked.
test("a plate drawn corner by corner: lines between the corners, an arc at each rounded one, holes as circles", () => {
  const L = { ...PLATE, name: "L Bracket", w: 6, h: 4, r: 0, slots: [], holes: [{ x: 0.75, y: 3.25, d: 0.375 }, { x: 5.25, y: 0.75, d: 0.375 }],
    shape: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 1.5 }, { x: 1.5, y: 1.5, r: 0.5 }, { x: 1.5, y: 4 }, { x: 0, y: 4 }] };
  const f = pack(L).files.find((x) => x.part === "L Bracket");
  assert.ok(f, "file for the drawn plate");
  assert.equal(f.text.match(/^LINE$/gm)?.length, 6);
  assert.equal(f.text.match(/^ARC$/gm)?.length, 1, "the inside corner's rounding");
  assert.equal(f.text.match(/^CIRCLE$/gm)?.length, 2);
  assert.deepEqual(looseEnds(f.text), [], "the edge closes: every LINE and ARC end meets another");
  // The tab's half-round end: two quarter arcs, three lines.
  const tab = { ...PLATE, name: "Tab", w: 2, h: 3, r: 0, slots: [], holes: [{ x: 1, y: 2, d: 0.5 }], shape: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3, r: 1 }, { x: 0, y: 3, r: 1 }] };
  const g = pack(tab).files.find((x) => x.part === "Tab")!;
  assert.equal(g.text.match(/^LINE$/gm)?.length, 3);
  assert.equal(g.text.match(/^ARC$/gm)?.length, 2);
  assert.deepEqual(looseEnds(g.text), []);
  // A hole too close to the L's inside edge is refused for its thin web, as on any plate.
  assert.throws(() => pack({ ...L, holes: [{ x: 1.29, y: 3, d: 0.375 }] }), (e: unknown) => e instanceof Refusal && /under the .* the laser can cut/.test((e as Error).message));
});

// QA NEW-02: the steel beside a slot or a notch, and between cutouts, is checked as the steel round a hole is: a web
// thinner than the laser can cut is refused, and no laser file is written. On a 6 x 4 plate drawn from scratch.
const blank = (plate: Record<string, unknown>) => {
  const design = { schema: king.schema, customer: "Shop Stock", job: "Webs", item: "Web Plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Web Plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, ...plate }] };
  const b = buildDesign(design);
  return laserPack([{ design: b.design, parts: b.parts }]);
};
const thin = (between: RegExp, web: string) => (e: unknown) => {
  assert.ok(e instanceof Refusal, String(e));
  assert.match(e.message, /^Web Plate 6 x 4: the steel between /);
  assert.match(e.message, between);
  assert.ok(e.message.includes(` is ${web}", under the 0.0625" the laser can cut. No laser files were written.`), e.message);
  return true;
};

test("a slot flush with an edge, or too near it, is refused for its thin steel", () => {
  assert.throws(() => blank({ slots: [{ x: 0.75, y: 2, w: 1.5, h: 0.5, r: 0 }] }), thin(/between slot 1 and the edge/, "0"));
  assert.throws(() => blank({ slots: [{ x: 3, y: 0.26, w: 1.5, h: 0.5, r: 0.1 }] }), thin(/between slot 1 and the edge/, "0.01"));
  // An end-round slot whose round end comes near the edge: measured to the arc, not its box.
  assert.throws(() => blank({ slots: [{ x: 5.24, y: 2, w: 1.5, h: 0.5, r: 0.25 }] }), thin(/between slot 1 and the edge/, "0.01"));
  // Just the laser's 1/16 is enough.
  assert.equal(blank({ slots: [{ x: 3, y: 0.3125, w: 1.5, h: 0.5, r: 0.1 }] }).files.length, 1);
});

test("two slots too near each other, a slot touching a notch, and a hole too near a slot are refused", () => {
  assert.throws(() => blank({ slots: [{ x: 2, y: 2, w: 1, h: 0.5, r: 0.1 }, { x: 3.001, y: 2, w: 1, h: 0.5, r: 0.1 }] }), thin(/between slots 1 and 2/, "0.001"));
  // Two end-round slots end to end: the steel between their round ends.
  assert.throws(() => blank({ slots: [{ x: 2, y: 2, w: 1, h: 0.5, r: 0.25 }, { x: 3.02, y: 2, w: 1, h: 0.5, r: 0.25 }] }), thin(/between slots 1 and 2/, "0.02"));
  assert.throws(() => blank({ notches: [{ edge: "top", at: 3, w: 1, depth: 1 }], slots: [{ x: 3, y: 2.75, w: 1, h: 0.5, r: 0 }] }), thin(/between slot 1 and the edge/, "0"));
  assert.throws(() => blank({ holes: [{ x: 1.5, y: 2, d: 0.5 }], slots: [{ x: 2.26, y: 2, w: 1, h: 0.5, r: 0.1 }] }), thin(/between hole 1 and slot 1/, "0.01"));
  assert.equal(blank({ slots: [{ x: 2, y: 2, w: 1, h: 0.5, r: 0.1 }, { x: 3.0625, y: 2, w: 1, h: 0.5, r: 0.1 }] }).files.length, 1);
});

test("a finger of steel between two notches, a neck between facing notches, and a narrow tooth on a free outline are refused", () => {
  assert.throws(() => blank({ notches: [{ edge: "top", at: 2, w: 1, depth: 1 }, { edge: "top", at: 3.01, w: 1, depth: 1 }] }), thin(/between two parts of its edge/, "0.01"));
  assert.throws(() => blank({ notches: [{ edge: "top", at: 3, w: 1, depth: 1.995 }, { edge: "bottom", at: 3, w: 1, depth: 1.995 }] }), thin(/between two parts of its edge/, "0.01"));
  const tooth = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 3 }, { x: 3.03, y: 3 }, { x: 3.03, y: 4 }, { x: 3, y: 4 }, { x: 3, y: 3 }, { x: 0, y: 3 }];
  assert.throws(() => blank({ shape: tooth }), thin(/between two parts of its edge/, "0.03"));
  // 1/16 of steel between the notches is enough.
  assert.equal(blank({ notches: [{ edge: "top", at: 2, w: 1, depth: 1 }, { edge: "top", at: 3.0625, w: 1, depth: 1 }] }).files.length, 1);
});

test("small round or chamfered corners and narrow notches are not thin webs: they are cut as drawn", () => {
  // A 1/32 corner radius or chamfer leaves the two edges beside it 0.044 apart across the corner: that is a corner, not a web.
  assert.equal(blank({ r: 0.03125, holes: [{ x: 1, y: 2, d: 0.375 }] }).files.length, 1);
  assert.equal(blank({ chamfer: 0.03125, notches: [{ edge: "top", at: 3, w: 1, depth: 1 }] }).files.length, 1);
  // The narrowest notch, 1/16 (step 2.21, E40: nothing narrower is drawn), is a narrow cut, with no steel between its sides.
  assert.equal(blank({ notches: [{ edge: "top", at: 3, w: 0.0625, depth: 1 }] }).files.length, 1);
  // A free outline with an acute point and a small rounding at a square corner.
  assert.equal(blank({ shape: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4, r: 0.03 }, { x: 0, y: 1 }] }).files.length, 1);
});

// QA review of NEW-02 (R-01): the thin-web check must stay quick on a plate with many cuts. Every slot was measured
// against every other, piece by piece, so 900 slots took 25 s (and 1600 took 83 s) while the command and the app waited.
test("a drawn plate with 900 slots and 900 holes clears the laser check in well under a second", () => {
  const n = 30, slots = [], holes = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    slots.push({ x: 1 + i, y: 1 + j, w: 0.5, h: 0.25, r: 0.1 });
    holes.push({ x: 1.5 + i, y: 1.5 + j, d: 0.25 });
  }
  const design = { schema: king.schema, customer: "Shop Stock", job: "Perf", item: "Perf Plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Perf Plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: n + 1, h: n + 1, slots, holes }] };
  const b = buildDesign(design);
  const t = performance.now();
  const p = laserPack([{ design: b.design, parts: b.parts }]);
  const ms = performance.now() - t;
  assert.equal(p.files.length, 1);
  assert.ok(ms < 1000, `laser check took ${ms.toFixed(0)} ms`);
  // Still measured: one slot 0.01 from its neighbour among the 900 is refused.
  const near = slots.map((s, k) => k === 0 ? { ...s, x: 1.49 } : s);
  assert.throws(() => laserPack([{ design: b.design, parts: buildDesign({ ...design, drawn: [{ ...design.drawn[0]!, slots: near }] }).parts }]),
    (e: unknown) => e instanceof Refusal && /between hole 1 and slot 1|between slots 1 and/.test(e.message));
});

/** A plate drawn from scratch, any size, on its own in a design; its laser pack. */
const plateAlone = (plate: Record<string, unknown>) => {
  const design = { schema: king.schema, customer: "Shop Stock", job: "Webs", item: "Web Plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Web Plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, ...plate }] };
  const b = buildDesign(design);
  return laserPack([{ design: b.design, parts: b.parts }]);
};
// The laser's own guard, behind checkDrawn's (QA BUG-01 and BUG-03 now refuse these when drawn): the parts built straight
// from the drawn list, unchecked, so the last guard is still proven.
const laserAlone = (plate: Record<string, unknown>) => {
  const p = { kind: "plate", name: "Web Plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, ...plate };
  const design = { schema: king.schema, customer: "Shop Stock", job: "Webs", item: "Web Plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [p] };
  return laserPack([{ design: design as never, parts: drawnParts([p as never], 1) }]);
};
const refused = (f: () => unknown): string => {
  try { f(); } catch (e) { assert.ok(e instanceof Refusal, String(e)); return e.message; }
  return "ACCEPTED";
};

// R-02: a sharp point is measured as that point rounded by a hair. The edges beside a needle point, sharper than 20
// degrees, face each other across the steel (each within 10 degrees of the line between them), so its steel narrows to
// nothing: refused, as the same point with a small rounding or a flat tip is. Blunter points, square corners, the shop's
// gussets and its own parts are cut as drawn.
test("a point sharper than 20 degrees is refused as its rounded or flat-tipped self is; blunter points are cut", () => {
  const tooth = (tip: { x: number; y: number; r?: number }[]) => ({ w: 6, h: 4.5, shape: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 3 }, { x: 3.2, y: 3 }, ...tip, { x: 3, y: 3 }, { x: 0, y: 3 }] });
  const sharp = refused(() => plateAlone(tooth([{ x: 3.1, y: 4.5 }])));
  assert.match(sharp, /^Web Plate 6 x 4-1\/2: the steel at a point of its edge narrows to 0", under the 0\.0625" the laser can cut\. No laser files were written\. The point is at 3\.1, 4\.5 from the plate's lower left corner and is 8 degrees: round it \(a 1\/16" radius is enough\) or make it blunter than 20 degrees\.$/);
  assert.match(refused(() => plateAlone(tooth([{ x: 3.125, y: 4.5 }, { x: 3.075, y: 4.5 }]))), /the steel between two parts of its edge/);
  assert.match(refused(() => plateAlone(tooth([{ x: 3.1, y: 4.5, r: 1 / 32 }]))), /the steel between two parts of its edge/);
  // Whatever the tip, a point is never let through sharp and refused blunted: the thinner steel never passes where thicker fails.
  for (const deg of [10, 15, 19, 21, 30, 45, 60, 75, 90]) {
    // A spike on a 12 x 1 base, 3 tall: its tip sharp, rounded 1/32, or cut flat 0.05 wide.
    const H = 3, half = Math.tan(deg / 2 * Math.PI / 180) * H, flatY = 1 + H * (1 - 0.025 / half);
    const spike = (top: { x: number; y: number; r?: number }[]) => ({ w: 12, h: Math.max(...top.map((p) => p.y)),
      shape: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 1 }, { x: 6 + half, y: 1 }, ...top, { x: 6 - half, y: 1 }, { x: 0, y: 1 }] });
    const s = refused(() => plateAlone(spike([{ x: 6, y: 4 }])));
    const round = refused(() => plateAlone(spike([{ x: 6, y: 4, r: 1 / 32 }])));
    const flat = refused(() => plateAlone(spike([{ x: 6.025, y: flatY }, { x: 5.975, y: flatY }])));
    assert.equal(s === "ACCEPTED", deg > 20, `${deg}-degree point sharp: ${s}`);
    if (s === "ACCEPTED") {
      assert.equal(round, "ACCEPTED", `${deg}-degree point rounded 1/32 refused while sharp passed: ${round}`);
      assert.equal(flat, "ACCEPTED", `${deg}-degree point cut flat refused while sharp passed: ${flat}`);
    }
  }
  // A needle triangle's 15 degree corner: sharp and rounded 1/32 refused alike; rounded 1/8 it is 0.25 across and cut.
  const tri = (r?: number) => ({ w: 6, h: 6 * Math.tan(Math.PI / 12), shape: [{ x: 0, y: 0, ...(r ? { r } : {}) }, { x: 6, y: 0 }, { x: 6, y: 6 * Math.tan(Math.PI / 12) }] });
  assert.notEqual(refused(() => plateAlone(tri())), "ACCEPTED");
  assert.notEqual(refused(() => plateAlone(tri(1 / 32))), "ACCEPTED");
  assert.equal(refused(() => plateAlone(tri(1 / 8))), "ACCEPTED");
});

// The shop's ordinary gussets are cut as drawn, their points sharp: a 45 degree right triangle, a 30-60 triangle and an
// equilateral one (the first point limit, 60 degrees, refused all three). Kyle has not set the sharpest point the laser
// cuts; until he does only a needle, under 20 degrees, is refused.
test("ordinary triangle gussets, 45, 30-60 and 60 degrees, are cut with their points sharp", () => {
  const gusset = (w: number, h: number, shape: { x: number; y: number }[]) => plateAlone({ w, h, shape }).files.length;
  assert.equal(gusset(4, 4, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 4 }]), 1, "45 degree right triangle");
  assert.equal(gusset(6, 6 * Math.tan(Math.PI / 6), [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 0, y: 6 * Math.tan(Math.PI / 6) }]), 1, "30-60 triangle");
  assert.equal(gusset(4, 2 * Math.sqrt(3), [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 2 * Math.sqrt(3) }]), 1, "equilateral triangle");
});

// R-03: a hole or slot in the empty corner of a round or rounded plate's box is off the plate: the laser would cut a
// circle in the air and the weight would take off steel that is not there. Refused by name, with where it is.
test("a hole or slot off a round or rounded-corner plate, in the corner of its box, is refused by name", () => {
  const corners = [0.375, 3.625].flatMap((x) => [0.375, 3.625].map((y) => ({ x, y, d: 0.25 })));
  assert.equal(plateAlone({ w: 4, h: 4, r: 0.25, holes: corners }).files.length, 1, "inside the 1/4 rounding: cut");
  // Refused when drawn (QA BUG-01), before any laser file is made.
  assert.equal(refused(() => plateAlone({ w: 4, h: 4, r: 2, holes: corners })), `"Web Plate": hole 1 at 0.375, 0.375 runs off the plate's edge.`);
  // And by the laser itself, the last guard, should a part ever reach it unchecked.
  assert.equal(refused(() => laserAlone({ w: 4, h: 4, r: 2, holes: corners })),
    "Web Plate 4 x 4: hole 1 at 0.375, 0.375 is off the plate, outside its edge, so the laser would cut it in the air. No laser files were written. Move it onto the plate.");
  assert.match(refused(() => laserAlone({ w: 4, h: 4, r: 2, slots: [{ x: 0.3, y: 0.3, w: 0.25, h: 0.25, r: 0 }] })), /^Web Plate 4 x 4: slot 1 at 0\.3, 0\.3 is off the plate, outside its edge/);
  assert.match(refused(() => laserAlone({ w: 4, h: 4, r: 1, holes: [{ x: 0.15, y: 0.15, d: 0.2 }] })), /^Web Plate 4 x 4: hole 1 at 0\.15, 0\.15 is off the plate/);
  // A tall plate is turned a quarter for its file; the place is still said as drawn, from its lower left corner.
  assert.match(refused(() => laserAlone({ w: 4, h: 8, r: 2, holes: [{ x: 3.7, y: 7.7, d: 0.25 }] })), /hole 1 at 3\.7, 7\.7 is off the plate/);
});

// R-04: a square notch flush with a square corner makes an L; the outline ran up the corner and straight back down,
// which read as two parts of the edge touching (0 steel) and wrote an overlapping line. A hair of a corner radius did
// the same. The file is one closed L, every line once.
test("a notch flush with a square corner is cut as one closed L, and a hair of a corner radius is a square corner", () => {
  for (const notch of [{ edge: "top", at: 0.5, w: 1, depth: 1 }, { edge: "top", at: 5.5, w: 1, depth: 1 }, { edge: "left", at: 0.5, w: 1, depth: 1 }]) {
    const f = plateAlone({ notches: [notch] }).files[0]!;
    assert.equal(f.text.match(/^LINE$/gm)?.length, 6, `${JSON.stringify(notch)}: six sides of an L`);
    assert.deepEqual(looseEnds(f.text), [], "the edge closes");
  }
  for (const r of [5e-10, 7e-10, 1e-9]) {
    const f = plateAlone({ r }).files[0]!;
    assert.equal(f.text.match(/^LINE$/gm)?.length, 4, `r ${r}`);
  }
});

// R-09: a thin-web refusal says where the thin steel is, from the plate's lower left corner as drawn, and what to do.
test("a thin web is refused with where it is on the plate and what to do", () => {
  const comb = refused(() => blank({ notches: [{ edge: "top", at: 2, w: 1, depth: 1 }, { edge: "top", at: 3.0624, w: 1, depth: 1 }] }));
  assert.match(comb, /^Web Plate 6 x 4: the steel between two parts of its edge is 0\.0624", under the 0\.0625" the laser can cut\. No laser files were written\. It is at 2\.5312, [34](\.\d+)? from the plate's lower left corner: leave at least 1\/16" of steel there\.$/);
  const slot = refused(() => blank({ notches: [{ edge: "top", at: 3, w: 1, depth: 1 }], slots: [{ x: 3, y: 3 - 0.0624 - 0.25, w: 1, h: 0.5, r: 0 }] }));
  assert.match(slot, /^Web Plate 6 x 4: the steel between slot 1 and the edge is 0\.0624", .* It is at [23](\.\d+)?, 2\.9688 from the plate's lower left corner: move slot 1 in from the edge or make it smaller\.$/);
  const holes = refused(() => blank({ holes: [{ x: 2, y: 2, d: 0.5 }, { x: 2.55, y: 2, d: 0.5 }] }));
  assert.match(holes, /^Web Plate 6 x 4: the steel between holes 1 and 2 is 0\.05", .* It is at 2\.275, 2 from the plate's lower left corner: move them apart or make one smaller\.$/);
  // A hair under the limit is said to five places, not as the limit itself.
  assert.match(refused(() => blank({ slots: [{ x: 3, y: 0.06249 + 0.25, w: 1.5, h: 0.5, r: 0 }] })), /between slot 1 and the edge is 0\.06249", under the 0\.0625"/);
  // A tall plate is turned a quarter for its file; the place is still said as drawn.
  assert.match(refused(() => plateAlone({ w: 4, h: 8, holes: [{ x: 0.2375, y: 7, d: 0.375 }] })), /hole 1 and the edge is 0\.05", .* It is at 0\.025, 7 from the plate's lower left corner: move hole 1 in from the edge or make it smaller\.$/);
});

// R-10: a plate narrower than the laser's 1/16 across is refused whatever its shape: a disc's edge is four quarter arcs
// whose nearest ends never face each other, so its width was never measured.
test("a disc, or any plate, narrower than 1/16 is refused like a strip", () => {
  // Refused when drawn (QA BUG-03: each side at least 1/16), before any laser file is made.
  assert.equal(refused(() => plateAlone({ w: 0.05, h: 0.05, r: 0.025 })), `"Web Plate": at 0.05 x 0.05 it is too small to cut; each side must be at least 1/16.`);
  // And by the laser itself, the last guard.
  assert.match(refused(() => laserAlone({ w: 0.05, h: 0.05, r: 0.025 })), /^Web Plate [^:]+: the steel between two parts of its edge is 0\.05", under the 0\.0625" the laser can cut\./);
  assert.match(refused(() => laserAlone({ w: 6, h: 0.06 })), /is 0\.06", under the 0\.0625"/);
  assert.equal(plateAlone({ w: 0.0625, h: 0.0625, r: 0.03125 }).files.length, 1);
});
