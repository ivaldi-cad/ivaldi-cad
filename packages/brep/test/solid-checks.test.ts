// Roadmap step 2.23: a step of any kind never says done when its result is broken, empty or in pieces, and a refused step
// leaves the solid as it was. The cases of step 2.18 are in errors.e*.test.ts; these are the ones it had no test for.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { getOC } from "replicad";
import { initKernel, measure, replay, volumeOf, type Feature, type PathStep, type PlaneSpec } from "../src/index.ts";

before(() => initKernel());

const at = (z: number): PlaneSpec => ({ origin: [0, 0, z], x: [1, 0, 0], normal: [0, 0, 1] });
const block = (x0: number, y0: number, x1: number, y1: number, depth: number, mode: "new" | "join" | "cut" = "new"): Feature =>
  ({ op: "extrude", plane: at(0), region: { outer: { rect: [x0, y0, x1, y1] } }, depth, mode });
/** Squares at these heights, each `half` out from the middle. */
const loft = (ruled: boolean, sections: [z: number, half: number][], mode: "new" | "join" | "cut" = "new"): Feature =>
  ({ op: "loft", ruled, mode, sections: sections.map(([z, h]) => ({ plane: at(z), region: { outer: { rect: [-h, -h, h, h] } } })) });
/** A 1 in round bar along a path on the floor. */
const sweep = (path: PathStep[], mode: "new" | "join" | "cut" = "new"): Feature =>
  ({ op: "sweep", plane: at(0), from: [0, 0], path, profile: { outer: { circle: { x: 0, y: 0, r: 0.5 } } }, mode });

function built(volume: number, ...list: Feature[]) {
  const last = replay(list).steps.at(-1)!;
  assert.equal(last.status, "ok", last.message);
  assert.ok(Math.abs(last.volume! - volume) < 1e-4 * volume, `${last.volume}, worked by hand ${volume}`);
}
function refused(why: RegExp, ...list: Feature[]) {
  const r = replay(list), last = r.steps.at(-1)!;
  assert.equal(last.status, "broken", `the step says it is done, at ${last.volume} cu in`);
  assert.match(last.message!, why);
  if (list.length === 1) assert.equal(r.body, null);
  else assert.equal(volumeOf(r.body!), r.steps.at(-2)!.volume, "the solid before it stays");
}

test("a cut that leaves loose pieces is refused: a 3 x 1 x 1 bar with the middle inch cut out", () =>
  refused(/\(extrude\): the cut leaves 2 separate pieces, and a part must be one piece/, block(0, 0, 3, 1, 1), block(1, 0, 2, 1, 1, "cut")));

test("a hole that cuts the part in two, or leaves nothing, is refused", () => {
  const bar = block(0, 0, 3, 1, 1), hole = (d: number): Feature => ({ op: "hole", plane: at(1), x: 1.5, y: 0.5, d, depth: "through" });
  refused(/\(hole\): the hole leaves 2 separate pieces/, bar, hole(1.5));
  refused(/\(hole\): the cut leaves nothing|\(hole\): the hole leaves nothing/, bar, hole(9));
  refused(/\(drill\): the drill leaves 2 separate pieces/, bar, { op: "drill", plane: at(1), depth: "through", circles: [{ id: "o1", x: 1.5, y: 0.5, d: 1.5 }] });
});

test("a loft with its sections in order is 56 cu in; out of order it runs through itself and is refused", () => {
  // Two frustums, half widths 1 to 1.5 to 2, 3 in tall each: 6 x (2^2 + 2 x 4 + 4^2) / 3 = 56.
  for (const ruled of [true, false]) {
    built(56, loft(ruled, [[0, 1], [3, 1.5], [6, 2]]));
    refused(/\(loft\): the loft runs through itself. Put the sections in order/, loft(ruled, [[0, 1], [6, 2], [3, 1.5]]));
    refused(/\(loft\): the loft runs through itself/, loft(ruled, [[0, 1], [6, 1], [3, 1]])); // straight sides, so the skins lie on one another
  }
});

test("a loft with both sections on one plane has nothing in it, so it is refused", () => {
  for (const ruled of [true, false]) refused(/\(loft\): the loft did not produce one valid solid/, loft(ruled, [[0, 1], [0, 2]]));
});

