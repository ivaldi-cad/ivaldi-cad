// Steps 2.46b and 2.46c. The modeller takes a corner of under 0.01 rad for smooth, and rounded over it with a loose edge that made
// the next cut or join fail or come out wrong. Each volume here is held to a sum worked by hand, to 0.000001 cubic inches.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getOC, type Shape3D } from "replicad";
import { initKernel, replay, type EdgeSel, type Feature, type PathStep, type PlaneSpec, type Profile } from "../src/index.ts";
import { timeline } from "../../server/src/timeline.ts";

await initKernel();

const floor: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, at = (x: number, z: number, y = 0): PlaneSpec => ({ ...floor, origin: [x, y, z] });
const square = (half: number): Profile => ({ rect: [-half, -half, half, half] });
const bar = (path: PathStep[], outer = square(0.5), holes: Profile[] = []): Feature => ({ op: "sweep", plane: floor, from: [0, 0], path, profile: { outer, holes }, mode: "new" });
/** Two 5 in legs with this turn between them. */
const legs = (turn: number): PathStep[] => [{ line: [5, 0] }, { line: [5 + 5 * Math.cos(turn), 5 * Math.sin(turn)] }];
const long: EdgeSel = { dir: "X" }, top: EdgeSel = { plane: "XY", at: 0.5 };
const dressed = (op: "fillet" | "chamfer", size: number, edges: EdgeSel): Feature => (op === "fillet" ? { op, r: size, edges } : { op, d: size, edges });
/** What a round or a bevel takes off each inch of a square edge. */
const off = (op: "fillet" | "chamfer", size: number) => (op === "fillet" ? 1 - Math.PI / 4 : 0.5) * size ** 2;
const hole = (x: number, y = 0): Feature => ({ op: "hole", plane: at(x, 0.5, y), x: 0, y: 0, d: 0.25, depth: "through" }), HOLE = Math.PI / 64; // through 1 in
const block: Feature = { op: "extrude", plane: at(7.5, 0.45), region: { outer: square(0.2) }, depth: 1, mode: "join" }, BLOCK = 0.16 * 0.95; // 0.05 in into the bar

/** Builds the list and holds each step's volume to the one worked by hand. */
function holds(what: string, list: Feature[], wants: number[]): Shape3D {
  const { steps, body } = replay(list);
  steps.forEach((s, i) => {
    assert.equal(s.status, "ok", `${what}, step ${i + 1}: ${s.message}`);
    assert.ok(Math.abs(s.volume! - wants[i]!) < 1e-6, `${what}, step ${i + 1}: ${s.volume} cu in, worked by hand ${wants[i]}`);
  });
  return body!;
}
/** How far the solid's edges may be from its faces, as the modeller itself says: the widest of them. */
const loosest = (body: Shape3D) => Math.max(...body.edges.map((e) => getOC().BRep_Tool.Tolerance(getOC().TopoDS.Edge(e.wrapped))));

for (const turn of [0.003, 0.009, -0.009, 0.0002, 0.02]) for (const op of ["fillet", "chamfer"] as const) {
  test(`a bar with a corner of ${turn} rad and a ${op} over it can be cut and joined`, () => {
    const start = 10 - 40 * off(op, 0.1); // four edges, 10 in each: a mitre takes from one side what it gives the other
    const list = [bar(legs(turn)), dressed(op, 0.1, long), hole(2), block], rounded = replay(list, { upTo: 1 }).body!;
    holds("bar", list, [10, start, start - HOLE, start - HOLE + BLOCK]);
    assert.ok(loosest(rounded) < 1e-5, `an edge is ${loosest(rounded)} in loose`);
  });
}

test("a slot cut right across the rounded corner takes what the drawing says", () => {
  const turn = 0.009, slot: Feature = { op: "extrude", plane: at(5, 0.2), region: { outer: { rect: [-0.2, -1, 0.2, 1] } }, depth: 1, mode: "cut" };
  const start = 10 - 40 * off("fillet", 0.1);
  // 0.3 in deep and 1 in wide, less its two rounded corners. The second leg runs a little further to cover the same 0.2 in.
  holds("slot", [bar(legs(turn)), dressed("fillet", 0.1, long), slot], [10, start, start - (0.3 - 2 * off("fillet", 0.1)) * (0.2 + 0.2 / Math.cos(turn))]);
});

