// Step 1 of the end result (docs/END-RESULT.md): a plate drawn from scratch, saved in the
// design file as a step replayed after the template, like an override.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign } from "../src/build.ts";
import { cutList } from "../src/cutlist.ts";
import { Refusal } from "../src/design.ts";
import { stock } from "../src/stock.ts";
import { weight, worldBox, type SheetPart } from "../src/part.ts";

const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8"));

/** The plate in the end-result mock-ups: 4 x 4, 11 ga, four 3/8 holes 1/2 in from the edges, a 1-1/2 x 3/8 slot. */
const PLATE = {
  kind: "plate", name: "Mounting Plate 4x4", stock: "sheet 11ga", plane: "front", at: [10, 2, 6],
  w: 4, h: 4, r: 0.25,
  holes: [{ x: 0.5, y: 0.5, d: 0.375 }, { x: 3.5, y: 0.5, d: 0.375 }, { x: 0.5, y: 3.5, d: 0.375 }, { x: 3.5, y: 3.5, d: 0.375 }],
  slots: [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.1875 }],
};
const withPlates = (...drawn: unknown[]) => ({ ...structuredClone(king), drawn });
const drawnParts = (d: unknown) => buildDesign(d).parts.filter((p): p is SheetPart => p.role.startsWith("drawn."));

test("a drawn plate becomes a laser part of its stock, with its holes and slot", () => {
  const before = buildDesign(king).parts.length;
  const b = buildDesign(withPlates(PLATE));
  assert.equal(b.parts.length, before + 1);
  const [p] = drawnParts(withPlates(PLATE));
  assert.ok(p);
  assert.equal(p.shape, "sheet");
  assert.equal(p.name, "Mounting Plate 4x4");
  assert.equal(p.laser, "Mounting Plate 4x4");
  assert.equal(p.stock, "sheet 11ga");
  assert.equal(p.process, "laser");
  assert.equal(p.orderedBy, "Kyle or Tone");
  assert.equal(p.finish, "raw");
  assert.deepEqual([p.w, p.h, p.r], [4, 4, 0.25]);
  assert.equal(p.holes.length, 4);
  assert.deepEqual(p.slots, PLATE.slots);
});

test("the plate sits where it is drawn: at is the corner you see, the thickness goes away from you", () => {
  const t = stock("sheet 11ga").kind === "sheet" ? (stock("sheet 11ga") as { t: number }).t : 0;
  const near = (a: readonly number[], b: number[]) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]!) < 1e-9, `${a} vs ${b}`));
  const [front] = drawnParts(withPlates(PLATE));
  near(worldBox(front!), [10, 14, 2, 2 + t, 6, 10]);
  const [top] = drawnParts(withPlates({ ...PLATE, plane: "top" }));
  near(worldBox(top!), [10, 14, 2, 6, 6 - t, 6]);
  const [side] = drawnParts(withPlates({ ...PLATE, plane: "side" }));
  near(worldBox(side!), [10 - t, 10, 2, 6, 6, 10]);
});

test("a drawn plate is on the cut list and in the weight", () => {
  const base = cutList(buildDesign(king).parts);
  const cl = cutList(buildDesign(withPlates(PLATE)).parts);
  const line = cl.laser.find((l) => l.where === "Mounting Plate 4x4");
  assert.ok(line, "laser line for the drawn plate");
  assert.equal(line.qty, 1);
  assert.equal(line.holes, 4);
  assert.equal(line.material, "11 ga");
  const [p] = drawnParts(withPlates(PLATE));
  assert.ok(Math.abs(cl.weightLb - base.weightLb - weight(p!)) < 1e-9);
  assert.ok(weight(p!) > 0);
});

test("a finish, colour and assembly can be given", () => {
  const [p] = drawnParts(withPlates({ ...PLATE, finish: "powder-coat", color: "red", assembly: "Mounting" }));
  assert.equal(p!.finish, "powder-coat");
  assert.equal(p!.color, "red");
  assert.equal(p!.assembly, "Mounting");
});

test("two plates get their own roles, and plate on mesh is cut by hand", () => {
  const ps = drawnParts(withPlates(PLATE, { ...PLATE, name: "Spacer", stock: "mesh #9 1/8", holes: [], slots: [] }));
  assert.deepEqual(ps.map((p) => p.role), ["drawn.1", "drawn.2"]);
  assert.equal(ps[1]!.process, "hand cut");
});

// QA NEW-07: expanded mesh is weighed by its pounds per square foot, over the steel that is really there: its outline,
// round corners, chamfers and notches, less its holes and slots, as solid sheet is.
test("a drawn mesh plate is weighed by its true area: a triangle half the square, a hole, round corners, a chamfer, a notch and a slot taken out", async () => {
  const { drawnParts: parts } = await import("../src/drawn.ts");
  const m = { kind: "plate", name: "Mesh", stock: "mesh #9 1/8", plane: "front", at: [0, 0, 0], w: 24, h: 24 } as const;
  const lb = (d: object) => weight(parts([d as never], 1)[0]!);
  const square = lb(m), perSqIn = square / 576;
  assert.ok(square > 0);
  const near = (got: number, area: number, what: string) => assert.ok(Math.abs(got - area * perSqIn) < 1e-9, `${what}: ${got} lb, not ${area * perSqIn} lb for ${area} sq in`);
  near(lb({ ...m, shape: [{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 0, y: 24 }] }), 288, "a triangle");
  near(lb({ ...m, holes: [{ x: 12, y: 12, d: 10 }] }), 576 - 25 * Math.PI, "a 10 in hole");
  near(lb({ ...m, r: 2 }), 576 - (4 - Math.PI) * 4, "R2 corners");
  near(lb({ ...m, chamfer: 2 }), 576 - 4 * 2, "2 in chamfers");
  near(lb({ ...m, notches: [{ edge: "top", at: 12, w: 4, depth: 3 }] }), 576 - 12, "a 4 x 3 notch");
  near(lb({ ...m, slots: [{ x: 12, y: 12, w: 6, h: 2, r: 1 }] }), 576 - (12 - (4 - Math.PI)), "a 6 x 2 slot");
});

test("a design without drawn plates is unchanged", () => {
  assert.deepEqual(buildDesign(king).parts, buildDesign({ ...structuredClone(king), drawn: [] }).parts);
});

const refuses = (plate: unknown, words: RegExp) => assert.throws(() => buildDesign(withPlates(plate)), (e: unknown) => e instanceof Refusal && words.test((e as Error).message));

test("a plate that cannot be cut is refused in plain words", () => {
  assert.throws(() => buildDesign({ ...structuredClone(king), drawn: "plate" }), (e: unknown) => e instanceof Refusal && /"drawn" must be a list/.test((e as Error).message));
  refuses({ ...PLATE, kind: "box" }, /plates, members and sketches can be drawn so far, not "box"/);
  refuses({ ...PLATE, stock: "tube 1x1 16ga" }, /not a sheet, plate or wood/);
  refuses({ ...PLATE, stock: "unobtainium" }, /no stock called "unobtainium"/);
  refuses({ ...PLATE, plane: "back" }, /front, top or side/);
  refuses({ ...PLATE, w: 0 }, /width and height/);
  refuses({ ...PLATE, h: -2 }, /width and height/);
  refuses({ ...PLATE, r: 3 }, /corner radius/);
  refuses({ ...PLATE, at: [1, 2] }, /"at"/);
  refuses({ ...PLATE, name: "" }, /name/);
  refuses({ ...PLATE, name: "A/B" }, /folder path/);
  refuses({ ...PLATE, finish: "chrome" }, /finish/);
  refuses({ ...PLATE, holes: [{ x: 0.1, y: 2, d: 0.375 }] }, /hole 1 .* runs off the plate/);
  refuses({ ...PLATE, holes: [{ x: 2, y: 2, d: 0 }] }, /hole 1 .* size/);
  refuses({ ...PLATE, holes: [{ x: 1, y: 1, d: 0.5 }, { x: 1.2, y: 1, d: 0.5 }] }, /holes 1 and 2 overlap/);
  refuses({ ...PLATE, slots: [{ x: 3.5, y: 2, w: 1.5, h: 0.375, r: 0.1875 }] }, /slot 1 .* runs off the plate/);
  refuses({ ...PLATE, slots: [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.5 }] }, /slot 1.*corner radius/);
  refuses({ ...PLATE, holes: [{ x: 2, y: 2, d: 0.375 }] }, /hole 1 and slot 1 overlap/);
});

test("two drawn plates may not share a name", () => {
  assert.throws(() => buildDesign(withPlates(PLATE, PLATE)), (e: unknown) => e instanceof Refusal && /two drawn parts are called "Mounting Plate 4x4"/i.test((e as Error).message));
});

test("a drawn plate's part name carries its size (R50), unless the name already does; the laser keeps the name as typed", () => {
  const [a, b] = drawnParts(withPlates({ ...PLATE, name: "Spacer", w: 2, h: 3.5, holes: [], slots: [] }, PLATE));
  assert.equal(a!.name, "Spacer 2 x 3-1/2");
  assert.equal(a!.laser, "Spacer");
  assert.equal(a!.where, "Spacer");
  assert.equal(b!.name, "Mounting Plate 4x4");
});

test("toward: the thickness comes toward you instead, so a plate sits on the face it is drawn against", () => {
  const t = (stock("sheet 11ga") as { t: number }).t;
  const near = (a: readonly number[], b: number[]) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]!) < 1e-9, `${a} vs ${b}`));
  near(worldBox(drawnParts(withPlates({ ...PLATE, toward: true }))[0]!), [10, 14, 2 - t, 2, 6, 10]);
  near(worldBox(drawnParts(withPlates({ ...PLATE, plane: "top", toward: true }))[0]!), [10, 14, 2, 6, 6, 6 + t]);
  near(worldBox(drawnParts(withPlates({ ...PLATE, plane: "side", toward: true }))[0]!), [10, 10 + t, 2, 6, 6, 10]);
  refuses({ ...PLATE, toward: "yes" }, /"toward" is yes or no/);
});

