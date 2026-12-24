// Step 2.18, joining and cutting: rows E10 and E53 of the errors other CAD programs already had to fix, and the parts of
// E01 that hold. Volumes are worked by hand unless a line says otherwise.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { getOC, type Shape3D } from "replicad";
import { rollBack, SCHEMA, sketchTools as T, walk, type Design, type Vec3 } from "@gerarden-cad/core";
import { boxOf, initKernel, replay, replayDrawn, replayStep, volumeOf, type Feature, type Mode, type PlaneSpec, type Profile } from "../src/index.ts";

before(() => initKernel());

const plane = (origin: Vec3 = [0, 0, 0], x: Vec3 = [1, 0, 0], normal: Vec3 = [0, 0, 1]): PlaneSpec => ({ origin, x, normal });
const push = (p: PlaneSpec, outer: Profile, depth: number, mode: Mode = "new"): Feature => ({ op: "extrude", plane: p, region: { outer }, depth, mode });
const round = (r: number): Profile => ({ circle: { x: 0, y: 0, r } });
const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: ${got}, should be ${want}`);

/** The part after every step built, one closed solid the modeller itself calls valid. */
function built(list: readonly Feature[]): Shape3D {
  const r = replay(list);
  assert.deepEqual(r.steps.filter((s) => s.status !== "ok").map((s) => s.message), []);
  return r.body!;
}
function oneValid(s: Shape3D, what: string) {
  const check = new (getOC().BRepCheck_Analyzer)(s.wrapped);
  try { assert.ok(check.IsValid(), `${what}: not a valid solid`); } finally { check.delete(); }
  assert.equal(s.solids.length, 1, `${what}: one solid`);
}
/** Two parts made into one by the Combine step, as the timeline runs it. */
function combined(a: Feature, b: Feature, mode: Exclude<Mode, "new">) {
  const r = replay([a]);
  replayStep(r, { op: "combine", tool: "Second", mode }, built([b]));
  return { step: r.steps[1]!, body: r.body! };
}

// 4 x 3 x 2 block, and a 2 in bar 4 in long about its own middle.
const block = push(plane(), { rect: [0, 0, 4, 3] }, 2);
const bar = push(plane([0, 0, -2]), round(1), 4);
const tip = Math.PI / 180;
const pairs: { name: string; a: Feature; b: Feature; hand?: { a: number; b: number; both: number }; swallowed?: true; loose?: number }[] = [
  { name: "a block that overlaps by 1 in", a: block, b: push(plane([3, 0, 0]), { rect: [0, 0, 2, 2] }, 2), hand: { a: 24, b: 8, both: 4 } },
  { name: "a 1 in bar through the block", a: block, b: push(plane([2, 1.5, -2]), round(0.5), 6), hand: { a: 24, b: 1.5 * Math.PI, both: 0.5 * Math.PI } },
  { name: "two bars exactly alike", a: bar, b: bar, hand: { a: 4 * Math.PI, b: 4 * Math.PI, both: 4 * Math.PI }, swallowed: true },
  { name: "the second bar turned 90 degrees about its length", a: bar, b: push(plane([0, 0, -2], [0, 1, 0]), round(1), 4), hand: { a: 4 * Math.PI, b: 4 * Math.PI, both: 4 * Math.PI }, swallowed: true },
  // No hand figure for what two bars 1 degree apart share: the two sums below must still agree with 4 pi.
  { name: "the second bar tipped 1 degree", a: bar, b: push(plane([-2 * Math.sin(tip), 0, -2 * Math.cos(tip)], [Math.cos(tip), 0, -Math.sin(tip)], [Math.sin(tip), 0, Math.cos(tip)]), round(1), 4), loose: 4 },
];

test("each pair of overlapping solids: the join and the overlap add up to both, the cut and the overlap to the first (part of E01)", () => {
  for (const { name, a, b, hand, swallowed, loose } of pairs) {
    const A = volumeOf(built([a])), B = volumeOf(built([b]));
    const of = (mode: Mode) => built([a, { ...b, mode } as Feature]);
    const join = of("join"), both = volumeOf(of("intersect"));
    oneValid(join, name);
    if (hand) { near(A, hand.a, 1e-6 * hand.a, name); near(B, hand.b, 1e-6 * hand.b, name); near(both, hand.both, 1e-6 * hand.both, name); }
    near(volumeOf(join) + both, A + B, 1e-6 * (A + B), `${name}, join`); // 0.0001 percent
    if (loose) { // slivers only: refused like the Combine step below, since step 2.23
      const { body, steps } = replay([a, { ...b, mode: "cut" } as Feature]);
      assert.match(steps[1]!.message ?? "", new RegExp(`the cut leaves ${loose} separate pieces`), name);
      near(volumeOf(body!), A, 1e-9, `${name}: the solid before it stays`);
    } else if (!swallowed) near(volumeOf(of("cut")) + both, A, 1e-6 * A, `${name}, cut`);
  }
});

test("the Combine step holds the same sums, and refuses by name a cut that leaves nothing or loose pieces (part of E01)", () => {
  for (const { name, a, b, swallowed } of pairs) {
    const A = volumeOf(built([a])), B = volumeOf(built([b]));
    const join = combined(a, b, "join"), both = combined(a, b, "intersect"), cut = combined(a, b, "cut");
    assert.deepEqual([join.step.status, both.step.status], ["ok", "ok"], name);
    oneValid(join.body, name);
    near(join.step.volume! + both.step.volume!, A + B, 1e-6 * (A + B), `${name}, join`);
    if (cut.step.status === "ok") near(cut.step.volume! + both.step.volume!, A, 1e-6 * A, `${name}, cut`);
    else {
      assert.match(cut.step.message!, swallowed ? /the cut leaves nothing: Second covers the whole part/ : /the cut leaves \d+ separate pieces/, name);
      near(volumeOf(cut.body), A, 1e-9, `${name}: the solid before it stays`);
    }
  }
});

// Not here: the untidied solid kept when the tidying up spoils it. The program does not do that yet, which is a fault with a failing
// test of its own.
test("Part of E10: two tubes joined at a lean, and a block with a ball scooped out, stay sound and take a drilled hole", () => {
  const lean = 50 * Math.PI / 180, R = 0.625, r = 0.54;
  const tube = (p: PlaneSpec, mode: Mode): Feature => ({ op: "extrude", plane: p, region: { outer: round(R), holes: [round(r)] }, depth: 20, mode });
  const upright = tube(plane(), "new"), leaning = (mode: Mode) => tube(plane([0, 0, 0], [Math.cos(lean), 0, -Math.sin(lean)], [Math.sin(lean), 0, Math.cos(lean)]), mode);
  const one = Math.PI * (R * R - r * r) * 20; // 6.2219 cu in each
  const joined = [upright, leaning("join")], whole = built(joined), overlap = volumeOf(built([upright, leaning("intersect")]));
  oneValid(whole, "tubes");
  // The lean on its own, by hand: sin 50 = 0.76604 and cos 50 = 0.64279. The leaning tube's middle line ends 15.3209 out and
  // 12.8558 up, and its round end reaches 0.625 x 0.64279 = 0.4017 further out and 0.625 x 0.76604 = 0.4788 further up, and as far
  // back and down at its foot. The upright one is 0.625 each way and 20 high.
  const box = (s: Shape3D, want: number[], what: string) => boxOf(s).forEach((x, i) => near(x, want[i]!, 1e-3, `${what}, side ${i}`));
  box(built([leaning("new")]), [-0.4017, 15.7226, -0.625, 0.625, -0.4788, 13.3346], "the leaning tube");
  box(whole, [-0.625, 15.7226, -0.625, 0.625, -0.4788, 20], "the joined tubes");
  near(volumeOf(whole), 2 * one - overlap, 1e-4, "the two tubes less what they share");
  assert.ok(overlap > 0.01 && overlap < 0.1, `they share a little near the bottom: ${overlap}`);

  // A 1/4 in hole from outside through one wall, 10 in up. The steel it takes: the wall's length along the hole, sqrt(R^2 - y^2)
  // less sqrt(r^2 - y^2), summed over the hole's circle in 2,000 strips.
  const h = 0.125, n = 2000;
  let steel = 0;
  for (let i = 0; i < n; i++) {
    const y = -h + (i + 0.5) * 2 * h / n;
    steel += 2 * Math.sqrt(h * h - y * y) * (Math.sqrt(R * R - y * y) - Math.sqrt(r * r - y * y)) * 2 * h / n;
  }
  const hole: Feature = { op: "hole", plane: plane([-R, 0, 10], [0, 1, 0], [-1, 0, 0]), x: 0, y: 0, d: 0.25, depth: R };
  near(volumeOf(built([upright])) - volumeOf(built([upright, hole])), steel, 1e-6, "the steel the hole takes from one tube");
  const drilled = built([...joined, hole]);
  oneValid(drilled, "drilled tubes");
  // Where the two round walls cross, the modeller measures the joined tubes to about 0.00001 cu in, not closer.
  near(volumeOf(whole) - volumeOf(drilled), steel, 1e-4, "the steel the hole takes from the joined tubes");

  // A 4 in cube with a ball of 2 in radius scooped out of its top: the scoop reaches all four edges. 64 - (2/3) pi 2^3.
  const scoop: Feature = { op: "revolve", plane: plane([0, 0, 4], [1, 0, 0], [0, -1, 0]), mode: "cut", axis: { origin: [0, 0], dir: [0, 1] },
    region: { outer: { loop: [{ kind: "line", a: [0, -2], b: [0, 2] }, { kind: "arc", a: [0, 2], b: [0, -2], c: [0, 0], ccw: false }] } } };
  const cube = [push(plane([-2, -2, 0]), { rect: [0, 0, 4, 4] }, 4), scoop];
  oneValid(built(cube), "scooped block");
  near(volumeOf(built(cube)), 64 - 16 * Math.PI / 3, 1e-6 * 64, "the scooped block");
  // A 1/4 in hole right through, 1/2 in up, under the scoop: 4 in of steel.
  const through = built([...cube, { op: "hole", plane: plane([2, 0, 0.5], [0, 1, 0], [1, 0, 0]), x: 0, y: 0, d: 0.25, depth: "through" }]);
  oneValid(through, "drilled block");
  near(volumeOf(through), 64 - 16 * Math.PI / 3 - Math.PI * 0.125 ** 2 * 4, 1e-6 * 64, "the drilled block");
});

// Not here: undo itself, which the program does not have yet (the step is put back by hand), and the step that used the joined part
// saying it is waiting. Today it says it is broken, which is a fault with a failing test of its own.
test("Part of E53: a join turned off, rolled back, deleted and put back, or changed to an overlap or a cut and back, never loses a block", () => {
  // Two 3 x 3 x 1 blocks, 9 cu in each, the second 1-1/2 in along: they share 1.5 x 3 x 1 = 4.5.
  const box = (name: string, x: number) => [T.rectangle(T.newSketch(`${name} sketch`, "top", [0, 0, 0]), [x, 0], [x + 3, 3]).sketch, { kind: "extrude", name, sketch: `${name} sketch`, distance: 1 }];
  const join = { kind: "combine", name: "Join", op: "join", into: "Left", tool: "Right" } as { op: string; off?: boolean };
  // A 1/2 in hole 4 in along, in steel only Right brings: it uses the joined part.
  const hole = [T.circle(T.newSketch("Centre", "top", [0, 0, 0]), [4, 1.5], [4.25, 1.5]).sketch, { kind: "hole", name: "Drill", sketch: "Centre", into: "Left", depth: "through" }];
  const drawn: unknown[] = [...box("Left", 0), ...box("Right", 1.5), join]; // one design, changed step by step
  const d = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
  const was = JSON.stringify(d);
  /** Each solid shown: how much it is and where it runs from and to along X. All are 3 deep and go 1 down from the top plane. */
  const shown = (of: Design = d) => Object.fromEntries([...replayDrawn(walk(of).drawn)].map(([name, p]) => {
    const b = boxOf(p.body!).map((x) => Math.round(x * 1e6) / 1e6 + 0);
    assert.deepEqual(b.slice(2), [0, 3, -1, 0], name);
    oneValid(p.body!, name);
    return [name, [Math.round(volumeOf(p.body!) * 1e6) / 1e6, b[0], b[1]]];
  }));
  const joined = { Left: [13.5, 0, 4.5] }, apart = { Left: [9, 0, 3], Right: [9, 1.5, 4.5] };

  assert.deepEqual(shown(), joined);
  join.off = true; assert.deepEqual(shown(), apart, "turned off");
  delete join.off; assert.deepEqual(shown(), joined, "turned on again");
  assert.deepEqual(shown(rollBack(d, 4)), apart, "rolled back to before it");
  assert.deepEqual(shown(), joined, "rolled forward");
  const [gone] = drawn.splice(4, 1); assert.deepEqual(shown(), apart, "deleted");
  drawn.splice(4, 0, gone); assert.deepEqual(shown(), joined, "put back");
  join.op = "intersect"; assert.deepEqual(shown(), { Left: [4.5, 1.5, 3] }, "the overlap: the middle, where both blocks were");
  join.op = "cut"; assert.deepEqual(shown(), { Left: [4.5, 0, 1.5] }, "the cut: the end of Left that Right never reached");
  join.op = "intersect"; assert.deepEqual(shown(), { Left: [4.5, 1.5, 3] }, "the overlap again");
  join.op = "join"; assert.deepEqual(shown(), joined, "changed back to a join");
  assert.equal(JSON.stringify(d), was, "the design is as it was");

  drawn.push(...hole);
  near(volumeOf(replayDrawn(walk(d).drawn).get("Left")!.body!), 13.5 - Math.PI / 16, 1e-6, "the hole in the joined part");
  join.off = true; assert.deepEqual(shown(), apart, "the hole that used the joined part takes no block with it");
});