test("the rounds of the two legs meet on the mitre", () => {
  const turn = 0.009, { body } = replay([bar(legs(turn)), dressed("fillet", 0.1, long)]);
  const ends = body!.edges.flatMap((e) => [e.startPoint, e.endPoint]);
  for (const side of [-1, 1]) for (const z of [-0.5, 0.5]) {
    const y = side * 0.4, x = 5 - y * Math.tan(turn / 2); // the round leaves the flat 0.4 in to the side of the path
    const gap = Math.min(...ends.map((p) => Math.hypot(p.x - x, p.y - y, p.z - z)));
    assert.ok(gap < 1e-6, `the round ends ${gap} in from the mitre`);
  }
});

test("a leg and a bend that meet at a slight corner are rounded as the same bend with no corner is", () => {
  // The corner takes from one side what it gives the other, so the same is lost with it and without.
  const [R, by] = [3, 1], bent = (turn: number): PathStep[] => {
    const on = (a: number): [number, number] => [5 + R * (Math.sin(turn + a) - Math.sin(turn)), R * (Math.cos(turn) - Math.cos(turn + a))];
    return [{ line: [5, 0] }, { arc: { via: on(by / 2), to: on(by) } }];
  };
  for (const [op, turn] of [["fillet", 0.0099], ["fillet", -0.0099], ["chamfer", 0.006]] as const) {
    const lost = (t: number) => { const { steps: [a, b] } = replay([bar(bent(t)), dressed(op, 0.1, top)]); assert.equal(b!.status, "ok", b!.message); return a!.volume! - b!.volume!; };
    const plain = lost(0), want = 8 - plain;
    holds(`${op}, ${turn} rad`, [bar(bent(turn)), dressed(op, 0.1, top), hole(2)], [8, want, want - HOLE]);
  }
});

test("a tube, two slight corners close together, an inside corner and an extruded top are rounded right", () => {
  const near: PathStep[] = [{ line: [5, 0] }, { line: [5.06, 0.0003] }, { line: [10.06, 0.0503] }], run = 5 + Math.hypot(0.06, 0.0003) + Math.hypot(5, 0.05), round = off("fillet", 0.1);
  const tube = (1 - Math.PI / 16) * run, wall = Math.PI / 16 * run;
  assert.ok(Math.abs(tube + wall - run) < 1e-12);
  holds("tube", [bar(near, square(0.5), [{ circle: { x: 0, y: 0, r: 0.25 } }]), dressed("fillet", 0.1, long)], [tube, tube - 4 * round * run]);
  // An L outline: five outside corners lose, the inside one gains. Each corner is on a line of its own, longer or shorter by its side of the path.
  const turn = 0.006, L: [number, number][] = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0], [0, 0], [0, 0.5], [-0.5, 0.5]], c = (10 - 3 * Math.PI) / (12 - 3 * Math.PI) * 0.1; // how far in from the corner the middle of what a round takes off lies
  const along = (right: number) => 10 + 2 * right * Math.tan(turn / 2), area = 0.5 * along(0) + 0.25 * along(-0.25);
  const lost = 2 * round * along(-0.5 + c) + 2 * round * along(0.5 - c) + round * along(-c) - round * along(c);
  holds("L", [bar(legs(turn), { polygon: L }), dressed("fillet", 0.1, long)], [area, area - lost]);
  // A 48 in top whose front edge is out of straight by 0.2 in, with a hole close to the corner.
  const plate: Feature = { op: "extrude", plane: floor, region: { outer: { polygon: [[0, 0], [24, 0], [48, 0.2], [48, 24], [0, 24]] }, holes: [{ circle: { x: 24, y: 1.2, r: 0.5 } }] }, depth: 0.5, mode: "new" };
  const { steps: [flat, rounded, drilled] } = replay([plate, dressed("fillet", 0.25, top), hole(40, 12)]);
  assert.equal(drilled!.status, "ok", drilled!.message);
  assert.ok(Math.abs(rounded!.volume! - drilled!.volume! - HOLE / 2) < 1e-6);
  assert.ok(flat!.volume! > rounded!.volume!);
});

