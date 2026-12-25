// Step 2.46d: a solid step refuses a point, axis, plane, rectangle, size or word it cannot use, in words that name the step,
// the place and what was read, and say what to give. Before, many of these built a wrong shape without a word.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { initKernel, replay, replayStep, runFeatures, type Feature, type PlaneSpec } from "../src/index.ts";

before(() => initKernel());

const P: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, TOP: PlaneSpec = { ...P, origin: [0, 0, 2] };
const box: Feature = { op: "extrude", plane: P, region: { outer: { rect: [0, 0, 4, 4] } }, depth: 2, mode: "new" };
const circle = { circle: { x: 2, y: 2, r: 0.5 } };
const on = (...list: Feature[]) => list;

/** A step that builds, after the steps it needs, as the last of each list. */
const STEPS: Record<string, Feature[]> = {
  extrude: on({ op: "extrude", plane: P, region: { outer: { rect: [0, 0, 4, 4] }, holes: [circle] }, depth: 2, mode: "new" }),
  cut: on(box, { op: "extrude", plane: TOP, region: { outer: { rect: [1, 1, 2, 2] } }, depth: -1, mode: "cut" }),
  disc: on({ op: "extrude", plane: P, region: { outer: circle }, depth: 2, mode: "new" }),
  polygon: on({ op: "extrude", plane: P, region: { outer: { polygon: [[0, 0], [4, 0], [0, 3]] } }, depth: 2, mode: "new" }),
  loop: on({ op: "extrude", plane: P, region: { outer: { loop: [{ kind: "line", a: [0, 0], b: [2, 0] }, { kind: "arc", a: [2, 0], b: [0, 2], c: [0, 0], ccw: true }, { kind: "line", a: [0, 2], b: [0, 0] }] } }, depth: 2, mode: "new" }),
  slot: on({ op: "extrude", plane: P, region: { outer: { slot: { x: 2, y: 2, w: 3, h: 2, r: 0.5 } } }, depth: 2, mode: "new" }),
  row: on({ op: "extrude", plane: P, region: { outer: { rect: [0, 0, 1, 1] } }, depth: 1, mode: "new", copies: { row: { n: 3, step: [1, 0, 0] } } }),
  mirrored: on({ op: "extrude", plane: P, region: { outer: { rect: [0, 0, 1, 1] } }, depth: 1, mode: "new", mirror: { origin: [1, 0, 0], normal: [1, 0, 0] } }),
  revolve: on({ op: "revolve", plane: P, region: { outer: { rect: [1, 0, 2, 3] } }, axis: { origin: [0, 0], dir: [0, 1] }, angle: 90, mode: "new" }),
  turned: on({ op: "revolve", plane: P, region: { outer: { rect: [1, 0, 2, 3] } }, axis: { origin: [0, 0], dir: [0, 1] }, angle: 30, mode: "new", copies: { circle: { n: 3, origin: [0, 0, 0], axis: [0, 1, 0], angle: 90 } } }),
  hole: on(box, { op: "hole", plane: TOP, x: 2, y: 2, d: 1, depth: 1, bore: { d: 2, depth: 0.5 } }),
  sink: on(box, { op: "hole", plane: TOP, x: 2, y: 2, d: 1, depth: "through", sink: { d: 2, angle: 90 } }),
  drill: on(box, { op: "drill", plane: TOP, depth: "through", circles: [{ id: "c1", x: 1, y: 1, d: 0.5 }, { id: "c2", x: 3, y: 3, d: 0.5 }] }),
  drillRow: on(box, { op: "drill", plane: TOP, depth: "through", circles: [{ id: "c1", x: 1, y: 1, d: 0.5 }], copies: { row: { n: 2, step: [2, 0, 0] } } }),
  drillMirror: on(box, { op: "drill", plane: TOP, depth: "through", circles: [{ id: "c1", x: 1, y: 1, d: 0.5 }], mirror: { axis: "x", at: 2 } }),
  loft: on({ op: "loft", sections: [{ plane: P, region: { outer: { rect: [0, 0, 4, 4] } } }, { plane: { ...P, origin: [0, 0, 3] }, region: { outer: { rect: [1, 1, 3, 3] } } }], ruled: true, mode: "new" }),
  sweep: on({ op: "sweep", plane: P, from: [0, 0], path: [{ line: [5, 0] }, { arc: { via: [7, 1], to: [8, 3] } }], profile: { outer: { rect: [-0.5, -0.5, 0.5, 0.5] } }, mode: "new" }),
  fillet: on(box, { op: "fillet", r: 0.5, edges: { dir: "Z" } }),
  filletTop: on(box, { op: "fillet", r: 0.25, edges: { plane: "XY", at: 2 } }),
  filletGroup: on(box, { op: "fillet", r: 0.25, edges: { straightAxis: "Z" } }),
  chamfer: on(box, { op: "chamfer", d: 0.5, edges: "all" }),
  shell: on(box, { op: "shell", thickness: 0.25, open: { plane: "XY", at: 2 } }),
  shellBox: on(box, { op: "shell", thickness: 0.25, open: { axis: "Z", side: "max" } }),
};

