// Step 2.46a: a path that turns by under 0.01 rad somewhere along it, or beside a bend, ends square. The modeller carries the
// outline past such a corner without turning it. Each end corner is held to the drawing, and each volume to one worked by hand.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { importSTEP, measureVolume, type Shape3D } from "replicad";
import { initKernel, replay, stepOfBodies, type Feature, type PathStep, type PlaneSpec, type Profile, type Region } from "../src/index.ts";

before(() => initKernel());

type P2 = [number, number];
const floor: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, tilted: PlaneSpec = { origin: [1, 2, 3], x: [0, 1, 0], normal: [0.6, 0, 0.8] };
const RIGHT_ANGLE = Math.PI / 2;
const rect = (x0: number, y0: number, x1: number, y1: number): Profile => ({ rect: [x0, y0, x1, y1] });
const circle = (x: number, y: number, r: number): Profile => ({ circle: { x, y, r } });

type Move = { go: number } | { turn: number } | { bend: number; by: number };
interface Drawn {
  path: PathStep[]; from: P2;
  /** Where the outline's corners must stand: at each end, and at each mitre between two legs, where the outline is this much wider. */
  places: { at: P2; way: number; wide: number }[];
  /** How long the sweep is this far to the right of the path. */
  long: (right: number) => number;
}
/** A path drawn as a person would say it: go this far, turn by this much to the left, bend this wide by this much. One that ends with a turn comes back to its start. */
function walk(moves: Move[], from: P2 = [0, 0], start = 0): Drawn {
  let at = from, way = start, along = 0, turned = 0;
  const path: PathStep[] = [], places: Drawn["places"] = [{ at, way, wide: 1 }];
  for (const [i, m] of moves.entries()) {
    if ("turn" in m) {
      if ("go" in moves[i - 1]! && "go" in (moves[i + 1] ?? moves[0]!)) places.push({ at, way: way + m.turn / 2, wide: 1 / Math.cos(m.turn / 2) });
      way += m.turn; turned += 2 * Math.tan(m.turn / 2);
      continue;
    }
    if ("go" in m) {
      at = [at[0] + m.go * Math.cos(way), at[1] + m.go * Math.sin(way)];
      path.push({ line: at }); along += m.go;
      continue;
    }
    const side = Math.sign(m.by), c: P2 = [at[0] - side * m.bend * Math.sin(way), at[1] + side * m.bend * Math.cos(way)];
    const on = (by: number): P2 => [c[0] + side * m.bend * Math.sin(way + by), c[1] - side * m.bend * Math.cos(way + by)];
    path.push({ arc: { via: on(m.by / 2), to: on(m.by) } });
    at = on(m.by); way += m.by; along += m.bend * Math.abs(m.by); turned += m.by;
  }
  if ("turn" in moves.at(-1)!) places.shift();
  else places.push({ at, way, wide: 1 });
  return { path, from, places, long: (right) => along + right * turned };
}
const sweep = (d: Drawn, profile: Region, plane = floor, mode: "new" | "join" | "cut" = "new"): Feature => ({ op: "sweep", plane, from: d.from, path: d.path, profile, mode });

/** Where a point of the outline lands: u to the right of the path, v up from its plane. */
function world({ origin: o, x, normal: n }: PlaneSpec, { at, way, wide }: Drawn["places"][number], [u, v]: P2): number[] {
  const y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
  const a = at[0] + u * wide * Math.sin(way), b = at[1] - u * wide * Math.cos(way);
  return [0, 1, 2].map((k) => o[k]! + a * x[k]! + b * y[k]! + v * n[k]!);
}
/** How far the part's nearest corner is from each corner drawn: the worst of them. */
function worstCorner(body: Shape3D, d: Drawn, corners: P2[], plane = floor): number {
  const all = body.edges.flatMap((e) => [e.startPoint, e.endPoint]).map((p) => [p.x, p.y, p.z]);
  const off = (w: number[]) => Math.min(...all.map((p) => Math.hypot(p[0]! - w[0]!, p[1]! - w[1]!, p[2]! - w[2]!)));
  return Math.max(...d.places.flatMap((place) => corners.map((c) => off(world(plane, place, c)))));
}
function built(what: string, ...list: Feature[]): { body: Shape3D; volume: number } {
  const { steps, body } = replay(list), last = steps.at(-1)!;
  assert.equal(last.status, "ok", `${what}: ${last.message}`);
  return { body: body!, volume: last.volume! };
}
const near = (what: string, got: number, by: number) => assert.ok(Math.abs(got - by) <= 1e-7 * by, `${what}: ${got} cu in, worked by hand ${by}`);
function square(what: string, body: Shape3D, d: Drawn, corners: P2[], plane = floor) {
  const off = worstCorner(body, d, corners, plane);
  assert.ok(off <= 1e-6, `${what}: a corner is ${off} in from the drawing`);
}
const four = ([x0, y0, x1, y1]: [number, number, number, number]): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

