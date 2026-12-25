// Step 2.9g: the faces, edges and corners of a finished solid, and names that last. Every number here is worked out from the drawing.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { DrawnSketch, DrawnStep, Vec3 } from "@gerarden-cad/core";
import { snapTargets } from "@gerarden-cad/geom";
import { initKernel, replay, type Feature } from "../src/index.ts";
import { facesOf } from "../src/faces.ts";
import { block, circles, drill, flat, middle, names, near, outline, pick, round, skin } from "./skin.ts";

before(() => initKernel());

test("a drilled block has 6 flat faces, 1 curved one and the exact hole centre", () => {
  const s = skin([...block(), ...drill]);
  assert.equal(s.faces.filter((f) => f.kind === "flat").length, 6);
  flat(s, "Block > l1", [0, -1, 0], 0);
  flat(s, "Block > l2", [1, 0, 0], 6);
  flat(s, "Block > l3", [0, 1, 0], 4);
  flat(s, "Block > l4", [-1, 0, 0], 0);
  flat(s, "Block > near", [0, 0, 1], 1);
  flat(s, "Block > far", [0, 0, -1], 0);
  assert.equal(s.faces.length, 7);
  const wall = round(s, "Drill > o1");
  assert.equal(wall.kind, "cylinder");
  near(wall.centre, [1, 1, 0.5], "the middle of the hole"); // half way through 1 in
  near(wall.axis.map(Math.abs), [0, 0, 1], "its axis");
  near([wall.r], [0.25], "its radius");
  assert.equal(wall.hollow, true, "the steel is outside it");
  // A box has 12 edges and 8 corners. The hole adds a circle at each end and no corner: the modeller's own seam down its wall is no edge.
  assert.equal(s.edges.length, 14);
  assert.equal(s.corners.length, 8);
  assert.equal(s.curves.length, 0);
  const rim = pick(s.edges, "Block > near + Drill > o1");
  near(rim.round!.centre, [1, 1, 1], "the hole's centre on top");
  near(rim.a, rim.b, "a whole circle's end");
  near(pick(s.corners, "Block > near + Block > l2 + Block > l3").at, [6, 4, 1], "the back right top corner");
  assert.ok([...s.faces, ...s.edges, ...s.corners].every((x) => !x.loose), "every name lasts");
});

test("the edges go to the snapping as they are: the corners and the hole's centre on the top", () => {
  const s = skin([...block(), ...drill]);
  const on = snapTargets({ plane: "top", at: [0, 0, 1] }, s.edges);
  assert.deepEqual(on.corners.map((c) => `${c.kind} ${c.at.map((x) => Math.round(x * 1e6) / 1e6 + 0).join(" ")}`).sort(), ["centre 1 1", "corner 0 0", "corner 0 4", "corner 6 0", "corner 6 4"]);
});

test("a rounded edge says which way it runs: the quarter outside the block's corner, not the three quarters inside", () => {
  const s = skin([...block(), { kind: "fillet", name: "Ease", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 }]);
  assert.equal(s.faces.length, 10);
  const wall = round(s, "Ease > round beside Block > l2 and Block > l3");
  near([wall.centre[0], wall.centre[1]], [5.75, 3.75], "the round's centre");
  assert.equal(wall.hollow, false);
  const e = pick(s.edges, "Block > near + Ease > round beside Block > l2 and Block > l3");
  near(e.round!.centre, [5.75, 3.75, 1], "the edge's centre");
  near(middle(e), [5.75 + 0.25 * Math.SQRT1_2, 3.75 + 0.25 * Math.SQRT1_2, 1], "its middle");
});