// END-RESULT B8: hole patterns, each from one hole.
test("a row of holes steps from the first; a grid is rows of rows; a bolt circle spaces them evenly round the first hole's centre", async () => {
  const { holeRow, holeGrid, boltCircle } = await import("../src/drawn.ts");
  assert.deepEqual(holeRow({ x: 1, y: 0.5, d: 0.25 }, 4, 1.5), [{ x: 1, y: 0.5, d: 0.25 }, { x: 2.5, y: 0.5, d: 0.25 }, { x: 4, y: 0.5, d: 0.25 }, { x: 5.5, y: 0.5, d: 0.25 }]);
  assert.deepEqual(holeRow({ x: 1, y: 1, d: 0.25 }, 3, 0, 2).map((h) => h.y), [1, 3, 5], "a row up the plate");
  const g = holeGrid({ x: 0.5, y: 0.5, d: 0.375 }, 3, 2, 1, 2);
  assert.deepEqual(g.map((h) => [h.x, h.y]), [[0.5, 0.5], [1.5, 0.5], [2.5, 0.5], [0.5, 2.5], [1.5, 2.5], [2.5, 2.5]]);
  const c = boltCircle({ x: 3, y: 3, d: 0.375 }, 4, 4);
  assert.deepEqual(c.map((h) => [h.x, h.y]), [[3, 5], [1, 3], [3, 1], [5, 3]], "the first straight up, the rest counter-clockwise");
  const six = boltCircle({ x: 0, y: 0, d: 0.25 }, 6, 2, 0);
  assert.deepEqual(six.map((h) => [h.x, h.y]), [[1, 0], [0.5, 0.866], [-0.5, 0.866], [-1, 0], [-0.5, -0.866], [0.5, -0.866]]);
  assert.throws(() => holeRow({ x: 0, y: 0, d: 0.25 }, 0, 1), /a row is a whole number of holes, 1 or more; 0 is not/);
  assert.throws(() => boltCircle({ x: 0, y: 0, d: 0.25 }, 1, 2), /2 or more/);
  assert.throws(() => boltCircle({ x: 0, y: 0, d: 0.25 }, 4, 0), /diameter must be more than 0/);
});

// END-RESULT B9: chamfered corners and square notches make the plate an exact outline.
test("a chamfered, notched plate: its outline, its weight less the corners, the notch and the holes, and its refusals", async () => {
  const { drawnOutline, checkDrawn, drawnParts } = await import("../src/drawn.ts");
  const { outlineArea } = await import("../src/outlines.ts");
  const base = { kind: "plate", name: "Bracket", stock: "sheet 11ga", plane: "front", at: [0, 0, 0] as [number, number, number], w: 6, h: 4 } as const;
  assert.equal(drawnOutline(base), undefined, "a plain plate is no outline");
  const p = { ...base, chamfer: 0.5, notches: [{ edge: "top" as const, at: 3, w: 2, depth: 1 }], holes: [{ x: 1, y: 1, d: 0.5 }] };
  checkDrawn([p]);
  const o = drawnOutline(p)!;
  // 6 x 4, less four corners of 1/2 x 1/2 / 2, less the 2 x 1 notch.
  assert.ok(Math.abs(outlineArea(o) - (24 - 4 * 0.125 - 2)) < 1e-9, String(outlineArea(o)));
  const [part] = drawnParts([p], 1);
  assert.ok(part?.shape === "sheet" && part.outline && part.r === 0 && part.holes.length === 1);
  const t = (stock("sheet 11ga") as { t: number }).t;
  const lb = weight(part!) / t / (weight({ ...part!, outline: undefined, holes: [], w: 1, h: 1, r: 0 } as SheetPart) / t);
  assert.ok(Math.abs(lb - (24 - 0.5 - 2 - Math.PI * 0.0625)) < 1e-6, `area by weight ${lb}`);
  // A notch with round corners: the arcs go in the outline and it still closes.
  const round = drawnOutline({ ...base, r: 0.5, notches: [{ edge: "bottom", at: 3, w: 1, depth: 0.5 }] })!;
  assert.ok(Math.abs(outlineArea(round) - (24 - (4 - Math.PI) * 0.25 - 0.5)) < 1e-9);
  for (const [bad, why] of [
    [{ ...base, r: 0.25, chamfer: 0.25 }, /round or chamfered, not both/],
    [{ ...base, chamfer: 3 }, /chamfer must be from 0 to half the smaller side/],
    [{ ...base, chamfer: 0.5, notches: [{ edge: "top", at: 0.6, w: 1, depth: 1 }] }, /notch 1 runs into a corner/],
    [{ ...base, notches: [{ edge: "left", at: 2, w: 1, depth: 6 }] }, /would cut the plate in two/],
    [{ ...base, notches: [{ edge: "middle", at: 2, w: 1, depth: 1 }] }, /bottom, right, top or left edge/],
    [{ ...base, notches: [{ edge: "top", at: 3, w: 2, depth: 1 }], holes: [{ x: 3, y: 3.2, d: 0.5 }] }, /hole 1 runs into notch 1/],
    [{ ...base, notches: [{ edge: "top", at: 3, w: 2, depth: 3 }, { edge: "bottom", at: 3, w: 2, depth: 2 }] }, /notches 1 and 2 run into each other/],
  ] as const) assert.throws(() => checkDrawn([bad]), why as RegExp);
});

// END-RESULT B9: a free outline, its corners placed one by one, each may be rounded with a true arc.
test("a plate drawn corner by corner: an L bracket and a round-ended tab, their areas exact, holes kept inside, and its refusals", async () => {
  const { drawnOutline, checkDrawn, drawnParts } = await import("../src/drawn.ts");
  const { outlineArea } = await import("../src/outlines.ts");
  const base = { kind: "plate", name: "L Bracket", stock: "sheet 11ga", plane: "front", at: [0, 0, 0] as [number, number, number] } as const;
  // An L, legs 1-1/2 wide, its inside corner rounded 1/2: the rounding adds r^2 (1 - pi/4) of steel.
  const L = { ...base, w: 6, h: 4, shape: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 1.5 }, { x: 1.5, y: 1.5, r: 0.5 }, { x: 1.5, y: 4 }, { x: 0, y: 4 }], holes: [{ x: 0.75, y: 3.25, d: 0.375 }, { x: 5.25, y: 0.75, d: 0.375 }] };
  checkDrawn([L]);
  const o = drawnOutline(L)!;
  assert.ok(Math.abs(outlineArea(o) - (6 * 1.5 + 1.5 * 2.5 + 0.25 * (1 - Math.PI / 4))) < 1e-9, String(outlineArea(o)));
  assert.equal(o.outer.filter((g) => g.kind === "arc").length, 1);
  const arc = o.outer.find((g) => g.kind === "arc")!;
  assert.equal(arc.kind === "arc" && arc.ccw, false, "an inside corner rounds the other way");
  // A tab 2 wide with a half-round end: two corners of radius 1 on its 2 in top edge make one half circle.
  const tab = { ...base, name: "Tab", w: 2, h: 3, shape: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3, r: 1 }, { x: 0, y: 3, r: 1 }], holes: [{ x: 1, y: 2, d: 0.5 }] };
  checkDrawn([tab]);
  assert.ok(Math.abs(outlineArea(drawnOutline(tab)!) - (4 + Math.PI / 2)) < 1e-9);
  // The same corners clockwise make the same plate.
  const back = drawnOutline({ ...tab, shape: [...tab.shape].reverse() })!;
  assert.ok(Math.abs(outlineArea(back) - (4 + Math.PI / 2)) < 1e-9);
  // It becomes a part with its outline and holes, weighed from them.
  const [part] = drawnParts([L], 1);
  assert.ok(part?.shape === "sheet" && part.outline && part.r === 0 && part.holes.length === 2);
  const t = (stock("sheet 11ga") as { t: number }).t;
  const area = weight(part!) / t / (weight({ ...part!, outline: undefined, holes: [], w: 1, h: 1, r: 0 } as SheetPart) / t);
  assert.ok(Math.abs(area - (outlineArea(o) - 2 * Math.PI * 0.1875 ** 2)) < 1e-6, `area by weight ${area}`);
  for (const [bad, why] of [
    [{ ...tab, shape: tab.shape.slice(0, 2) }, /at least 3 corners/],
    [{ ...tab, shape: tab.shape.map((p) => ({ ...p, x: p.x + 1 })) }, /lowest x and the lowest y must be 0/],
    [{ ...tab, w: 3 }, /width and height \(3 x 3\) must be how far its corners reach \(2 x 3\)/],
    [{ ...base, w: 2, h: 2, shape: [{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 2, y: 0 }, { x: 0, y: 2 }] }, /edge from corner 1 to 2 runs into the edge from corner 3 to 4/],
    [{ ...tab, shape: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3, r: 1.2 }, { x: 0, y: 3, r: 1 }] }, /roundings of corners 3 and 4 need 2.2 of the 2 edge/],
    [{ ...base, w: 2, h: 2, shape: [{ x: 0, y: 0 }, { x: 1, y: 0, r: 0.2 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }] }, /corner 2 is on a straight edge/],
    [{ ...base, w: 2, h: 2, shape: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }] }, /corners 2 and 3 are in the same place/],
    [{ ...L, holes: [{ x: 4, y: 3, d: 0.375 }] }, /hole 1 at 4, 3 runs off the plate's edge/],
    [{ ...L, holes: [], slots: [{ x: 1.5, y: 2, w: 1, h: 0.375, r: 0.1875 }] }, /slot 1 at 1.5, 2 runs off the plate's edge/],
    [{ ...L, r: 0.25 }, /takes no corner radius, chamfer or notches/],
  ] as const) assert.throws(() => checkDrawn([bad]), why as RegExp);
});