test("three 10 in legs, a right angle and then a turn of 0.009 rad, end square", () => {
  const d = walk([{ go: 10 }, { turn: RIGHT_ANGLE }, { go: 10 }, { turn: 0.009 }, { go: 10 }]);
  const { body, volume } = built("2 x 2 bar", sweep(d, { outer: rect(-1, -1, 1, 1) }));
  square("2 x 2 bar", body, d, four([-1, -1, 1, 1]));
  near("2 x 2 bar", volume, 4 * 30);
});

test("a leg and a bend that meet at 0.0099 rad end square, 1.2 in out from the path", () => {
  for (const [what, moves] of [
    ["leg then bend", [{ go: 10 }, { turn: 0.0099 }, { bend: 3, by: RIGHT_ANGLE }]], ["bend then leg", [{ bend: 3, by: RIGHT_ANGLE }, { turn: 0.0099 }, { go: 10 }]],
    ["turning the other way", [{ go: 10 }, { turn: -0.0099 }, { bend: 3, by: RIGHT_ANGLE }]], ["a tight bend", [{ go: 10 }, { turn: -0.0099 }, { bend: 1.5, by: RIGHT_ANGLE }, { turn: 0.004 }, { go: 5 }]],
  ] as [string, Move[]][]) {
    const d = walk(moves), { body, volume } = built(what, sweep(d, { outer: rect(-1.2, -0.5, 0.5, 0.5) }));
    square(what, body, d, four([-1.2, -0.5, 0.5, 0.5]));
    near(what, volume, 1.7 * d.long(-0.35)); // the outline's middle is 0.35 in left of the path
  }
});

test("a tube holds the drawing's volume when its last leg is split in two", () => {
  // A 1 in square with a 0.6 in hole through the middle: worked from the three lengths alone.
  const long = 5 + Math.hypot(3, 0.0015) + Math.hypot(2, 0.001), first = Math.atan2(0.0015, 3), second = Math.atan2(0.001, 2);
  const d = walk([{ go: 5 }, { turn: first }, { go: Math.hypot(3, 0.0015) }, { turn: second - first }, { go: Math.hypot(2, 0.001) }]);
  const path: PathStep[] = [{ line: [5, 0] }, { line: [8, 0.0015] }, { line: [10, 0.0025] }];
  const { body, volume } = built("tube", { ...sweep(d, { outer: rect(-0.5, -0.5, 0.5, 0.5), holes: [circle(0, 0, 0.3)] }), path } as Feature);
  near("tube", volume, (1 - Math.PI * 0.09) * long);
  assert.ok(Math.abs(volume - 7.172567) < 1e-6, `${volume}`);
  square("tube", body, { ...d, places: [d.places[0]!, d.places.at(-1)!] }, four([-0.5, -0.5, 0.5, 0.5]));
});