test("a half round could run either way with the same ends, centre and radius: a bite goes in and a bump goes out", () => {
  // Four corners as the block's, the right side broken by a half circle round 6, 2 from 6, 1 to 6, 3.
  const plan = (arc: [string, string, string]): DrawnStep[] => [{
    kind: "sketch", name: "Plan", plane: "top", at: [0, 0, 0],
    points: { p1: [0, 0], p2: [6, 0], p3: [6, 1], p4: [6, 3], p5: [6, 4], p6: [0, 4], p7: [6, 2] },
    items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, a1: { arc }, l3: { line: ["p4", "p5"] }, l4: { line: ["p5", "p6"] }, l5: { line: ["p6", "p1"] } },
  }, block()[1]!];
  const bite = skin(plan(["p7", "p4", "p3"])), bump = skin(plan(["p7", "p3", "p4"]));
  for (const [s, x, hollow] of [[bite, 5, true], [bump, 7, false]] as const) {
    const e = pick(s.edges, "Block > near + Block > a1");
    near(e.round!.centre, [6, 2, 1], "the centre");
    near(middle(e), [x, 2, 1], "the middle");
    assert.equal(round(s, "Block > a1").hollow, hollow);
  }
});

test("a turned and moved part: its faces, its hole and its corners where they really are", () => {
  // The plane leans: x runs 0.6 across and 0.8 up, its normal is -0.8, 0, 0.6, so its y is the room's y. 5 x 5 x 2 from 10, 20, 5.
  const plane = { origin: [10, 20, 5] as Vec3, x: [0.6, 0, 0.8] as Vec3, normal: [-0.8, 0, 0.6] as Vec3 };
  const list: Feature[] = [
    { op: "extrude", plane, region: { outer: { rect: [0, 0, 5, 5] } }, depth: 2, mode: "new" },
    // From the far side of the 2 in: the face is at 10 - 1.6, 20, 5 + 1.2.
    { op: "hole", plane: { ...plane, origin: [8.4, 20, 6.2] }, x: 2, y: 3, d: 1, depth: "through" },
  ];
  const s = facesOf(replay(list));
  assert.equal(s.faces.length, 7);
  flat(s, "Step 1 > near", [-0.8, 0, 0.6], -0.8 * 8.4 + 0.6 * 6.2);
  flat(s, "Step 1 > right", [0.6, 0, 0.8], 0.6 * 13 + 0.8 * 9); // 5 along x from the corner is 13, 20, 9
  const rim = pick(s.edges, "Step 1 > near + Step 2 > hole");
  near(rim.round!.centre, [8.4 + 2 * 0.6, 23, 6.2 + 2 * 0.8], "the hole's centre on its face");
  near(pick(s.edges, "Step 1 > far + Step 2 > hole").round!.centre, [10 + 2 * 0.6, 23, 5 + 2 * 0.8], "and on the other");
  near(pick(s.corners, "Step 1 > near + Step 1 > right + Step 1 > top").at, [8.4 + 3, 25, 6.2 + 4], "the corner");
});

test("a blind hole with a counterbore and a countersink has a floor, a shoulder and a cone", () => {
  const plane = { origin: [0, 0, 2] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 };
  const s = facesOf(replay([
    { op: "extrude", plane: { ...plane, origin: [0, 0, 0] }, region: { outer: { rect: [0, 0, 6, 4] } }, depth: 2, mode: "new" },
    { op: "hole", plane, x: 1, y: 1, d: 0.5, depth: 1.5, bore: { d: 1, depth: 0.5 } },
    { op: "hole", plane, x: 4, y: 2, d: 0.5, depth: "through", sink: { d: 1, angle: 90 } },
  ] satisfies Feature[]));
  flat(s, "Step 2 > hole floor", [0, 0, 1], 0.5);
  flat(s, "Step 2 > hole shoulder", [0, 0, 1], 1.5);
  assert.equal(round(s, "Step 2 > hole counterbore").r.toFixed(6), "0.500000");
  const cone = round(s, "Step 3 > hole countersink"); // 1/2 in wide at the face down to 1/4 at 1/4 in deep, a 90 degree sink
  assert.equal(cone.kind, "cone");
  near([cone.centre[0], cone.centre[1]], [4, 2], "the countersink's axis");
  assert.equal(s.faces.length, 6 + 4 + 2);
  assert.ok(s.faces.every((f) => f.loose), "a step with no name of its own is known by its number only");
});

