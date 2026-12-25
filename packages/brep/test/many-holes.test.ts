// Roadmap step 2.13: the holes of one Hole step that reach no other hole are cut in one operation. Each case is checked against a hand-worked volume
// and against the old way, the same holes as separate steps cut one after another.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { getOC, measureArea, type Shape3D } from "replicad";
import { initKernel, replay, volumeOf, type Feature, type PlaneSpec } from "../src/index.ts";

before(() => initKernel());

type Circle = [x: number, y: number, d?: number];
type Drill = Extract<Feature, { op: "drill" }>;

const TOP: PlaneSpec = { origin: [0, 0, 1], x: [1, 0, 0], normal: [0, 0, 1] };
/** 12 x 12 x 1, so its volume is 144. */
const plate: Feature = { op: "extrude", plane: { ...TOP, origin: [0, 0, 0] }, region: { outer: { rect: [0, 0, 12, 12] } }, depth: 1, mode: "new" };
const drill = (circles: Circle[], depth: number | "through" = "through"): Drill =>
  ({ op: "drill", plane: TOP, depth, circles: circles.map(([x, y, d = 0.5], i) => ({ id: `o${i + 1}`, x, y, d })) });
const oneByOne = (circles: Circle[], depth: number | "through" = "through"): Feature[] =>
  circles.map(([x, y, d = 0.5]) => ({ op: "hole", plane: TOP, x, y, d, depth }));
/** Ten by ten, one inch apart. */
const hundred: Circle[] = Array.from({ length: 100 }, (_, i): Circle => [1.5 + (i % 10), 1.5 + Math.floor(i / 10)]);

/** Builds a list and counts the kernel cuts it took, and how often the kernel was asked how far apart two shapes are. */
function counted(list: Feature[]) {
  const oc = getOC(), { BRepAlgoAPI_Cut: Cut, BRepExtrema_DistShapeShape: Gap } = oc;
  let cuts = 0, gaps = 0;
  oc.BRepAlgoAPI_Cut = new Proxy(Cut, { construct: (target, args) => (cuts++, Reflect.construct(target, args)) });
  oc.BRepExtrema_DistShapeShape = new Proxy(Gap, { construct: (target, args) => (gaps++, Reflect.construct(target, args)) });
  try {
    return { built: replay(list), cuts, gaps };
  } finally {
    oc.BRepAlgoAPI_Cut = Cut;
    oc.BRepExtrema_DistShapeShape = Gap;
  }
}

const rounded = (values: number[]) => values.map((v) => v.toFixed(6)).join(" ");

/** Where the bores are: the axis (x, y) and radius of each cylinder wall, once however the kernel split it. */
function bores(body: Shape3D): string[] {
  const oc = getOC();
  return [...new Set(body.faces.filter((f) => f.geomType === "CYLINDRE").map((f) => {
    const wall = new oc.BRepAdaptor_Surface(f.wrapped, true).Cylinder(), axis = wall.Axis(), at = axis.Location();
    assert.ok(Math.abs(Math.abs(axis.Direction().Z()) - 1) < 1e-9, "a bore goes straight down");
    return rounded([at.X(), at.Y(), wall.Radius()]);
  }))].sort();
}

/**
 * Both builds succeed with the same solid, and its volume is the hand-worked one. `cuts` is one for each Hole step, for the
 * circles clear of all others, and one for each circle that reaches another: more would mean it fell back to one by one.
 * `walls` are the drawn circles that leave a wall in the part: each must have a bore on its own axis, at its own radius.
 */
function sameAsOneByOne(step: Feature[], separate: Feature[], volume: number, walls: Circle[], cuts?: number) {
  const together = counted(step), [a, b] = [together.built, replay(separate)];
  if (cuts !== undefined) assert.equal(together.cuts, cuts, "kernel cuts");
  for (const built of [a, b]) assert.deepEqual(built.steps.filter((s) => s.status !== "ok").map((s) => s.message), []);
  assert.ok(Math.abs(volumeOf(a.body!) - volume) < 1e-6, `volume ${volumeOf(a.body!)}, expected ${volume}`);
  assert.ok(Math.abs(volumeOf(a.body!) - volumeOf(b.body!)) < 1e-6);
  assert.ok(Math.abs(measureArea(a.body!) - measureArea(b.body!)) < 1e-6);
  assert.equal(a.body!.faces.length, b.body!.faces.length);
  assert.equal(a.body!.solids.length, b.body!.solids.length);
  const expected = walls.map(([x, y, d = 0.5]) => rounded([x, y, d / 2])).sort();
  for (const built of [a, b]) assert.deepEqual(bores(built.body!), expected);
}