// QA NEW-04: a corner's rounding is a true arc; one that sweeps across another edge or another rounding tangles the
// outline (the laser would cut a loop that crosses itself, and its weight would come from the tangle). Refused, naming the
// corner and what it runs into.
test("a rounding that runs into another edge or another rounding is refused, naming the corner and the edge", async () => {
  const { checkDrawn } = await import("../src/drawn.ts");
  const p = { kind: "plate", name: "Arrow", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 10, h: 6 } as const;
  // An arrow head: its R2 point sweeps past the notch at corner 3, across both edges that meet there.
  const arrow = { ...p, shape: [{ x: 0, y: 3, r: 2 }, { x: 10, y: 0 }, { x: 4, y: 3 }, { x: 10, y: 6 }] };
  // A wedge cut in under an R3 corner: the rounding crosses both edges of the wedge.
  const wedge = { ...p, name: "Wedge", shape: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 6, r: 3 }, { x: 6, y: 6 }, { x: 9.5, y: 5.5 }, { x: 5, y: 5 }, { x: 0, y: 5 }] };
  // The arrow with its notch rounded too: the point's rounding now crosses the notch's rounding, not a straight edge.
  const both = { ...arrow, shape: arrow.shape.map((c, i) => (i === 2 ? { ...c, r: 0.6 } : c)) };
  for (const [bad, why] of [
    [arrow, /^"Arrow": the rounding of corner 1 runs into the edge from corner 2 to 3; make its radius smaller\.$/],
    [{ ...arrow, shape: [...arrow.shape].reverse() }, /^"Arrow": the rounding of corner 4 runs into the edge from corner 1 to 2; make its radius smaller\.$/],
    [wedge, /^"Wedge": the rounding of corner 3 runs into the edge from corner 4 to 5; make its radius smaller\.$/],
    [both, /^"Arrow": the roundings of corners 1 and 3 run into each other; make a radius smaller\.$/],
  ] as const) assert.throws(() => checkDrawn([bad]), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  // With the radius made smaller each one passes, and so do roundings that only meet end to end (a half-round tab end, an
  // S of two roundings on one edge) or sit clear beside a notch.
  checkDrawn([{ ...arrow, shape: [{ x: 0, y: 3, r: 0.5 }, ...arrow.shape.slice(1)] }]);
  checkDrawn([{ ...wedge, shape: wedge.shape.map((c, i) => (i === 2 ? { ...c, r: 0.25 } : c)) }]);
  checkDrawn([{ ...both, shape: both.shape.map((c, i) => (i === 0 ? { ...c, r: 0.5 } : c)) }]);
  checkDrawn([{ ...p, name: "Tab", w: 2, h: 3, shape: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3, r: 1 }, { x: 0, y: 3, r: 1 }] }]);
  checkDrawn([{ ...p, name: "Step", w: 4, h: 3, shape: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1, r: 0.5 }, { x: 3, y: 1, r: 0.5 }, { x: 3, y: 3 }, { x: 0, y: 3 }] }]);
  checkDrawn([{ ...p, name: "Notched", w: 6, h: 4, shape: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4, r: 1 }, { x: 4, y: 4 }, { x: 4, y: 3 }, { x: 3, y: 3 }, { x: 3, y: 4 }, { x: 0, y: 4 }] }]);
  // QA R2-01: a rounding that uses up its whole edge ends on the next corner, which is sharp: it only joins the edge
  // beyond that corner end to end. A half round, a quarter round, a D and a full-width round tab end all pass, as on main.
  for (const [name, w, h, shape] of [
    ["Half Round", 4, 2, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2, r: 2 }, { x: 0, y: 2, r: 2 }]],
    ["Quarter Round", 12, 12, [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 12, r: 12 }, { x: 0, y: 12 }]],
    ["D", 4, 2, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2, r: 2 }, { x: 0, y: 2 }]],
    ["Round End", 2, 3, [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3, r: 2 }, { x: 0, y: 3 }]],
  ] as const) checkDrawn([{ ...p, name, w, h, shape }]);
});

// QA R2-04: a drawn part's finish fits what it is made of, and a colour goes with a powder coat only, as the leg and
// conference tables already refuse. Otherwise the customer reads "red Gerarden gold powder coat, satin" or "Steel: raw pine."
test("a colour on any finish but powder coat, a wood finish on steel and a steel finish on wood are refused, naming the part", async () => {
  const { checkDrawn } = await import("../src/drawn.ts");
  const plate = { kind: "plate", name: "Wall Plate", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 6, h: 4 } as const;
  const wood = { kind: "plate", name: "Shelf", stock: "walnut 3/4", plane: "top", at: [0, 0, 10], w: 24, h: 12, grain: "lengthwise" } as const;
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 0.5], to: [24, 0.5, 0.5] } as const;
  const STEEL = /Pick a steel finish: "gold-satin", "black-matte", "raw-permalac", "powder-coat" or "raw"\.$/;
  for (const [bad, why] of [
    [{ ...plate, finish: "gold-satin", color: "red" }, /^"Wall Plate": a colour goes with the powder-coat finish only; Gerarden gold powder coat, satin is its own colour\. Take out the colour, or make the finish "powder-coat"\.$/],
    [{ ...plate, color: "red" }, /^"Wall Plate": a colour goes with the powder-coat finish only; raw steel is its own colour\. Take out the colour, or make the finish "powder-coat"\.$/],
    [{ ...rail, finish: "black-matte", color: "black" }, /^"Rail": a colour goes with the powder-coat finish only; black powder coat, matte is its own colour\./],
    [{ ...plate, finish: "pine-raw" }, new RegExp(`^"Wall Plate": raw pine is a finish for wood, and 1/4 plate is steel\\. ${STEEL.source}`)],
    [{ ...plate, finish: "stain per job" }, /^"Wall Plate": stained to match is a finish for wood, and 1\/4 plate is steel\./],
    [{ ...rail, finish: "pine-raw" }, /^"Rail": raw pine is a finish for wood, and 1x1 tube is steel\./],
    [{ ...wood, finish: "gold-satin" }, /^"Shelf": Gerarden gold powder coat, satin is a finish for steel, and Black walnut 3\/4 is wood\. Its finish is "stain per job"\.$/],
    [{ ...wood, finish: "pine-raw" }, /^"Shelf": raw pine is for pine, and Black walnut 3\/4 is black walnut\. Its finish is "stain per job"\.$/],
    [{ ...wood, color: "red" }, /^"Shelf": a colour goes with the powder-coat finish only, and Black walnut 3\/4 is wood; take out the colour\.$/],
  ] as const) assert.throws(() => checkDrawn([bad]), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  // What the house does pass: a named powder coat, the steel finishes, stain per job on wood, raw pine on pine.
  for (const ok of [{ ...plate, finish: "powder-coat", color: "red" }, { ...plate, finish: "gold-satin" }, { ...rail, finish: "raw-permalac" }, wood,
    { ...wood, finish: "stain per job" }, { ...wood, stock: "pine 3x1", finish: "pine-raw" }]) checkDrawn([ok]);
});

// END-RESULT B6: a plate cut from wood is a panel for the wood shop: on the wood list with its grain, weighed as wood.
test("a walnut panel drawn in the sketch: on the wood list with the grain asked for, weighed as walnut, made by the wood shop", () => {
  const panel = { kind: "plate", name: "Shelf Back", stock: "walnut 3/4", plane: "front", at: [10, 2, 6], w: 24, h: 12, grain: "lengthwise" };
  const [p] = drawnParts(withPlates(panel)) as unknown as import("../src/part.ts").PanelPart[];
  assert.equal(p!.shape, "panel");
  assert.equal(p!.grain, "lengthwise");
  assert.equal(p!.process, "wood shop");
  assert.equal(p!.finish, "stain per job");
  assert.equal(p!.name, "Shelf Back 24 x 12");
  // Its 3/4 thickness goes back from the corner, as a steel plate's does.
  const b = worldBox(p!);
  assert.deepEqual(b.map((x) => +x.toFixed(4)), [10, 34, 2, 2.75, 6, 18]);
  const cl = cutList(buildDesign(withPlates(panel)).parts);
  const line = cl.wood.find((l) => l.where === "Shelf Back");
  assert.ok(line, `wood line: ${JSON.stringify(cl.wood.map((l) => l.where))}`);
  assert.match(line.part, /walnut 3\/4 panel, lengthwise/i);
  assert.equal(cl.laser.find((l) => l.where === "Shelf Back"), undefined, "not on the laser list");
  const walnut = stock("walnut 3/4") as { density: number; t: number };
  assert.ok(Math.abs(weight(p!) - 24 * 12 * walnut.t * walnut.density) < 1e-9, String(weight(p!)));
  for (const [bad, why] of [
    [{ ...panel, grain: undefined }, /which way does the grain run\? Lengthwise/],
    [{ ...panel, grain: "sideways" }, /chevron or diagonal, not "sideways"/],
    [{ ...panel, holes: [{ x: 1, y: 1, d: 0.5 }] }, /a wood panel is drawn as a plain rectangle for now .*take out its holes/],
    [{ ...panel, r: 0.5 }, /take out its round or chamfered corners/],
    [{ ...PLATE, grain: "vertical" }, /grain is for wood; 11 ga has none/],
  ] as const) assert.throws(() => buildDesign(withPlates(bad)), why as RegExp);
});