test("a sketch turned about its axis: rings, walls and, short of a whole turn, its two ends", () => {
  // On the front, 1 to 2 out from the upright axis and 3 tall, a quarter of the way round.
  const plan = (angle?: number): DrawnStep[] => [{ ...outline("Plan", [[1, 0], [2, 0], [2, 3], [1, 3]]), plane: "front" }, { kind: "revolve", name: "Ring", sketch: "Plan", axis: "y", ...(angle ? { angle } : {}) }];
  const whole = skin(plan(), "Ring");
  assert.deepEqual(names(whole.faces), ["Ring > l1", "Ring > l2", "Ring > l3", "Ring > l4"]);
  flat(whole, "Ring > l3", [0, 0, 1], 3);
  const outside = round(whole, "Ring > l2"), bore = round(whole, "Ring > l4");
  assert.deepEqual([outside.hollow, bore.hollow, outside.r.toFixed(6), bore.r.toFixed(6)], [false, true, "2.000000", "1.000000"]);
  assert.equal(whole.edges.length, 4); // two circles at the top and two at the foot
  const quarter = skin(plan(90), "Ring");
  assert.deepEqual(names(quarter.faces), ["Ring > finish", "Ring > l1", "Ring > l2", "Ring > l3", "Ring > l4", "Ring > start"]);
  // About +Z from the X side toward the Y side: it starts looking back at -Y and finishes looking at -X.
  flat(quarter, "Ring > start", [0, -1, 0], 0);
  flat(quarter, "Ring > finish", [-1, 0, 0], 0);
});

test("the same part built again gives the same names, and one size changed moves the faces and keeps the names", () => {
  const steps = (w: number): DrawnStep[] => [...block(w), ...drill];
  const was = skin(steps(6)), again = skin(steps(6)), wider = skin(steps(8));
  assert.deepEqual(again, was);
  for (const k of ["faces", "edges", "corners"] as const) assert.deepEqual(names(wider[k]), names(was[k]));
  assert.ok(was.faces.length);
  flat(wider, "Block > l2", [1, 0, 0], 8);
  flat(wider, "Block > l4", [-1, 0, 0], 0);
});

test("two steps end level: the face is the first step's, and the second has its own again when it grows", () => {
  const steps = (tall: number): DrawnStep[] => [...block(), outline("Pad", [[2, 1], [9, 1], [9, 3], [2, 3]]), { kind: "extrude", name: "Tab", sketch: "Pad", distance: tall, way: "toward", op: "join", into: "Block" }];
  const level = skin(steps(1)), taller = skin(steps(2));
  assert.ok(!names(level.faces).includes("Tab > near"));
  flat(level, "Block > near", [0, 0, 1], 1);
  flat(taller, "Block > near", [0, 0, 1], 1);
  flat(taller, "Tab > near", [0, 0, 1], 2);
});

test("an underside level with another step's top is its own step's: they look opposite ways", () => {
  // A tab on top of the block that hangs 3 in past its right end: under it is the tab, level with the block's top.
  const s = skin([...block(), outline("Pad", [[2, 1], [9, 1], [9, 3], [2, 3]], [0, 0, 1]), { kind: "extrude", name: "Tab", sketch: "Pad", distance: 1, way: "toward", op: "join", into: "Block" }]);
  flat(s, "Tab > far", [0, 0, -1], -1);
  flat(s, "Block > near", [0, 0, 1], 1);
});

test("one side drawn as three lines in a row is one face, by the first line's name", () => {
  const s = skin([outline("Plan", [[0, 0], [2, 0], [4, 0], [6, 0], [6, 4], [0, 4]]), block()[1]!]);
  assert.deepEqual(names(s.faces), ["Block > far", "Block > l1", "Block > l4", "Block > l5", "Block > l6", "Block > near"]);
  assert.deepEqual([s.edges.length, s.corners.length], [12, 8]);
});