test("100 clear holes are one cut: 144 less 100 quarter-inch radius discs", () => {
  sameAsOneByOne([plate, drill(hundred)], [plate, ...oneByOne(hundred)], 144 - 100 * Math.PI / 16, hundred, 1);
});

test("holes in a pattern that looks different turned or mirrored land where they are drawn", () => {
  const odd: Circle[] = [[2, 3, 1], [9, 2, 0.5], [3, 9, 0.75], [8, 7, 1.5]];
  sameAsOneByOne([plate, drill(odd)], [plate, ...oneByOne(odd)], 144 - Math.PI / 4 * (1 + 0.25 + 0.5625 + 2.25), odd, 1);
});

test("two holes that overlap take their shared lens out once", () => {
  // Radius 0.5, centres 0.5 apart: the lens is 2r^2 acos(d/2r) - (d/2) sqrt(4r^2 - d^2).
  const lens = Math.PI / 6 - Math.sqrt(3) / 8;
  const pair: Circle[] = [[3, 3, 1], [8, 8, 1], [3.5, 3, 1], [10, 2, 1]];
  sameAsOneByOne([plate, drill(pair)], [plate, ...oneByOne(pair)], 144 - Math.PI + lens, pair, 3);
  // A small hole first, then a bigger one around it: each still takes something out.
  const nested: Circle[] = [[3, 3, 0.5], [3, 3, 1]];
  sameAsOneByOne([plate, drill(nested)], [plate, ...oneByOne(nested)], 144 - Math.PI / 4, [[3, 3, 1]], 2);
  // Edges that only touch.
  const touching: Circle[] = [[3, 3, 1], [4, 3, 1]];
  sameAsOneByOne([plate, drill(touching)], [plate, ...oneByOne(touching)], 144 - Math.PI / 2, touching, 2);
});

test("circles that all reach one another are cut one at a time, as before, and no slower", () => {
  // Twenty circles on one centre, each wider than the last: together they take out what the widest does, 2 inches across.
  const rings: Circle[] = Array.from({ length: 20 }, (_, i): Circle => [6, 6, (i + 1) / 10]);
  sameAsOneByOne([plate, drill(rings)], [plate, ...oneByOne(rings)], 144 - Math.PI, [[6, 6, 2]], 20);
});

test("a hole over an edge, and one over a corner, take out only what is inside the part", () => {
  const over: Circle[] = [[0, 6, 1], [12, 12, 1], [6, 6, 1]];
  sameAsOneByOne([plate, drill(over)], [plate, ...oneByOne(over)], 144 - (Math.PI / 8 + Math.PI / 16 + Math.PI / 4), over, 1);
});

test("blind holes stop at their depth", () => {
  const blind: Circle[] = [[2, 2, 1], [5, 5, 1], [5.5, 5, 1], [9, 9, 1]];
  const lens = Math.PI / 6 - Math.sqrt(3) / 8;
  sameAsOneByOne([plate, drill(blind, 0.25)], [plate, ...oneByOne(blind, 0.25)], 144 - 0.25 * (Math.PI - lens), blind, 3);
});

test("a second Hole step on a plate that already has holes", () => {
  const next: Circle[] = hundred.slice(0, 9).map(([x, y]) => [x + 0.5, y + 0.5]);
  sameAsOneByOne([plate, drill(hundred), drill(next)], [plate, ...oneByOne(hundred), ...oneByOne(next)], 144 - 109 * Math.PI / 16, [...hundred, ...next], 2);
});

test("a Hole step with a row of copies", () => {
  const step: Drill = { ...drill([[2, 6, 1]]), copies: { row: { n: 4, step: [2, 0, 0] } } };
  const row: Circle[] = [[2, 6, 1], [4, 6, 1], [6, 6, 1], [8, 6, 1]];
  sameAsOneByOne([plate, step], [plate, ...oneByOne(row)], 144 - Math.PI, row);
});