test("a sweep that comes back across itself is refused; a square corner and a bend just wide enough are not", () => {
  refused(/\(sweep\): the sweep runs through itself/, sweep([{ line: [10, 0] }, { line: [10, 5] }, { line: [5, 5] }, { line: [5, -5] }]));
  const area = Math.PI / 4, r = 0.6, s = r * Math.SQRT1_2;
  built(area * 20, sweep([{ line: [10, 0] }, { line: [10, 10] }]));
  built(area * (10 + r * Math.PI / 2 + 9.4), sweep([{ line: [10, 0] }, { arc: { via: [10 + s, r - s], to: [10 + r, r] } }, { line: [10 + r, 10] }]));
});

test("a loft and a sweep still join and cut", () => {
  built(128 + 28, block(-4, -4, 4, 4, 2), { ...loft(true, [[2, 1], [5, 2]], "join") } as Feature); // stands on the block
  built(128 - 56 / 3, block(-4, -4, 4, 4, 2), loft(true, [[0, 1], [2, 2]], "cut")); // 2 x (4 + 8 + 16) / 3
  built(10 * 4 * 2 - (Math.PI / 8) * 10, block(0, -2, 10, 2, 2), sweep([{ line: [10, 0] }], "cut")); // half the bar is in the block
});

test("a round or bevel that does not fit gives the largest size that does", () => {
  const round = (size: number, op: "fillet" | "chamfer"): Feature => (op === "fillet" ? { op, r: size, edges: { dir: "Z" } } : { op, d: size, edges: { dir: "Z" } });
  // A 4 x 3 block's upright edges have room for 1-1/2 in at the most, where two of them meet.
  for (const op of ["fillet", "chamfer"] as const) {
    refused(/of 1\.6 in does not fit on every edge picked\. The largest that fits, to 1\/16 in, is 1-7\/16 in\./, block(0, 0, 4, 3, 2), round(1.6, op));
    built(24 - 4 * 2 * 1.4375 ** 2 * (op === "fillet" ? 1 - Math.PI / 4 : 0.5), block(0, 0, 4, 3, 2), round(1.4375, op)); // and it does fit
    refused(/ is \(-0\.25\)\. .*It must be above 0/, block(0, 0, 4, 3, 2), round(-0.25, op));
  }
});

test("two round shapes that cross are not refused for the small error the modeller leaves in their volumes", () => {
  type P = [number, number];
  const ring = (origin: [number, number, number], x: P, z: P, mode: "new" | "cut", dir: P): Feature =>
    ({ op: "revolve", plane: { origin, x: [1, 0, 0], normal: [0, -1, 0] }, region: { outer: { rect: [x[0], z[0], x[1], z[1]] } }, axis: { origin: [0, 0], dir }, angle: 360, mode });
  // A tube standing at 60, 48, and a washer 1/32 in thick on a line along X that grazes it (step 2.19's sweep, seed 20261210).
  const { steps } = replay([ring([60, 48, 0], [24, 48], [0, 120], "new", [0, 1]), ring([0, 58.3125, 13.40625], [10.9375, 17.9375], [0, 0.03125], "cut", [1, 0])]);
  assert.equal(steps[1]!.status, "ok", steps[1]!.message);
  assert.ok(Math.abs(steps[1]!.volume! - 651440.637871168) < 1e-6 * 651440, "the sweep's own figure, worked out without the modeller");
});

// Step 2.25: a disc turned about X, and a rod turned about a line along Y. The modeller gets these wrong the first way.
const turned = (origin: [number, number, number], rect: [number, number, number, number], dir: [number, number], mode: "new" | "join" | "cut" | "intersect"): Feature =>
  ({ op: "revolve", plane: { origin, x: [1, 0, 0], normal: dir[0] ? [0, -1, 0] : [0, 0, 1] }, region: { outer: { rect } }, axis: { origin: [0, 0], dir }, angle: 360, mode });
/** Built, and right to 1 part in a million of what was worked out without the modeller. */
function right(volume: number, ...list: Feature[]) {
  const last = replay(list).steps.at(-1)!;
  assert.equal(last.status, "ok", last.message);
  assert.ok(Math.abs(last.volume! - volume) < 1e-6 * volume, `${last.volume}, worked out ${volume}`);
}

test("a disc 2 in across and a rod 1 in across over its rim: join, cut and shared all come out right", () => {
  const disc = turned([0, 0, 0], [0, 0, 1, 1], [1, 0], "new"), rod = (mode: "join" | "cut" | "intersect") => turned([0.5, 0, -1], [0, -2, 0.5, 0], [0, 1], mode);
  right(4.489056, disc, rod("join"));
  right(2.918259, disc, rod("cut"));
  right(0.2233335, disc, rod("intersect"));
});