test("two faces level but apart are each their own step's, not two pieces of the first", () => {
  // A post at each end of the block: the two tops are at 3 in and never meet.
  const post = (name: string, x: number, tall: number): DrawnStep[] => [outline(`${name} plan`, [[x, 1], [x + 1, 1], [x + 1, 2], [x, 2]]), { kind: "extrude", name, sketch: `${name} plan`, distance: tall, way: "toward", op: "join", into: "Block" }];
  const s = skin([...block(), ...post("Left", 1, 3), ...post("Right", 4, 3)]);
  flat(s, "Left > near", [0, 0, 1], 3);
  flat(s, "Right > near", [0, 0, 1], 3);
});

test("a face cut in two: each piece is named by what is beside it, and a size does not swap them", () => {
  // A slot 1 in wide right across the block from front to back, its floor half way down.
  const steps = (x: number): DrawnStep[] => [...block(), outline("Slot plan", [[x, -1], [x + 1, -1], [x + 1, 5], [x, 5]], [0, 0, 0.5]), { kind: "extrude", name: "Slot", sketch: "Slot plan", distance: 2, way: "toward", op: "cut", into: "Block" }];
  for (const x of [1, 4]) {
    const s = skin(steps(x)), left = pick(s.faces, "Block > near beside Block > l4"), right = pick(s.faces, "Block > near beside Block > l2");
    assert.ok(left.kind === "flat" && right.kind === "flat");
    assert.ok(left.at[0] <= x + 1e-6 && right.at[0] >= x + 1 - 1e-6, `left at ${left.at}, right at ${right.at}, slot from ${x}`);
    flat(s, "Slot > far", [0, 0, 1], 0.5);
    flat(s, "Slot > l2", [-1, 0, 0], -(x + 1));
  }
});

test("a hollowed block, and a part used up by a cut: the faces are the steps' that made them", () => {
  const s = skin([...block(), { kind: "shell", name: "Hollow", into: "Block", open: { axis: "Z", side: "max" }, thickness: 0.25 }]);
  assert.equal(s.faces.length, 11); // five outside, the rim, five inside
  flat(s, "Block > near", [0, 0, 1], 1);
  flat(s, "Hollow > inside Block > far", [0, 0, 1], 0.25);
  flat(s, "Hollow > inside Block > l2", [-1, 0, 0], -5.75);
  const cut = skin([...block(), outline("Bar plan", [[2, 1], [3, 1], [3, 2], [2, 2]]), { kind: "extrude", name: "Bar", sketch: "Bar plan", distance: 3, way: "toward" }, { kind: "combine", name: "Punch", into: "Block", tool: "Bar", op: "cut" }]);
  assert.equal(cut.faces.length, 10);
  flat(cut, "Bar > l2", [-1, 0, 0], -3); // the bar's right side is the left-looking wall of the opening
});

test("a bevelled block: each bevel leans half way between the two sides it joins", () => {
  const s = skin([...block(), { kind: "chamfer", name: "Break", into: "Block", edges: { straightAxis: "Z" }, d: 0.5 }]);
  assert.equal(s.faces.length, 10);
  flat(s, "Break > bevel beside Block > l2 and Block > l3", [Math.SQRT1_2, Math.SQRT1_2, 0], 9.5 * Math.SQRT1_2); // through 6, 3.5 and 5.5, 4
});