test("a square tube rounded inside and out gains what it loses, and is not told nothing changed", () => {
  for (const turn of [0, 0.009]) for (const op of ["fillet", "chamfer"] as const) {
    const body = holds(`turn ${turn}, ${op}`, [bar(legs(turn), square(0.5), [square(0.3)]), dressed(op, 0.1, long)], [6.4, 6.4]);
    // The two ends, the floor and roof outside and in (flat, so one face over both legs), and on each leg two sides and four corners, outside and in.
    assert.equal(body.faces.length, 2 + 4 + 12 * (turn ? 2 : 1), `turn ${turn}, ${op}`);
  }
});

type Made = ReturnType<typeof replay>["steps"][number];
const pin = (x: number, y: number, d: number): Feature => ({ op: "hole", plane: at(x, 0.5, y), x: 0, y: 0, d, depth: "through" });
/** The middles of the round edges this wide, each once. */
const middles = (body: Shape3D, d: number) => [...new Set(body.edges.filter((e) => e.geomType === "CIRCLE" && Math.abs(e.length - Math.PI * d) < 1e-6).map((e) => { const [x, y] = e.pointAt(0).toTuple(), [u, v] = e.pointAt(0.5).toTuple(); return `${((x + u) / 2).toFixed(5)}, ${((y + v) / 2).toFixed(5)}`; }))].sort();
for (const [turn, d, spots] of [[0.009, 1 / 64, [[4.99, 0.1], [4.948, -0.1]]], [0.1, 1 / 16, [[4.91, 0.1], [4.54, -0.1]]]] as const) for (const op of ["fillet", "chamfer"] as const) {
  test(`two ${d} in holes by a corner of ${turn} rad stay where they were drawn when it gets a ${op}`, () => {
    // The two are mirrored across the bar and one block's length apart: the volume alone cannot tell the one from a copy of the other.
    const list = [bar(legs(turn)), ...spots.map(([x, y]) => pin(x, y, d)), dressed(op, 0.25, long)], want = 10 * (1 - 4 * off(op, 0.25)) - 2 * Math.PI / 4 * d ** 2;
    const { steps, body } = replay(list);
    assert.equal(steps.at(-1)!.status, "ok", steps.at(-1)!.message);
    assert.ok(Math.abs(steps.at(-1)!.volume! - want) < 1e-6, `${steps.at(-1)!.volume} cu in, worked by hand ${want}`);
    assert.deepEqual(middles(body!, d), spots.map(([x, y]) => `${x.toFixed(5)}, ${y.toFixed(5)}`).sort());
    // Drilled again, at the size drawn or a little under it, nothing more comes out.
    for (const [x, y] of spots) for (const again of [d, 0.9 * d]) assert.equal(replay([...list, pin(x, y, again)]).steps.at(-1)!.status, "broken", `${again} in at ${x}, ${y} took more out`);
    for (const [x, y] of spots) assert.match(replay([...list, pin(x, y, 0.9 * d)]).steps.at(-1)!.message!, /nothing would be taken out/);
  });
}

test("a hole on the corner is never moved: the round is refused, and the corner is named only when a straight bar takes that size", () => {
  const said = (y: number, d: number, r: number, turn: number) => replay([bar(legs(turn)), pin(4.98, y, d), dressed("fillet", r, long)]).steps[2]!;
  const named = /Two of them meet at \([^)]+\) and turn there by only (1\.1|5\.7) degrees/;
  assert.equal(said(-0.21, 1 / 16, 0.25, 0).status, "ok");
  assert.equal(said(-0.3, 0.3, 0.25, 0).status, "broken");
  for (const turn of [0.02, 0.1]) {
    assert.match(said(-0.21, 1 / 16, 0.25, turn).message!, named);
    // The round breaks into this one, corner or not. A size small enough to clear it is stopped by the corner.
    assert.match(said(-0.3, 0.3, 0.25, turn).message!, /^Step 3 \(fillet\): a fillet of 0\.25 in does not fit on every edge picked\. (A smaller size fits the edges, but a corner stops it|The largest that fits)/);
  }
});

