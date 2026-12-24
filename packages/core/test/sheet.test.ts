// Flanges, reliefs and the flat pattern (WORKLIST F2, F3), against hand-worked figures. 16 ga steel from the published
// defaults: t 0.0598, R 0.0598, K 0.4 -> setback 0.1196, allowance 0.131506, deduction 0.107694.
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../src/bends.json" with { type: "json" };
import { bendRow, flatPattern, foldedBox, loadBendTable, Refusal, sheetGeom, type Flange } from "../src/index.ts";

const near = (a: number, b: number, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const refused = (fn: () => unknown, words: RegExp) => assert.throws(fn, (e: unknown) => e instanceof Refusal && words.test(e.message), String(words));
const row = bendRow(loadBendTable(bends), "steel", 0.0598);
const plate = { w: 12, h: 6 };
const F = (edge: Flange["edge"], more: Partial<Flange> = {}): Flange => ({ edge, height: 2, angle: 90, way: "up", ...more });
const GROW = 2 - 0.107694; // a 2 in flange adds height less the deduction to the flat

test("D1: one 2 in flange grows the flat by 1.892306 and its folded box rises 2 in", () => {
  const g = sheetGeom(row, plate, [F("bottom")]);
  near(g.flanges[0]!.grow, GROW);
  const f = flatPattern(g);
  near(f.w, 12); near(f.h, 6 + GROW);
  near(f.area, 12 * (6 + GROW), 1e-4);
  near(f.bends[0]!.a[1], GROW + 0.1196 - 0.065753, 1e-4); // neutral line, inside the edge by setback less half the allowance
  assert.deepEqual(f.bends[0]!.a[0], 0); // runs the whole edge
  const box = foldedBox(g);
  near(box[2]!, 0); near(box[5]!, 2); near(box[3]!, 6);
  near(box[4]!, 0); near(box[0]!, 0);
});

test("D1: a down flange mirrors a up one, and a 45 degree flange is shorter in height", () => {
  const down = foldedBox(sheetGeom(row, plate, [F("right", { way: "down" })]));
  near(down[4]!, 0.0598 - 2 - 0.0598 + 0 - 0, 1e-9 + 0.0598); // z0 = t - H = -1.9402
  near(down[1]!, 12);
  const g = sheetGeom(row, plate, [F("left", { angle: 45 })]);
  near(g.flanges[0]!.grow, 2 - (2 * 0.1196 * Math.tan(Math.PI / 8) - (Math.PI / 4) * 0.08372), 1e-4 * 0.1 + 1e-4);
  near(foldedBox(g)[5]!, 2 * Math.sin(Math.PI / 4) + 0.0598 * Math.cos(Math.PI / 4));
});

test("D2: a partial flange gets a relief slot at each short end, a full one none", () => {
  const g = sheetGeom(row, plate, [F("bottom", { from: 1, to: 1 })]);
  const f = flatPattern(g);
  const xs = f.outline.outer.flatMap((s) => [s.a[0]]);
  [1 - 0.0598, 1, 11, 11 + 0.0598].forEach((x) => assert.ok(xs.some((v) => Math.abs(v - x) < 1e-9), `a corner at x ${x}`));
  near(f.area, 12 * 6 + 10 * GROW - 2 * 0.0598 * (0.1196 + 0.0598), 1e-4); // hand GROW is rounded to 6 places
  near(flatPattern(sheetGeom(row, plate, [F("bottom")])).outline.outer.length, 6); // plain: the four base corners plus the two tip corners
});

test("D2: two flanges that meet get a round corner relief, and the flange starts past it", () => {
  const g = sheetGeom(row, plate, [F("bottom"), F("right")]);
  const d = 0.1196 - 0.131506 / 2, reach = d + Math.sqrt(0.1196 ** 2 - d ** 2);
  near(g.flanges[0]!.b, 12 - reach); near(g.flanges[1]!.a, reach);
  const f = flatPattern(g);
  assert.equal(f.outline.outer.filter((s) => s.kind === "arc").length, 1);
  const bare = 12 * 6 + (12 - reach) * GROW + (6 - reach) * GROW;
  assert.ok(f.area < bare + 1e-9 && f.area > bare - 0.2, `area ${f.area} near ${bare}`);
});

test("D3: a 12 x 6 tray with four 2 in sides flattens to hand figures", () => {
  const g = sheetGeom(row, plate, [F("bottom"), F("right"), F("top"), F("left")]);
  const f = flatPattern(g);
  near(f.w, 12 + 2 * GROW); near(f.h, 6 + 2 * GROW);
  assert.equal(f.outline.outer.filter((s) => s.kind === "arc").length, 4);
  assert.equal(f.bends.length, 4);
  // Closed: each segment ends where the next begins.
  f.outline.outer.forEach((s, i) => { const n = f.outline.outer[(i + 1) % f.outline.outer.length]!; near(s.b[0], n.a[0], 1e-9); near(s.b[1], n.a[1], 1e-9); });
  const box = foldedBox(g);
  near(box[5]! - box[4]!, 2); assert.deepEqual([box[1]! - box[0]!, box[3]! - box[2]!].map((x) => +x.toFixed(4)), [12.0, 6.0]);
});

test("refusals in plain words", () => {
  refused(() => sheetGeom(row, plate, [F("bottom"), F("bottom")]), /already has a flange/);
  refused(() => sheetGeom(row, plate, [F("bottom", { angle: 0 })]), /angle must be 1 to 135/);
  refused(() => sheetGeom(row, plate, [F("bottom", { angle: 150 })]), /angle must be 1 to 135/);
  refused(() => sheetGeom(row, plate, [F("bottom", { height: 0.1 })]), /does not clear its own bend/);
  refused(() => sheetGeom(row, plate, [F("bottom", { from: 0.02 })]), /bend relief/);
  refused(() => sheetGeom(row, plate, [F("bottom", { from: 6, to: 6 })]), /shorter than 0/);
  refused(() => sheetGeom(row, plate, [F("middle" as never)]), /bottom, right, top or left/);
});

test("review: unequal angles put both corner-relief ends on the circle, and a steep angle bulges away from the corner", () => {
  for (const ang of [45, 110]) {
    const g = sheetGeom(row, plate, [F("bottom"), F("right", { angle: ang })]);
    const arc = flatPattern(g).outline.outer.find((s) => s.kind === "arc")!;
    assert.equal(arc.kind, "arc");
    if (arc.kind !== "arc") return;
    const r = (p: readonly [number, number]) => Math.hypot(p[0] - arc.c[0], p[1] - arc.c[1]);
    near(r(arc.a), 0.1196, 1e-9); near(r(arc.b), 0.1196, 1e-9);
  }
  // 0.25 in lips: taller ones lean back into each other and are refused (sheet-corners.test.ts, step 3.1c).
  const g = sheetGeom(row, plate, [F("bottom", { angle: 110, height: 0.25 }), F("right", { angle: 110, height: 0.25 })]);
  const f = flatPattern(g);
  const arc = f.outline.outer.find((s) => s.kind === "arc");
  assert.ok(arc && arc.kind === "arc");
  if (arc?.kind !== "arc") return;
  // The corner of the flat's base is the lower right of the plate; the arc's middle must sit farther from it than the chord does.
  const t0 = Math.atan2(arc.a[1] - arc.c[1], arc.a[0] - arc.c[0]);
  const sw = ((Math.atan2(arc.b[1] - arc.c[1], arc.b[0] - arc.c[0]) - t0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  const a = arc.ccw ? sw : sw - 2 * Math.PI, mid = [arc.c[0] + 0.1196 * Math.cos(t0 + a / 2), arc.c[1] + 0.1196 * Math.sin(t0 + a / 2)];
  const chord = [(arc.a[0] + arc.b[0]) / 2, (arc.a[1] + arc.b[1]) / 2];
  const cornerPt = [12, g.flanges[0]!.grow]; // the plate's lower right corner in the flat's frame
  const dist = (q: readonly number[]) => Math.hypot(q[0]! - cornerPt[0]!, q[1]! - cornerPt[1]!);
  assert.ok(dist(mid) > dist(chord), "the arc bulges away from the corner it cuts");
});

test("review: a flange past 90 degrees does not count the virtual sharp in its box, and a short stop beside a full flange is refused", () => {
  const box = foldedBox(sheetGeom(row, plate, [F("bottom", { angle: 135 })]));
  near(box[2]!, 0.1196 * Math.tan(Math.PI * 67.5 / 180) - 0.1196, 1e-4); // arc reach: rr less the setback, in from the edge
  refused(() => sheetGeom(row, plate, [F("bottom", { to: 0.0598 }), F("right")]), /stops 0\.0598 in short of a corner/);
  sheetGeom(row, plate, [F("bottom", { to: 0.5 }), F("right")]); // far enough: fine
});

test("review round 2: refusals for crossing reliefs, thin plates, short growth, non-finite plates; bend lines stop at the relief", () => {
  refused(() => sheetGeom(row, plate, [F("bottom", { to: 0.0598 }), F("right", { from: 0.0598 })]), /reliefs would cross/);
  sheetGeom(row, plate, [F("bottom", { to: 1 }), F("right", { from: 1 })]);
  refused(() => sheetGeom(row, { w: 12, h: 0.1 }, [F("bottom", { from: 1, to: 1 })]), /only 0\.1 in across/);
  refused(() => sheetGeom(row, plate, [F("bottom", { height: 0.3, angle: 135 })]), /would not reach past/);
  refused(() => sheetGeom(row, { w: Infinity, h: 6 }, []), /must be a number/);
  const f = flatPattern(sheetGeom(row, plate, [F("bottom"), F("right")]));
  const b = f.bends[0]!; // the bottom bend ends one relief radius from the circle's centre along its own line
  const d = 0.1196 - 0.131506 / 2;
  near(f.bends[0]!.b[0], 12 - d - 0.1196, 1e-4); near(b.a[0], 0, 1e-9);
  const partial = foldedBox(sheetGeom(row, plate, [F("bottom", { angle: 135, height: 2, from: 1, to: 1 })]));
  near(partial[2]!, 0);
});

test("review round 3: opposite reliefs, arcs that cross, and a steep flange's far end", () => {
  refused(() => sheetGeom(row, { w: 12, h: 0.3 }, [F("bottom", { from: 1, to: 1 }), F("top", { from: 1, to: 1 })]), /need a plate over/);
  sheetGeom(row, { w: 12, h: 0.3 }, [F("bottom", { from: 1, to: 1 })]); // one slot alone fits
  sheetGeom(row, { w: 12, h: 0.5 }, [F("bottom", { from: 1, to: 1 }), F("top", { from: 1, to: 1 })]);
  refused(() => sheetGeom(row, { w: 0.33, h: 6 }, [F("bottom"), F("right"), F("left")]), /need a plate over|too short for them/);
  const box = foldedBox(sheetGeom(row, plate, [F("bottom", { angle: 135, height: 20 })]));
  near(box[3]!, 20 * Math.cos(Math.PI / 4) , 0.1); // leg end folds back past the top edge, about 14.14 in
});

test("review round 4: the box keeps a steep flange's far end whatever the flange order", () => {
  const a = foldedBox(sheetGeom(row, plate, [F("bottom", { angle: 135, height: 20 }), F("top")]));
  const b = foldedBox(sheetGeom(row, plate, [F("top"), F("bottom", { angle: 135, height: 20 })]));
  assert.deepEqual(a, b);
  assert.ok(a[3]! > 14);
});

test("review round 5: a plate too narrow for a full flange, or for a partial one beside a full opposite", () => {
  refused(() => sheetGeom(row, { w: 12, h: 0.05 }, [F("bottom")]), /need a plate over/);
  refused(() => sheetGeom(row, { w: 12, h: 0.2 }, [F("bottom", { from: 1, to: 1 }), F("top")]), /need a plate over/);
  sheetGeom(row, { w: 12, h: 0.5 }, [F("bottom", { from: 1, to: 1 }), F("top")]);
});

test("review round 6: a full flange needs only its setback across the plate", () => {
  sheetGeom(row, { w: 12, h: 0.15 }, [F("bottom")]); // setback 0.1196, no reliefs
  refused(() => sheetGeom(row, { w: 12, h: 0.1 }, [F("bottom")]), /need a plate over/);
});