test("a part joined on by a Combine keeps the names its own steps gave, and so does what two parts share", () => {
  const other = (op: "join" | "intersect"): DrawnStep[] => [...block(), outline("Bar plan", [[5, 1], [8, 1], [8, 3], [5, 3]]), { kind: "extrude", name: "Bar", sketch: "Bar plan", distance: 2, way: "toward" }, { kind: "combine", name: "Weld", into: "Block", tool: "Bar", op }];
  const joined = skin(other("join")), shared = skin(other("intersect"));
  flat(joined, "Bar > l2", [1, 0, 0], 8);
  flat(joined, "Block > l3", [0, 1, 0], 4);
  assert.equal(shared.faces.length, 6); // 5 to 6 by 1 to 3 by 0 to 1
  flat(shared, "Block > l2", [1, 0, 0], 6);
  flat(shared, "Bar > l3", [0, 1, 0], 3);
});

test("turned from the other side of its axis, and pushed copies round a middle: each surface is still its own line's", () => {
  // 1 to 2 out on the left of the upright axis: l4 is now the outside.
  const s = skin([{ ...outline("Plan", [[-2, 0], [-1, 0], [-1, 3], [-2, 3]]), plane: "front" }, { kind: "revolve", name: "Ring", sketch: "Plan", axis: "y", angle: 90 }], "Ring");
  assert.deepEqual(["Ring > l4", "Ring > l2"].map((n) => [round(s, n).r.toFixed(6), round(s, n).hollow]), [["2.000000", false], ["1.000000", true]]);
  assert.ok(s.faces.every((f) => !f.loose));
  const plane = { origin: [0, 0, 0] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 };
  const wheel = facesOf(replay([{ op: "extrude", plane, region: { outer: { circle: { x: 0, y: 0, r: 3 } } }, depth: 1, mode: "new" },
    { op: "hole", plane: { ...plane, origin: [0, 0, 1] }, x: 2, y: 0, d: 0.5, depth: "through", copies: { circle: { n: 4, origin: [0, 0, 0], axis: [0, 0, 1] } } }]));
  near(round(wheel, "Step 2 > hole copy 2").centre, [0, 2, 0.5], "a quarter turn on, anticlockwise from above");
  near(round(wheel, "Step 2 > hole copy 4").centre, [0, -2, 0.5], "three quarters on");
});

test("a row and a mirror of a hole: each copy has its own name", () => {
  const row = skin([...block(), drill[0]!, { ...drill[1]!, copies: { row: { n: 3, step: [2, 0, 0] } } } as DrawnStep]);
  for (const [name, x] of [["Drill > o1", 1], ["Drill > o1 copy 2", 3], ["Drill > o1 copy 3", 5]] as const) near(round(row, name).centre, [x, 1, 0.5], name);
  const both = skin([...block(), drill[0]!, { ...drill[1]!, mirror: { axis: "x", at: 3 } } as DrawnStep]);
  near(round(both, "Drill > o1 mirror").centre, [5, 1, 0.5], "the mirrored hole");
});

test("a round side crossed by a round hole: its edge is neither straight nor round, so the snapping is not told it is", () => {
  const s = skin([circles("Plan", [0, 0, 0], [0, 0, 2]), { kind: "extrude", name: "Bar", sketch: "Plan", distance: 4, way: "toward" },
    { ...circles("Dot", [0, 0, 0], [0, 2, 1]), plane: "front" }, { kind: "hole", name: "Drill", sketch: "Dot", into: "Bar", depth: "through" }], "Bar");
  assert.deepEqual(names(s.faces), ["Bar > far", "Bar > near", "Bar > o1", "Drill > o1"]);
  assert.equal(s.edges.length, 2); // the bar's two rims, each one whole circle
  assert.ok(s.curves.length >= 2 && s.curves.every((c) => c.faces.join() === "Bar > o1,Drill > o1"));
});

test("a shape no name can be worked out for is still there, its names marked as ones not to follow", () => {
  const plane = (z: number) => ({ origin: [0, 0, z] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 });
  const s = facesOf(replay([{ op: "loft", sections: [{ plane: plane(0), region: { outer: { rect: [0, 0, 4, 4] } } }, { plane: plane(3), region: { outer: { rect: [1, 1, 3, 3] } } }], ruled: true, mode: "new" }]));
  assert.equal(s.faces.length, 6);
  assert.equal(new Set(names(s.faces)).size, 6);
  assert.ok(s.faces.every((f) => f.loose));
});