test("an 8 in disc 1 in thick joined with a 3/4 in rod 5 in long at its rim keeps both", () =>
  right(52.243823, turned([0, 0, 0], [0, 0, 1, 4], [1, 0], "new"), turned([0.625, 0, 4], [0, 0, 0.375, 5], [0, 1], "join")));

test("a 2 in disc 2 in thick, cut by a 2 in rod 1 in long, loses only what they share", () =>
  right(5.121686, turned([0, 0, 0], [0, 0, 2, 1], [1, 0], "new"), turned([1, 0, -1], [0, 0, 1, 1], [0, 1], "cut")));

test("a disc and a rod that share 7.33 cu in are never said to be apart, whether they build or not", () => {
  const disc = turned([0, 0, 0], [0, 0, 0.5, 4], [1, 0], "new"), rod = (mode: "join" | "cut" | "intersect") => turned([0, 0, 1], [0, -4, 1, 4], [0, 1], mode);
  const shared = 7.328076, sizes = { join: 16 * Math.PI * 0.5 + 8 * Math.PI - shared, cut: 16 * Math.PI * 0.5 - shared, intersect: shared };
  for (const mode of ["join", "cut", "intersect"] as const) {
    const last = replay([disc, rod(mode)]).steps.at(-1)!;
    if (last.status === "ok") assert.ok(Math.abs(last.volume! - sizes[mode]) < 1e-6 * sizes[mode], `${mode} ${last.volume}, worked out ${sizes[mode]}`);
    else assert.doesNotMatch(last.message!, /does not (overlap|touch)/);
  }
});

test("a thin disc 43 in across and a tube 11 in across through it join into one", () =>
  right(1963.809283, turned([0, 21.4375, 22.65625], [0, 0, 0.0625, 21.4375], [1, 0], "new"), turned([0.21875, 0, 15.03125], [2.796875, -18.3125, 5.59375, 7.125], [0, 1], "join")));

test("a volume with an edge that is not a line or a circle is measured finely", () => // the quick sum says 50.097687
  right(50.097426, turned([0, 0, 0], [0, 0, 1, 4], [1, 0], "new"), turned([0.5, 0, 4], [0, -4, 0.25, 4], [0, 1], "cut")));

// Step 2.32: the four of 15,000 random solids that measured wrong, by up to 0.000018 cu in. Each to a millionth of what its last step changes.
const solidOf = (plane: PlaneSpec, polygon: [number, number][], depth: number, mode: "new" | "cut" | "intersect"): Feature => ({ op: "extrude", plane, region: { outer: { polygon } }, depth, mode });
const ROD = (Math.PI / 32 ** 2) * (0.3125 - 10.3125 / 96 / 32); // by hand: the rod's own area, times its length from the sloped side, which at the rod's middle is 1/32 in up
const SHARE = (4 / 3) * (1 / 16 ** 3 - 1 / 64 ** 3); // by hand: at s below the tube's middle the wedge is 2s wide, and s added up over half a ring is 2/3 of (R^3 - r^3)
const exact: [what: string, volume: number, change: number, ...list: Feature[]][] = [
  ["a thin blade cut into a disc 8 ft across (cut 2207)", 48 ** 2 * Math.PI * 3.875 - 9.395905621961, 9.395905621961, // the blade's share, added up without the modeller
    turned([48, 0, 48], [0, 0, 48, 3.875], [0, 1], "new"),
    solidOf({ origin: [14.8125, 0, 0], x: [0, 1, 0], normal: [1, 0, 0] }, [[0, 84.3125], [0.0625, 84.3125], [0.03125, 120.3125], [0, 120.3125]], 25.1875, "cut")],
  ["a 1/16 in rod cut into the sloped side of a 5,507 cu in wedge (cut 752)", 20.625 * 48 * 5.5625 - ROD, ROD,
    solidOf(at(0), [[0, 0], [20.625, 0], [10.3125, 96]], 5.5625, "new"), turned([0, 1 / 32, 1.46875], [0, 0, 0.3125, 1 / 32], [1, 0], "cut")],
  ["a disc with a round tube cut into its rim (revolved 2969)", 27.622769571913, 0.000389465938, // added up without the modeller
    { op: "revolve", plane: { origin: [12.25, 12.25, 0], x: [1, 0, 0], normal: [0, -1, 0] }, region: { outer: { rect: [3.0625, 0, 12.25, 0.0625] } }, axis: { origin: [0, 0], dir: [0, 1] }, mode: "new" },
    turned([24.25, 0, -0.46875], [0.796875, -10.9375, 1.59375, 6.0625], [0, 1], "cut")],
  ["what a 1/8 in tube and a tiny wedge share (intersect 2255)", SHARE, SHARE,
    turned([0, 1 / 16, 1 / 16], [0, 1 / 64, 39.1875, 1 / 16], [1, 0], "new"), solidOf(at(0), [[8.0625, 0], [8.1875, 0], [8.125, 1 / 16]], 13.5625, "intersect")],
];
for (const [what, volume, change, ...list] of exact) {
  test(`measured exactly: ${what}`, () => {
    const last = replay(list).steps.at(-1)!;
    assert.equal(last.status, "ok", last.message);
    assert.ok(Math.abs(last.volume! - volume) < 1e-6 * change + 5e-11 * volume, `${last.volume}, worked out ${volume}, off by ${last.volume! - volume}`); // the big sweep's own limit
  });
}