type Kind = "numbers" | "size" | "word" | "list" | "thing";
/** One too few, one too many, a text, nothing and an empty list. A size that may be left out says so: leaving it out is fine. */
const bad = (kind: Kind, v: never): [string, unknown][] => {
  const x = v as unknown as never[];
  const list: [string, unknown][] = kind === "numbers" ? [["few", x.slice(0, -1)], ["many", [...x, 1]], ["text", [String(x[0]), ...x.slice(1)]]]
    : kind === "size" ? [["few", undefined], ["many", [v, v]], ["text", String(v)]]
    : kind === "word" ? [["few", undefined], ["many", [v, v]], ["text", typeof v === "boolean" ? String(v) : `${v}x`]]
    : kind === "list" ? [["text", "x"]]
    : [["few", {}], ["many", { ...(v as object), extra: 1 }], ["text", "x"]];
  return [...list, ["nothing", null], ["empty", []]];
};
const shown = (v: unknown) => [v].flat().map((x) => (x === undefined || x === null ? "nothing" : typeof x === "number" ? String(x) : JSON.stringify(x))).join(", ");

// [the step, where the value stands in it, what kind of value, the words for that place, the cases that are right as they are]
const FIELDS: [string, string, Kind, RegExp, string?][] = [
  ...["extrude", "sweep"].flatMap((step): [string, string, Kind, RegExp, string?][] => [
    [step, "plane", "thing", /the plane/], [step, "plane.origin", "numbers", /the plane's origin/],
    [step, "plane.x", "numbers", /the plane's x direction/], [step, "plane.normal", "numbers", /the plane's normal/],
  ]),
  ["extrude", "region", "thing", /the region/], ["extrude", "region.outer", "thing", /the outline/], ["extrude", "region.outer.rect", "numbers", /the outline's rectangle/],
  ["extrude", "region.holes", "list", /holes/, "empty"], ["extrude", "region.holes.0.circle.r", "size", /hole 1's circle r/],
  ["extrude", "depth", "size", /the depth/], ["extrude", "mode", "word", /the mode/], ["cut", "depth", "size", /the depth/], ["cut", "mode", "word", /the mode/],
  ...["x", "y", "r"].map((k): [string, string, Kind, RegExp] => ["disc", `region.outer.circle.${k}`, "size", new RegExp(`the outline's circle ${k}`)]),
  ["polygon", "region.outer.polygon", "list", /polygon/], ["polygon", "region.outer.polygon.1", "numbers", /corner 2/],
  ["loop", "region.outer.loop", "list", /loop/], ["loop", "region.outer.loop.0.a", "numbers", /piece 1's a/], ["loop", "region.outer.loop.0.b", "numbers", /piece 1's b/],
  ["loop", "region.outer.loop.1.c", "numbers", /piece 2's c/], ["loop", "region.outer.loop.1.ccw", "word", /piece 2's ccw/], ["loop", "region.outer.loop.0.kind", "word", /piece 1's kind/],
  ...["x", "y", "w", "h", "r"].map((k): [string, string, Kind, RegExp] => ["slot", `region.outer.slot.${k}`, "size", new RegExp(`the outline's slot ${k}`)]),
  ["row", "copies", "thing", /copies/, "few"], ["row", "copies.row.n", "size", /the row's n/], ["row", "copies.row.step", "numbers", /the row's step/],
  ["mirrored", "mirror", "thing", /the mirror/], ["mirrored", "mirror.origin", "numbers", /the mirror's origin/], ["mirrored", "mirror.normal", "numbers", /the mirror's normal/],
  ["revolve", "axis", "thing", /the axis/], ["revolve", "axis.origin", "numbers", /the axis's origin/], ["revolve", "axis.dir", "numbers", /the axis's direction/],
  ["revolve", "angle", "size", /the angle/, "few"], ["revolve", "mode", "word", /the mode/],
  ["turned", "copies.circle.n", "size", /the circle of copies's n/], ["turned", "copies.circle.origin", "numbers", /the circle of copies's origin/],
  ["turned", "copies.circle.axis", "numbers", /the circle of copies's axis/], ["turned", "copies.circle.angle", "size", /the circle of copies's angle/, "few"],
  ["hole", "x", "size", /the hole's x/], ["hole", "y", "size", /the hole's y/], ["hole", "d", "size", /the hole's d/], ["hole", "depth", "size", /the depth/],
  ["hole", "bore", "thing", /the counterbore/], ["hole", "bore.d", "size", /the counterbore's d/], ["hole", "bore.depth", "size", /the counterbore's depth/],
  ["sink", "sink", "thing", /the countersink/], ["sink", "sink.d", "size", /the countersink's d/], ["sink", "sink.angle", "size", /the countersink's angle/],
  ["drill", "depth", "size", /the depth/, "text"], ["drill", "circles", "list", /circles/], ["drill", "circles.0.x", "size", /circle c1's x/],
  ["drill", "circles.0.y", "size", /circle c1's y/], ["drill", "circles.0.d", "size", /circle c1's d/],
  ["drillRow", "copies.row.n", "size", /the row's n/], ["drillRow", "copies.row.step", "numbers", /the row's step/],
  ["drillMirror", "mirror", "thing", /the mirror/], ["drillMirror", "mirror.axis", "word", /the mirror's axis/], ["drillMirror", "mirror.at", "size", /the mirror's at/],
  ["loft", "sections", "list", /sections/], ["loft", "sections.0.plane.origin", "numbers", /section 1's plane's origin/],
  ["loft", "sections.1.region.outer.rect", "numbers", /section 2: the outline's rectangle/], ["loft", "ruled", "word", /ruled/, "few"], ["loft", "mode", "word", /the mode/],
  ["sweep", "from", "numbers", /the path starts at/], ["sweep", "path", "list", /path/], ["sweep", "path.0.line", "numbers", /piece 1 of the path/, "nothing"],
  ["sweep", "path.1.arc.via", "numbers", /passes through/], ["sweep", "path.1.arc.to", "numbers", /piece 2 of the path, an arc, ends at/],
  ["sweep", "profile", "thing", /the profile/], ["sweep", "profile.outer.rect", "numbers", /the outline's rectangle/], ["sweep", "mode", "word", /the mode/],
  ["fillet", "r", "size", /the fillet's r/], ["fillet", "edges", "thing", /edges/], ["fillet", "edges.dir", "word", /edges/],
  ["filletTop", "edges.plane", "word", /edges/], ["filletTop", "edges.at", "size", /edges/], ["filletGroup", "edges.straightAxis", "word", /edges/],
  ["chamfer", "d", "size", /the chamfer's d/], ["chamfer", "edges", "word", /edges/],
  ["shell", "thickness", "size", /the thickness/], ["shell", "open", "thing", /the opening/], ["shell", "open.plane", "word", /the opening/], ["shell", "open.at", "size", /the opening/],
  ["shellBox", "open.axis", "word", /the opening/], ["shellBox", "open.side", "word", /the opening/],
];

/** The last step of a list with one value changed (left out when the change is undefined). */
function changed(name: string, where: string, to: unknown): Feature[] {
  const list = structuredClone(STEPS[name]!), keys = where.split("."), last = keys.pop()!;
  const at = keys.reduce((o, k) => (o as Record<string, never>)[k]!, list.at(-1) as unknown) as Record<string, unknown>;
  if (to === undefined) delete at[last]; else at[last] = to;
  return list;
}
const stepName = (list: Feature[]) => new RegExp(`^Step ${list.length} \\(${list.at(-1)!.op}\\): `);
/** The last step is refused in words that start with its name. */
function refused(list: Feature[], what: string): string {
  const { steps } = replay(list), step = steps.at(-1)!;
  assert.equal(step.status, "broken", `${what} built ${step.volume} cu in`);
  assert.match(step.message!, stepName(list), what);
  return step.message!;
}

test("every step here builds as written, so each refusal below is the changed value's", () => {
  for (const [name, list] of Object.entries(STEPS)) assert.deepEqual(replay(list).steps.filter((s) => s.status !== "ok").map((s) => s.message), [], name);
});

for (const [step, where, kind, place, fine = ""] of FIELDS) {
  test(`${step}: ${where} with a wrong value is refused by name, with what was read`, () => {
    const keys = where.split("."), value = keys.reduce((o, k) => (o as Record<string, never>)[k]!, STEPS[step]!.at(-1) as unknown);
    for (const [how, to] of bad(kind, value as never)) {
      if (fine.includes(how)) continue;
      const what = `${where} ${how} ${JSON.stringify(to)}`, message = refused(changed(step, where, to), what);
      assert.match(message, place, what);
      assert.match(message, /Give|it takes|did you mean/, `${what}: ${message}`);
      // A field the step needs that was left out reads as "nothing"; a value of the wrong sort is quoted as it was read.
      if (kind !== "thing" && kind !== "list" && !(how === "few" && kind !== "numbers")) assert.ok(message.includes(shown(to)), `${what}: ${message}`);
      else if (how === "few" && kind !== "thing") assert.match(message, /\(nothing\)|\(\)|has /, `${what}: ${message}`);
    }
  });
}

test("a misspelt or spare field is named, not skipped", () => {
  const spare: [string, string, RegExp][] = [
    ["extrude", "dpeth", /no "dpeth"; did you mean "depth"\?/], ["extrude", "region.hole", /the region has no "hole"; did you mean "holes"\?/],
    ["extrude", "plane.normals", /the plane has no "normals"; did you mean "normal"\?/], ["disc", "region.outer.circle.d", /circle has no "d"; it takes x, y and r/],
    ["row", "copies.rows", /copies has no "rows"; did you mean "row"\?/], ["mirrored", "mirrored", /no "mirrored"; did you mean "mirror"\?/],
    ["hole", "z", /this step has no "z"; it takes plane, x, y, d, depth/], ["hole", "bore.angle", /the counterbore has no "angle"/],
    ["drill", "circles.0.z", /circle 1 has no "z"/], ["revolve", "axis.angle", /the axis has no "angle"/], ["fillet", "radius", /this step has no "radius"/],
    ["sweep", "path.1.arc.radius", /piece 2 of the path's arc has no "radius"/], ["sweep", "path.0.radius", /piece 1 of the path has no "radius"/],
    ["sweep", "copies", /this step has no "copies"/], ["loft", "copies", /this step has no "copies"/], ["cut", "region.outer.radius", /the outline has no "radius"/],
  ];
  for (const [name, where, says] of spare) assert.match(refused(changed(name, where, { row: { n: 2, step: [1, 0, 0] } }), where), says);
});

test("a step this program does not know, and words it does not read, are refused", () => {
  for (const op of ["extrud", "", null, 7, ["extrude"]]) assert.match(replay(on(box, { ...box, op } as unknown as Feature)).steps.at(-1)!.message!, /^Step 2[^:]*: this is not a step this program knows: op is /, `op ${JSON.stringify(op)}`);
  assert.match(refused(on(box, { ...box, mode: "cutt" } as unknown as Feature), "mode"), /the mode is \("cutt"\)\. Give "new", "join", "cut" or "intersect"\./);
  // A missing mode was read as "keep only the overlap".
  const { mode: _, ...noMode } = box as unknown as Record<string, unknown>;
  assert.match(refused(on(box, noMode as unknown as Feature), "no mode"), /the mode is \(nothing\)/);
  assert.match(refused(changed("row", "copies.row.n", 2.5), "n 2.5"), /the row's n is \(2\.5\)\. Give how many copies: a whole number, 1 to 100\./);
  assert.match(refused(changed("filletTop", "edges", { plane: "XY", at: 2, dir: "Z" }), "two ways"), /edges has "plane", "at" and "dir"/);
  assert.match(refused(changed("shell", "open", { plane: "XY", at: 2, side: "max" }), "two ways"), /the opening has "plane", "at" and "side"/);
  assert.match(refused(changed("extrude", "region.outer", { rect: [0, 0, 4, 4], circle: circle.circle }), "two shapes"), /the outline has "rect" and "circle"\. Give it one of /);
});

test("the words name the step, the place and what was read, and say what to give", () => {
  const says = (list: Feature[], want: string) => assert.equal(refused(list, want), want);
  says(changed("sweep", "path.0.line", null), 'Step 1 (sweep): piece 1 of the path is not one line or one arc: ({"line":null}) was read. Give each piece of the path as one or the other.');
  says(changed("extrude", "plane.origin", [0, 0]), "Step 1 (extrude): the plane's origin is (0, 0). Give three numbers: X, Y and Z.");
  says(changed("hole", "d", "1"), 'Step 2 (hole): the hole\'s d is ("1"). Give one number, in inches.');
  says(changed("extrude", "region.outer.rect", [0, 0, 4, 4, 1]), "Step 1 (extrude): the outline's rectangle is (0, 0, 4, 4, 1). Give four numbers: left, bottom, right and top (x0, y0, x1, y1).");
  says(changed("revolve", "axis.dir", [0, 1, 1]), "Step 1 (revolve): the axis's direction is (0, 1, 1). Give two numbers: across the plane and up it.");
  says(changed("hole", "depth", null), 'Step 2 (hole): the depth is (nothing). Give one number, in inches, or "through".');
  says(changed("turned", "copies.circle.angle", [360, 360]), "Step 1 (revolve): the circle of copies's angle is (360, 360). Give one number of degrees.");
});

test("a whole list and a single step are refused the same way", () => {
  assert.throws(() => runFeatures(changed("extrude", "plane.origin", [0, 0])), /^.*Step 1 \(extrude\): the plane's origin is \(0, 0\)/);
  const r = replay([box]);
  replayStep(r, { op: "combine", tool: "Tool", mode: "cutx" } as unknown as Feature);
  assert.match(r.steps.at(-1)!.message!, /^Step 2 \(combine\): the mode is \("cutx"\)\. Give "join", "cut" or "intersect"\./);
  replayStep(r, { op: "combine", mode: "cut" } as unknown as Feature);
  assert.equal(r.steps.at(-1)!.status, "skipped");
  const again = replay([box]);
  replayStep(again, { op: "combine", mode: "cut" } as unknown as Feature);
  assert.match(again.steps.at(-1)!.message!, /the tool is \(nothing\)\. Give the name of the part to use\./);
});

test("what may be left out still may", () => {
  const without = (name: string, ...keys: string[]) => keys.map((k) => changed(name, k, undefined));
  for (const list of [...without("revolve", "angle"), ...without("turned", "copies.circle.angle"), ...without("loft", "ruled"), ...without("extrude", "region.holes"), ...without("hole", "bore"), ...without("sink", "sink"), ...without("row", "copies")]) {
    const bad = replay(list).steps.at(-1)!;
    // A circle of copies all the way round leaves gaps here, which is its own refusal.
    if (bad.status !== "ok") assert.match(bad.message!, /separate pieces/);
  }
  assert.equal(replay(changed("extrude", "region.holes", [])).steps[0]!.status, "ok");
});

// Step 2.46e: a size or a count that cannot be meant. [the step, where, the values no part can have, the words for that place]
const NEVER: [string, string, number[], RegExp][] = [
  ["disc", "region.outer.circle.r", [0, -1, 1e-9], /the outline's circle r/], ["extrude", "region.holes.0.circle.r", [0, -0.5], /hole 1's circle r/],
  ["slot", "region.outer.slot.w", [0, -3], /slot w/], ["slot", "region.outer.slot.h", [0, -2], /slot h/], ["slot", "region.outer.slot.r", [-0.5], /slot r/],
  ["row", "copies.row.n", [0, -1, 101, 1e9], /the row's n .* 1 to 100/], ["turned", "copies.circle.n", [0, 101], /the circle of copies's n .* 1 to 100/],
  ["turned", "copies.circle.angle", [0, 361, -720], /the circle of copies's angle/], ["revolve", "angle", [0, 361, 450, -361], /the angle/],
  ["hole", "d", [0, -1], /the hole's d/], ["hole", "depth", [0, -1], /the depth/], ["hole", "bore.d", [0, -2], /the counterbore's d/], ["hole", "bore.depth", [0, -0.5], /the counterbore's depth/],
  ["sink", "sink.d", [0, -2], /the countersink's d/], ["sink", "sink.angle", [0, -90, 180, 200, 450], /the countersink's angle/],
  ["fillet", "r", [0, -1, 1e-12], /the fillet's r/], ["filletGroup", "r", [0, -1, 1e-12], /the fillet's r/], ["chamfer", "d", [0, -1, 1e-12], /the chamfer's d/],
  ["shell", "thickness", [0, -1, 1e-12], /the thickness/], ["shellBox", "thickness", [0, -1, 1e-12], /the thickness/],
  ["drillRow", "copies.row.n", [0, -1, 1, 2.5, 33], /the row's n .* a whole number, 2 to 32/], ["slot", "region.outer.slot.r", [1.0001, 5, 1e-8], /slot r .* 0 for square corners, or more, up to half the smaller side \(1\)/],
  ["drill", "circles.0.d", [0, -0.5], /circle c1's d/], ["drill", "depth", [0, -1], /the depth/],
];
for (const [step, where, values, place] of NEVER) {
  test(`${step}: ${where} of ${values.join(", ")} is refused by name, with what was read`, () => {
    for (const v of values) {
      const message = refused(changed(step, where, v), `${where} ${v}`);
      assert.match(message, place);
      assert.ok(message.includes(`(${v}). Give `), message);
    }
  });
}

test("a rectangle with no width or height, and a direction or a step of no length, are refused by name", () => {
  for (const flat of [[0, 0, 0, 4], [0, 4, 4, 4]]) assert.match(refused(changed("extrude", "region.outer.rect", flat), "flat"), /the outline's rectangle is \(.*\)\. Give four numbers.* must not be 0/);
  for (const [step, where, place] of [["extrude", "plane.x", /the plane's x direction is/], ["extrude", "plane.normal", /the plane's normal is/], ["row", "copies.row.step", /the row's step is/],
    ["turned", "copies.circle.axis", /the circle of copies's axis is/], ["mirrored", "mirror.normal", /the mirror's normal is/], ["revolve", "axis.dir", /the axis's direction is/]] as const) {
    const message = refused(changed(step, where, where === "axis.dir" ? [0, 0] : [0, 0, 0]), where);
    assert.match(message, place);
    assert.match(message, /\(0, 0(, 0)?\)\. Give (two|three) numbers.* They must not all be 0/);
  }
});

test("the odd sizes that do mean something still build", () => {
  const volume = (list: Feature[]) => { const last = replay(list).steps.at(-1)!; assert.equal(last.status, "ok", last.message); return last.volume!; };
  const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-6, `${got}, should be ${want}`);
  near(volume(changed("polygon", "depth", -2)), 12); // the other way
  near(volume(changed("extrude", "region", { outer: { rect: [4, 4, 0, 0] } })), 32); // the corners in the other order
  near(volume(changed("slot", "region.outer.slot.r", 0)), 12); // square corners
  for (const angle of [360, -360]) near(volume(changed("revolve", "angle", angle)), 9 * Math.PI);
  near(volume(changed("revolve", "angle", -90)), 9 * Math.PI / 4);
  near(volume(changed("row", "copies.row.n", 1)), 1);
});

test("a size of nothing, or one far too big, is answered at once, where it held the modeller for ever", () => {
  // In a program of its own, stopped after 30 s: while the modeller hangs, no clock in this one runs.
  for (const list of [changed("extrude", "depth", 0), changed("extrude", "depth", 1e-300), changed("hole", "d", 1e-12), changed("drill", "circles.0.d", 1e-300),
    changed("sink", "sink.angle", 1e-6), changed("sweep", "path.1.arc.via", [1e6, 1])]) {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import { initKernel, replay } from "../src/index.ts";
      await initKernel(); console.log(replay(${JSON.stringify(list)}).steps.at(-1).message);`], { cwd: import.meta.dirname, encoding: "utf8", timeout: 30_000 });
    assert.equal(r.signal, null, `${JSON.stringify(list.at(-1))} was still going after 30 s`);
    assert.match(r.stdout, /^Step \d \(\w+\): .* \(.*\)\. .*Give .*(0\.0000001 or less counts as 0|at most 1000 in, the farthest anything here may be)\./, r.stderr);
  }
});

// The seven faults found in the review of pull request 222.
test("a piece of a path with a line and an empty arc, or the other way round, is refused", () => {
  const arc = { via: [7, 1], to: [8, 3] };
  for (const empty of [null, false, 0, ""]) {
    for (const piece of [{ line: [5, 0], arc: empty }, { line: empty, arc }]) assert.match(refused(changed("sweep", "path.0", piece), JSON.stringify(piece)), /piece 1 of the path is not one line or one arc: .*(null|false|0|"")/);
  }
});

test("a drill circle needs an id", () => {
  for (const id of [undefined, null, 5, "", ["c1"]]) assert.match(refused(changed("drill", "circles.1.id", id), `id ${id}`), /circle 2's id is \(.*\)\. Give it a name/);
});

test("a field that is there with nothing in it is refused by name, not taken for a real one", () => {
  const inside = (list: Feature[], where: string) => where.split(".").reduce((o, k) => (o as Record<string, never>)[k]!, list.at(-1) as unknown) as object;
  const there = (name: string, where: string, key: string) => changed(name, where, { ...inside(STEPS[name]!, where), [key]: undefined });
  for (const [name, where, key] of [["disc", "region.outer", "rect"], ["polygon", "region.outer", "circle"], ["turned", "copies", "row"], ["row", "copies", "circle"], ["fillet", "edges", "straightAxis"],
    ["filletTop", "edges", "dir"], ["shell", "open", "axis"], ["sweep", "path.0", "arc"], ["sweep", "path.1", "line"]] as const) {
    assert.match(refused(there(name, where, key), `${where} ${key}`), new RegExp(`'s ${key} is \\(nothing\\)\\. Give it a value, or take the field out\\.`));
  }
});

test("a drilled hole's copies are a row and nothing else, and the words say so", () => {
  const circle = { n: 2, origin: [0, 0, 0], axis: [0, 0, 1] };
  assert.match(refused(changed("drillRow", "copies", { circle }), "circle"), /copies has no "circle"; it takes row\./);
  for (const copies of [{}, "x"]) assert.match(refused(changed("drillRow", "copies", copies), "copies"), /copies (has|is) .*\. Give a row\.$/);
  assert.match(refused(changed("row", "copies", {}), "copies"), /copies has nothing\. Give a row or a circle\.$/);
});

test("a path that is no list, and an arc that is no arc, are said as they were read", () => {
  for (const [path, read] of [["x", '"x"'], [null, "nothing"], [5, "5"]] as const) assert.ok(refused(changed("sweep", "path", path), "path").endsWith(`the path is (${read}). Give a list of lines and arcs.`));
  for (const [arc, read] of [["hello", '"hello"'], [[7, 1], "7, 1"], [123, "123"]] as const) assert.ok(refused(changed("sweep", "path.1.arc", arc), "arc").endsWith(`piece 2 of the path's arc is (${read}). Give it with "via" and "to".`));
});

test("an empty place in a list is refused, not stepped over", () => {
  assert.match(refused(changed("polygon", "region.outer.polygon", [[0, 0], , [0, 3]]), "polygon"), /corner 2 is \(nothing\)/);
  assert.match(refused(changed("extrude", "region.holes", new Array(2)), "holes"), /hole 1 is \(nothing\)/);
  assert.match(refused(changed("extrude", "plane.origin", [0, , 0]), "origin"), /the plane's origin is \(0, nothing, 0\)/);
});

// The review of pull request 229.
test("nothing is farther than a design may reach, typed or worked out from what was typed", () => {
  for (const [step, where, to] of [["extrude", "depth", 1001], ["extrude", "plane.origin", [0, 0, -1001]], ["extrude", "region.outer.rect", [0, 0, 1001, 4]], ["disc", "region.outer.circle.x", 1e9], ["polygon", "region.outer.polygon.1", [1e6, 0]],
    ["loop", "region.outer.loop.0.b", [2, 1e6]], ["row", "copies.row.step", [1e6, 0, 0]], ["revolve", "axis.origin", [0, 1e6]], ["hole", "d", 1001], ["hole", "x", -1001], ["sweep", "path.0.line", [1e6, 0]], ["fillet", "r", 1001], ["filletTop", "edges.at", 1001]] as const) {
    assert.match(refused(changed(step, where, to), `${step} ${where}`), /\. Give .*must be at most 1000 in/, where);
  }
  assert.match(refused(changed("sink", "sink.angle", 0.01), "a cone 5730 in deep"), /the countersink's angle is \(0\.01\)\. .*wide enough that the cone goes at most 1000 in/);
  assert.match(refused(changed("sweep", "path.1.arc", { via: [6, 0], to: [8, 0] }), "a flat arc"), /piece 2 of the path, an arc, does not bend: .*Give a line/);
  assert.equal(replay(changed("extrude", "depth", 1000)).steps[0]!.status, "ok");
});

test("how long a direction is never counts", () => {
  const tall: Feature = { ...box, depth: 10 } as Feature, at = (more: Partial<PlaneSpec>, z = 0): PlaneSpec => ({ ...P, origin: [0, 0, z], ...more });
  const volume = (list: Feature[], want: number, what: string) => { const last = replay(list).steps.at(-1)!; assert.equal(last.status, "ok", last.message); assert.ok(Math.abs(last.volume! - want) < 1e-6, `${what}: ${last.volume}, should be ${want}`); };
  const turned = (plane: PlaneSpec, dir: [number, number], axis?: PlaneSpec["x"]): Feature[] => [{ op: "revolve", plane, region: { outer: { rect: [2, 0, 3, 3] } }, axis: { origin: [1, 0], dir }, angle: 90, mode: "new", ...(axis && { copies: { circle: { n: 4, origin: [1, 0, 0], axis } } }) }];
  for (const k of [1e-6, 0.5, 1, 2]) {
    const flat = at({ x: [k, 0, 0], normal: [0, 0, k] }, 10);
    volume([tall, { op: "hole", plane: flat, x: 2, y: 2, d: 1, depth: "through" }], 160 - 2.5 * Math.PI, `hole ${k}`); // a 1 in hole through 10 in
    volume([tall, { op: "drill", plane: flat, depth: "through", circles: [{ id: "c1", x: 2, y: 2, d: 1 }] }], 160 - 2.5 * Math.PI, `drill ${k}`);
    // A 90 degree sink from 1.5 to 0.5 in is 0.5 in deep: that much of a cone, and the 0.5 in hole through the 1.5 in below it.
    volume([box, { op: "hole", plane: at({ normal: [0, 0, k] }, 2), x: 2, y: 2, d: 0.5, depth: "through", sink: { d: 1.5, angle: 90 } }], 32 - Math.PI * 0.5 / 3 * (0.75 ** 2 + 0.75 * 0.25 + 0.25 ** 2) - Math.PI * 0.25 ** 2 * 1.5, `sink ${k}`);
    // A quarter turn of a 1 x 3 in block, from 1 to 2 in off its axis; four of them make the whole ring.
    volume(turned(at({ x: [k, 0, 0], normal: [0, 0, k] }), [0, 1]), 9 * Math.PI / 4, `revolve plane ${k}`);
    volume(turned(P, [0, k]), 9 * Math.PI / 4, `revolve axis ${k}`);
    volume(turned(P, [0, 1], [0, k, 0]), 9 * Math.PI, `circle axis ${k}`);
    volume(changed("mirrored", "mirror.normal", [k, 0, 0]), 2, `mirror ${k}`);
  }
});

test("an x that is not square to its plane's normal is refused by name, and one square to six places is not", () => {
  const leaning = [1, 0, 0.5];
  for (const [step, where] of [["extrude", "plane"], ["hole", "plane"], ["drill", "plane"], ["revolve", "plane"], ["sweep", "plane"], ["loft", "sections.1.plane"]] as const) {
    assert.match(refused(changed(step, `${where}.x`, leaning), step), /plane's x direction is \(1, 0, 0\.5\), which is not square to its normal \(0, 0, 1\)\. Give an x/);
  }
  const third = 0.577350, half = 0.707107;
  assert.equal(replay(changed("extrude", "plane", { origin: [0, 0, 0], normal: [third, third, third], x: [half, -half, 0.000001] })).steps[0]!.status, "ok");
});

test("an empty field at the top of a step is refused as one inside it is", () => {
  for (const [step, key] of [["drill", "mirror"], ["drill", "copies"], ["drillMirror", "copies"], ["extrude", "mirror"], ["revolve", "angle"]] as const) {
    const list = structuredClone(STEPS[step]!);
    Object.assign(list.at(-1)!, { [key]: undefined });
    assert.match(refused(list, key), new RegExp(`this step's ${key} is \\(nothing\\)\\. Give it a value, or take the field out\\.$`));
  }
});

test("an arc of no radius in a loop is refused, not dropped", () => {
  const loop = [{ kind: "line", a: [0, 0], b: [2, 0] }, { kind: "arc", a: [2, 0], b: [2, 0], c: [2, 0], ccw: true }, { kind: "line", a: [2, 0], b: [0, 2] }, { kind: "line", a: [0, 2], b: [0, 0] }];
  assert.match(refused(changed("loop", "region.outer.loop", loop), "arc"), /the outline's piece 2 is an arc of no radius: its a and its c are both \(2, 0\)\. Give /);
});

test("a gentle arch builds however big its radius, as a sweep and as an outline", () => {
  const rail = (rise: number, long = 72): Feature => ({ op: "sweep", plane: P, from: [0, 0], path: [{ arc: { via: [long / 2, rise], to: [long, 0] } }], profile: { outer: { rect: [-0.5, -0.5, 0.5, 0.5] } }, mode: "new" });
  /** The radius of an arch 72 long, and the angle it turns. */
  const arch = (rise: number) => { const r = (36 ** 2 + rise ** 2) / (2 * rise); return { r, turn: 2 * Math.asin(36 / r) }; };
  const built = (f: Feature, want: number) => { const s = replay([f]).steps[0]!; assert.equal(s.status, "ok", s.message); assert.ok(Math.abs(s.volume! - want) < 1e-6, `${s.volume}, should be ${want}`); };
  for (const rise of [0.5, 0.01]) {
    const { r, turn } = arch(rise);
    built(rail(rise), r * turn); // a 1 x 1 in bar: as many cubic inches as the arc is long
    const loop = [{ kind: "line", a: [0, 0], b: [72, 0] }, { kind: "arc", a: [72, 0], b: [0, 0], c: [36, rise - r], ccw: true }] as const;
    built({ op: "extrude", plane: P, region: { outer: { loop } }, depth: 2, mode: "new" }, r * r * (turn - Math.sin(turn))); // 2 in deep, times half r squared (turn less its sine)
  }
  assert.equal(replay([rail(36 ** 2 / 2e8)]).steps[0]!.status, "ok"); // a radius of 100,000,000 in
});

test("an arc that is a line but for a hair, or goes round the long way, is refused by what is wrong with it, where it hung", () => {
  const swept = (from: [number, number], via: [number, number], to: [number, number]): Feature[] => [{ op: "sweep", plane: P, from, path: [{ arc: { via, to } }], profile: { outer: { rect: [-0.5, -0.5, 0.5, 0.5] } }, mode: "new" }];
  const flat = "does not bend: its points lie in one line, or two of them are the same, or as good as\\. Give a line", round = "reaches out to \\(\\d+\\) in\\. Give its points in the order it meets them, or it goes round the long way\\. It must stay at most 1000 in";
  for (const [list, says] of [[swept([-1000, 0], [0, 0.00003], [1000, 0]), flat], [swept([-990, 0], [990, 0], [-990, 0.000001]), flat], [swept([0, 0], [36, 1e-10], [72, 0]), flat], [swept([-300, 0], [300, 0.001], [299, 0]), round]] as const) {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import { initKernel, replay } from "../src/index.ts";
      await initKernel(); console.log(replay(${JSON.stringify(list)}).steps[0].message);`], { cwd: import.meta.dirname, encoding: "utf8", timeout: 30_000 });
    assert.equal(r.signal, null, `${JSON.stringify(list[0])} was still going after 30 s`);
    assert.match(r.stdout, new RegExp(`^Step 1 \\(sweep\\): piece 1 of the path, an arc, ${says}`), r.stderr);
  }
  const far: Feature = { op: "extrude", plane: P, region: { outer: { loop: [{ kind: "line", a: [0, 0], b: [72, 0] }, { kind: "arc", a: [72, 0], b: [0, 0], c: [36, 5000], ccw: true }] } }, depth: 2, mode: "new" };
  assert.match(refused([far], "far"), /the outline's piece 2, an arc, reaches out to \(10000\) in\. Give /);
});