const slab = (name: string, x: [number, number], y: [number, number], z: [number, number], more: object = {}): DrawnStep[] =>
  [outline(`${name} plan`, [[x[0], y[0]], [x[1], y[0]], [x[1], y[1]], [x[0], y[1]]], [0, 0, z[0]]), { kind: "extrude", name, sketch: `${name} plan`, distance: z[1] - z[0], way: "toward", ...more } as DrawnStep];
const onto = { op: "join", into: "Block" }, outOf = { op: "cut", into: "Block" };

test("a name stands for the surface and the face is what is left of it: a cut that moves can leave the other end under the same name", () => {
  // The top half cut away right across, from 4 back past the left end, then from 2 on past the right one.
  const top = (from: number, to: number) => { const f = pick(skin([...block(), ...slab("Saw", [from, to], [-1, 5], [0.5, 2], outOf)]).faces, "Block > near"); assert.ok(f.kind === "flat" && !f.loose); near(f.normal, [0, 0, 1]); assert.equal(f.at[2], 1); return f.at[0]; };
  const right = top(-1, 4), left = top(2, 7);
  assert.ok(right >= 4 - 1e-6 && right <= 6 + 1e-6, `first what is left is from 4 to 6, not ${right}`);
  assert.ok(left >= -1e-6 && left <= 2 + 1e-6, `then from 0 to 2, not ${left}`);
});

test("a face cut away does not come back on a later step's face in the same place", () => {
  const saw = slab("Saw", [5, 7], [-1, 5], [-1, 2], outOf);
  const same = skin([...block(), ...saw, ...slab("Tab", [5, 6], [1, 3], [0, 1], onto)]).faces.filter((f) => f.kind === "flat" && f.normal[0] > 0.5 && Math.abs(f.at[0] - 6) < 1e-6);
  assert.equal(same.length, 1);
  assert.ok(same[0]!.loose, `${same[0]!.name} could be either step's`);
  // A tab that reaches past where the block's face ever was can only be the tab's.
  flat(skin([...block(), ...saw, ...slab("Tab", [5, 6], [1, 5], [0, 1], onto)]), "Tab > l2", [1, 0, 0], 6);
  // One that never had the block's face cut away leaves it the block's: only the block reaches its ends.
  const whole = skin([...block(), ...slab("Tab", [5, 6], [1, 3], [0, 1.5], onto)]);
  flat(whole, "Block > l2", [1, 0, 0], 6);
  assert.equal(pick(whole.faces, "Block > l2").loose, undefined);
});

test("two rounds as wide on two boxes made one: each has the name of the step that rounded it", () => {
  const ease = (name: string, into: string): DrawnStep => ({ kind: "fillet", name, into, edges: { straightAxis: "Z" }, r: 0.25 });
  const s = skin([...block(), ease("Ease", "Block"), ...slab("Bar", [4, 9], [1, 3], [0, 2]), ease("Soft", "Bar"), { kind: "combine", name: "Weld", into: "Block", tool: "Bar", op: "join" }]);
  // The bar's foot is level with the block's, so its two corners past the block stand on "Block > far" and the two inside it on "Block > near".
  const at = (name: string) => { const f = round(s, name); assert.equal(f.loose, undefined); return [f.centre[0], f.centre[1]]; };
  near(at("Soft > round beside Block > far and Bar > l3"), [8.75, 2.75]);
  near(at("Soft > round beside Block > near and Bar > l1"), [4.25, 1.25]);
  near(at("Ease > round beside Block > l2 and Block > l3"), [5.75, 3.75]);
  assert.equal(s.faces.filter((f) => f.name.startsWith("Soft")).length, 4);
  const bevel = (name: string, into: string): DrawnStep => ({ kind: "chamfer", name, into, edges: { straightAxis: "Z" }, d: 0.25 });
  const b = skin([...block(), bevel("Break", "Block"), ...slab("Bar", [4, 9], [1, 3], [0, 2]), bevel("Trim", "Bar"), { kind: "combine", name: "Weld", into: "Block", tool: "Bar", op: "join" }]);
  flat(b, "Trim > bevel beside Block > far and Bar > l3", [Math.SQRT1_2, Math.SQRT1_2, 0], 11.75 * Math.SQRT1_2); // through 9, 2.75 and 8.75, 3
  assert.equal(pick(b.faces, "Trim > bevel beside Block > far and Bar > l3").loose, undefined);
});