// Step 2.32, found by its review: three solids whose size has a formula, each measured to a hundred-millionth of a cubic inch.
const near = (volume: number, ...list: Feature[]) => {
  const last = replay(list).steps.at(-1)!;
  assert.equal(last.status, "ok", last.message);
  assert.ok(Math.abs(last.volume! - volume) < 1e-8, `${last.volume}, worked out ${volume}, off by ${last.volume! - volume}`);
};

test("measured exactly: a tapered block with every edge rounded, where straight, round and other edges meet", () => {
  // Rounding by r leaves the block drawn in by r on every side, grown again by a ball of r: its size, r times its skin, r^2 times each edge by half its turn, and one ball.
  const r = 0.25, a = 3 - r - r * Math.SQRT2, b = 1 + r - r * Math.SQRT2; // half the width of the drawn-in block, at its foot and its top
  const size = (4 / 3) * (a ** 3 - b ** 3), skin = 4 * (a * a + b * b) + 4 * Math.SQRT2 * (a * a - b * b), edges = Math.PI * (3 * a + b + (2 / Math.sqrt(3)) * (a - b));
  const square = (half: number) => ({ outer: { rect: [-half, -half, half, half] as [number, number, number, number] } });
  near(size + r * skin + r * r * edges + (4 / 3) * Math.PI * r ** 3,
    { op: "loft", ruled: true, mode: "new", sections: [{ plane: at(0), region: square(3) }, { plane: at(2), region: square(1) }] }, { op: "fillet", r, edges: "all" });
});

test("measured exactly: what two round bars of the same size share, 8 ft across", () => // without the strip between the faces, 0.0000028 cu in short
  near((16 / 3) * 48 ** 3, turned([-60, 0, 0], [0, 0, 120, 48], [1, 0], "new"), turned([0, -60, 0], [0, 0, 48, 120], [0, 1], "intersect")));

test("measured exactly: a ball with a hole through it and a flat on its side", () => // every edge is a circle, but the flat's runs at a slant over the ball
  near((4 / 3) * Math.PI * (2 ** 2 - 0.5 ** 2) ** 1.5 - (Math.PI * 0.5 ** 2 * (3 * 2 - 0.5)) / 3, // the ball less its hole, less the cap 1/2 in high
    { op: "revolve", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, -1, 0] }, region: { outer: { loop: [{ kind: "arc", a: [0, -2], b: [0, 2], c: [0, 0], ccw: true }, { kind: "line", a: [0, 2], b: [0, -2] }] } }, axis: { origin: [0, 0], dir: [0, 1] }, mode: "new" },
    { op: "extrude", plane: at(-3), region: { outer: { circle: { x: 0, y: 0, r: 0.5 } } }, depth: 6, mode: "cut" },
    { op: "extrude", plane: at(-3), region: { outer: { rect: [1.5, -3, 4, 3] } }, depth: 6, mode: "cut" }));

