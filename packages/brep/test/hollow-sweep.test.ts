// Step 2.29: an outline with a hole in it, pushed along a path. It comes out hollow, at the ring's area times the length of the
// path (worked by hand), or it is refused in words that name the hole and say what to do instead.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, measure, replay, sectionAt, type StepResult, type Feature, type PathStep, type PlaneSpec, type Profile, type Region } from "../src/index.ts";

before(() => initKernel());

const floor: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] };
const S = Math.SQRT1_2;
/** 10 in along X, a quarter bend this wide, then on up to Y 13. */
const bend = (r: number): PathStep[] => [{ line: [10, 0] }, { arc: { via: [10 + r * S, r - r * S], to: [10 + r, r] } }, { line: [10 + r, 13] }];
const straight: PathStep[] = [{ line: [10, 0] }], mitred: PathStep[] = [{ line: [10, 0] }, { line: [10, 10] }];
const sweep = (path: PathStep[], outer: Profile, holes: Profile[], mode: "new" | "join" | "cut" = "new"): Feature => ({ op: "sweep", plane: floor, from: [0, 0], path, profile: { outer, holes } satisfies Region, mode });
const circle = (x: number, y: number, r: number): Profile => ({ circle: { x, y, r } });
const square = (half: number): Profile => ({ rect: [-half, -half, half, half] });

function built(what: string, volume: number, ...list: Feature[]) {
  const { steps, body } = replay(list), last = steps.at(-1)!;
  assert.equal(last.status, "ok", `${what}: ${last.message}`);
  assert.ok(Math.abs(last.volume! - volume) < 1e-6 * volume, `${what}: ${last.volume}, worked by hand ${volume}`);
  return body!;
}
function refused(why: RegExp, ...list: Feature[]) {
  const last = replay(list).steps.at(-1)!;
  assert.equal(last.status, "broken", `the step says it is done, at ${last.volume} cu in`);
  assert.match(last.message!, why);
}

const paths: [name: string, length: number, path: PathStep[]][] = [["straight", 10, straight], ["bent", 10 + (3 * Math.PI) / 2 + 10, bend(3)], ["mitred", 20, mitred]];
const pipe: [Profile, Profile[]] = [circle(0, 0, 0.5), [circle(0, 0, 0.375)]], tube: [Profile, Profile[]] = [square(0.5), [square(0.375)]];
const PIPE = Math.PI * (0.5 ** 2 - 0.375 ** 2), TUBE = 1 - 0.75 ** 2;

for (const [name, long, path] of paths) {
  test(`a round pipe and a square tube along a ${name} path are hollow`, () => {
    for (const [what, area, [outer, holes]] of [["pipe", PIPE, pipe], ["tube", TUBE, tube]] as const) {
      const body = built(what, area * long, sweep(path, outer, holes));
      assert.ok(Math.abs(sectionAt(body, "YZ", 5)!.area - area) < 1e-6, `${what} is hollow half way along the first run`);
      assert.deepEqual(measure(body).box.map((v) => Math.round(v * 1e4) / 1e4).slice(4), [-0.5, 0.5]);
    }
  });
}

test("two holes, one of them off centre, each come out where they were drawn", () => {
  // Off the path by d, a hole runs d shorter or longer round a corner: about the bend's middle, and to the mitre.
  const [a, b] = [Math.PI * 0.25 ** 2, Math.PI * 0.125 ** 2], holes = [circle(-0.5, 0, 0.25), circle(0.625, 0.1, 0.125)], bar: Profile = { rect: [-1, -0.5, 1, 0.5] };
  const straightBar = built("straight", (2 - a - b) * 10, sweep(straight, bar, holes));
  assert.ok(Math.abs(sectionAt(straightBar, "YZ", 5)!.area - (2 - a - b)) < 1e-6);
  const turn = Math.PI / 2;
  const sizes = [1, -1].map((side) => [2 * (20 + 3 * turn) - a * (20 + (3 + side * 0.5) * turn) - b * (20 + (3 - side * 0.625) * turn), 2 * 20 - a * (20 + side) - b * (20 - side * 1.25)]);
  for (const [k, path] of [bend(3), mitred].entries()) {
    const got: StepResult = replay([sweep(path, bar, holes)]).steps[0]!;
    assert.equal(got.status, "ok", got.message);
    assert.ok(sizes.some((s) => Math.abs(got.volume! - s[k]!) < 1e-6 * s[k]!), `${got.volume}, worked by hand ${sizes.map((s) => s[k])}`);
  }
});

test("a hole over the edge is a notch, and two holes that cross are one hole", () => {
  built("notch", (1 - (Math.PI * 0.25 ** 2) / 2) * 10, sweep(straight, square(0.5), [circle(0.5, 0, 0.25)]));
  built("flush with a side", (1 - 0.4 * 0.3) * 10, sweep(straight, square(0.5), [{ rect: [0.2, -0.2, 0.5, 0.2] }]));
  built("shallow and flush with a side", (1 - 0.4 * 0.01) * 10, sweep(straight, square(0.5), [{ rect: [-0.2, 0.49, 0.2, 0.5] }]));
  // The same hole that only touches at x 0.4 is a notch once it is 0.005 in over the edge: what is left is a lens short of the whole hole.
  const [R, r, d] = [0.5, 0.1, 0.405], p = (d * d + R * R - r * r) / (2 * d), slice = (radius: number, to: number) => radius ** 2 * Math.acos(to / radius) - to * Math.sqrt(radius ** 2 - to ** 2);
  built("shallow, round in round", (Math.PI * R * R - slice(R, p) - slice(r, d - p)) * 10, sweep(straight, circle(0, 0, R), [circle(d, 0, r)]));
  built("one hole", (1 - 0.6 * 0.4) * 10, sweep(straight, square(0.5), [{ rect: [-0.3, -0.2, 0.1, 0.2] }, { rect: [-0.1, -0.2, 0.3, 0.2] }]));
});