test("a step known only by its number is loose: a hole put in before it takes its name", () => {
  const plane = { origin: [0, 0, 1] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 };
  const base: Feature = { op: "extrude", plane: { ...plane, origin: [0, 0, 0] }, region: { outer: { rect: [0, 0, 6, 4] } }, depth: 1, mode: "new" };
  const hole = (x: number): Feature => ({ op: "hole", plane, x, y: 2, d: 0.5, depth: "through" });
  const was = round(facesOf(replay([base, hole(1)])), "Step 2 > hole"), now = round(facesOf(replay([base, hole(4), hole(1)])), "Step 2 > hole");
  assert.deepEqual([was.centre[0].toFixed(3), now.centre[0].toFixed(3)], ["1.000", "4.000"]);
  assert.ok(was.loose && now.loose);
});

test("a step or a circle called by the words names are made of never gives two faces one name", () => {
  // The slot leaves the top in two; the piece at the left is "Block > near beside Block > l4", which is also what l4 of this post would be.
  const odd = "Block > near beside Block", s = skin([...block(), ...slab("Slot", [2, 3], [-1, 5], [0.5, 2], outOf), ...slab(odd, [4, 5], [1, 2], [0, 3], onto)]);
  for (const k of ["faces", "edges", "corners"] as const) assert.equal(new Set(names(s[k])).size, s[k].length, k);
  flat(s, "Block > near beside Block > l4", [0, 0, 1], 1);
  // A blind hole's floor, and the wall of a circle that calls itself that.
  const plane = { origin: [0, 0, 1] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 }, named = (f: Feature, sourceName: string) => ({ ...f, sourceName });
  const two = facesOf(replay([named({ op: "extrude", plane: { ...plane, origin: [0, 0, 0] }, region: { outer: { rect: [0, 0, 6, 4] } }, depth: 1, mode: "new" }, "Block"),
    named({ op: "drill", plane, depth: 0.5, circles: [{ id: "o1", x: 1, y: 1, d: 0.5 }, { id: "o1 floor", x: 4, y: 1, d: 0.5 }] }, "Drill")]));
  flat(two, "Drill > o1 floor", [0, 0, 1], 0.5);
  assert.equal(new Set(names(two.faces)).size, two.faces.length);
});

test("pushed and turned backward: near still looks along the plane's way out, and the ends look out of the steel", () => {
  const plane = { origin: [0, 0, 0] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 };
  const down = facesOf(replay([{ op: "extrude", plane, region: { outer: { rect: [0, 0, 6, 4] } }, depth: -1, mode: "new" }]));
  flat(down, "Step 1 > near", [0, 0, 1], 0);
  flat(down, "Step 1 > far", [0, 0, -1], 1);
  flat(down, "Step 1 > right", [1, 0, 0], 6);
  // On the front, about +Z from the X side: a quarter turn back goes toward -Y.
  const back = facesOf(replay([{ op: "revolve", plane: { ...plane, normal: [0, -1, 0] }, region: { outer: { rect: [1, 0, 2, 3] } }, axis: { origin: [0, 0], dir: [0, 1] }, angle: -90, mode: "new" }]));
  flat(back, "Step 1 > start", [0, 1, 0], 0);
  flat(back, "Step 1 > finish", [-1, 0, 0], 0);
});

