// Step 2.18, rounds, bevels, hollows, sweeps, lofts and turned parts: the parts of rows E02, E34, E07, E03 and E14 that
// hold. Each row also has a part that fails today, in its own pull request, so no title here starts with its number.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { getOC, measureArea, type Shape3D } from "replicad";
import { SCHEMA, sketchTools as T, walk, type Design, type DrawnSketch, type Vec3 } from "@gerarden-cad/core";
import { boxOf, initKernel, replay, replayDrawn, sectionAt, stepIn, stepOfBodies, volumeOf, type EdgeSel, type Feature, type Mode, type PlaneSpec, type Profile } from "../src/index.ts";

before(() => initKernel());

const plane = (origin: Vec3 = [0, 0, 0], x: Vec3 = [1, 0, 0], normal: Vec3 = [0, 0, 1]): PlaneSpec => ({ origin, x, normal });
const push = (outer: Profile, depth: number, mode: Mode = "new"): Feature => ({ op: "extrude", plane: plane(), region: { outer }, depth, mode });
const hole = (p: PlaneSpec, d: number, depth: number | "through"): Feature => ({ op: "hole", plane: p, x: 0, y: 0, d, depth });
const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: ${got}, should be ${want}`);
const block = push({ rect: [0, 0, 4, 3] }, 2);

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
/** The one part a drawn list makes, as the screen builds it. */
function drawnPart(...drawn: unknown[]) {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
  const { infos, drawn: list } = walk(design);
  assert.deepEqual(infos.filter((i) => i.state === "broken").map((i) => i.why), []);
  const [part] = replayDrawn(list).values();
  return part!;
}

test("rounds and bevels of 1/16, 1/4 and 1/2 in: one valid solid of the same volume after STEP, or a refusal (part of E02)", async () => {
  const upright: EdgeSel = { straightAxis: "Z" };
  near(volumeOf(built([block, { op: "fillet", r: 0.5, edges: upright }])), 24 - (4 - Math.PI) * 0.25 * 2, 1e-4, "four upright edges at 1/2 in"); // 23.5708
  const shapes: Record<string, Feature[]> = {
    block: [block],
    L: [push({ rect: [0, 0, 4, 1] }, 2), push({ rect: [0, 0, 1, 4] }, 2, "join")],
    drilled: [block, hole(plane([2, 1.5, 2]), 1, "through")],
    rounded: [block, { op: "fillet", r: 0.5, edges: upright }],
  };
  const groups: [string, EdgeSel][] = [["all", "all"], ["along X", { dir: "X" }], ["along Y", { dir: "Y" }], ["along Z", { dir: "Z" }], ["round the top", { plane: "XY", at: 2 }]];
  let made = 0;
  for (const [name, list] of Object.entries(shapes)) {
    const was = volumeOf(built(list));
    for (const size of [1 / 16, 1 / 4, 1 / 2]) for (const [where, edges] of groups) for (const op of ["fillet", "chamfer"] as const) {
      const what = `${name}, ${op} ${size}, ${where}`;
      const r = replay([...list, op === "fillet" ? { op, r: size, edges } : { op, d: size, edges }]), last = r.steps.at(-1)!;
      if (last.status !== "ok") {
        assert.match(last.message!, new RegExp(`^Step \\d+ \\(${op}\\): `), what);
        near(volumeOf(r.body!), was, 1e-9, `${what}: the solid stays`);
        continue;
      }
      made++;
      oneValid(r.body!, what);
      assert.ok(last.volume! > 0 && last.volume! < was, `${what}: ${last.volume} from ${was}`); // an L has one inside edge and five outside, so it loses too
      const [back, ...more] = await stepIn(stepOfBodies([{ name: "Part", shape: r.body! }]));
      assert.equal(more.length, 0, what);
      near(back!.volume, last.volume!, 1e-6 * was, `${what}, after STEP`);
    }
  }
  assert.ok(made > 80, `most of the 120 fit: ${made}`);
  // The L by hand, upright edges at 1/4 in: five outside edges lose what the one inside edge gains once.
  near(volumeOf(built([...shapes.L!, { op: "fillet", r: 0.25, edges: { dir: "Z" } }])), 14 - (5 - 1) * (1 - Math.PI / 4) * 0.25 ** 2 * 2, 1e-6, "the L's upright edges");
});

test("a round or bevel too big for a 1/4 in wall leaves the solid as it was, and the next good step works (part of E34)", () => {
  const hollow: Feature[] = [block, { op: "shell", thickness: 0.25, open: { plane: "XY", at: 2 } }], was = 24 - 3.5 * 2.5 * 1.75;
  for (const tooBig of [{ op: "fillet", r: 1, edges: "all" }, { op: "chamfer", d: 1, edges: "all" }] as Feature[]) {
    const r = replay([...hollow, tooBig]);
    assert.equal(r.steps.at(-1)!.status, "broken");
    near(volumeOf(r.body!), was, 1e-6, "the solid stays");
    const next = built([...hollow, { op: "fillet", r: 1 / 16, edges: { dir: "Z" } }]);
    oneValid(next, "the next step");
    // Four outside corners 2 in tall lose, four inside corners 1-3/4 in tall gain.
    near(volumeOf(next), was - (4 - Math.PI) / 256 * (2 - 1.75), 1e-6, "the next step");
  }
});

test("a round too big for a drawn box is refused with the largest size that fits (part of E34)", () => {
  const box = [T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }];
  for (const step of [{ kind: "fillet", r: 1.5 }, { kind: "chamfer", d: 1.5 }]) {
    const part = drawnPart(...box, { ...step, name: "Edges", into: "Block", edges: { straightAxis: "Z" } });
    assert.match(part.steps[1]!.message!, /smaller than half the shortest transverse edge \(1\.5 inches/);
    near(volumeOf(part.body!), 24, 1e-9, "the solid stays");
  }
});

test("a hollowed block has the walls asked for, and a wall that leaves no hollow is refused by name (part of E07)", () => {
  const box = [T.rectangle(T.newSketch("S", "top", [0, 0, 2]), [0, 0], [6, 4]).sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }]; // z 0 to 2
  const shell = (thickness: number) => drawnPart(...box, { kind: "shell", name: "Hollow", into: "Block", thickness, open: { axis: "Z", side: "max" } });
  const good = shell(0.25), body = good.body!;
  assert.equal(good.steps[1]!.status, "ok");
  oneValid(body, "hollowed");
  near(volumeOf(body), 48 - 5.5 * 3.5 * 1.75, 1e-6, "volume"); // 14.3125
  const flat = (k: 0 | 1 | 2) => [...new Set(body.faces.filter((f) => Math.abs(f.normalAt().toTuple()[k]) > 0.999).map((f) => Math.round(f.center.toTuple()[k] * 1e6) / 1e6 + 0))].sort((a, b) => a - b);
  assert.deepEqual([flat(0), flat(1), flat(2)], [[0, 0.25, 5.75, 6], [0, 0.25, 3.75, 4], [0, 0.25, 2]], "where the walls and floor stand");
  near(sectionAt(body, "XY", 1)!.area, 24 - 5.5 * 3.5, 1e-6, "cut across half way up");
  for (const wall of [2, 2.5]) {
    const bad = shell(wall);
    assert.equal(bad.steps[1]!.status, "broken");
    assert.match(bad.steps[1]!.message!, /shell thickness must .*depth 2/);
    near(volumeOf(bad.body!), 48, 1e-6, "the block stays");
  }
});

test("a block with a hole in its floor is hollowed with a wall round the hole, or refused (part of E07)", () => {
  const tray = push({ rect: [0, 0, 6, 4] }, 2), open = { plane: "XY", at: 2 } as const, plain = 48 - 5.5 * 3.5 * 1.75;
  const hollow = (h: Feature) => replay([tray, h, { op: "shell", thickness: 0.25, open }]);
  // Through: a 1 in hole in the 1/4 in floor, and a pipe 1/4 in thick round it up to the top.
  const through = hollow(hole(plane([3, 2, 2]), 1, "through"));
  oneValid(through.body!, "through hole");
  near(volumeOf(through.body!), plain - Math.PI * 0.5 ** 2 * 0.25 + Math.PI * (0.75 ** 2 - 0.5 ** 2) * 1.75, 1e-5, "through hole");
  // Blind, 1 in up from below: a cap 1/4 in thick over it. Its outside corner is a quarter round of 1/4 in, which leaves out a
  // ring: the corner's moment about the hole's centre line, turned once round.
  const corner = 0.25 ** 2 * (1 - Math.PI / 4), moment = 0.5 * corner + 0.25 ** 3 * (1 / 2 - 1 / 3);
  const blind = hollow(hole(plane([3, 2, 0], [1, 0, 0], [0, 0, -1]), 1, 1));
  oneValid(blind.body!, "blind hole");
  near(volumeOf(blind.body!), plain - Math.PI * 0.75 ** 2 * 0.25 + Math.PI * (0.75 ** 2 * 1.25 - 0.5 ** 2 * 1) - 2 * Math.PI * moment, 1e-5, "blind hole");
  // Blind from the open top: refused, and the drilled block stays.
  const top = hollow(hole(plane([3, 2, 2]), 1, 1));
  assert.match(top.steps[2]!.message!, /^Step 3 \(shell\): /);
  near(volumeOf(top.body!), 48 - Math.PI * 0.25, 1e-6, "the drilled block stays");
});

test("a sweep round a 3 in bend and a straight-sided loft have the right volume and end where they were drawn (part of E03)", () => {
  const s = 3 * Math.SQRT1_2;
  const sweep = built([{ op: "sweep", plane: plane(), from: [0, 0], path: [{ line: [10, 0] }, { arc: { via: [10 + s, 3 - s], to: [13, 3] } }, { line: [13, 13] }], profile: { outer: { circle: { x: 0, y: 0, r: 0.5 } } }, mode: "new" }]);
  oneValid(sweep, "sweep");
  near(volumeOf(sweep), Math.PI / 4 * (10 + 1.5 * Math.PI + 10), 1e-4, "sweep"); // 19.4091
  const loft = built([{ op: "loft", ruled: true, mode: "new", sections: [{ plane: plane(), region: { outer: { rect: [-2, -2, 2, 2] } } }, { plane: plane([0, 0, 6]), region: { outer: { rect: [-1, -1, 1, 1] } } }] }]);
  oneValid(loft, "loft");
  near(volumeOf(loft), 6 / 3 * (16 + 4 + Math.sqrt(16 * 4)), 1e-4, "loft"); // 56
  const end = (shape: Shape3D, at: Vec3, area: number, what: string) => assert.ok(shape.faces.some((f) => Math.abs(measureArea(f) - area) < 1e-6 && f.center.toTuple().every((c, k) => Math.abs(c - at[k]!) < 1e-6)), what);
  end(sweep, [0, 0, 0], Math.PI / 4, "the sweep starts at its first point");
  end(sweep, [13, 13, 0], Math.PI / 4, "the sweep ends at its last point");
  end(loft, [0, 0, 6], 4, "the loft ends on its last section");
});

test("a half circle turned about its flat side is a ball, also with its ends 0.000001 in off the centre line (part of E14)", () => {
  for (const off of [0, 1e-6]) {
    const h = Math.sqrt(1 - off * off);
    const sketch: DrawnSketch = { ...T.newSketch("S", "front", [0, 0, 0]), points: { p1: [0, 0], p2: [off, -h], p3: [off, h] }, items: { l1: { line: ["p3", "p2"] }, a1: { arc: ["p1", "p2", "p3"] } } };
    const ball = drawnPart(sketch, { kind: "revolve", name: "Ball", sketch: "S", axis: "y" }).body!;
    oneValid(ball, `${off} in off`);
    near(volumeOf(ball), 4 * Math.PI / 3, 1e-4, `${off} in off`); // 4.1888
    boxOf(ball).forEach((v, k) => near(v, k % 2 ? 1 : -1, 1e-3, `${off} in off, side ${k}`));
  }
});