test("every raw shape the modeller hands over is let go, when the round is made and when it is refused", () => {
  const oc = getOC() as unknown as Record<string, { prototype: Record<string, (...a: unknown[]) => { isDeleted(): boolean }> }>, raw: { shape: { isDeleted(): boolean }; from: string }[] = [], undo: (() => void)[] = [];
  for (const [kind, name] of [["BRepFilletAPI_MakeFillet", "Edge"], ["BRepFilletAPI_MakeChamfer", "Edge"], ["BRepBuilderAPI_Transform", "Shape"], ["BRepAlgoAPI_Cut", "Shape"], ["BRepAlgoAPI_Common", "Shape"]] as const) {
    const on = oc[kind]!.prototype, own = Object.hasOwn(on, name), was = on[name]!;
    on[name] = new Proxy(was, { apply(target, self, a) { const shape = Reflect.apply(target, self, a), from = new Error().stack!.split("\n")[2]!; if (from.includes("features.ts")) raw.push({ shape, from }); return shape; } });
    undo.push(() => { if (own) on[name] = was; else delete on[name]; });
  }
  try {
    for (const [op, size, status] of [["fillet", 0.1, "ok"], ["chamfer", 0.1, "ok"], ["fillet", 0.6, "broken"]] as const) {
      raw.length = 0;
      const made: Made = replay([bar(legs(0.009)), dressed(op, size, long)]).steps[1]!;
      assert.equal(made.status, status, made.message);
      const left = raw.filter(({ shape }) => !shape.isDeleted());
      assert.ok(raw.length > 8, `${op} ${size}: only ${raw.length} seen`);
      assert.equal(left.length, 0, `${op} ${size}: ${left.length} of ${raw.length} are still held, from ${[...new Set(left.map((l) => l.from.trim()))].join("; ")}`);
    }
  } finally { undo.forEach((u) => u()); }
});

test("rounding over a slight corner leaves the step before as it was", () => {
  const list = [bar(legs(0.009)), dressed("fillet", 0.1, long)], before = replay(list, { upTo: 0 }), kept = before.body!, faces = kept.faces.length;
  const { steps } = replay([...list, dressed("fillet", 0.45, { dir: "Z" })]);
  assert.equal(steps[1]!.status, "ok");
  assert.equal(kept.faces.length, faces);
  assert.ok(new (getOC().BRepCheck_Analyzer)(kept.wrapped).IsValid());
});

test("a round the modeller cannot carry over a slight corner is refused, and the words name the corner", () => {
  // The walls lean, and not by the same on both sides of the corner, so the two rounds do not meet on a mitre.
  const outline: [number, number][] = [[0, 0], [24, 0], [48, 0.2], [48, 24], [0, 24]], up = outline.map(([x, y]): [number, number] => [x * 0.9 + 2, y * 0.9 + 1]);
  const loft: Feature = { op: "loft", ruled: true, mode: "new", sections: [{ plane: floor, region: { outer: { polygon: outline } } }, { plane: at(0, 2), region: { outer: { polygon: up } } }] };
  const { steps: [, step] } = replay([loft, dressed("fillet", 0.25, { plane: "XY", at: 2 })]);
  assert.equal(step!.status, "broken");
  assert.match(step!.message!, /^Step 2 \(fillet\): .*meet at \(23\.6, 1, 2\) and turn there by only 0\.48 degrees.*Take that turn out/);
});

test("a size too big for the bar is not laid at the door of the corner", () => {
  for (const turn of [0.009, 0.0101, 0.02, 0.05]) for (const op of ["fillet", "chamfer"] as const) {
    const big: Made = replay([bar(legs(turn)), dressed(op, 0.6, long)]).steps[1]!, straight: Made = replay([bar(legs(0)), dressed(op, 0.6, long)]).steps[1]!;
    assert.equal(straight.status, "broken", "a straight bar cannot take it either");
    assert.equal(big.status, "broken");
    assert.match(big.message!, /does not fit on every edge picked\. The largest that fits, to 1\/16 in, is 7\/16 in\.$/, `${turn}, ${op}`);
  }
});

/** A 10 in leg, a turn, and a quarter bend this wide. */
const beside = (turn: number, r: number): PathStep[] => {
  const on = (a: number): [number, number] => [10 + r * (Math.sin(turn + a) - Math.sin(turn)), r * (Math.cos(turn) - Math.cos(turn + a))];
  return [{ line: [10, 0] }, { arc: { via: on(Math.PI / 4), to: on(Math.PI / 2) } }];
};