test("an arc over half a turn runs the long way round, and a mirrored half looks the mirrored way", () => {
  // Three quarters of a 2 in circle round 0, 0, from 1, 0 anticlockwise to 0, -1, closed by two lines through the middle.
  const s = skin([{ kind: "sketch", name: "Plan", plane: "top", at: [0, 0, 0], points: { p1: [0, 0], p2: [1, 0], p3: [0, -1] }, items: { l1: { line: ["p1", "p2"] }, a1: { arc: ["p1", "p2", "p3"] }, l2: { line: ["p3", "p1"] } } }, block()[1]!]);
  near(middle(pick(s.edges, "Block > near + Block > a1")), [-Math.SQRT1_2, Math.SQRT1_2, 1]);
  const plane = { origin: [0, 0, 0] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 };
  // 3 in to the right of the middle and its mirror to the left, a corner cut off the outer end of each.
  const both = facesOf(replay([{ op: "extrude", plane, region: { outer: { polygon: [[0, 0], [3, 0], [3, 1], [2, 2], [0, 2]] } }, depth: 1, mode: "new", mirror: { origin: [0, 0, 0], normal: [1, 0, 0] } }]));
  flat(both, "Step 1 > side 2", [1, 0, 0], 3);
  flat(both, "Step 1 > side 2 mirror", [-1, 0, 0], 3);
  flat(both, "Step 1 > side 3 mirror", [-Math.SQRT1_2, Math.SQRT1_2, 0], 4 * Math.SQRT1_2); // through -3, 1 and -2, 2
});

test("two rounds as wide on one part: what only the later could have made is its own, what either could is loose; another radius tells them apart", () => {
  const plane = { origin: [0, 0, 0] as Vec3, x: [1, 0, 0] as Vec3, normal: [0, 0, 1] as Vec3 }, named = (sourceName: string, f: Feature) => ({ ...f, sourceName });
  const rounds = (r: number) => facesOf(replay([named("Block", { op: "extrude", plane, region: { outer: { rect: [0, 0, 6, 4] } }, depth: 1, mode: "new" }), named("Ease", { op: "fillet", edges: { dir: "Z" }, r: 0.25 }),
    named("Tab", { op: "extrude", plane, region: { outer: { rect: [2, 1, 4, 3] } }, depth: 2, mode: "join" }), named("Soft", { op: "fillet", edges: { plane: "XY", at: 2 }, r })])).faces.filter((f) => f.kind === "cylinder");
  const count = (r: number) => { const all = rounds(r), soft = all.filter((f) => f.name.startsWith("Soft > round")); return [all.length, soft.length, all.filter((f) => f.loose).length, soft.filter((f) => f.loose).length]; };
  assert.deepEqual(count(0.25), [8, 4, 4, 0]); // four corners of the block, four edges of the tab's top
  assert.deepEqual(count(0.125), [8, 4, 0, 0]);
});

test("half a turn: its two ends lie on one plane and look one way, and each is still its own", () => {
  const s = skin([{ ...outline("Plan", [[1, 0], [2, 0], [2, 3], [1, 3]]), plane: "front" }, { kind: "revolve", name: "Ring", sketch: "Plan", axis: "y", angle: 180 }], "Ring");
  const x = (name: string) => { const f = pick(s.faces, name); assert.ok(f.kind === "flat" && !f.loose); near(f.normal, [0, -1, 0]); return Math.sign(f.at[0]); };
  assert.deepEqual([x("Ring > start"), x("Ring > finish")], [1, -1]);
});

test("a line called near is not taken for the near end", () => {
  const [plan, push] = block() as [DrawnSketch, DrawnStep], { l2, ...rest } = plan.items;
  const s = skin([{ ...plan, items: { ...rest, near: l2! } }, push]);
  flat(s, 'Block > "near"', [1, 0, 0], 6);
  flat(s, "Block > near", [0, 0, 1], 1);
  assert.ok(s.faces.every((f) => !f.loose));
});