test("a round tube with its bends typed to 3 decimals has the drawing's volume", () => {
  // Each bend, 6 1/3 in wide, meets its legs at 0.00001 to 0.0001 rad. Its length is worked from the three points it is drawn through.
  const path: PathStep[] = [{ line: [30.123, 0] }, { arc: { via: [34.602, 1.855], to: [36.457, 6.333] } }, { line: [36.457, 36.457] }, { arc: { via: [34.602, 40.935], to: [30.123, 42.79] } }, { line: [0, 42.79] }];
  let at: P2 = [0, 0], long = 0;
  const apart = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (const s of path) {
    const to = "line" in s ? s.line : s.arc.to;
    if ("line" in s) long += apart(at, to);
    else {
      const { via } = s.arc, [a, b, c] = [apart(at, via), apart(via, to), apart(at, to)];
      const r = (a * b * c) / (2 * Math.abs((via[0] - at[0]) * (to[1] - at[1]) - (via[1] - at[1]) * (to[0] - at[0])));
      long += 2 * r * (Math.asin(a / 2 / r) + Math.asin(b / 2 / r));
    }
    at = to;
  }
  const { volume } = built("tube", { op: "sweep", plane: floor, from: [0, 0], path, profile: { outer: circle(0, 0, 0.75), holes: [circle(0, 0, 0.63)] }, mode: "new" });
  near("tube", volume, Math.PI * (0.75 ** 2 - 0.63 ** 2) * long);
});

// A lopsided outline, its corners in order, with its area and how far right its middle is, both from the corners.
const LOPSIDED: P2[] = [[-0.6, -0.5], [0.4, -0.5], [0.15, 0], [0.35, 0.5], [-0.5, 0.3]];
const twice = LOPSIDED.map(([x, y], i) => { const [u, v] = LOPSIDED[(i + 1) % LOPSIDED.length]!; return [x * v - u * y, x + u] as const; });
const AREA = twice.reduce((sum, [t]) => sum + t / 2, 0), RIGHT = twice.reduce((sum, [t, x]) => sum + (t * x) / 6, 0) / AREA;

test("a lopsided outline with two holes ends square on a tilted plane, away from its corner, along legs and bends", () => {
  const d = walk([{ go: 6 }, { turn: 0.004 }, { bend: 2, by: 1.2 }, { turn: -0.007 }, { go: 5 }, { turn: 0.009 }, { go: 4 }, { turn: -1 }, { go: 5 }], [3, -2], 0.7);
  const { body, volume } = built("lopsided", sweep(d, { outer: { polygon: LOPSIDED }, holes: [circle(-0.3, 0, 0.12), circle(0, -0.3, 0.08)] }, tilted));
  square("lopsided", body, d, LOPSIDED, tilted);
  const round = (x: number, r: number) => Math.PI * r ** 2 * d.long(x);
  near("lopsided", volume, AREA * d.long(RIGHT) - round(-0.3, 0.12) - round(0, 0.08));
  assert.equal(body.faces.filter((f) => f.innerWires().length === 2).length, 2, "both holes come out at both ends");
});

test("a path that comes back to its start turns at a slight corner, along a side or at the start", () => {
  // A 10 in square, with one side pushed out 0.02 in at its middle: a slight corner there.
  const lean = Math.atan2(0.02, 5), side = Math.hypot(5, 0.02), corner = RIGHT_ANGLE - lean;
  const along: Move[] = [{ go: side }, { turn: 2 * lean }, { go: side }, { turn: corner }, { go: 10 }, { turn: RIGHT_ANGLE }, { go: 10 }, { turn: RIGHT_ANGLE }, { go: 10 }, { turn: corner }];
  for (const [what, d] of [["along a side", walk(along, [2, 1], -lean)], ["at the start", walk([...along.slice(2), ...along.slice(0, 2)], [2, 1], lean)]] as const) {
    assert.ok(Math.hypot(...(d.path.at(-1) as { line: P2 }).line.map((v, k) => v - d.from[k]!)) < 1e-12, "the path comes back to its start");
    for (const holes of [[], [circle(0.1, 0, 0.2)]]) {
      const { body, volume } = built(`${what}, ${holes.length} holes`, sweep(d, { outer: rect(-0.3, -0.5, 0.7, 0.5), holes }));
      square(what, body, d, four([-0.3, -0.5, 0.7, 0.5]));
      near(what, volume, d.long(0.2) - (holes.length ? Math.PI * 0.04 * d.long(0.1) : 0));
    }
  }
});