test("measuring a solid leaves nothing behind in the modeller, also when it throws", (t) => {
  const oc = getOC(), box = replay([block(0, 0, 1, 1, 1)]).body!, rounds = replay([turned([0, 0, 0], [0, 0, 1, 4], [1, 0], "new"), turned([0.5, 0, 4], [0, -4, 0.25, 4], [0, 1], "cut")]).body!;
  const held: { isDeleted(): boolean }[] = [], keep = <T,>(made: T) => (held.push(made as never), made);
  const { Current } = oc.TopExp_Explorer.prototype, { Edge } = oc.TopoDS;
  t.mock.method(oc.TopExp_Explorer.prototype, "Current", function (this: InstanceType<typeof oc.TopExp_Explorer>) { return keep(Current.call(this)); });
  const edge = t.mock.method(oc.TopoDS, "Edge", (shape: Parameters<typeof Edge>[0]) => keep(Edge.call(oc.TopoDS, shape)));
  const left = () => held.filter((o) => !o.isDeleted()).length;
  for (const solid of [box, rounds]) volumeOf(solid);
  assert.ok(held.length > 24, "a box alone has 24 edges to look at, each one twice"); // CAD: 12 edges, on two faces each
  assert.equal(left(), 0);
  const init = t.mock.method(oc.BRepAdaptor_Curve.prototype, "Initialize", () => { throw new Error("synthetic"); });
  assert.throws(() => volumeOf(box), /synthetic/);
  init.mock.restore();
  edge.mock.mockImplementation(() => { throw new Error("synthetic"); });
  assert.throws(() => volumeOf(box), /synthetic/);
  assert.equal(left(), 0);
});

test("two turned shapes that cross: the step, the measure and the parts list all give the right size", () => {
  // A 6.5 in rod along X and one along Y, both 3.25 in radius, one 3.25 in lower: the quick sum says 79.727169.
  const { body, steps } = replay([turned([0, 0, 0], [0, 0, 6.5, 3.25], [1, 0], "new"), turned([3.25, 0, -3.25], [0, -3.25, 3.25, 3.25], [0, 1], "intersect")]);
  for (const volume of [steps[1]!.volume!, measure(body!).volume, volumeOf(body!)]) assert.ok(Math.abs(volume - 79.744181) < 1e-6, `${volume}, worked out 79.744181`);
});

// Found by the review of step 2.23: a hole as deep as a round bar, on the bar's lower edge, left it full and said done.
const roundBar = (long: number): Feature => turned([0, 0, 0], [0, 0, long, 1], [1, 0], "new");
const front: PlaneSpec = { origin: [0, -1, 0], x: [1, 0, 0], normal: [0, -1, 0] };
const drilled = (depth: number | "through", ...circles: [x: number, y: number, d: number][]): Feature =>
  ({ op: "drill", plane: front, depth, circles: circles.map(([x, y, d], k) => ({ id: `o${k + 1}`, x, y, d })) });
const EACH = 2.322999; // cu in a 2 in hole takes there: this and the three below are added up without the modeller

test("a drawn hole that cuts nothing comes out right: one circle, circles apart, and circles that cross", () => {
  right(2 * Math.PI - EACH, roundBar(2), drilled(2, [1, -1, 2]));
  built(2 * Math.PI - EACH, roundBar(2), drilled("through", [1, -1, 2]));
  right(8 * Math.PI - 2 * EACH, roundBar(8), drilled(2, [1, -1, 2], [6, -1, 2]));
  right(8 * Math.PI - EACH, roundBar(8), drilled(2, [4, -1, 1], [4, -1, 2])); // they cross, so they are cut one by one
});

test("a plain hole and a countersink on that edge are right; a counterbore is refused there and right a hair above it", () => {
  const hole = (more: object): Feature => ({ op: "hole", plane: front, x: 1, y: -1, d: 1, depth: 2, ...more });
  right(2 * Math.PI - 0.446667, roundBar(2), hole({}));
  refused(/no sound shared piece was found between the hole and the part/, roundBar(2), hole({ bore: { d: 2, depth: 1 } }));
  built(2 * Math.PI - 1.384833, roundBar(2), hole({ y: -0.99999, bore: { d: 2, depth: 1 } }));
  right(2 * Math.PI - 0.561342, roundBar(2), hole({ sink: { d: 2, angle: 90 } }));
});

test("a row and a mirrored pair of drawn holes take out just what they should", () => {
  const plate = block(0, 0, 8, 2, 1), top: PlaneSpec = at(1), circles = [{ id: "o1", x: 1, y: 1, d: 1 }];
  built(16 - 4 * Math.PI / 4, plate, { op: "drill", plane: top, depth: "through", circles, copies: { row: { n: 4, step: [2, 0, 0] } } });
  built(16 - 2 * Math.PI / 4, plate, { op: "drill", plane: top, depth: "through", circles, mirror: { axis: "x", at: 4 } });
});