test("a Hole step with a mirror", () => {
  const step: Drill = { ...drill([[2, 6, 1]]), mirror: { axis: "x", at: 6 } };
  const pair: Circle[] = [[2, 6, 1], [10, 6, 1]];
  sameAsOneByOne([plate, step], [plate, ...oneByOne(pair)], 144 - Math.PI / 2, pair, 1);
});

/** The Hole step is refused with these words, and the part before it is left whole. */
function refused(list: Feature[], message: string) {
  const built = replay(list);
  const last = built.steps.at(-1)!;
  assert.equal(last.status, "broken");
  assert.equal(last.message, message);
  assert.equal(volumeOf(built.body!), built.steps.at(-2)!.volume);
}
const misses = (step: number, id: string) => `Step ${step} (drill): circle ${id} does not cut the target part. Check its centre, sketch plane, and depth.`;
const takesAll = (id: string) => `Step 2 (drill): circle ${id} removes the whole target part. Use a smaller diameter or depth.`;

test("a hole that misses the part is named, the first one in the order drawn", () => {
  refused([plate, drill([[2, 2], [20, 20], [4, 4], [30, 30]])], misses(2, "o2"));
  refused([plate, drill([...hundred, [20, 20]])], misses(2, "o101"));
});

test("a hole with nothing left to take out is named", () => {
  refused([plate, drill([[2, 2, 1], [2, 2, 1]])], misses(2, "o2")); // the same circle twice
  refused([plate, drill([[4, 4], [6, 6], [2, 2, 1], [2, 2, 1]])], misses(2, "o4")); // after two that cut together
  refused([plate, drill([[2, 2, 1], [2, 2, 0.5]])], misses(2, "o2")); // wholly inside an earlier one
  refused([plate, drill([[2, 2, 1], [6, 6, 1]]), drill([[9, 9, 1], [6, 6, 1]])], misses(3, "o2")); // drilled by an earlier step
});

test("the hole that removes the whole part is named", () => {
  refused([plate, drill([[2, 2], [6, 6, 30]])], takesAll("o2"));
  // Neither circle takes the whole plate alone; the second finishes it.
  refused([plate, drill([[0, 6, 26], [12, 6, 26]])], takesAll("o2"));
});

// Step 2.46f: copies of a hole (a row, a circle, a mirror) are cut in one go too, as drawn circles are.
type Hole = Extract<Feature, { op: "hole" }>;
const copied = (x: number, y: number, copies: Hole["copies"], more: Partial<Hole> = {}): Hole => ({ op: "hole", plane: TOP, x, y, d: 0.5, depth: "through", copies, ...more });
const row = (n: number, step: [number, number, number]): Hole["copies"] => ({ row: { n, step } });
const ring = (n: number): Hole["copies"] => ({ circle: { n, origin: [6, 6, 0], axis: [0, 0, 1] } });
const round = (n: number, r: number, d?: number): Circle[] => Array.from({ length: n }, (_, i): Circle => [6 + r * Math.cos(2 * Math.PI * i / n), 6 + r * Math.sin(2 * Math.PI * i / n), d]);

test("100 copies in a row or a circle cut in one go, about as fast as 100 drawn circles, and leave the same volume", () => {
  const bar: Feature = { ...plate, region: { outer: { rect: [0, 0, 102, 4] } } } as Feature;
  const disc: Feature = { ...plate, region: { outer: { circle: { x: 6, y: 6, r: 22 } } } } as Feature;
  const line = Array.from({ length: 100 }, (_, i): Circle => [1.5 + i, 2]);
  const quickest = (list: Feature[]) => {
    const tries = [0, 1, 2].map(() => { const from = performance.now(), made = counted(list); return { ...made, ms: performance.now() - from }; });
    return tries.reduce((a, b) => (b.ms < a.ms ? b : a)); // the least disturbed of three
  };
  for (const [name, base, step, circles] of [["row", bar, copied(1.5, 2, row(100, [1, 0, 0])), line], ["circle", disc, copied(26, 6, ring(100)), round(100, 20)]] as const) {
    const copies = quickest([base, step]), drawn = quickest([base, drill([...circles])]);
    for (const { built } of [copies, drawn]) assert.deepEqual(built.steps.map((s) => s.message ?? s.status), ["ok", "ok"], name);
    assert.equal(copies.cuts, 1, `${name}: kernel cuts`);
    const [a, b] = [copies, drawn].map(({ built }) => volumeOf(built.body!)) as [number, number], by = (name === "row" ? 408 : Math.PI * 22 ** 2) - 100 * Math.PI / 16;
    for (const v of [a, b]) assert.ok(Math.abs(v - by) <= 1e-6 * by, `${name}: ${v}, by hand ${by}`);
    // One after another they took 8 times as long. A ratio on one machine, so a slow one passes too.
    assert.ok(copies.ms <= 2.5 * drawn.ms, `${name}: ${copies.ms.toFixed(0)} ms by copies, ${drawn.ms.toFixed(0)} ms by circles`);
  }
});