test("a hole that cannot come out right is refused by its number, with what to do instead", () => {
  for (const [why, holes] of [
    [/\(sweep\): hole 1 touches the edge of the outline.*Move it in or make it smaller/, [circle(0.25, 0, 0.25)]],
    [/\(sweep\): hole 1 touches the edge of the outline/, [circle(0.4, 0.4, 0.1)]], // in a corner, where the drawing would lose it
    [/\(sweep\): hole 2 touches the edge of the outline/, [circle(-0.25, 0, 0.1), circle(0.25, 0, 0.25)]],
    [/\(sweep\): hole 2 is outside the outline/, [circle(0, 0, 0.25), circle(3, 0, 0.25)]],
    [/\(sweep\): hole 1 is outside the outline/, [circle(0.75, 0, 0.25)]],
    [/\(sweep\): hole 1 touches hole 2/, [circle(-0.2, 0, 0.2), circle(0.2, 0, 0.2)]],
    [/\(sweep\): hole 1 covers the whole outline/, [circle(0, 0, 3)]],
    [/\(sweep\): the holes cut the outline into 2 pieces/, [{ rect: [-0.1, -1, 0.1, 1] }]],
    [/\(sweep\): hole 2 meets the edge at a point/, [{ rect: [0, -0.25, 0.5, 0.25] }, { slot: { x: -0.25, y: 0.375, w: 0.5, h: 0.25, r: 0.125 } }]],
    [/\(sweep\): the holes meet the edge or one another at a point/, [{ polygon: [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [0.2, 0.3], [0.2, -0.2], [-0.3, -0.2]] }, { polygon: [[-0.1, -0.25], [0.1, -0.25], [0.2, 0], [-0.1, 0]] }]], // they overlap at the foot, and a sliver between them hangs on by a line
    [/\(sweep\): hole 2 is inside hole 1/, [circle(0, 0, 0.3), circle(0, 0, 0.1)]],
    [/\(sweep\): hole 1 is inside hole 2/, [circle(0, 0, 0.1), circle(0, 0, 0.3)]],
  ] as [RegExp, Profile[]][]) refused(why, sweep(straight, square(0.5), holes));
  refused(/\(sweep\): hole 1 touches the edge of the outline/, sweep(straight, circle(0, 0, 0.5), [circle(0.25, 0, 0.25)])); // two rounds, touching inside
  for (const [x, y, r] of [[0.4, 0, 0.1], [0.45 * S, 0.45 * S, 0.05], [0.2, 0, 0.3]] as const) refused(/\(sweep\): hole 1 touches the edge of the outline/, sweep(straight, circle(0, 0, 0.5), [circle(x, y, r)]));
  refused(/\(sweep\): hole 2 meets the edge at a point/, sweep(straight, square(0.5), [circle(0, -0.4, 0.05), { slot: { x: 0.1, y: 0.1, w: 1.2, h: 0.3, r: 0.15 } }])); // out over one side, just touching the other
});

test("a bend tighter than the outline is wide is refused, hollow or not", () => {
  refused(/\(sweep\): .*Use wider bends or a smaller outline/, sweep(bend(0.25), ...pipe));
  refused(/\(sweep\): .*Use wider bends or a smaller outline/, sweep(bend(0.25), circle(0, 0, 0.5), []));
  built("just wide enough", PIPE * (10 + 0.6 * Math.PI / 2 + 12.4), sweep(bend(0.6), ...pipe));
});

test("a hollow sweep is joined to, cut and drilled like any other part, and joins or cuts one", () => {
  const long = 10, hollow = sweep(straight, ...tube);
  const plate: Feature = { op: "extrude", plane: { origin: [10, 0, 0], x: [0, 1, 0], normal: [1, 0, 0] }, region: { outer: square(1) }, depth: 0.25, mode: "join" };
  built("a plate on the end", TUBE * long + 1, hollow, plate);
  const above = { origin: [5, 0, 0.5] as const, x: [1, 0, 0] as const, normal: [0, 0, 1] as const };
  built("cut off at 5 in", TUBE * 5, hollow, { op: "extrude", plane: { origin: [5, 0, 0], x: [0, 1, 0], normal: [1, 0, 0] }, region: { outer: square(1) }, depth: 6, mode: "cut" });
  built("a hole through both walls", TUBE * long - 2 * 0.125 * Math.PI * 0.125 ** 2, hollow, { op: "hole", plane: above, x: 0, y: 0, d: 0.25, depth: "through" });
  built("a hole through one wall", TUBE * long - 0.125 * Math.PI * 0.125 ** 2, hollow, { op: "drill", plane: above, depth: 0.5, circles: [{ id: "o1", x: 0, y: 0, d: 0.25 }] });
  const block: Feature = { op: "extrude", plane: { origin: [0, 0, -1], x: [1, 0, 0], normal: [0, 0, 1] }, region: { outer: { rect: [0, -1, 10, 1] } }, depth: 2, mode: "new" };
  refused(/leaves 2 separate pieces/, block, sweep(straight, ...tube, "cut")); // the core is left loose
  built("a tube on a block", 40 + TUBE * 10, { ...block, plane: { origin: [0, 0, -2.5], x: [1, 0, 0], normal: [0, 0, 1] } }, sweep(straight, ...tube, "join"));
});
