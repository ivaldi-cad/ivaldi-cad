// Roadmap step 2.23: a step of any kind never says done when its result is broken, empty or in pieces, and a refused step
// leaves the solid as it was. The cases of step 2.18 are in errors.e*.test.ts; these are the ones it had no test for.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, replay, volumeOf, type Feature, type PathStep, type PlaneSpec } from "../src/index.ts";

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
    refused(/needs a size above 0/, block(0, 0, 4, 3, 2), round(-0.25, op));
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

test("two solids that share steel, when the modeller cannot work with them, are never said to be apart", () => {
  // Step 2.19's sweep: a disc 2 in across turned about X, and a rod 1 in across turned about a line along Y at z -1, across
  // its rim. They share 0.2233 cu in, and the modeller sees it only one way round. Step 2.25 makes them build: 4.489056 joined.
  const disc: Feature = { op: "revolve", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, -1, 0] }, region: { outer: { rect: [0, 0, 1, 1] } }, axis: { origin: [0, 0], dir: [1, 0] }, angle: 360, mode: "new" };
  const rod = (mode: "join" | "cut" | "intersect"): Feature =>
    ({ op: "revolve", plane: { origin: [0.5, 0, -1], x: [1, 0, 0], normal: [0, 0, 1] }, region: { outer: { rect: [0, -2, 0.5, 0] } }, axis: { origin: [0, 0], dir: [0, 1] }, angle: 360, mode });
  refused(/\(revolve\): the new shape and the part share steel, but the modeller could not make one sound part of them\. Move one of them a little, or make them in another order\./, disc, rod("join"));
  for (const mode of ["cut", "intersect"] as const) refused(/did not produce one valid solid of the expected volume/, disc, rod(mode));
});

// Found by step 2.25: a disc turned about X, and a rod turned about a line along Y. Refused or right, never wrong.
const turned = (origin: [number, number, number], rect: [number, number, number, number], dir: [number, number], mode: "new" | "join" | "cut"): Feature =>
  ({ op: "revolve", plane: { origin, x: [1, 0, 0], normal: dir[0] ? [0, -1, 0] : [0, 0, 1] }, region: { outer: { rect } }, axis: { origin: [0, 0], dir }, angle: 360, mode });
function neverWrong(volume: number, ...list: Feature[]) {
  const { body, steps } = replay(list), [before, last] = steps.slice(-2);
  if (last!.status === "ok") return assert.ok(Math.abs(last!.volume! - volume) < 1e-4 * volume, `kept ${last!.volume}, worked by hand ${volume}`);
  assert.match(last!.message!, /did not produce one valid solid of the expected volume|does not overlap the part it cuts|does not cut the target part/);
  assert.equal(volumeOf(body!), before!.volume, "the solid before it stays");
}

test("a join that lost the part is never kept: an 8 in disc 1 in thick, and a 3/4 in rod 5 in long at its rim", () =>
  neverWrong(52.243823, turned([0, 0, 0], [0, 0, 1, 4], [1, 0], "new"), turned([0.625, 0, 4], [0, 0, 0.375, 5], [0, 1], "join")));

test("a cut that reaches outside the part is never kept: a 2 in disc 2 in thick, and a 2 in rod 1 in long", () =>
  neverWrong(5.121686, turned([0, 0, 0], [0, 0, 2, 1], [1, 0], "new"), turned([1, 0, -1], [0, 0, 1, 1], [0, 1], "cut")));

// Found by the review of step 2.23: a hole as deep as a round bar, on the bar's lower edge, left it full and said done.
const roundBar = (long: number): Feature => turned([0, 0, 0], [0, 0, long, 1], [1, 0], "new");
const front: PlaneSpec = { origin: [0, -1, 0], x: [1, 0, 0], normal: [0, -1, 0] };
const drilled = (depth: number | "through", ...circles: [x: number, y: number, d: number][]): Feature =>
  ({ op: "drill", plane: front, depth, circles: circles.map(([x, y, d], k) => ({ id: `o${k + 1}`, x, y, d })) });
const EACH = 2.322999; // cu in a 2 in hole takes there: this and the three below are added up without the modeller

test("a drawn hole that cuts nothing never says done: one circle, circles apart, and circles that cross", () => {
  neverWrong(2 * Math.PI - EACH, roundBar(2), drilled(2, [1, -1, 2]));
  built(2 * Math.PI - EACH, roundBar(2), drilled("through", [1, -1, 2]));
  neverWrong(8 * Math.PI - 2 * EACH, roundBar(8), drilled(2, [1, -1, 2], [6, -1, 2]));
  neverWrong(8 * Math.PI - EACH, roundBar(8), drilled(2, [4, -1, 1], [4, -1, 2])); // they cross, so they are cut one by one
});

test("a plain hole, a counterbore and a countersink on that edge are right or refused", () => {
  const hole = (more: object): Feature => ({ op: "hole", plane: front, x: 1, y: -1, d: 1, depth: 2, ...more });
  neverWrong(2 * Math.PI - 0.446667, roundBar(2), hole({}));
  neverWrong(2 * Math.PI - 1.384833, roundBar(2), hole({ bore: { d: 2, depth: 1 } }));
  neverWrong(2 * Math.PI - 0.561342, roundBar(2), hole({ sink: { d: 2, angle: 90 } }));
});

test("a row and a mirrored pair of drawn holes take out just what they should", () => {
  const plate = block(0, 0, 8, 2, 1), top: PlaneSpec = at(1), circles = [{ id: "o1", x: 1, y: 1, d: 1 }];
  built(16 - 4 * Math.PI / 4, plate, { op: "drill", plane: top, depth: "through", circles, copies: { row: { n: 4, step: [2, 0, 0] } } });
  built(16 - 2 * Math.PI / 4, plate, { op: "drill", plane: top, depth: "through", circles, mirror: { axis: "x", at: 4 } });
});