// Each of these came out wrong, or was refused, while this step was built.
test("slight corners on small, slanted and round outlines, next to nothing of a turn, and long legs", () => {
  const leg = (go: number, turn: number): Move[] => [{ go }, { turn }, { go }], bent: Move[] = [{ go: 3 }, { turn: 0.006 }, { bend: 1.5, by: 1 }];
  for (const [what, moves, outer, corners, area, right] of [
    ["a 1/4 in bar beside a bend", bent, rect(-0.125, -0.125, 0.125, 0.125), four([-0.125, -0.125, 0.125, 0.125]), 1 / 16, 0],
    ["slanted walls beside a bend", bent, { polygon: LOPSIDED }, LOPSIDED, AREA, RIGHT],
    ["a round bar beside a bend", bent, circle(0.1, 0, 0.5), [], Math.PI / 4, 0.1],
    ["a millionth of a turn on a round bar", leg(1.9, 1e-6), circle(0, 0, 0.5), [], Math.PI / 4, 0],
    ["a millionth of a turn on 100 in legs", leg(100, 1e-6), rect(-0.5, -0.5, 0.5, 0.5), four([-0.5, -0.5, 0.5, 0.5]), 1, 0],
    ["two bends that meet", [{ bend: 2, by: 1 }, { turn: 0.005 }, { bend: 3, by: -1 }], rect(-0.5, -0.5, 0.5, 0.5), four([-0.5, -0.5, 0.5, 0.5]), 1, 0],
  ] as [string, Move[], Profile, P2[], number, number][]) {
    const d = walk(moves), { body, volume } = built(what, sweep(d, { outer }));
    if (corners.length) square(what, body, d, corners);
    near(what, volume, area * d.long(right));
  }
});

test("a slight corner that cannot be made square is refused in words, and what they advise works", () => {
  // Two bends the opposite way round, whose insides are only 0.05 in wide: no bent bar or tube is that tight.
  const s = (bend: number) => walk([{ bend, by: 1 }, { turn: 0.0099 }, { bend, by: -1 }]), profile = { outer: rect(-0.5, -0.5, 0.5, 0.5) };
  const { steps: [step] } = replay([sweep(s(0.55), profile)]);
  assert.equal(step!.status, "broken");
  assert.match(step!.message!, /corner 1 of the path turns by only 0\.57 degrees, .*Take the turn out, or use wider bends\./);
  square("wider bends", built("wider bends", sweep(s(0.75), profile)).body, s(0.75), four([-0.5, -0.5, 0.5, 0.5]));
});

test("a path with a slight corner that crosses itself is told so", () => {
  const d = walk([{ go: 5 }, { turn: 0.005 }, { go: 5 }, { turn: 2.5 }, { go: 4 }, { turn: 2.5 }, { go: 6 }]);
  const { steps: [step] } = replay([sweep(d, { outer: rect(-0.25, -0.25, 0.25, 0.25) })]);
  assert.equal(step!.status, "broken");
  assert.match(step!.message!, /runs through itself/);
});

test("a point of a path that is not two numbers is refused by name, not trimmed to fit", () => {
  const rule = "each point of it is two numbers", refused = (path: unknown, from: unknown, ...words: string[]) => {
    const { steps: [step] } = replay([{ op: "sweep", plane: floor, from, path, profile: { outer: rect(-0.5, -0.5, 0.5, 0.5) }, mode: "new" } as Feature]);
    assert.equal(step!.status, "broken", `${JSON.stringify([from, path])} built ${step!.volume} cu in`);
    for (const w of words) assert.ok(step!.message!.includes(w), `${JSON.stringify([from, path])}: ${step!.message}`);
  };
  // Drawn to rise 0.04 in, it came out flat.
  refused([{ line: [5, 0, 0] }, { line: [10, 0, 0.04] }], [0, 0, 0], "the path starts at (0, 0, 0)", rule, "tilt the plane");
  refused([{ line: [5, 0] }, { line: [10, 0, 0.04] }], [0, 0], "piece 2 of the path, a line, ends at (10, 0, 0.04)", rule);
  refused([{ line: [5, 0, 0] }], [0, 0], "piece 1 of the path, a line, ends at (5, 0, 0)", rule);
  refused([{ line: [5, 0] }, { arc: { via: [7, 1, 0.3], to: [8, 3] } }], [0, 0], "piece 2 of the path, an arc, passes through (7, 1, 0.3)", rule);
  refused([{ line: [5, 0] }, { arc: { via: [7, 1], to: [8, 3, 0.3] } }], [0, 0], "piece 2 of the path, an arc, ends at (8, 3, 0.3)", rule);
  refused([{ line: [5, 0] }], undefined, "the path starts at (nothing)", rule);
  for (const [point, read] of [[[5], "(5)"], [[], "()"], [["5", "0"], '("5", "0")'], [[5, null], "(5, nothing)"], [[5, NaN], "(5, NaN)"], [[Infinity, 0], "(Infinity, 0)"], [7, "(7)"], ["far", '("far")']] as const) refused([{ line: point }], [0, 0], `ends at ${read}`, rule);
  refused([{ arc: { to: [4, 0] } }], [0, 0], "passes through (nothing)", rule);
  for (const piece of [{ line: [5, 0], arc: { via: [2, 1], to: [4, 0] } }, { spline: [[2, 1], [4, 0]] }, { line: null }, null, 5]) refused([{ line: [5, 0] }, piece], [0, 0], "piece 2 of the path is not one line or one arc");
  refused([], [0, 0], "the path is empty. Give it at least one line or arc.");
  for (const [path, read] of [[undefined, "(nothing)"], [{}, "({})"], ["x", '("x")']] as const) refused(path, [0, 0], `the path is ${read}. Give a list of lines and arcs.`);
});

