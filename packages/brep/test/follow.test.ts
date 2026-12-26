// Step 2.9g, E21: a hole, a cut, a join and a plate that stand on a face ("on") are where the face is now, and on what is left of it.
// The block is 6 x 4 x 1, its corner at 0, 0, 0 (skin.ts): l1 its front, l2 its right, l3 its back, l4 its left. Dot's circle is at 1, 1 of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { standing, type DrawnSketch, type DrawnStep } from "@gerarden-cad/core";
import { initKernel, replayDrawn } from "../src/index.ts";
import { facesOf } from "../src/faces.ts";
import { footing } from "../src/follow.ts";
import { block, circles, drill, near, outline, round, skin, type P2 } from "./skin.ts";

await initKernel();

/** The list as a build places it. */
const placed = (drawn: readonly DrawnStep[]) => { const { drawn: out, lost } = standing(drawn); assert.equal(lost.size, 0); return out; };
const at = (n: number) => ({ from: `Block > l${n}`, in: 0 });
const ON = { face: "Block > near", left: at(4), bottom: at(1) };
const hold = <T extends object>(s: T, on: object = ON) => ({ ...s, toward: true, on }) as T;
const box = (x: number, y: number, w: number, h: number): P2[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const [dot, bore] = drill as [DrawnSketch, DrawnStep], held = [hold(dot), bore];
/** The block's sketch with other corners, or somewhere else. */
const plan = (corners: P2[], from: [number, number, number] = [0, 0, 0]): DrawnStep[] => [outline("Plan", corners, from), block()[1]!];
const cut = (name: string, corners: P2[], distance = 1, z = 1): DrawnStep[] => [outline(`${name} sketch`, corners, [0, 0, z]), { kind: "extrude", name, sketch: `${name} sketch`, distance, op: "cut", into: "Block" }];
const plate = (x: number, y: number, more = {}): DrawnStep => ({ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 1], w: 2, h: 2, toward: true, on: { ...ON, left: { from: "Block > l4", in: x }, bottom: { from: "Block > l1", in: y } }, ...more } as DrawnStep);
/** What the modeller says of each step that does not build, the drawn list placed as a build places it. */
const said = (drawn: readonly DrawnStep[], name = "Block") => Object.fromEntries(replayDrawn(placed(drawn)).get(name)!.steps.filter((s) => s.status !== "ok").map((s) => [s.feature.sourceName, `${s.status}: ${s.message}`]));
/** Never the faces themselves: a test that fails on one would print the whole modeller, and not end. */
const words = (r: ReturnType<typeof footing>) => (typeof r === "string" ? r : "stands");
const lost = (who: string, why: string) => `broken: "${who}" has lost ${why}. Put it on a face again.`;