// END-RESULT step 2 (WORKLIST C1): a member drawn as a line between two points with a profile from the stock list.
test("members drawn between two points: a tube, an upright angle, a sloped strap; on the saw list, weighed, placed on their line", async () => {
  const { memberFrame } = await import("../src/drawn.ts");
  const { sectionArea } = await import("../src/stock.ts");
  const tube = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [36, 30, 10] };
  const post = { kind: "member", name: "Post", stock: "angle 1x1x1/8", from: [40, 30, 0], to: [40, 30, 24] };
  const strap = { kind: "member", name: "Brace", stock: "strap 1/8x1", from: [50, 30, 0], to: [53, 30, 4] };
  const ps = buildDesign(withPlates(tube, post, strap)).parts.filter((p) => p.role.startsWith("drawn."));
  assert.deepEqual(ps.map((p) => [p.role, p.shape, p.name, p.process]), [
    ["drawn.1", "linear", "Rail 36", "saw"], ["drawn.2", "linear", "Post 24", "saw"], ["drawn.3", "linear", "Brace 5", "saw"],
  ]);
  // The tube's line is its middle: a 1 x 1 tube from 35.5 to 36.5 deep and 9.5 to 10.5 high, 36 long.
  assert.deepEqual(worldBox(ps[0] as never).map((x) => +x.toFixed(4)), [0, 36, 29.5, 30.5, 9.5, 10.5]);
  // The angle's line is its heel; an upright member's profile faces the back: legs along +x and +y from the line.
  const pb = worldBox(ps[1] as never).map((x) => +x.toFixed(4));
  assert.deepEqual(pb, [40, 41, 30, 31, 0, 24]);
  // Turned a quarter, the tube's profile rolls about its line; a square tube's box is the same, the frame is not.
  const f0 = memberFrame(tube as never), f1 = memberFrame({ ...tube, turn: 90 } as never);
  assert.deepEqual([f0.y, f0.z], [[0, 1, 0], [0, 0, 1]]);
  assert.deepEqual([f1.y, f1.z], [[0, 0, 1], [0, -1, 0]]);
  // The saw list has them, square both ends; the brace is a strap on the strap list.
  const cl = cutList(buildDesign(withPlates(tube, post, strap)).parts);
  const rail = cl.steel.find((l) => l.where === "Rail"), up = cl.steel.find((l) => l.where === "Post");
  assert.ok(rail && up, JSON.stringify(cl.steel.map((l) => l.where)));
  assert.equal(rail.length, 36);
  assert.ok(cl.straps.find((l) => l.where === "Brace"), "the brace on the strap list");
  // Weighed from its section and length.
  const w = weight(ps[0] as never), s = stock("tube 1x1 16ga")!;
  assert.ok(Math.abs(w - sectionArea(s) * 36 * weight({ ...ps[0]!, length: 1 } as never) / sectionArea(s)) < 1e-9 && w > 0);
  for (const [bad, why] of [
    [{ ...tube, stock: "sheet 11ga" }, /11 ga is not a tube, angle, channel or strap/],
    [{ ...tube, stock: "pipe 2" }, /no stock called "pipe 2"/],
    [{ ...tube, to: [0, 30, 10] }, /its two ends are in the same place/],
    [{ ...tube, to: [1, 2] }, /"to" must be the end's place/],
    [{ ...tube, turn: 45 }, /a quarter at a time: 0, 90, 180 or 270, not 45/],
    [{ ...tube, name: "" }, /Drawn member 1 needs a name/],
  ] as const) assert.throws(() => buildDesign(withPlates(bad)), why as RegExp);
  assert.throws(() => buildDesign(withPlates(tube, { ...PLATE, name: "Rail" })), /Two drawn parts are called "Rail"/);
});

// WORKLIST C2: a drawn member's ends: square or a 45 with its long point on a face; the saw list shows the code and length.
test("member ends: square or 45 with the long point picked; the saw list's cut code and long-point length; a mitre weighs less", () => {
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
  const both = { ...rail, ends: ["45 long top", "45 long top"] };
  const one = { ...rail, name: "Post", from: [30, 30, 0], to: [30, 30, 24], ends: ["square", "45 long left"] };
  const [m2, m1] = buildDesign(withPlates(both, one)).parts.filter((p) => p.role.startsWith("drawn.")) as import("../src/part.ts").LinearPart[];
  assert.deepEqual(m2!.ends, [{ angle: 45, long: "+z" }, { angle: 45, long: "+z" }]);
  assert.deepEqual(m1!.ends, [{ angle: 90 }, { angle: 45, long: "+y" }]);
  const cl = cutList(buildDesign(withPlates(both, one)).parts);
  assert.deepEqual(cl.steel.filter((l) => l.where === "Rail" || l.where === "Post").map((l) => `${l.cut} ${l.lengthText} ${l.where}`), ["45/45 24 Rail", "45/90 24 Post"]);
  // Each 45 on a 1 in tube takes off a half inch of its length's worth of steel (the centroid's depth from the long face).
  const sq = buildDesign(withPlates(rail)).parts.find((p) => p.role === "drawn.1")!;
  assert.ok(Math.abs(weight(m2!) / weight(sq) - 23 / 24) < 1e-9, String(weight(m2!) / weight(sq)));
  for (const [bad, why] of [
    [{ ...rail, ends: ["45 long top"] }, /"ends" is how its two ends are cut/],
    [{ ...rail, ends: ["square", "30 long top"] }, /its to end is cut "square", .*not "30 long top"/],
    [{ ...rail, to: [1.5, 30, 10], ends: ["45 long top", "45 long top"] }, /at 1-1\/2 long it is too short for its mitres; they cut back 2 between them/],
  ] as const) assert.throws(() => buildDesign(withPlates(bad)), why as RegExp);
});

// WORKLIST C4: a rectangle drawn as a frame gives four mitred tubes, the same as the template's door frame of that size.
test("a frame from a sketch: a 25-1/2 x 36 rectangle gives the bar's door frame, member for member: place, length, ends, saw list", async () => {
  const { rectFrame } = await import("../src/drawn.ts");
  const { bar } = await import("../src/index.ts");
  const HOUSE = {
    W: 89, D: 25, H: 42, finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "wood", back: "closed", dividers: true,
    bays: [{ w: 25, appliance: { kind: "fridge" } }, { w: 25, door: { hinge: "R", boxes: [{ fill: "mesh", h: 34 }], handle: "none" } }, { w: 25, appliance: { kind: "freezer" } }],
  };
  const tpl = bar.build(HOUSE).parts.filter((p) => /^door\.1\.tube\./.test(p.role)) as import("../src/part.ts").LinearPart[];
  assert.equal(tpl.length, 4);
  const drawn = rectFrame({ name: "Door", stock: "tube 1x1 16ga", plane: "front", at: [31.75, 1, 3.75], w: 25.5, h: 36 });
  assert.deepEqual(drawn.map((m) => m.name), ["Door Bottom", "Door Top", "Door Left", "Door Right"]);
  const ours = buildDesign({ ...withPlates(...drawn), template: "blank@1", params: {}, overrides: [] }).parts as import("../src/part.ts").LinearPart[];
  const r = (x: readonly number[]) => x.map((c) => +c.toFixed(6) + 0);
  for (const pos of ["bottom", "top", "left", "right"]) {
    const t = tpl.find((p) => p.role.endsWith(pos))!, o = ours.find((p) => p.name.toLowerCase().startsWith(`door ${pos}`))!;
    assert.deepEqual(r(worldBox(o)), r(worldBox(t)), `${pos} box`);
    assert.equal(o.length, t.length, `${pos} length`);
    assert.deepEqual(o.ends, t.ends, `${pos} ends`);
    assert.deepEqual([r(o.place.o), r(o.place.x), r(o.place.y)], [r(t.place.o), r(t.place.x), r(t.place.y)], `${pos} frame`);
    assert.ok(Math.abs(weight(o) - weight(t)) < 1e-9, `${pos} weight`);
  }
  // Each pair of alike rails is one line of 2 with both names (step 2.21, E19), as the template's own frame lists them.
  const lines = cutList(ours).steel.map((l) => `${l.qty} x ${l.cut} ${l.lengthText} ${l.where}`).sort();
  assert.deepEqual(lines, ["2 x 45/45 25-1/2 Door Bottom, Door Top", "2 x 45/45 36 Door Left, Door Right"]);
  // The same on the top and the side; a frame too small, or not of tube, is refused.
  for (const plane of ["top", "side"] as const) {
    const ms = rectFrame({ name: "F", stock: "tube 1x1 16ga", plane, at: [0, 0, 0], w: 20, h: 10 });
    const ps = buildDesign({ ...withPlates(...ms), template: "blank@1", params: {}, overrides: [] }).parts;
    assert.deepEqual(cutList(ps).steel.map((l) => `${l.qty} x ${l.cut} ${l.lengthText}`).sort(), ["2 x 45/45 10", "2 x 45/45 20"]);
  }
  assert.throws(() => rectFrame({ name: "F", stock: "tube 1x1 16ga", plane: "front", at: [0, 0, 0], w: 2, h: 10 }), /too small for 1x1 tube mitred at the corners/);
  assert.throws(() => rectFrame({ name: "F", stock: "angle 1x1x1/8", plane: "front", at: [0, 0, 0], w: 20, h: 10 }), /a frame is drawn in tube/);
});

// WORKLIST C3: snap a member's end to another member's end, or onto its nearest face.
test("snap an end: onto another member's end, or butted to its nearest face; the post then joins the rail", async () => {
  const { snapPoint } = await import("../src/drawn.ts");
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] } as const;
  // A post's top near the rail's underside goes onto it; past the rail's end it stops at the end.
  assert.deepEqual(snapPoint([5, 30, 3], rail as never), [5, 30, 9.5]);
  assert.deepEqual(snapPoint([30, 30.2, 3], rail as never), [24, 30.2, 9.5]);
  // Below and a little behind its back face, the nearest face is still the underside.
  assert.deepEqual(snapPoint([8, 31, 8], rail as never), [8, 31, 9.5]);
  // Beside it, the nearest face is the side.
  assert.deepEqual(snapPoint([12, 33, 10.2], rail as never), [12, 30.5, 10.2]);
  // A post drawn under the rail with its top snapped to the rail's underside: one joined frame.
  const post = { kind: "member", name: "Post", stock: "tube 1x1 16ga", from: [5, 30, 0], to: [...snapPoint([5, 30, 3], rail as never)] };
  const b = buildDesign({ ...withPlates(rail, post), template: "blank@1", params: {}, overrides: [] });
  assert.equal((b.parts.find((p) => p.name.startsWith("Post")) as { length: number }).length, 9.5);
});

