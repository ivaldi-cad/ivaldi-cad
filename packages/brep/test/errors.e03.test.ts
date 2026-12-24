// Step 2.18, row E03: a round bar swept round a bend tighter than half its own width would cross itself, so it is refused.
// And a swept outline comes out as drawn, not turned back to front (found in step 2.43).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import type { Shape3D } from "replicad";
import { initKernel, replay, type Feature, type PathStep, type PlaneSpec, type Profile } from "../src/index.ts";

before(() => initKernel());

test("E03: a 1 in round swept round a 1/4 in bend is refused in words", () => {
  const r = 0.25, s = r * Math.SQRT1_2;
  const { steps: [step] } = replay([{ op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0], mode: "new",
    path: [{ line: [10, 0] }, { arc: { via: [10 + s, r - s], to: [10 + r, r] } }, { line: [10 + r, 10 + r] }], profile: { outer: { circle: { x: 0, y: 0, r: 0.5 } } } }]);
  assert.equal(step!.status, "broken", `the step says it is done, at ${step!.volume} cu in`);
  assert.doesNotMatch(step!.message!, /\[object/, "a code word from the modeller is not a reason");
});

type P2 = [number, number];
type End = { at: P2; heading: number };
const floor: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, tilted: PlaneSpec = { origin: [1, 2, 3], x: [0, 1, 0], normal: [0.6, 0, 0.8] };
const EAST = 0, NORTH = Math.PI / 2, WEST = Math.PI, SOUTH = -Math.PI / 2;
/** Where a place in the outline lands in the world: u to the right of the path, v up from its plane. */
function world({ origin: o, x, normal: n }: PlaneSpec, { at: [a, b], heading }: End, [u, v]: P2): number[] {
  const y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
  const across = a + u * Math.sin(heading), along = b - u * Math.cos(heading);
  return [0, 1, 2].map((k) => o[k]! + across * x[k]! + along * y[k]! + v * n[k]!);
}
const same = (p: number[], q: number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!) < 1e-6;
/** The corners of the part that lie in the plane across the path at this end. */
function cornersAt(body: Shape3D, plane: PlaneSpec, end: End): number[][] {
  const at = world(plane, end, [0, 0]), ahead = world(plane, { at: [end.at[0] + Math.cos(end.heading), end.at[1] + Math.sin(end.heading)], heading: end.heading }, [0, 0]).map((c, k) => c - at[k]!);
  const all = body.edges.flatMap((e) => [e.startPoint, e.endPoint].map((p) => [p.x, p.y, p.z]));
  return all.filter((p, i) => Math.abs(p.reduce((sum, c, k) => sum + (c - at[k]!) * ahead[k]!, 0)) < 1e-6 && all.findIndex((q) => same(p, q)) === i);
}
function asDrawn(what: string, body: Shape3D, plane: PlaneSpec, ends: [End, End], corners: P2[]) {
  for (const [k, end] of ends.entries()) {
    const got = cornersAt(body, plane, end), want = corners.map((c) => world(plane, end, c));
    assert.ok(want.every((w) => got.some((g) => same(g, w))) && got.length === want.length, `${what}, ${k ? "end" : "start"} face: corners at ${JSON.stringify(got)}, drawn at ${JSON.stringify(want)}`);
  }
}

const paths: [name: string, path: PathStep[], ends: [End, End]][] = [
  ["a path that starts with a bend", [{ arc: { via: [3 * Math.SQRT1_2, 3 - 3 * Math.SQRT1_2], to: [3, 3] } }], [{ at: [0, 0], heading: EAST }, { at: [3, 3], heading: NORTH }]],
  ["a path that starts with a line", [{ line: [5, 0] }, { arc: { via: [5 + 3 * Math.SQRT1_2, 3 - 3 * Math.SQRT1_2], to: [8, 3] } }], [{ at: [0, 0], heading: EAST }, { at: [8, 3], heading: NORTH }]],
  ["a mitred path", [{ line: [5, 0] }, { line: [5, 5] }], [{ at: [0, 0], heading: EAST }, { at: [5, 5], heading: NORTH }]],
];
// Lopsided on purpose: an outline that is the same both ways across cannot show it was turned back to front.
const outlines: P2[][] = [
  [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5]],
  [[-0.5, -0.4], [0.5, -0.4], [0.1, 0], [0.3, 0.5], [-0.4, 0.3]],
];
const sweep = (path: PathStep[], outer: Profile, plane = floor, mode: "new" | "join" | "cut" = "new"): Feature => ({ op: "sweep", plane, from: [0, 0], path, profile: { outer }, mode });
function built(what: string, ...list: Feature[]): Shape3D {
  const { steps, body } = replay(list), last = steps.at(-1)!;
  assert.equal(last.status, "ok", `${what}: ${last.message}`);
  return body!;
}

for (const [name, path, ends] of paths) {
  test(`E03: a lopsided outline swept along ${name} comes out as drawn at both ends`, () => {
    for (const plane of [floor, tilted]) for (const [i, polygon] of outlines.entries()) asDrawn(`outline ${i + 1}`, built(name, sweep(path, { polygon }, plane)), plane, ends, polygon);
    // A half round bar with its flat at 0.2 in left of the path: two corners, and the round side reaching 0.3 in to the right.
    const half: Profile = { loop: [{ kind: "line", a: [-0.2, -0.5], b: [-0.2, 0.5] }, { kind: "arc", a: [-0.2, 0.5], b: [-0.2, -0.5], c: [-0.2, 0], ccw: false }] };
    const body = built(name, sweep(path, half));
    asDrawn("half round", body, floor, ends, [[-0.2, -0.5], [-0.2, 0.5]]);
    for (const [k, end] of ends.entries()) {
      const rim = body.edges.map((e) => e.pointAt(0.5)).map((p) => [p.x, p.y, p.z]);
      assert.ok(rim.some((p) => same(p, world(floor, end, [0.3, 0]))), `half round, ${k ? "end" : "start"} face: the round side is not 0.3 in to the right`);
    }
  });
}

test("E03: a lopsided outline is as drawn when the sweep is joined to a part or cut from one", () => {
  const [, path, ends] = paths[0]!, polygon = outlines[0]!;
  const block = (z: number, depth: number, rect: [number, number, number, number]): Feature => ({ op: "extrude", plane: { ...floor, origin: [0, 0, z] }, region: { outer: { rect } }, depth, mode: "new" });
  asDrawn("joined", built("joined", block(-1.5, 1, [-1, -1, 4, 4]), sweep(path, { polygon }, floor, "join")), floor, ends, polygon);
  // Cut from a block that holds it all, ends included: the hollow left behind has the outline's corners.
  const cut = built("cut", block(-1, 2, [0, -1, 4, 3]), sweep(path, { polygon }, floor, "cut"));
  const got = cornersAt(cut, floor, ends[0]);
  for (const c of polygon) assert.ok(got.some((g) => same(g, world(floor, ends[0], c))), `cut: no corner at ${JSON.stringify(world(floor, ends[0], c))}`);
});

test("E03: an outline that crosses itself as drawn is refused, however its path starts", () => {
  // Left of the path is the inside of this square loop, so the last leg runs into the first.
  const { steps: [step] } = replay([sweep([{ line: [5, 0] }, { line: [5, 5] }, { line: [0, 5] }, { line: [0, 1] }], { rect: [-1.49, -0.3, -0.49, 0.3] })]);
  assert.equal(step!.status, "broken", `the step says it is done, at ${step!.volume} cu in`);
  assert.match(step!.message!, /keep the path clear of itself/); // whether the modeller gives up on it or the search finds it
});