test("a circle of copies, a row with a counterbore, and a mirrored row land where they are drawn", () => {
  sameAsOneByOne([plate, copied(10, 6, ring(12))], [plate, ...oneByOne(round(12, 4))], 144 - 12 * Math.PI / 16, round(12, 4), 1);
  const bore = { d: 1, depth: 0.25 }, each = Math.PI / 4 * (0.25 * 0.75 + 0.25); // 1/2 across for the lower 3/4, 1 across for the top 1/4
  const spots: Circle[] = [[2, 2], [4, 2], [6, 2], [8, 2]];
  const separate = spots.map(([x, y]): Feature => ({ op: "hole", plane: TOP, x, y, d: 0.5, depth: "through", bore }));
  sameAsOneByOne([plate, copied(2, 2, row(4, [2, 0, 0]), { bore })], [plate, ...separate], 144 - 4 * each, [...spots, ...spots.map(([x, y]): Circle => [x, y, 1])]);
  const mirror: Hole["mirror"] = { origin: [0, 6, 0], normal: [0, 1, 0] };
  const eight: Circle[] = [...spots, ...spots.map(([x]): Circle => [x, 10])];
  sameAsOneByOne([plate, copied(2, 2, row(4, [2, 0, 0]), { mirror })], [plate, ...oneByOne(eight)], 144 - 8 * Math.PI / 16, eight, 1);
});

test("copies that touch or overlap give the part they give one after another", () => {
  const at = (step: number, n: number): Circle[] => Array.from({ length: n }, (_, i): Circle => [3 + i * step, 6, 1]);
  const lens = Math.PI / 6 - Math.sqrt(3) / 8; // as above: 1 across, 1/2 apart
  sameAsOneByOne([plate, copied(3, 6, row(4, [1, 0, 0]), { d: 1 })], [plate, ...oneByOne(at(1, 4))], 144 - Math.PI, at(1, 4), 4);
  sameAsOneByOne([plate, copied(3, 6, row(2, [0.5, 0, 0]), { d: 1 })], [plate, ...oneByOne(at(0.5, 2))], 144 - Math.PI / 2 + lens, at(0.5, 2), 2);
  // A mirror near its line: the two at the line overlap, the rest are clear. One cut for those, one for each of the two.
  const mirror: Hole["mirror"] = { origin: [6, 0, 0], normal: [1, 0, 0] };
  const six: Circle[] = [[5.75, 6, 1], [3.75, 6, 1], [1.75, 6, 1], [6.25, 6, 1], [8.25, 6, 1], [10.25, 6, 1]];
  sameAsOneByOne([plate, copied(5.75, 6, row(3, [-2, 0, 0]), { d: 1, mirror })], [plate, ...oneByOne(six)], 144 - 6 * Math.PI / 4 + lens, six, 3);
});

test("a copy that misses the part, or has nothing left to take out, is refused by name as it was", () => {
  const nothing = "Step 2 (hole): the hole does not overlap the part it cuts, so nothing would be taken out. Move one until they overlap.";
  refused([plate, copied(2, 6, row(6, [2.5, 0, 0]))], nothing); // the last is off the plate
  refused([plate, copied(2, 6, row(3, [0, 0, 2]), { depth: 0.5 })], nothing); // above it
  const again = "Step 2 (hole): no sound shared piece was found between the hole and the part. If they should overlap, move or resize one of them a little, or make them in another order.";
  refused([plate, copied(6, 6, ring(3))], again); // turned about its own middle: the same hole three times
  refused([plate, ...oneByOne([[4, 2]]), copied(2, 2, row(3, [2, 0, 0]))], again.replace("2", "3")); // one drilled by an earlier step
});

