// Step 2.46d: a solid step refuses a point, axis, plane, rectangle, size or word it cannot use, in words that name the step,
// the place and what was read, and say what to give. Before, many of these built a wrong shape without a word.
import { test, before } from "node:test";
import assert from "node:assert/strict";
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
  assert.match(refused(changed("row", "copies.row.n", 2.5), "n 2.5"), /the row's n is \(2\.5\)\. Give how many copies: a whole number, 1 or more\./);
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