test("E21: a hole goes with its face: wider, moved, thicker, and a corner cut off elsewhere", () => {
  const centre = (drawn: DrawnStep[]) => round(skin(placed(drawn)), "Drill > o1").centre;
  near(centre([...block(), ...held]), [1, 1, 0.5]);
  near(centre([...plan(box(0, 0, 8, 4)), ...held]), [1, 1, 0.5]);
  near(centre([...plan(box(0, 0, 8, 4), [2, 0, 3]), ...held]), [3, 1, 3.5]);
  near(centre([...plan([[0, 0], [5, 0], [6, 1], [6, 4], [0, 4]]).map((s) => s.kind === "sketch" ? { ...s, items: { l1: { line: ["p1", "p2"] }, l5: { line: ["p2", "p3"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p4", "p5"] }, l4: { line: ["p5", "p1"] } } } as DrawnStep : s), ...held]), [1, 1, 0.5]);
});

test("a hole whose own middle is off what is left of its face is lost, and names its circle", () => {
  const off = lost("Dot", "the face it stands on, Block > near: circle o1, at 1, 1 in the sketch, is not on what is left of it");
  assert.deepEqual(said([...block(), ...cut("Pocket", box(0.5, 0.5, 1, 1), 0.5), ...held]), { Drill: off }, "it would start on the floor of the pocket");
  assert.deepEqual(said([...block(), ...cut("Pocket", box(3, 0.5, 1, 1), 0.5), ...held]), {}, "a pocket beside it");
  assert.deepEqual(said([...block(), ...held, ...cut("Pocket", box(0.5, 0.5, 1, 1), 0.5)]), {}, "a pocket made after it");
  const far = lost("Dot", "the face it stands on, Block > near: circle o2, at 5, 1 in the sketch, is not on what is left of it");
  assert.deepEqual(said([...plan(box(0, 0, 4, 4)), hold(circles("Dot", [0, 0, 1], [1, 1, 0.5], [5, 1, 0.5])), bore]), { Drill: far }, "one of two is off it");
  const row = lost("Dot", "the face it stands on, Block > near: circle o1 copy 3, at 7, 1 in the sketch, is not on what is left of it");
  assert.deepEqual(said([...block(), hold(dot), { ...bore, copies: { row: { n: 3, step: [3, 0, 0] } } } as DrawnStep]), { Drill: row }, "the third of a row");
});

test("a hole down the middle of an earlier one stands on the face round that one, and not where a wider cut took it", () => {
  const deep: DrawnStep[] = [hold(circles("Dot 2", [0, 0, 1], [1, 1, 0.25])), { kind: "hole", name: "Pilot", sketch: "Dot 2", into: "Block", depth: "through" }];
  assert.deepEqual(said([...block(), hold(dot), { ...bore, depth: 0.5 } as DrawnStep, ...deep]), {});
  assert.deepEqual(said([...block(), hold(dot), { ...bore, depth: 0.5, counterbore: { d: 1, depth: 0.25 } } as DrawnStep, ...deep]), {}, "nor under a counterbore");
  assert.deepEqual(said([...block(), hold(dot), { ...bore, depth: 0.5, countersink: { d: 1, angle: 90 } } as DrawnStep, ...deep]), {}, "nor under a countersink");
  // The block joined into another part after its first hole: the hole is in that part's own past now.
  const rest: DrawnStep[] = [outline("Under", box(0.5, 0.5, 5, 3), [0, 0, 0]), { kind: "extrude", name: "Slab", sketch: "Under", distance: 1 }, { kind: "combine", name: "One", into: "Slab", tool: "Block", op: "join" }];
  assert.deepEqual(said([...block(), hold(dot), { ...bore, depth: 0.5 } as DrawnStep, ...rest, deep[0]!, { ...deep[1]!, into: "Slab" } as DrawnStep], "Slab"), {}, "the hole came in with the part it was drilled in");
  assert.deepEqual(said([...block(), hold(dot), { ...bore, depth: 0.5 } as DrawnStep, ...cut("Pocket", box(0.5, 0.5, 1, 1), 0.75), ...deep]),
    { Pilot: lost("Dot 2", "the face it stands on, Block > near: circle o1, at 1, 1 in the sketch, is not on what is left of it") });
  const beside = [hold(circles("Dot 2", [0, 0, 1], [1.125, 1, 0.25])), deep[1]!];
  assert.deepEqual(said([...block(), hold(dot), { ...bore, depth: 0.5 } as DrawnStep, ...beside]), { Pilot: lost("Dot 2", "the face it stands on, Block > near: circle o1, at 1.125, 1 in the sketch, is not on what is left of it") }, "a hole beside its middle is another thing");
});

test("a side it is measured from that was cut away is lost by name, though the face is still there", () => {
  assert.deepEqual(said([...block(), ...cut("Trim", box(-1, -1, 1.5, 6)), ...held]), { Drill: lost("Dot", "the left side it is measured from, Block > l4: nothing is left of it") });
  assert.deepEqual(said([...block(), ...cut("Trim", box(-1, -1, 1.5, 3)), ...held]), {}, "some of it is left");
  assert.deepEqual(said([...block(), ...cut("Trim", box(-1, -1, 8, 6), 0.5), ...held]), { Drill: lost("Dot", "the face it stands on, Block > near: nothing is left of it") }, "the whole top milled off");
});

test("a cut, a join, a new solid and a plate made from a sketch need some of their own outline on what is left, not their zero point", () => {
  const post = (corners: P2[], more: object): DrawnStep[] => [hold(outline("Post", corners, [0, 0, 1])), { kind: "extrude", name: "Boss", sketch: "Post", distance: 0.5, ...more } as DrawnStep];
  const off = lost("Post", "the face it stands on, Block > near: none of its outline is on what is left of it");
  const pocket = cut("Pocket", box(2, 1, 2, 2), 0.75), whole = box(2.5, 1.5, 1, 1), part = box(3.5, 1.5, 1, 1), edge = box(6, 1, 1, 1);
  const ways: [string, object, string][] = [["a cut", { op: "cut", into: "Block" }, "Block"], ["a join", { op: "join", into: "Block", way: "toward" }, "Block"], ["a new solid", { way: "toward" }, "Boss"]];
  for (const [what, more, name] of ways) {
    assert.deepEqual(said([...block(), ...pocket, ...post(whole, more)], name), { Boss: off }, `${what} whole over the pocket, its zero point still on the face`);
    assert.deepEqual(said([...block(), ...pocket, ...post(part, more)], name), {}, `${what} half over it`);
    assert.deepEqual(said([...block(), ...post(edge, more)], name), { Boss: off }, `${what} that only touches the edge`);
  }
  const made: DrawnStep = { kind: "plate", name: "Cover", stock: "sheet 11ga", sketch: "Post" };
  assert.deepEqual(said([...block(), ...pocket, post(whole, {})[0]!, made]), { Cover: off });
  assert.deepEqual(said([...block(), ...pocket, post(part, {})[0]!, made]), {});
});

test("a plate needs some of its own steel on what is left of its face: a hole or a notch over it is none, and the block is still there to see", () => {
  const off = { Plate: lost("Plate", "the face it stands on, Block > near: none of its steel is on what is left of it") };
  assert.deepEqual(said([...block(), plate(1, 1)]), {});
  assert.deepEqual(said([...block(), plate(5.5, 3.5)]), {}, "a corner of it is enough");
  assert.deepEqual(said([...block(), plate(6, 1)]), off, "it only touches the edge");
  assert.deepEqual(said([...block(), plate(7, 1)]), off, "beside the block");
  const drawn = [...block(), plate(3, 1), ...cut("Pocket", box(2.5, 0.5, 3, 3), 0.5)];
  assert.deepEqual(said(drawn), off, "a pocket cut later, wider than the plate");
  // What is left there is a pin 1/2 across, under the plate's own hole and then under its notch.
  const ring: DrawnStep[] = [{ ...outline("Ring sketch", box(2, 0.5, 4, 3), [0, 0, 1]), points: { p1: [2, 0.5], p2: [5.5, 0.5], p3: [5.5, 3.5], p4: [2, 3.5], p5: [4, 2] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] }, o1: { circle: "p5", d: 0.5 } } } as DrawnStep, { kind: "extrude", name: "Ring", sketch: "Ring sketch", distance: 0.5, op: "cut", into: "Block" }];
  assert.deepEqual(said([...block(), plate(3, 1), ...ring]), {}, "the pin holds it");
  assert.deepEqual(said([...block(), plate(3, 1, { holes: [{ x: 1, y: 1, d: 0.75 }] }), ...ring]), off, "the plate's hole is over the pin");
  assert.deepEqual(said([...block(), plate(3, 1, { notches: [{ edge: "bottom", at: 1, w: 0.75, depth: 1.5 }] }), ...ring]), off, "its notch is over the pin");
  const part = replayDrawn(placed(drawn)).get("Block")!;
  assert.ok(part.body && Math.abs(part.steps.at(-2)!.volume! - (24 - 3 * 3 * 0.5)) < 1e-6, "the block itself is as it was drawn");
});

test("on the underside, where a sketch looks down out of the solid: what is pushed on from it stands there, and off it it is lost", () => {
  const under = (x: number): DrawnStep[] => [{ ...outline("Foot sketch", box(0, 0, 1, 1)), on: { face: "Block > far", left: { from: "Block > l4", in: x }, bottom: { from: "Block > l1", in: 1 } } }, { kind: "extrude", name: "Foot", sketch: "Foot sketch", distance: 0.5, op: "join", into: "Block" }];
  assert.deepEqual(said([...block(), ...under(2)]), {});
  assert.deepEqual(said([...block(), ...under(7)]), { Foot: lost("Foot sketch", "the face it stands on, Block > far: none of its outline is on what is left of it") });
});

test("beside a step that failed: the next one on the solid waits, a plate from a sketch that is off says nothing, and a lost plate does not hide what a hole waits on", () => {
  const off = said([...block(), ...cut("Pocket", box(0.5, 0.5, 1, 1), 0.5), ...held, hold(circles("Dot 2", [0, 0, 1], [1, 1, 0.25])), { kind: "hole", name: "Pilot", sketch: "Dot 2", into: "Block", depth: "through" }]);
  assert.match(off.Drill!, /^broken: "Dot" has lost/);
  assert.match(off.Pilot!, /^skipped: /, "one cause is said once");
  assert.deepEqual(said([...block(), hold(outline("Post", box(7, 1, 1, 1), [0, 0, 1])), { kind: "plate", name: "Cover", stock: "sheet 11ga", sketch: "Post", off: true }]), {});
  const wing: DrawnStep[] = [outline("Wing sketch", box(6, 0, 4, 4), [0, 0, 1]), { kind: "extrude", name: "Wing", sketch: "Wing sketch", distance: 1, op: "join", into: "Block", off: true }];
  const wait = said([...block(), plate(20, 1), ...wing, circles("Dot", [0, 0, 1], [8, 1, 0.5]), bore]);
  assert.equal(wait.Drill, "skipped: waits on Wing, which is turned off");
});

test("a block whose side the solver leans over: what was measured from it says so, though the list was placed before", () => {
  const leans = [...plan([[0, 0], [6, 0], [6, 4], [1, 4]]), ...held];
  assert.match(replayDrawn(leans).get("Block")!.steps.at(-1)!.message!, /^"Dot" has lost the left side it is measured from, Block > l4: l4 of Plan leans, and so far/);
});

test("nothing stands on a face or a side whose name is loose", () => {
  const loose = facesOf(replayDrawn(block()).get("Block")!, block());
  const named = (face: string, mark: string) => words(footing({ ...hold(dot), at: [0, 0, 1] }, () => ({ ...loose, body: replayDrawn(block()).get("Block")!.body, faces: loose.faces.map((f) => (f.name === face ? { ...f, name: `${f.name}${mark}`, loose: true as const } : f)) })));
  assert.equal(named("Block > near", " #1"), '"Dot" has lost the face it stands on, Block > near: nothing says for certain which face that is now. Put it on a face again.');
  assert.equal(named("Block > l1", ""), '"Dot" has lost the bottom side it is measured from, Block > l1: nothing says for certain which face that is now. Put it on a face again.');
  assert.equal(named("Block > l3", ""), "stands", "one it does not stand on may be");
});

test("the named face must lie where core worked it out, to a hundred-thousandth of an inch", () => {
  const part = replayDrawn(block()).get("Block")!, skin = { ...facesOf(part, block()), body: part.body };
  const of = (at: [number, number, number]) => words(footing({ ...hold(dot), at }, () => skin));
  const moved = (role: string, name: string) => `"Dot" has lost ${role}, ${name}: it is not where the sizes put it. Put it on a face again.`;
  assert.equal(of([0, 0, 1]), "stands");
  assert.equal(of([0, 0, 1.000005]), "stands");
  const turned = { ...skin, faces: skin.faces.map((f) => (f.name === "Block > near" && f.kind === "flat" ? { ...f, normal: [0, 0, -1] as const } : f)) };
  assert.equal(words(footing({ ...hold(dot), at: [0, 0, 1] }, () => turned)), moved("the face it stands on", "Block > near"), "there, but looking the other way");
  assert.equal(of([0, 0, 1.00002]), moved("the face it stands on", "Block > near"));
  assert.equal(of([0.00002, 0, 1]), moved("the left side it is measured from", "Block > l4"));
  assert.equal(of([0, -0.5, 1]), moved("the bottom side it is measured from", "Block > l1"));
});

test("a sketch the solver changed after the list was placed: a hole goes with it, and a plate, already made elsewhere, says so", () => {
  const right = { face: "Block > near", right: { from: "Block > l2", in: 1 }, bottom: at(1) }, wider = (drawn: DrawnStep[]) => placed(drawn).map((s) => (s.name === "Plan" ? plan(box(0, 0, 8, 4))[0]! : s));
  const drilled = wider([...block(), hold(circles("Dot", [5, 0, 1], [0, 1, 0.5]), right), bore]), part = replayDrawn(drilled).get("Block")!;
  near(round(facesOf(part, drilled), "Drill > o1").centre, [7, 1, 0.5]);
  const post = wider([...block(), hold(outline("Post", box(0, 0, 1, 1), [5, 0, 1]), right), { kind: "extrude", name: "Boss", sketch: "Post", distance: 1, way: "toward", op: "join", into: "Block" }]);
  assert.ok(facesOf(replayDrawn(post).get("Block")!, post).faces.some((f) => f.name === "Boss > l4" && !f.loose), "and the faces of what it makes are named by its own lines");
  const cover = { ...plate(0, 0), on: { ...right, right: { from: "Block > l2", in: 3 } } } as DrawnStep;
  assert.deepEqual(Object.fromEntries(replayDrawn(wider([...block(), cover])).get("Block")!.steps.map((s) => [s.feature.sourceName, s.message])), { Block: undefined, Plate: '"Plate" was placed at 3, 0, 1 before the sketches were worked out, and Block > near puts it at 5, 0, 1 now. Save the design, which works them out.' });
});

test("the face is found in the part that used its solid up, and a step on a solid that is not built waits on what stopped it", () => {
  const lid: DrawnStep[] = [outline("Lid sketch", box(1, 1, 3, 2), [0, 0, 1]), { kind: "extrude", name: "Lid", sketch: "Lid sketch", distance: 0.5, way: "toward" }, { kind: "combine", name: "One", into: "Block", tool: "Lid", op: "join" }];
  const onLid = { face: "Lid > near", left: { from: "Lid > l4", in: 0 }, bottom: { from: "Block > l1", in: 0 } };
  assert.deepEqual(said([...block(), ...lid, hold(dot, onLid), bore]), {});
  assert.deepEqual(said([...block(), ...lid, hold(circles("Dot", [0, 0, 1], [4, 1.5, 0.5]), onLid), bore]), { Drill: lost("Dot", "the face it stands on, Lid > near: circle o1, at 4, 1.5 in the sketch, is not on what is left of it") });
  const bad: DrawnStep[] = [outline("Far", box(20, 20, 1, 1), [0, 0, 1]), { kind: "extrude", name: "Miss", sketch: "Far", distance: 0.5, op: "cut", into: "Block" }];
  const other: DrawnStep[] = [hold(outline("Post", box(1, 1, 1, 1), [0, 0, 1])), { kind: "extrude", name: "Boss", sketch: "Post", distance: 1, way: "toward" }];
  assert.deepEqual(said([...block(), ...bad, ...other], "Boss"), { Boss: "skipped: waits on Miss, which is broken" });
  assert.equal(said([...block(), ...bad, plate(1, 1)]).Plate, "skipped: waits on Miss, which is broken");
});