// QA BUG-09: a key the program does not know is refused, naming it and the key meant, so a misspelt "hole" never sends
// a plate to the laser without its holes, nor a misspelt "end" leaves a mitre square.
test("an unknown key on a drawn plate or member, or inside a hole, slot, notch or corner, is refused, naming the key meant", async () => {
  const { checkDrawn } = await import("../src/drawn.ts");
  const member = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
  const tab = { kind: "plate", name: "Tab", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 2, h: 3, shape: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3, r: 1 }, { x: 0, y: 3, r: 1 }] };
  for (const [bad, why] of [
    [{ ...PLATE, hole: [{ x: 1, y: 1, d: 0.25 }] }, /"Mounting Plate 4x4": a drawn plate has no "hole"; did you mean "holes"\?/],
    [{ ...PLATE, r: 0, chamfre: 0.5 }, /a drawn plate has no "chamfre"; did you mean "chamfer"\?/],
    [{ ...PLATE, notch: [{ edge: "top", at: 2, w: 1, depth: 0.5 }] }, /a drawn plate has no "notch"; did you mean "notches"\?/],
    [{ ...PLATE, radius: 0.5 }, /a drawn plate has no "radius"; did you mean "r"\?/],
    [{ ...member, end: ["45 long top", "45 long top"] }, /"Rail": a drawn member has no "end"; did you mean "ends"\?/],
    [{ ...member, trun: 90 }, /a drawn member has no "trun"; did you mean "turn"\?/],
    [{ ...PLATE, holes: [{ x: 1, y: 1, dia: 0.25 }] }, /hole 1 has no "dia"; did you mean "d", its diameter\?/],
    [{ ...PLATE, r: 0, notches: [{ edge: "top", at: 2, w: 1, depth: 0.5, deep: 1 }] }, /notch 1 has no "deep"; did you mean "depth"\?/],
    [{ ...tab, shape: [{ x: 0, y: 0 }, { x: 2, y: 0, rad: 0.1 }, { x: 2, y: 3 }, { x: 0, y: 3 }] }, /corner 2 has no "rad"; did you mean "r"\?/],
    // QA F6: each kind has its own words, as the app's boxes say them: a hole's size is its diameter d; a slot is "long"
    // along w and "wide" across h.
    [{ ...PLATE, holes: [{ x: 1, y: 1, r: 0.25 }] }, /"Mounting Plate 4x4": hole 1 has no "r"; did you mean "d", its diameter\?/],
    [{ ...PLATE, holes: [{ x: 1, y: 1, radius: 0.25 }] }, /hole 1 has no "radius"; did you mean "d", its diameter\?/],
    [{ ...PLATE, slots: [{ ...PLATE.slots[0], length: 1 }] }, /slot 1 has no "length"; did you mean "w", its length\?/],
    [{ ...PLATE, slots: [{ ...PLATE.slots[0], wide: 1 }] }, /slot 1 has no "wide"; did you mean "h", its width\?/],
    [{ ...PLATE, slots: [{ ...PLATE.slots[0], width: 1 }] }, /slot 1 has no "width"; did you mean "h", its width\?/],
    [{ ...member, rotation: 90 }, /"Rail": a drawn member has no "rotation"; did you mean "turn"\?/],
    [{ ...member, Ends: ["square", "square"] }, /a drawn member has no "Ends"; did you mean "ends"\?/],
    // No key near it: the keys it takes, not a guess.
    [{ ...PLATE, id: 3 }, /"Mounting Plate 4x4": a drawn plate has no "id"; it takes kind, name, stock, plane, at, w, h, r, holes, slots, finish, color, assembly, toward, chamfer, notches, shape, grain, sketch, on and off\./],
    [{ ...PLATE, qty: 3 }, /a drawn plate has no "qty"; it takes kind, name/],
    [{ ...PLATE, thickness: 0.25 }, /a drawn plate has no "thickness"; did you mean "stock", which sets its thickness\?/],
    [{ ...member, length: 24 }, /"Rail": a drawn member has no "length"; it takes kind, name, stock, from, to, turn, finish, color, assembly, ends and off\./],
    [{ ...PLATE, holes: [{ x: 1, y: 1, d: 0.25, z: 0 }] }, /hole 1 has no "z"; it takes x, y and d\./],
    // An entry in a list that is not an object is said so, not taken for a hole with no size.
    [{ ...PLATE, holes: [[1, 1, 0.25]] }, /"Mounting Plate 4x4": hole 1 must be an object \(its x, y and d\)\./],
    [{ ...PLATE, slots: ["1 x 3/8"] }, /slot 1 must be an object \(its x, y, w, h and r\)\./],
    [{ ...PLATE, r: 0, notches: [null] }, /notch 1 must be an object \(its edge, at, w and depth\)\./],
    [{ ...tab, shape: [{ x: 0, y: 0 }, [2, 0], { x: 2, y: 3 }, { x: 0, y: 3 }] }, /corner 2 must be an object \(its x and y, and r if it is rounded\)\./],
  ] as const) assert.throws(() => checkDrawn([bad]), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  // Every key the app writes is known.
  checkDrawn([{ ...PLATE, finish: "powder-coat", color: "red", assembly: "Mounting", toward: true }, { ...member, turn: 90, finish: "powder-coat", color: "black", assembly: "Frame", ends: ["square", "45 long top"] }, tab]);
});