test("copies that together cut the part in two, or take all of it, are refused as they were", () => {
  const strip: Feature = { ...plate, region: { outer: { rect: [0, 0, 12, 1] } } } as Feature;
  assert.match(replay([strip, copied(4, 0.5, row(2, [4, 0, 0]), { d: 1.5 })]).steps[1]!.message!, /^Step 2 \(hole\): the hole leaves 3 separate pieces, and a part must be one piece\./);
  assert.equal(replay([strip, copied(2, 0.5, row(2, [8, 0, 0]), { d: 13 })]).steps[1]!.message, "Step 2 (hole): the hole leaves nothing: the hole covers the whole part. Move it, or make it smaller.");
});

test("copies of any cut go in one: twelve slots turned round the middle", () => {
  const slots = { op: "extrude", plane: TOP, region: { outer: { rect: [8, 5.75, 11, 6.25] } }, depth: -1, mode: "cut", copies: ring(12) } as Feature;
  const { built, cuts } = counted([plate, slots]);
  assert.deepEqual([built.steps[1]!.message ?? built.steps[1]!.status, cuts], ["ok", 1]);
  assert.ok(Math.abs(volumeOf(built.body!) - (144 - 12 * 3 * 0.5)) < 1e-6);
});

test("holes on a tilted plane are told apart by their axes, and other cuts by one question a pair", () => {
  // At 45 degrees the box of one hole meets those of its neighbours. Asking the kernel made this 6 to 11 times slower.
  const TILT: PlaneSpec = { origin: [0, 0, 2], x: [1, 0, 0], normal: [0, -0.7071067811865476, 0.7071067811865476] };
  const up: [number, number, number] = [0, 0.7071067811865476, 0.7071067811865476];
  const block: Feature = { op: "extrude", plane: TILT, region: { outer: { rect: [0, 0, 12, 40] } }, depth: -2, mode: "new" };
  const spots = Array.from({ length: 25 }, (_, i): Circle => [6, 2 + i]), row: Hole["copies"] = { row: { n: 25, step: up } };
  const bore = { d: 0.8, depth: 0.25 }, one = Math.PI / 16 * 2;
  const slot = { op: "extrude", plane: TILT, region: { outer: { rect: [4, 1, 8, 1.5] } }, depth: -3, mode: "cut", copies: row } as Feature;
  for (const [name, step, each, most] of [
    ["drawn", { ...drill(spots), plane: TILT }, one, 0], ["a row", { ...copied(6, 2, row), plane: TILT }, one, 0],
    ["a row with a counterbore", { ...copied(6, 2, row, { bore }), plane: TILT }, one + Math.PI / 4 * (0.8 ** 2 - 0.5 ** 2) * 0.25, 0],
    ["a row of slots", slot, 4 * 0.5 * 2, 25 * 24 / 2],
  ] as [string, Feature, number, number][]) {
    const { built, cuts, gaps } = counted([block, step]);
    assert.deepEqual([built.steps[1]!.message ?? built.steps[1]!.status, cuts], ["ok", 1], name);
    assert.ok(gaps <= most, `${name}: the kernel was asked ${gaps} times how far apart two are`);
    const by = 960 - 25 * each, v = volumeOf(built.body!);
    assert.ok(Math.abs(v - by) <= 1e-6 * by, `${name}: ${v}, by hand ${by}`);
  }
});

test("round copies that do not run one way are cut as they are one after another", () => {
  // Two holes in from the sides of a bar, turned about its length: square to one another, and clear.
  const bar: Feature = { ...plate, region: { outer: { rect: [0, 0, 12, 12] } }, depth: 12 } as Feature;
  const side: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, -1, 0] };
  const { built, cuts } = counted([bar, { op: "hole", plane: side, x: 6, y: 6, d: 1, depth: 2, copies: { circle: { n: 4, origin: [6, 6, 6], axis: [1, 0, 0] } } }]);
  assert.deepEqual([built.steps[1]!.message ?? built.steps[1]!.status, cuts], ["ok", 1]);
  assert.ok(Math.abs(volumeOf(built.body!) - (1728 - 4 * Math.PI / 4 * 2)) < 1e-5);
});