test("a path that cannot be swept for a corner beside a bend says which corner, in the timeline's answer that the screen shows", async () => {
  const path = beside(0.011, 1.5), named = /^Step 1 \(sweep\): .*Corner 1 of the path, at \(10, 0\), is in the way: it turns by 0\.63 degrees\. Take that turn out/;
  const { steps: [step] } = replay([bar(path)]);
  assert.equal(step!.status, "broken");
  assert.match(step!.message!, named);
  const { steps: [shown] } = await timeline({ features: [bar(path)] });
  assert.match(shown!.message!, named);
  assert.equal(replay([bar(beside(0, 1.5))]).steps[0]!.status, "ok", "what the words advise works");
  // The third of three corners, on a path that starts away from the corner of its plane.
  const far = path.map((s): PathStep => ("line" in s ? { line: [s.line[0] + 4, s.line[1] + 8] } : { arc: { via: [s.arc.via[0] + 4, s.arc.via[1] + 8], to: [s.arc.to[0] + 4, s.arc.to[1] + 8] } }));
  const { steps: [third] } = replay([{ ...bar([{ line: [2, 0] }, { line: [4, 8] }, ...far]), from: [-6, 0] } as Feature]);
  assert.match(third!.message!, /Corner 3 of the path, at \(14, 8\), is in the way/);
});

test("a path that crosses itself is told so first, though a corner on it cannot be swept either", () => {
  const loop: [number, number][] = [[-5, 0], [-5, 4], [-8, 4], [-8, -4], [0, -4], [0, 0]], said = (points: [number, number][]) => {
    const { steps: [step] } = replay([{ ...bar([...points.map((line): PathStep => ({ line })), ...beside(0.011, 1.5)]), from: [-10, 0] } as Feature]);
    assert.equal(step!.status, "broken");
    return step!.message!;
  };
  assert.match(said(loop), /^Step 1 \(sweep\): the sweep runs through itself: piece 1 of the path crosses piece 4\./);
  assert.doesNotMatch(said(loop), /in the way/);
  // The bar's own width crosses, though the line down its middle does not: the fourth piece passes 0.4 in from the start of the first.
  assert.match(said([[-5, 0], [-5, 4], [-10.4, 4], [-10.4, -4], [0, -4], [0, 0]]), /runs through itself: piece 1 of the path crosses piece 4\./);
  // A bend of 320 degrees comes back through the leg it follows, past a corner that cannot be swept.
  const h = 0.011 + Math.PI / 2, up = beside(0.011, 1.5), [x, y] = (up[1] as { arc: { to: [number, number] } }).arc.to, far: [number, number] = [x + 8 * Math.cos(h), y + 8 * Math.sin(h)];
  const on = (a: number): [number, number] => [far[0] + 1.5 * (Math.sin(h + a) - Math.sin(h)), far[1] + 1.5 * (Math.cos(h) - Math.cos(h + a))];
  const { steps: [curled] } = replay([bar([...up, { line: far }, { arc: { via: on(2.8), to: on(5.6) } }])]);
  assert.match(curled!.message!, /runs through itself: piece 3 of the path crosses piece 4\./);
  // Two slight corners 0.005 in apart are no crossing, and clear of itself the corner is named as before.
  assert.doesNotMatch(said([[-5, 0], [-4.995, 0.0001], [0, 0]]), /runs through itself/);
  assert.match(said([[-5, 0], [-5, 4], [-12, 4], [-12, -4], [0, -4], [0, 0]]), /Corner 7 of the path, at \(10, 0\), is in the way/);
});

test("a path that crosses itself, or a bend too tight in itself, blames no corner", () => {
  for (const path of [[{ line: [5, 0] }, { line: [5, 3] }, { line: [2, 3] }, { line: [2, -3] }], [{ line: [5, 0] }, { arc: { via: [5.2, 0.05], to: [5.25, 0.25] } }]] as PathStep[][]) {
    const { steps: [step] } = replay([bar(path)]);
    assert.equal(step!.status, "broken");
    assert.doesNotMatch(step!.message!, /in the way/);
  }
});