// QA CODE-06: a refusal counts each kind on its own (the first member is member 1, wherever it sits in the list), and
// says "drawn part" where it cannot yet tell a plate from a member.
test("a refusal names a drawn part by its own kind and count; drawn holds plates, members and sketches", async () => {
  const { checkDrawn } = await import("../src/drawn.ts");
  const member = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
  const said = (list: unknown, why: RegExp) => assert.throws(() => checkDrawn(list), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  said({ a: 1 }, /"drawn" must be a list of drawn plates, members and sketches\./);
  said([PLATE, { ...PLATE, name: "Spacer" }, { ...member, name: "" }], /Drawn member 1 needs a name/);
  said([member, { ...PLATE, name: " " }], /Drawn plate 1 needs a name/);
  said([member, null], /Drawn part 2 must be an object\./);
  said([PLATE, { ...PLATE, name: "B", kind: "box" }], /Drawn part 2: plates, members and sketches can be drawn so far, not "box"\./);
  // QA F7: no code words. A part with no kind says so; a misspelt kind is named, as any misspelt key is.
  said([{ name: "X", stock: "sheet 11ga" }], /^Drawn part 1 has no kind; it is a "plate", a "member" or a "sketch"\.$/);
  said([{ ...PLATE, kind: null }], /^Drawn part 1 has no kind; it is a "plate", a "member" or a "sketch"\.$/);
  said([PLATE, { ...PLATE, name: "B", kind: undefined, kidn: "plate" }], /^Drawn part 2: it has no "kidn"; did you mean "kind"\?$/);
  said([{ ...PLATE, r: 0, notches: [{ at: 2, w: 1, depth: 0.5 }] }], /^"Mounting Plate 4x4": notch 1 needs an edge: the bottom, right, top or left\.$/);
  said([{ ...PLATE, r: 0, notches: [{ edge: "side", at: 2, w: 1, depth: 0.5 }] }], /notch 1 is cut into the bottom, right, top or left edge, not "side"\./);
});

// QA BUG-01: holes and slots are held inside the plate's real edge (its round corners, chamfers, notches or free
// outline), not only its box, so a hole in a corner the radius or chamfer cuts away never goes to the laser.
test("a hole or slot off the plate's real edge is refused: round and chamfered corners, a V cut into a free outline", async () => {
  const { checkDrawn } = await import("../src/drawn.ts");
  const p = { kind: "plate", name: "Gusset", stock: "sheet 11ga", plane: "front", at: [0, 0, 0] } as const;
  const vee = { ...p, w: 4, h: 4, shape: [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 2, y: 1.5 }, { x: 2.5, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] };
  const ell = { ...p, w: 4, h: 4, shape: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 4 }, { x: 0, y: 4 }] };
  for (const [bad, why] of [
    [{ ...p, w: 3, h: 3, r: 1, holes: [{ x: 0.375, y: 0.375, d: 0.375 }] }, /"Gusset": hole 1 at 0.375, 0.375 runs off the plate's edge/],
    [{ ...p, w: 4, h: 4, r: 2, holes: [{ x: 0.3, y: 0.3, d: 0.25 }] }, /hole 1 at 0.3, 0.3 runs off the plate's edge/],
    [{ ...p, w: 4, h: 4, chamfer: 1, holes: [{ x: 0.3, y: 0.3, d: 0.25 }] }, /hole 1 at 0.3, 0.3 runs off the plate's edge/],
    [{ ...vee, slots: [{ x: 2, y: 0.75, w: 2, h: 0.25, r: 0.125 }] }, /slot 1 at 2, 0.75 runs off the plate's edge/],
    [{ ...p, w: 4, h: 4, r: 1, slots: [{ x: 0.5, y: 2, w: 0.5, h: 3.5, r: 0.05 }] }, /slot 1 at 0.5, 2 runs off the plate's edge/],
    // A square-cornered slot (r 0) is held to the edge by its corners too, not only its centre: past a chamfer, into a
    // round corner, into the cut-away of an L drawn corner by corner.
    [{ ...p, w: 4, h: 4, chamfer: 1, slots: [{ x: 0.5, y: 0.5, w: 0.6, h: 0.6, r: 0 }] }, /"Gusset": slot 1 at 0.5, 0.5 runs off the plate's edge/],
    [{ ...p, w: 4, h: 4, r: 1, slots: [{ x: 0.5, y: 0.5, w: 0.5, h: 0.5, r: 0 }] }, /slot 1 at 0.5, 0.5 runs off the plate's edge/],
    [{ ...ell, slots: [{ x: 0.9, y: 0.9, w: 1, h: 1, r: 0 }] }, /slot 1 at 0.9, 0.9 runs off the plate's edge/],
  ] as const) assert.throws(() => checkDrawn([bad]), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  // Clear of the edge they pass: a hole just inside a round corner, a slot beside the V, a hole touching a straight edge.
  checkDrawn([{ ...p, w: 4, h: 4, r: 1, holes: [{ x: 0.5, y: 0.5, d: 0.25 }] }]);
  checkDrawn([{ ...vee, slots: [{ x: 3.25, y: 1, w: 1, h: 0.25, r: 0.125 }] }]);
  checkDrawn([{ ...p, w: 4, h: 4, r: 0.25, holes: [{ x: 2, y: 0.25, d: 0.5 }] }]);
  // Square slots that only touch a straight edge, or sit clear of the cut-away, pass.
  checkDrawn([{ ...p, w: 4, h: 4, slots: [{ x: 2, y: 0.25, w: 1, h: 0.5, r: 0 }] }]);
  checkDrawn([{ ...ell, slots: [{ x: 0.5, y: 2, w: 1, h: 1, r: 0 }, { x: 2.5, y: 0.5, w: 1, h: 1, r: 0 }] }]);
  checkDrawn([{ ...p, w: 4, h: 4, chamfer: 1, slots: [{ x: 1, y: 1, w: 0.6, h: 0.6, r: 0 }] }]);
});

// QA BUG-02: notches that touch leave a sliver or a corner piece that falls out, so they are refused; a notch flush with
// a square corner is a step, drawn as one, with no line doubling back on itself for the laser to cut twice.
test("touching notches are refused; a notch flush with a square corner is drawn as a step", async () => {
  const { checkDrawn, drawnOutline } = await import("../src/drawn.ts");
  const { outlineArea } = await import("../src/outlines.ts");
  const p = { kind: "plate", name: "Bracket", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 4, h: 4 } as const;
  for (const [notches, why] of [
    [[{ edge: "bottom", at: 1.5, w: 1, depth: 1 }, { edge: "left", at: 1, w: 1, depth: 1 }], /"Bracket": notches 1 and 2 touch/],
    [[{ edge: "bottom", at: 1, w: 1, depth: 0.5 }, { edge: "bottom", at: 2, w: 1, depth: 0.5 }], /notches 1 and 2 touch/],
    [[{ edge: "bottom", at: 1.5, w: 1, depth: 1 }, { edge: "left", at: 1.5, w: 1, depth: 1 }], /notches 1 and 2 touch/],
    [[{ edge: "bottom", at: 2, w: 4, depth: 0.5 }], /notch 1 takes the whole bottom edge/],
  ] as const) assert.throws(() => checkDrawn([{ ...p, notches }]), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  // Flush with the lower-left corner: a step 1 wide and 1/2 up; the corner point is gone and nothing runs back on itself.
  const step = { ...p, notches: [{ edge: "bottom" as const, at: 0.5, w: 1, depth: 0.5 }, { edge: "top" as const, at: 3.5, w: 1, depth: 0.5 }] };
  checkDrawn([step]);
  const o = drawnOutline(step)!;
  assert.ok(Math.abs(outlineArea(o) - (16 - 0.5 - 0.5)) < 1e-9, String(outlineArea(o)));
  const segs = o.outer.filter((g) => g.kind === "line");
  assert.equal(segs.length, o.outer.length);
  segs.forEach((g, i) => {
    const n = segs[(i + 1) % segs.length]!;
    const [u, v] = [[g.b[0] - g.a[0], g.b[1] - g.a[1]], [n.b[0] - n.a[0], n.b[1] - n.a[1]]] as const;
    assert.ok(!(Math.abs(u[0] * v[1] - u[1] * v[0]) < 1e-12 && u[0] * v[0] + u[1] * v[1] < 0), `segment ${i + 1} runs back on itself: ${JSON.stringify([g, n])}`);
    assert.ok(Math.hypot(g.b[0] - n.a[0], g.b[1] - n.a[1]) < 1e-12, "the loop closes");
  });
  assert.ok(!o.outer.some((g) => (g.a[0] === 0 && g.a[1] === 0) || (g.a[0] === 4 && g.a[1] === 4)), "the cut-away corners are not on the outline");
  assert.deepEqual([Math.min(...segs.map((g) => g.a[0])), Math.max(...segs.map((g) => g.a[0])), Math.min(...segs.map((g) => g.a[1])), Math.max(...segs.map((g) => g.a[1]))], [0, 4, 0, 4]);
  // QA F5: with round or chamfered corners a notch from one corner to the other leaves two ears (a U-shaped plate), a
  // real part, not a smaller plate: it is drawn, the ears kept.
  for (const [corners, area] of [[{ r: 0.5 }, 16 - (1 - Math.PI / 4) - 3], [{ chamfer: 0.5 }, 16 - 0.5 - 3]] as const) {
    const u = { ...p, ...corners, notches: [{ edge: "bottom" as const, at: 2, w: 3, depth: 1 }] };
    checkDrawn([u]);
    const ou = drawnOutline(u)!;
    assert.ok(Math.abs(outlineArea(ou) - area) < 1e-9, `${JSON.stringify(corners)}: ${outlineArea(ou)}`);
    assert.equal(ou.outer.filter((g) => g.kind === "line" && g.a[1] === 0 && g.b[1] === 0).length, 0, "no bottom edge is left between the ears");
  }
});

// QA BUG-03 (Dave 2026-12-12, "The largest drawn plate"): a steel plate past the largest sheet the laser takes, 60 x 120
// either way round, is refused; so, as a sanity floor, is anything under 1/16 (the smallest size a drawing shows), and a
// point more than 1000 in from the origin, where a plate's width is lost to rounding.
test("a steel plate past 60 x 120, a size under 1/16, or a point past 1000 in from the origin is refused in plain words", async () => {
  const { checkDrawn } = await import("../src/drawn.ts");
  const p = { kind: "plate", name: "Big", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 4, h: 4 } as const;
  const member = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] } as const;
  for (const [bad, why] of [
    [{ ...p, w: 200, h: 150 }, /"Big": at 200 x 150 it will not fit the largest sheet the laser takes, 60 x 120 either way round/],
    [{ ...p, w: 121, h: 50 }, /at 121 x 50 it will not fit the largest sheet/],
    [{ ...p, w: 70, h: 70 }, /at 70 x 70 it will not fit/],
    [{ ...p, stock: "plate 1/4", w: 50, h: 130 }, /at 50 x 130 it will not fit/],
    [{ ...p, w: 1e-6, h: 1e-6 }, /"Big": at 0 x 0 it is too small to cut; each side must be at least 1\/16/],
    [{ ...p, w: 4, h: 0.05 }, /too small to cut; each side must be at least 1\/16/],
    [{ ...p, holes: [{ x: 2, y: 2, d: 1e-6 }] }, /"Big": hole 1 is 0 across, too small to cut; a hole must be at least 1\/16/],
    [{ ...p, slots: [{ x: 2, y: 2, w: 1, h: 1e-6, r: 0 }] }, /"Big": slot 1 is 1 x 0, too small to cut; a slot must be at least 1\/16 each way/],
    // QA F7: a figure too big to read (it would print as an exponent or a string of digits) is not printed.
    [{ ...p, at: [1e20, 0, 0] }, /^"Big": its corner is far out on X, more than 1000 in from the origin; keep every drawn part within 1000 in of it on X, Y and Z\.$/],
    [{ ...p, at: [0, 0, -1e21] }, /^"Big": its corner is far out on Z, more than 1000 in from the origin;/],
    [{ ...p, w: 1e21, h: 4 }, /^"Big": it will not fit the largest sheet the laser takes, 60 x 120 either way round; draw it in pieces that fit\.$/],
    [{ ...p, at: [0, -1000.5, 0] }, /its corner is at Y -1000.5, more than 1000 in from the origin/],
    [{ ...member, to: [24, 30, 2000] }, /"Rail": its to end is at Z 2000, more than 1000 in from the origin/],
    [{ ...member, from: [-1e9, 30, 10] }, /"Rail": its from end is far out on X, more than 1000 in/],
    [{ ...member, from: [-999999, 30, 10] }, /"Rail": its from end is at X -999999, more than 1000 in/],
  ] as const) assert.throws(() => checkDrawn([bad]), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  // The largest sheet either way round, and the smallest sizes, pass; so does a plate at the edge of the range, its width kept.
  checkDrawn([{ ...p, name: "A", w: 60, h: 120 }, { ...p, name: "B", w: 120, h: 60 }, { ...p, name: "C", w: 1 / 16, h: 1 / 16 }, { ...p, name: "D", holes: [{ x: 2, y: 2, d: 1 / 16 }] }]);
  // QA F8: the laser's sheet holds only what the laser cuts; expanded mesh is cut by hand (R72), so it is not held to it.
  // What limits a mesh panel (the sheet it comes on) is Dave's to say.
  checkDrawn([{ ...p, name: "Mesh", stock: "mesh #9 1/8", w: 61, h: 61 }]);
  const [far] = drawnParts(withPlates({ ...p, at: [1000, -1000, 1000] }));
  const b = worldBox(far!);
  assert.ok(Math.abs(b[1] - b[0] - 4) < 1e-9 && Math.abs(b[5] - b[4] - 4) < 1e-9, String(b));
});

// QA CODE-05: the slide plate is cut from a Blum mount blank beside a drawer's slide (R16); drawn as a member it could only
// ever fail R16, so it is refused, and the member's material list leaves it out.
test("a member of slide plate is refused, and the slide plate is not offered as a member's material", async () => {
  const { checkDrawn, isMemberStock } = await import("../src/drawn.ts");
  const strip = { kind: "member", name: "Plate strip", stock: "slide plate 1/8x1-5/8", from: [0, 0, 0], to: [10, 0, 0] };
  assert.throws(() => checkDrawn([strip]), (e: unknown) => e instanceof Refusal && /"Plate strip": the 1\/8 x 1-5\/8 slide plate is cut from a Blum mount blank beside a drawer's slide, not drawn; pick a strap, such as "strap 1\/8x1\.5"/.test((e as Error).message));
  assert.equal(isMemberStock(stock("slide plate 1/8x1-5/8")), false);
  assert.equal(isMemberStock(stock("strap 1/8x1.5")), true);
  assert.equal(isMemberStock(stock("sheet 11ga")), false);
});

// QA CODE-07: the laser files are named without regard to case, so "Tab" and "tab" are one name; refused when drawn, not
// late at the laser.
test("two drawn parts whose names differ only in case are refused when drawn", async () => {
  const { checkDrawn } = await import("../src/drawn.ts");
  const tab = { kind: "plate", name: "Tab", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 2, h: 2 };
  assert.throws(() => checkDrawn([tab, { ...tab, name: "tab", w: 3 }]), (e: unknown) => e instanceof Refusal && /Two drawn parts are called "Tab" and "tab"; the laser and the cut list name them alike, so give each its own name/.test((e as Error).message));
  assert.throws(() => checkDrawn([tab, tab]), (e: unknown) => /Two drawn parts are called "Tab"; give each its own name/.test((e as Error).message));
});

// QA BUG-06: the face snap goes to the profile's real steel, not its outer box: into an angle's inside corner onto the
// leg there, and down a channel's open top onto its web, so the end butts against steel instead of into it or in the air.
test("the face snap lands on an angle's inside leg and a channel's web, not on the profile's outer box", async () => {
  const { snapPoint } = await import("../src/drawn.ts");
  const angle = { kind: "member", name: "Angle", stock: "angle 1.5x1.5x1/8", from: [0, 0, 0], to: [24, 0, 0] } as const;
  assert.deepEqual(snapPoint([12, 0.5, 0.75], angle as never), [12, 0.125, 0.75]);
  assert.deepEqual(snapPoint([12, 1, 0.5], angle as never), [12, 1, 0.125], "nearer the bottom leg's top");
  assert.deepEqual(snapPoint([12, 0.5, 3], angle as never), [12, 0.5, 0.125], "from above, down past the open corner to the bottom leg");
  assert.deepEqual(snapPoint([12, 0.06, 3], angle as never), [12, 0.06, 1.5], "from above over the upright leg, its top");
  assert.deepEqual(snapPoint([12, 0.5, -2], angle as never), [12, 0.5, 0], "from below, the underside");
  const channel = { kind: "member", name: "Channel", stock: "channel 2x1x1/8", from: [0, 0, 0.5], to: [24, 0, 0.5] } as const;
  assert.deepEqual(snapPoint([12, 0, 3], channel as never), [12, 0, 0.125]);
  assert.deepEqual(snapPoint([12, 0.95, 3], channel as never), [12, 0.95, 1], "over a flange, its top");
  assert.deepEqual(snapPoint([12, 0, 0.6], channel as never), [12, 0, 0.125], "inside the channel, mid-way across, the web is nearest");
  assert.deepEqual(snapPoint([12, 0.5, 0.6], channel as never), [12, 0.875, 0.6], "inside the channel, near a flange, its inside face");
  assert.deepEqual(snapPoint([12, 0.98, 0.5], channel as never), [12, 1, 0.5], "in a flange's steel, out of its outside face");
});

// QA BUG-07 (Dave 2026-12-12, "What snap to its end means"): an end snapped to another member's end meets its real end.
// Both mitred: the two long points meet, outside corner to outside corner, exactly as Draw a frame makes its corners.
// Otherwise the end butts square against the other member's side, its outside face flush with that member's end.
test("snap to an end: mitred ends meet long point to long point as a frame's corners do; a square end butts flush", async () => {
  const { rectFrame, snapEnd } = await import("../src/drawn.ts");
  // Rebuild the frame's Left from a Left drawn anywhere on its line: its ends snapped to the Bottom's and the Top's ends.
  for (const plane of ["front", "top", "side"] as const) {
    const [bottom, top, left] = rectFrame({ name: "F", stock: "tube 1x1 16ga", plane, at: [3, 2, 1], w: 24, h: 30 });
    const along = left!.to.map((c, k) => c - left!.from[k]!);
    let m = { ...left!, from: left!.from.map((c, k) => c - along[k]! * 0.2) as [number, number, number], to: left!.to.map((c, k) => c + along[k]! * 0.1) as [number, number, number] };
    m = { ...m, to: snapEnd(m, "to", bottom!, "from") };
    m = { ...m, from: snapEnd(m, "from", top!, "to") };
    assert.deepEqual([m.from, m.to], [left!.from, left!.to], `${plane}: the Left rebuilt by its end snaps`);
  }
  // A square post under a 1x1 rail, its top snapped to the rail's from end: it butts square to the underside, its outside
  // face flush with the rail's end (the post's centre half its width in from it).
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 10], to: [24, 0.5, 10] } as const;
  const post = { kind: "member", name: "Post", stock: "tube 1x1 16ga", from: [0.5, 0.5, 0], to: [0.5, 0.5, 8] } as const;
  assert.deepEqual(snapEnd(post as never, "to", rail as never, "from"), [0.5, 0.5, 9.5]);
  assert.deepEqual(snapEnd(post as never, "to", { ...rail, from: rail.to, to: rail.from } as never, "to"), [0.5, 0.5, 9.5], "the same end of the rail, named the other way");
  assert.deepEqual(snapEnd({ ...post, from: [23.5, 0.5, 0], to: [23.5, 0.5, 8] } as never, "to", rail as never, "to"), [23.5, 0.5, 9.5], "at its to end, flush the other way");
  // A post standing on top of the rail's end, its bottom snapped: on the top face, flush.
  assert.deepEqual(snapEnd({ ...post, from: [0.5, 0.5, 14], to: [0.5, 0.5, 30] } as never, "from", rail as never, "from"), [0.5, 0.5, 10.5]);
  // A 2x1 post (wide along X, upright and unturned its width runs along X) is flush by half its width.
  assert.deepEqual(snapEnd({ ...post, stock: "tube 2x1 16ga", from: [1, 0.5, 0], to: [1, 0.5, 8] } as never, "to", rail as never, "from"), [1, 0.5, 9.5]);
  // Drawn half an inch over, it would lean 3 degrees once flush, which turns its profile (QA F2: a snap never turns a
  // member's profile): refused in plain words, naming the end to move and where, instead of landing somewhere.
  assert.throws(() => snapEnd({ ...post, stock: "tube 2x1 16ga" } as never, "to", rail as never, "from"),
    (e: unknown) => e instanceof Refusal && /^"Post": snapped to "Rail"'s from end, it would lean 3 degrees, and a leaning member's profile turns to follow its lean\. To keep it plumb, move its from end to X 1, Y 0\.5, Z 0, then snap again; for a brace, draw it leaning first\.$/.test((e as Error).message));
  // A rail run in from the side to another rail's end: it butts against that rail's side face, flush with its end.
  const side = { kind: "member", name: "Side", stock: "tube 1x1 16ga", from: [0.5, 20, 10], to: [0.5, 3, 10] } as const;
  assert.deepEqual(snapEnd(side as never, "to", rail as never, "from"), [0.5, 1, 10]);
  // In line with the rail, past its end: the two ends meet.
  assert.deepEqual(snapEnd({ ...side, from: [40, 0.5, 10], to: [27, 0.5, 10] } as never, "to", rail as never, "to"), [24, 0.5, 10]);
  // The face snap of a plumb post is the same as snapping the point.
  assert.deepEqual(snapEnd({ ...post, from: [3, 0.5, 0], to: [3, 0.5, 8] } as never, "to", rail as never, "face"), [3, 0.5, 9.5]);
  // QA F10: a member with both ends in one place has no direction to snap along; said as the member check says it, for
  // whichever of the two it is.
  for (const how of ["from", "to", "face"] as const) {
    assert.throws(() => snapEnd({ ...post, to: post.from } as never, "to", rail as never, how),
      (e: unknown) => e instanceof Refusal && /^"Post": its two ends are in the same place; a member must be at least 1\/16 long\.$/.test((e as Error).message), how);
    assert.throws(() => snapEnd(post as never, "to", { ...rail, to: rail.from } as never, how),
      (e: unknown) => e instanceof Refusal && /^"Rail": its two ends are in the same place; a member must be at least 1\/16 long\.$/.test((e as Error).message), how);
  }
});

// QA F2: the place an end snaps to does not hang on where it was dragged from, and a snap never turns a member's profile.
// A member that lands within a degree of plumb stands upright; one that was upright and would lean is refused, naming the
// end to move and where, unless its steel is the same either way (a square tube, square-cut).
test("an end snap lands where the member was made, wherever its end was dragged; it never turns a profile", async () => {
  const { rectFrame, snapEnd, memberFrame } = await import("../src/drawn.ts");
  // Every corner of a frame on each plane, its end dragged up to 2 in any way, snaps back to where it was made.
  for (const plane of ["front", "top", "side"] as const) {
    const [bottom, top, left, right] = rectFrame({ name: "F", stock: "tube 1x1 16ga", plane, at: [0, 0, 0], w: 24, h: 30 });
    for (const side of [left!, right!]) for (const e of ["from", "to"] as const) for (const tg of [bottom!, top!]) for (const te of ["from", "to"] as const) {
      if (Math.hypot(...side[e].map((c, k) => c - tg[te][k]!)) >= 1.5) continue;
      for (const dx of [-2, -1, -0.5, 0.5, 1, 2]) for (const ax of [0, 1, 2]) {
        const start = side[e].map((c, k) => c + (k === ax ? dx : 0)) as [number, number, number];
        assert.deepEqual(snapEnd({ ...side, [e]: start }, e, tg, te), side[e], `${plane}: ${side.name} ${e} dragged ${dx} on ${"XYZ"[ax]}`);
      }
    }
  }
  // The angle corner: its Left's from end dragged off the corner comes back to it, upright, though its to end was already right.
  const ab = { kind: "member", name: "Bottom", stock: "angle 1.5x1.5x1/8", from: [0, 0, 0], to: [24, 0, 0], ends: ["45 long bottom", "45 long bottom"] } as const;
  const al = { kind: "member", name: "Left", stock: "angle 1.5x1.5x1/8", from: [0, 0, 0], to: [0, 0, 30], ends: ["45 long right", "45 long right"] } as const;
  for (const from of [[0.3, 0, 2], [2, 0, 1], [0, -1.5, 0.5]] as [number, number, number][]) assert.deepEqual(snapEnd({ ...al, from } as never, "from", ab as never, "from"), [0, 0, 0], JSON.stringify(from));
  // A plumb angle post snapped to a rail's end would lean 3 degrees and turn its legs: refused, naming its from end and where.
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 10], to: [24, 0.5, 10] } as const;
  const anglePost = { kind: "member", name: "Post", stock: "angle 1.5x1.5x1/8", from: [0.5, 0.5, 0], to: [0.5, 0.5, 8] } as const;
  assert.throws(() => snapEnd(anglePost as never, "to", rail as never, "from"),
    (e: unknown) => e instanceof Refusal && /^"Post": snapped to "Rail"'s from end, it would lean 3(\.\d)? degrees, .* move its from end to X 0, Y 0\.25, Z 0, then snap again/.test((e as Error).message), "angle post");
  // Moved there, it snaps plumb, its legs as they were.
  const moved = { ...anglePost, from: [0, 0.25, 0] } as const;
  const to = snapEnd(moved as never, "to", rail as never, "from");
  assert.deepEqual(to, [0, 0.25, 9.5]);
  const [was, now] = [memberFrame(anglePost as never), memberFrame({ ...moved, to } as never)];
  assert.deepEqual([now.y, now.z], [was.y, was.z], "its legs face the same way");
  // A channel post likewise; one drawn right under the rail's end stays plumb.
  const ch = { kind: "member", name: "Post", stock: "channel 2x1x1/8", from: [1.5, 0.5, 0], to: [1.5, 0.5, 8] } as const;
  assert.throws(() => snapEnd(ch as never, "to", rail as never, "from"), (e: unknown) => e instanceof Refusal && /move its from end to X 1, Y 0\.5, Z 0,/.test((e as Error).message), "channel");
  assert.deepEqual(snapEnd({ ...ch, from: [1, 0.5, 0] } as never, "to", rail as never, "from"), [1, 0.5, 9.5]);
});

// QA F3, F4, F9: a butted end touches the target with its own steel: the steel of its end nearest the target lies on the
// face (not its line), the face is the first steel under its whole end, and in line its end meets the target's end steel.
test("a butted end lands with its own steel on the target's steel: a leaning brace, an off-centre post, in line", async () => {
  const { snapEnd } = await import("../src/drawn.ts");
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 10], to: [24, 0.5, 10] } as const;
  // A 45 brace coming up from the front: its end's nearest edge lands on the rail's front face, not below its underside.
  const brace = { kind: "member", name: "Brace", stock: "tube 1x1 16ga", from: [0.5, -10, 0], to: [0.5, -1, 9] } as const;
  const b = snapEnd(brace as never, "to", rail as never, "from");
  const { memberFrame } = await import("../src/drawn.ts");
  const f = memberFrame({ ...brace, to: b } as never);
  const corners = [-0.5, 0.5].flatMap((sy) => [-0.5, 0.5].map((sz) => [0, 1, 2].map((k) => b[k]! + f.y[k]! * sy + f.z[k]! * sz)));
  const nearest = corners.filter((c) => Math.abs(c[1]! - Math.max(...corners.map((q) => q[1]!))) < 1e-6);
  for (const c of nearest) {
    assert.ok(Math.abs(c[1]!) < 1e-3, `on the front face: ${JSON.stringify(c)}`);
    assert.ok(c[2]! >= 9.5 - 1e-3 && c[2]! <= 10.5 + 1e-3, `within the face's height: ${JSON.stringify(c)}`);
  }
  // A post coming down onto a channel or an angle off its line's centre stops on the flange or leg its body is over.
  const channel = { kind: "member", name: "Channel", stock: "channel 2x1x1/8", from: [0, 0, 0.5], to: [24, 0, 0.5] } as const;
  const angle = { kind: "member", name: "Angle", stock: "angle 1.5x1.5x1/8", from: [0, 0, 0], to: [24, 0, 0] } as const;
  const down = (y: number) => ({ kind: "member", name: "Post", stock: "tube 1x1 16ga", from: [12, y, 10], to: [12, y, 3] });
  assert.deepEqual(snapEnd(down(-0.7) as never, "to", channel as never, "face"), [12, -0.7, 1], "on the near flange");
  assert.deepEqual(snapEnd(down(0) as never, "to", channel as never, "face"), [12, 0, 0.125], "between the flanges, on the web");
  assert.deepEqual(snapEnd(down(0.3) as never, "to", angle as never, "face"), [12, 0.3, 1.5], "on the upright leg");
  assert.deepEqual(snapEnd(down(0.75) as never, "to", angle as never, "face"), [12, 0.75, 0.125], "past the upright leg, on the bottom leg");
  // In line: a member drawn along the rail's line, a little off it either way, meets the rail end to end, line on line; once
  // it angles to get there, its end's corner (not its line) meets the rail's end, so the two do not run into each other.
  const ext = (y: number) => ({ kind: "member", name: "Extension", stock: "tube 1x1 16ga", from: [-30, y, 10], to: [-5, y, 10] });
  assert.deepEqual(snapEnd(ext(0.5) as never, "to", rail as never, "from"), [0, 0.5, 10]);
  for (const y of [0.99, 1.01, 1.1, 2]) {
    const q = snapEnd(ext(y) as never, "to", rail as never, "from");
    const half = 0.5 * Math.abs(y - 0.5) / Math.hypot(30, y - 0.5);
    assert.deepEqual([q[1], q[2]], [0.5, 10], `drawn at y ${y}`);
    assert.ok(Math.abs(q[0] + half) < 1e-4, `drawn at y ${y}: ${q[0]}, its corner on the rail's end`);
  }
  // A strap in line with a channel's end would meet it where it is open, touching no steel: refused, the face snap offered.
  const ch = { kind: "member", name: "Channel", stock: "channel 2x1x1/8", from: [0, 0.5, 10], to: [24, 0.5, 10] } as const;
  const strap = { kind: "member", name: "Strap", stock: "strap 1/8x1.5", from: [-30, 0.5, 10], to: [-5, 0.5, 10] } as const;
  assert.throws(() => snapEnd(strap as never, "to", ch as never, "from"),
    (e: unknown) => e instanceof Refusal && /^"Strap": in line with "Channel"'s from end, its to end would meet it where it is open, touching no steel\. Snap it to "Channel"'s nearest face instead\.$/.test((e as Error).message));
  // A 45 snapped to a square end, or a square end to a 45, is not decided (Dave): refused, the face snap offered.
  const ap = { kind: "member", name: "Post", stock: "angle 1.5x1.5x1/8", from: [0, 0.5, 0], to: [0, 0.5, 8], ends: ["square", "45 long bottom"] } as const;
  const ar = { kind: "member", name: "Rail", stock: "angle 1.5x1.5x1/8", from: [0, 0.5, 10], to: [24, 0.5, 10] } as const;
  assert.throws(() => snapEnd(ap as never, "to", ar as never, "from"),
    (e: unknown) => e instanceof Refusal && /^"Post": its to end is cut 45 and "Rail"'s from end is square\. A 45 snaps to a 45 \(the long points meet\) and a square end to a square end; how a 45 meets a square end is not decided yet\. Snap it to "Rail"'s nearest face instead, or cut both ends alike\.$/.test((e as Error).message));
  assert.throws(() => snapEnd({ ...ap, ends: undefined } as never, "to", { ...ar, ends: ["45 long top", "square"] } as never, "from"),
    (e: unknown) => e instanceof Refusal && /^"Post": its to end is square and "Rail"'s from end is cut 45\./.test((e as Error).message));
});

// QA BUG-08: an upright member's profile faces the back; a lean too small to mean anything (a slip of a typed fraction, a
// snap a hair off) no longer swings it round to face along the lean. Under 1 degree of plumb it is upright.
test("a member a hair off plumb keeps an upright member's profile; one that really leans follows its lean", async () => {
  const { memberFrame } = await import("../src/drawn.ts");
  const up = memberFrame({ from: [0, 0, 0], to: [0, 0, 30] });
  assert.deepEqual([up.y, up.z], [[1, 0, 0], [0, 1, 0]]);
  for (const to of [[0.01, 0, 30], [-0.01, 0, 30], [0, 0.01, 30], [0, -0.01, 30], [0.0313, 0, 30], [0.0625, 0.0625, 30], [0.5, 0, 30], [0, 0, -30].map((c, k) => (k ? c : 0.3))] as [number, number, number][]) {
    const f = memberFrame({ from: [0, 0, 0], to });
    const ref = to[2] > 0 ? up : memberFrame({ from: [0, 0, 0], to: [0, 0, -30] });
    for (const k of ["y", "z"] as const) f[k].forEach((c, i) => assert.ok(Math.abs(c - ref[k][i]!) < 0.02, `${JSON.stringify(to)}: ${k} ${JSON.stringify(f[k])} vs ${JSON.stringify(ref[k])}`));
  }
  // Two degrees off plumb is a lean: the profile's height points up the slope, as a brace's does.
  const lean = memberFrame({ from: [0, 0, 0], to: [Math.tan(2 * Math.PI / 180) * 30, 0, 30] });
  assert.ok(lean.z[0] < -0.99, JSON.stringify(lean.z));
});