const over = (x: number, z: number): PlaneSpec => ({ origin: [x, 0, z], x: [1, 0, 0], normal: [0, 0, 1] });
for (const [what, holes, moves, wall] of [
  ["bar along three legs", [], [{ go: 5 }, { turn: 0.003 }, { go: 5 }, { turn: 0.002 }, { go: 5 }], 1],
  ["tube along two legs and a bend", [rect(-0.3, -0.3, 0.3, 0.3)], [{ go: 5 }, { turn: 0.003 }, { go: 5 }, { turn: 0.002 }, { bend: 3, by: 1 }], 0.4],
] as [string, Profile[], Move[], number][]) {
  test(`a cut, a hole, a join, a fillet and a STEP file work on a ${what}`, async () => {
    const d = walk(moves), start = sweep(d, { outer: rect(-0.5, -0.5, 0.5, 0.5), holes }), r = 0.1;
    // What each step changes, worked by hand.
    const steps: [Feature, number][] = [
      [{ op: "extrude", plane: over(5, 0.4), region: { outer: rect(-0.25, -0.2, 0.25, 0.2) }, depth: 1, mode: "cut" }, -0.5 * 0.4 * 0.1], // a pocket over the first corner
      [{ op: "hole", plane: over(10, 0.5), x: 0, y: 0, d: 0.25, depth: "through" }, -(Math.PI / 64) * wall], // through the second corner
      [{ op: "extrude", plane: over(9, 0.45), region: { outer: rect(-0.2, -0.2, 0.2, 0.2) }, depth: 1, mode: "join" }, 0.4 * 0.4 * 0.95], // an upstand, 0.05 in into the wall
    ];
    let want = (1 - (holes.length ? 0.36 : 0)) * d.long(0);
    near(what, built(what, start).volume, want);
    steps.forEach(([f, change], i) => near(`${what}, ${f.op}`, built(what, start, ...steps.slice(0, i + 1).map(([g]) => g)).volume, want += change));
    const { body } = built(what, start, ...steps.map(([f]) => f));
    const { solids: [back, ...more] } = await importSTEP(stepOfBodies([{ name: "Part", shape: body }])) as unknown as { solids: Shape3D[] };
    assert.equal(more.length, 0);
    near(`${what}, read back`, measureVolume(back!) / 25.4 ** 3, want); // read in millimetres
    assert.equal(back!.faces.length, body.faces.length);
    // The long edges of the legs, over the slight corners. A tube's inside corners fill by as much as its outside ones lose.
    const { steps: [plain, fillet] } = replay([start, { op: "fillet", r, edges: { dir: "X" } }]), lost = holes.length ? 0 : 15 * (4 - Math.PI) * r ** 2;
    assert.equal(fillet!.status, "ok", fillet!.message);
    assert.ok(Math.abs(plain!.volume! - lost - fillet!.volume!) < 1e-4, `${what}, fillet: ${plain!.volume! - fillet!.volume!} cu in off, worked by hand ${lost}`); // as loose as the modeller's own fillets are over a corner
  });
}
