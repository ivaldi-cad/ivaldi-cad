// Step 2.9g, E21: a plate or a sketch that stands on a face of a solid ("on") goes where the face goes, or says it lost it.
// The block is 6 x 4 and 1 thick, its corner at 0, 0, 0: l1 is its front (Y 0), l2 its right (X 6), l3 its back (Y 4), l4 its left (X 0).
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAround, buildDesign, canMove, carried, checkDrawn, checkKept, checkRange, deleteSize, renameSize, resolveSizes, SCHEMA, standing, standOn, stepList, type Design, type DrawnStep, type SheetPart } from "../src/index.ts";

type P2 = [number, number];
type Step = Record<string, unknown> & { kind: string; name: string };
const outline = (name: string, corners: P2[], at = [0, 0, 0], plane = "top"): Step => ({
  kind: "sketch", name, plane, at,
  points: Object.fromEntries(corners.map((p, i) => [`p${i + 1}`, p])),
  items: Object.fromEntries(corners.map((_, i) => [`l${i + 1}`, { line: [`p${i + 1}`, `p${(i + 1) % corners.length + 1}`] }])),
});
const rect = (w: number, h: number): P2[] => [[0, 0], [w, 0], [w, h], [0, h]];
const block = (at = [0, 0, 0], w = 6, h = 4, distance: unknown = 1): Step[] => [outline("Plan", rect(w, h), at), { kind: "extrude", name: "Block", sketch: "Plan", distance, way: "toward" }];
/** 2 x 2, its corner 2 in from the block's left and 1 in from its front. */
const plate = (on: unknown = { face: "Block > near", left: { from: "Block > l4", in: 2 }, bottom: { from: "Block > l1", in: 1 } }, more = {}): Step =>
  ({ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [2, 1, 1], w: 2, h: 2, toward: true, on, ...more });
const design = (drawn: readonly Step[], more: Partial<Design> = {}) =>
  ({ schema: SCHEMA, customer: "Shop Stock", job: "Follow", item: "Block", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: drawn as unknown as DrawnStep[], ...more }) as Design;
/** Where the plate's lower-left corner is, on the face it stands on. */
const corner = (drawn: readonly Step[], more: Partial<Design> = {}) => (buildDesign(design(drawn, more)).parts[0] as SheetPart).place.o;

test("E21: a plate on a block's top goes with the block, and up when it is made thicker", () => {
  assert.deepEqual(corner([...block(), plate()]), [2, 1, 1]);
  assert.deepEqual(corner([...block([2, 0, 0]), plate()]), [4, 1, 1], "the block moved 2 in to the right");
  assert.deepEqual(corner([...block([0, 0, 0], 6, 4, 1.5), plate()]), [2, 1, 1.5], "the block pushed 1.5 in, not 1");
});

/** What the timeline says of each step that did not build. */
const said = (drawn: readonly Step[], more: Partial<Design> = {}) => Object.fromEntries(stepList(design(drawn, more)).filter((s) => s.state !== "built").map((s) => [s.name, `${s.state}: ${s.why ?? ""}`]));

test("the screen's build puts it in the same place as the shop's", () => {
  const moved = design([...block([2, 0, 0]), plate()]);
  assert.deepEqual((buildAround(moved).parts[0] as SheetPart).place.o, [4, 1, 1]);
  assert.deepEqual((buildAround(moved).design.drawn![2] as { at: number[] }).at, [4, 1, 1], "every reader of the built design gets the place it has now");
  assert.deepEqual((moved.drawn![2] as { at: number[] }).at, [2, 1, 1], "the file itself is not written to");
});

test("the block turned off or taken away: the plate waits or says what it lost, the design still opens and saves, and it is back when the block is", () => {
  const [plan, solid] = block() as [Step, Step], off = [plan, { ...solid, off: true }, plate()];
  assert.deepEqual(said(off), { Block: "off: ", Plate: "waits: waits on Block, which is turned off" });
  assert.equal(checkKept(design(off)).drawn!.length, 3);
  assert.throws(() => buildDesign(design(off)), /^Refusal: "Plate" has lost the face it stands on, Block > near: Block is turned off\. Put it on a face again\.$/, "and no shop file is made while it waits");
  assert.deepEqual(said([plan, { ...solid, off: false }, plate()]), {});
  const gone = { Plate: 'broken: "Plate" has lost the face it stands on, Block > near: no step called Block comes before it. Put it on a face again.' };
  assert.deepEqual(said([plate()]), gone);
  assert.deepEqual(checkKept(design([plate()])).drawn, [plate()], "saved as it was, its last place kept");
  assert.throws(() => buildDesign(design([plate()])), /"Plate" has lost the face it stands on/, "and no shop file is made of it");
});

test("the block may not be moved below the plate that stands on it, nor the plate above the block", () => {
  const drawn = design([...block(), plate()]).drawn!;
  assert.throws(() => canMove(drawn, 2, 1), /Plate stands on Block, so it stays after Block/);
  assert.throws(() => canMove(drawn, 1, 3), /Plate stands on Block, so Block stays before Plate/);
  canMove(drawn, 2, 3);
});

test("a ring is refused by name: a solid cannot stand on what stands on it", () => {
  const on = { face: "Block > near", left: { from: "Block > l4", in: 0 }, bottom: { from: "Block > l1", in: 0 } };
  const [plan, solid] = block() as [Step, Step], ring = design([{ ...plan, on }, solid]);
  assert.deepEqual(said([{ ...plan, on }, solid]), { Plan: 'broken: "Plan" has lost the face it stands on, Block > near: no step called Block comes before it. Put it on a face again.', Block: "waits: waits on Plan, which is broken" });
  assert.throws(() => checkKept(ring), /"Plan" has lost the face it stands on, Block > near/);
  // As a file changed by hand could have it: two solids on each other, whichever is first, and a step on itself.
  const base = (name: string, under: string): Step[] => [{ ...outline(`${name} plan`, rect(6, 4)), toward: true, on: { face: `${under} > near`, left: { from: `${under} > l4`, in: 0 }, bottom: { from: `${under} > l1`, in: 0 } } }, { ...solid, name, sketch: `${name} plan` }];
  const none = (who: string, under: string) => `"${who}" has lost the face it stands on, ${under} > near: no step called ${under} comes before it. Put it on a face again.`;
  const pair = [...base("A", "B"), ...base("B", "A")];
  assert.deepEqual(said(pair), { "A plan": `broken: ${none("A plan", "B")}`, A: "waits: waits on A plan, which is broken", "B plan": "waits: waits on A, which is waiting", B: "waits: waits on B plan, which is waiting" });
  const own = { face: "Plate > near", left: { from: "Plate > l4", in: 0 }, bottom: { from: "Plate > l1", in: 0 } };
  assert.deepEqual(said([plate(own)]), { Plate: `broken: ${none("Plate", "Plate")}` });
  for (const [list, who, under] of [[pair, "A plan", "B"], [[plate(own)], "Plate", "Plate"]] as const)
    for (const read of [checkKept, buildDesign]) assert.throws(() => read(design(list)), (e: Error) => e.message === none(who, under), `${who} in ${read.name}`);
});

test("a place held by a named size: a new value moves it, a rename and a delete reach it", () => {
  const held = plate({ face: "Block > near", left: { from: "Block > l4", in: "inset" }, bottom: { from: "Block > l1", in: "inset / 2" } });
  const at = (inset: number) => corner([...block(), held], { sizes: [{ name: "inset", value: inset }] });
  assert.deepEqual(at(2), [2, 1, 1]);
  assert.deepEqual(at(3.123), [3.123, 1.5615, 1]);
  const d = design([...block(), held], { sizes: [{ name: "inset", value: 2 }] }), on = (x: Design) => (x.drawn![2] as { on: unknown }).on;
  assert.deepEqual(resolveSizes(d).usedBy, { inset: ["Plate left in", "Plate bottom in"] });
  assert.deepEqual(on(renameSize(d, "inset", "gap")), { face: "Block > near", left: { from: "Block > l4", in: "gap" }, bottom: { from: "Block > l1", in: "gap / 2" } });
  assert.throws(() => deleteSize(d, "inset"), /Plate left in/, "it is in use");
  assert.deepEqual(on(d), held.on, "none of these writes to the design it is given");
  assert.throws(() => corner([...block(), held], { sizes: [] }), /Plate left in/, "a size there is none of is said, with the box it is in");
});

test("a new place typed in at on a plate that stands on a face is not thrown away without a word", () => {
  const old = design([...block(), plate()]), typed = design([...block(), plate(undefined, { at: [5, 1, 1] })]);
  assert.throws(() => checkRange(old, typed), /^Refusal: "Plate" stands on Block > near, which decides its place, so a new "at" does nothing\. Change how far in it is from Block > l4 and Block > l1, or take "on" out to place it by hand\.$/);
  checkRange(old, design([...block([2, 0, 0]), plate()])); // the block moved, the plate was not touched
  checkRange(old, design([...block(), plate({ face: "Block > near", left: { from: "Block > l4", in: 3 }, bottom: { from: "Block > l1", in: 1 } }, { at: [3, 1, 1] })])); // held anew
  checkRange(old, design([...block(), { ...plate(undefined, { at: [5, 1, 1] }), on: undefined }])); // let go
  const named = design([...block(), plate(undefined, { at: ["inset", 1, 1] })], { sizes: [{ name: "inset", value: 2 }] });
  checkRange(named, renameSize(named, "inset", "gap")); // the same place in other words
  checkRange(design(block()), typed); // new here
});

const side = (from: string, inches: number) => ({ from, in: inches });
const push = (name: string, sketch: string, more: object): Step => ({ kind: "extrude", name, sketch, distance: 1, ...more });
/** A plate on one of the three planes, its last place far off, so only the face can say where it is. */
const on = (plane: string, toward: boolean, held: object): Step => plate(held, { plane, toward, at: [70, 80, 90] });
const LONG = `${"A very long name ".repeat(12)}end`;

test("each end and each straight side of a pushed sketch is a face to stand on, measured from any two sides, with minus and zero", () => {
  const near = (got: readonly number[], want: readonly number[], what: string) => assert.ok(got.every((v, k) => Math.abs(v - want[k]!) < 1e-9), `${what}: at ${got.join(", ")}, not ${want.join(", ")}`);
  const raised = block([2, 3, 5]); // X 2 to 8, Y 3 to 7, Z 5 to 6
  const window = { ...outline("Plan", [...rect(6, 4)]), points: { p1: [0, 0], p2: [6, 0], p3: [6, 4], p4: [0, 4], p5: [2, 1], p6: [4, 1], p7: [4, 3], p8: [2, 3] },
    items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] }, l5: { line: ["p5", "p6"] }, l6: { line: ["p6", "p7"] }, l7: { line: ["p7", "p8"] }, l8: { line: ["p8", "p5"] } } } as Step;
  const named = (name: string): Step[] => [outline("Plan", rect(6, 4)), push(name, "Plan", { way: "toward" })];
  const cases: [string, Step[], Step, [number, number, number]][] = [
    ["the front", raised, on("front", true, { face: "Block > l1", left: side("Block > l4", 0.0625), bottom: side("Block > far", 0.25) }), [2.0625, 3, 5.25]],
    ["the right", raised, on("side", true, { face: "Block > l2", left: side("Block > l1", 1), top: side("Block > near", 0.5) }), [8, 4, 5.5]],
    ["the back, minus and past two decimals", raised, on("front", false, { face: "Block > l3", right: side("Block > l2", 6.123456), bottom: side("Block > far", -0.25) }), [1.876544, 7, 4.75]],
    ["the left", raised, on("side", false, { face: "Block > l4", right: side("Block > l3", 0), bottom: side("Block > far", 0) }), [2, 7, 5]],
    ["the bottom", raised, on("top", false, { face: "Block > far", left: side("Block > l4", 0), top: side("Block > l3", 1) }), [2, 6, 5]],
    ["pushed away from a front sketch: the end behind", [outline("Plan", rect(6, 4), [0, 10, 0], "front"), push("Block", "Plan", {})], on("front", false, { face: "Block > far", left: side("Block > l4", 1), bottom: side("Block > l1", 1) }), [1, 11, 1]],
    ["pushed half each way: the end in front", [outline("Plan", rect(6, 4), [0, 10, 0], "front"), push("Block", "Plan", { way: "both" })], on("front", true, { face: "Block > near", left: side("Block > l4", 1), bottom: side("Block > l1", 1) }), [1, 9.5, 1]],
    ["pushed half each way: the end behind", [outline("Plan", rect(6, 4), [0, 10, 0], "front"), push("Block", "Plan", { way: "both" })], on("front", false, { face: "Block > far", left: side("Block > l4", 1), bottom: side("Block > l1", 1) }), [1, 10.5, 1]],
    // A pocket's floor looks up, and its walls look at each other: its left wall looks right, and the steel is on the far side of it.
    ["the floor of a pocket", [...block(), outline("Hollow", rect(3, 2), [1, 1, 1]), push("Pocket", "Hollow", { op: "cut", into: "Block", distance: 0.5 })],
      on("top", true, { face: "Pocket > far", right: side("Pocket > l4", -0.25), top: side("Pocket > l1", -0.5) }), [1.25, 1.5, 0.5]],
    ["a boss joined on", [...block(), outline("Post", rect(3, 3), [2, 0.5, 1]), push("Boss", "Post", { op: "join", into: "Block", way: "toward" })],
      on("top", true, { face: "Boss > near", left: side("Boss > l4", 0.5), bottom: side("Block > l1", 1) }), [2.5, 1, 2]],
    ["a side of a window through it", [window, push("Block", "Plan", { way: "toward" })], on("front", false, { face: "Block > l5", left: side("Block > l4", 2), bottom: side("Block > far", 0) }), [2, 1, 0]],
    ["drawn the other way round", [outline("Plan", [[0, 0], [0, 4], [6, 4], [6, 0]]), push("Block", "Plan", { way: "toward" })], on("side", false, { face: "Block > l1", left: side("Block > l4", 1), bottom: side("Block > far", 0) }), [0, 1, 0]],
    ["a name with the marks names are made of", named('Rib + web #2'), on("top", true, { face: '"Rib + web #2" > near', left: side('"Rib + web #2" > l4', 1), bottom: side('"Rib + web #2" > l1', 1) }), [1, 1, 1]],
    ["a very long name", named(LONG), on("top", true, { face: `${LONG} > near`, left: side(`${LONG} > l4`, 1), bottom: side(`${LONG} > l1`, 1) }), [1, 1, 1]],
  ];
  for (const [what, solid, held, want] of cases) near((buildDesign(design([...solid, held])).design.drawn!.at(-1) as { at: number[] }).at, want, what);
});

test("what is no longer that face, or no longer looks the same way, is lost by name", () => {
  const held = plate(), [plan] = block() as [Step, Step], solid = push("Block", "Plan", { way: "toward" });
  const lost = (drawn: Step[], step = held) => said([...drawn, step]).Plate;
  const face = "so far a step stands only on a flat end or a straight side of a solid pushed out of a sketch";
  const cases: [string, string | undefined, string][] = [
    ["the left side leans", lost([outline("Plan", [[0, 0], [6, 0], [6, 4], [1, 4]]), solid]), `the left side it is measured from, Block > l4: l4 of Plan leans, and ${face}, square to the room`],
    ["the left side is gone", lost([outline("Plan", [[0, 0], [6, 0], [0, 4]]), solid]), "the left side it is measured from, Block > l4: Plan has no line l4, which made it"],
    ["l4 is on the right now", lost([outline("Plan", [[6, 0], [0, 0], [0, 4], [6, 4]]), solid]), "the left side it is measured from, Block > l4: that is on the right side now, not on the left side"],
    ["the block turned to the front", lost([{ ...plan, plane: "front" }, solid]), "the face it stands on, Block > near: that is on the front now, not on the top"],
    ["the push is a cut now", lost([outline("Under", rect(6, 4)), push("Base", "Under", {}), plan, { ...solid, op: "cut", into: "Base", way: "away" }]), "the face it stands on, Block > near: that is on the bottom now, not on the top"],
    ["a helper line, which makes no side", lost([{ ...plan, points: { ...plan.points as object, p5: [1, 0], p6: [1, 4] }, items: { ...plan.items as object, l9: { line: ["p5", "p6"], construction: true } } } as Step, solid], plate({ face: "Block > near", left: side("Block > l9", 1), bottom: side("Block > l1", 1) })), "the left side it is measured from, Block > l9: Plan has no line l9, which made it"],
    ["a turned solid", lost([{ ...plan, at: [1, 0, 0] }, { kind: "revolve", name: "Block", sketch: "Plan", axis: "y" }]), `the face it stands on, Block > near: Block is a revolve, and ${face}`],
    ["a plate", lost([plate(undefined, { name: "Block", on: undefined })]), `the face it stands on, Block > near: Block is a plate, and ${face}`],
    ["a round side", lost([...block()], plate({ face: "Dot > near", left: side("Dot > o1", 0), bottom: side("Block > l1", 0) })), "the face it stands on, Dot > near: no step called Dot comes before it"],
    ["a name that is none", lost([...block()], plate({ face: "Block", left: side("Block > l4", 0), bottom: side("Block > l1", 0) })), "the face it stands on, Block: no step called Block comes before it"],
  ];
  for (const [what, got, want] of cases) assert.equal(got, `broken: "Plate" has lost ${want}. Put it on a face again.`, what);
  const disc: Step = { kind: "sketch", name: "Plan", plane: "top", at: [0, 0, 0], points: { p1: [0, 0] }, items: { o1: { circle: "p1", d: 4 } } };
  assert.match(lost([disc, solid], plate({ face: "Block > near", left: side("Block > o1", 0), bottom: side("Block > o1", 0) }))!, /Block > o1: o1 of Plan is round, and so far/);
});

test('"on" written wrong is refused, never read as something else', () => {
  const good = plate().on as Record<string, unknown>, bad: [unknown, RegExp][] = [
    [true, /"Plate": "on" must say the face it stands on and two sides it is measured from\./],
    [{ ...good, face: 3 }, /"Plate": "on" needs "face"/],
    [{ ...good, face: undefined }, /"Plate": "on" needs "face"/],
    [{ ...good, lft: 1 }, /"Plate": "on" has no "lft"; did you mean "left"\?/],
    [{ ...good, left: undefined }, /"Plate": "on" needs one of "left" and "right"/],
    [{ ...good, top: side("Block > l3", 1) }, /"Plate": "on" needs one of "bottom" and "top"/],
    [{ ...good, left: { from: "Block > l4" } }, /"left" needs "from", the name of a side, and "in"/],
    [{ ...good, left: { from: "Block > l4", in: "" } }, /A size box is empty/],
    [{ ...good, left: { from: "Block > l4", in: "1 1/" } }, /Plate left in/],
    [{ ...good, left: { from: "Block > l4", in: 1, out: 2 } }, /"left" has no "out"/],
    [{ ...good, left: side("Block > l4", Infinity) }, /"left" needs "from"/],
    [{ ...good, left: side("Block > l4", 1995) }, /"Plate": its corner is at X 1995, more than 1000 in from the origin/],
    [{ ...good, left: side("Block > l4", 1e300) }, /"Plate": its corner is far out on X, more than 1000 in from the origin/],
  ];
  for (const [on, words] of bad) assert.throws(() => checkKept(design([...block(), plate(on)])), words);
  assert.throws(() => checkKept(design([...block(), outline("Shape", rect(2, 2), [0, 0, 1]), { kind: "plate", name: "Plate", stock: "sheet 11ga", sketch: "Shape", on: good }])), /"Plate" sits where "Shape" is drawn, so it takes no on of its own/);
});

const FACES = ["Block > near", "Block > far", "Block > l1", "Block > l2", "Block > l3", "Block > l4"].map((name) => ({ name }));
const put = (drawn: readonly Step[], name = "Plate", face = "Block > near", faces: { name: string; loose?: boolean }[] = FACES) => standOn(drawn as unknown as DrawnStep[], name, face, faces) as unknown as Step;

test("standOn holds a step where it is drawn, from the nearest straight side each way, the left and the bottom where two are as near", () => {
  const free = (at: number[], more = {}) => plate(undefined, { on: undefined, at, ...more });
  assert.deepEqual(put([...block(), free([2, 1, 1])]).on, { face: "Block > near", left: side("Block > l4", 2), bottom: side("Block > l1", 1) });
  assert.deepEqual(put([...block(), free([5, 3.123, 1])]).on, { face: "Block > near", right: side("Block > l2", 1), top: side("Block > l3", 0.877) });
  assert.deepEqual(put([...block(), free([3, 2, 1])]).on, { face: "Block > near", left: side("Block > l4", 3), bottom: side("Block > l1", 2) });
  assert.deepEqual(put([...block(), free([-0.25, 0, 1])]).on, { face: "Block > near", left: side("Block > l4", -0.25), bottom: side("Block > l1", 0) });
  const unsure = FACES.map((f) => (f.name === "Block > l4" ? { ...f, loose: true } : f));
  assert.deepEqual(put([...block(), free([2, 1, 1])], "Plate", "Block > near", unsure).on, { face: "Block > near", right: side("Block > l2", 4), bottom: side("Block > l1", 1) }, "never from a side with a loose name, however near");
  // Kept to 4 decimals, as a sketch put on a face by hand is: it comes to lie right on it.
  assert.deepEqual(put([...block([0, 0, 0], 6, 4, 1 / 3), free([2, 1, 0.3333])]).at, [2, 1, 1 / 3]);
  // The sides of the solid's own step, not those of a boss that happens to be nearer; and only sides that are still there.
  const boss = [...block(), outline("Post", rect(3, 3), [2, 0.5, 1]), push("Boss", "Post", { op: "join", into: "Block", way: "toward" }), free([2, 1, 1])];
  assert.deepEqual(put(boss, "Plate", "Block > near", [...FACES, { name: "Boss > l4" }, { name: "Boss > l1" }]).on, { face: "Block > near", left: side("Block > l4", 2), bottom: side("Block > l1", 1) });
  assert.deepEqual(put(boss, "Plate", "Block > near beside Block > l4", [...FACES.filter((f) => f.name !== "Block > l4").map((f) => f.name === "Block > near" ? { name: "Block > near beside Block > l4" } : f)]).on, { face: "Block > near", right: side("Block > l2", 4), bottom: side("Block > l1", 1) });
});

test("a sketch put on a face looks out of it, unless that would turn a plate made from it over", () => {
  const dot: Step = { kind: "sketch", name: "Dot", plane: "top", at: [0, 0, 1], points: { p1: [1, 1] }, items: { o1: { circle: "p1", d: 0.5 } } };
  assert.equal(put([...block(), dot], "Dot").toward, true);
  assert.equal("toward" in put([...block(), { ...dot, at: [0, 0, 0] }], "Dot", "Block > far"), false);
  assert.equal(put([...block(), { ...dot, at: [0, 0, 0], toward: true }], "Dot", "Block > far").toward, false);
  const cut: Step = { kind: "plate", name: "Cover", stock: "sheet 11ga", sketch: "Dot" };
  assert.throws(() => put([...block(), dot, cut], "Dot"), /^Refusal: "Dot" cannot stand on Block > near: Cover, made from it, goes the other way, into the solid\. Turn its thickness round first\.$/);
  assert.equal(put([...block(), { ...dot, toward: true }, cut], "Dot").toward, true);
});

test("standOn never holds a step to a face it does not lie on, or to a name nothing is sure of", () => {
  const free = plate(undefined, { on: undefined }), cannot = (drawn: Step[], words: RegExp, face = "Block > near", faces = FACES as { name: string; loose?: boolean }[]) => assert.throws(() => put(drawn, "Plate", face, faces), words);
  cannot([...block(), free], /"Plate" cannot stand on Block > top: the solid has no face of that name\./, "Block > top");
  cannot([...block(), free], /"Plate" cannot stand on Block > near #1: nothing says for certain which face that will be after a change\./, "Block > near #1", [{ name: "Block > near #1", loose: true }]);
  cannot([...block(), { ...free, at: [2, 1, 1.25] }], /"Plate" cannot stand on Block > near: it lies 0\.25 in off it\./);
  cannot([...block(), free], /"Plate" cannot stand on Block > l1: that is on the front, and it is drawn on the top plane\./, "Block > l1");
  cannot([...block(), { ...free, toward: false }], /"Plate" cannot stand on Block > near: its thickness goes the other way, into the solid\. Turn its thickness round first\./);
  cannot([...block(), free], /"Plate" cannot stand on Block > near: it has no straight side, square to the room, to measure from on the left or the right\./, "Block > near", FACES.filter((f) => !/l[24]/.test(f.name)));
  cannot([free, ...block()], /"Plate" cannot stand on Block > near: no step called Block comes before it\./);
  assert.throws(() => put([...block(), free], "Block"), /only a plate or a sketch/);
});

test("what a save says of a step its face carried along: from where to where, and nothing of one that did not move, was let go or is held anew", () => {
  const from = design([...block(), plate(), plate(undefined, { name: "Other", on: undefined })]), to = (first: Step[], step = plate()) => design([...first, step, plate(undefined, { name: "Other", on: undefined })]);
  assert.deepEqual(carried(from, to(block([2, 0, 0]))), [{ path: 'drawn["Plate"].carried', from: [2, 1, 1], to: [4, 1, 1] }]);
  assert.deepEqual(carried(to(block([2, 0, 0])), to(block([2, 0, 0]))), [], "saved a second time, nothing more is said");
  assert.deepEqual(carried(from, to(block([0, 0, 0], 8))), [], "wider on the far side");
  assert.deepEqual(carried(from, to(block([2, 0, 0]), plate({ face: "Block > near", left: side("Block > l4", 3), bottom: side("Block > l1", 1) }))), [], "the change of its own distance is said");
  assert.deepEqual(carried(from, to([])), [], "a lost one is among the steps that are not built");
  assert.deepEqual(carried(to(block([2, 0, 0])), to([])), [], "also one that had been carried before: it did not go back to where it was drawn");
  assert.deepEqual(carried(design([]), from), [], "a new one is said to be added");
});

test("a hole and a folded lip of a plate go with it when its face moves: they are kept from the plate's own corner", () => {
  const tray = plate(undefined, { holes: [{ x: 0.5, y: 0.75, d: 0.25 }] }), lip: Step = { kind: "flange", name: "Lip", plate: "Plate", edge: "bottom", height: 1, angle: 90, way: "up" };
  const made = (at: number[]) => buildDesign(design([...block(at), tray, lip])).parts[0] as SheetPart;
  const [was, now] = [made([0, 0, 0]), made([2, 0, 0.5])];
  assert.deepEqual(now, { ...was, place: { ...was.place, o: was.place.o.map((v, k) => v + [2, 0, 0.5][k]!) } }, "2 in to the right and 1/2 up, the part itself the same");
  assert.equal(was.holes.length, 1);
  assert.equal(was.sheetMetal!.geom.flanges.length, 1);
});

test("one that stands on what stands on another goes with both, in the order of the list", () => {
  const post = { ...outline("Post", rect(3, 3), [2, 0.5, 1]), toward: true, on: { face: "Block > near", left: side("Block > l4", 2), bottom: side("Block > l1", 0.5) } };
  const drawn = (at: number[], thick = 1) => [...block(at, 6, 4, thick), post, push("Boss", "Post", { way: "toward", distance: 0.5 }), plate({ face: "Boss > near", left: side("Boss > l4", 0.25), bottom: side("Boss > l1", 0.5) }, { w: 1, h: 1 })];
  assert.deepEqual(corner(drawn([0, 0, 0])), [2.25, 1, 1.5]);
  assert.deepEqual(corner(drawn([2, 1, 0], 2)), [4.25, 2, 2.5], "moved 2 and 1 in, and 1 in thicker");
  const off = drawn([0, 0, 0]);
  off[1] = { ...off[1]!, off: true };
  assert.deepEqual(said(off), { Block: "off: ", Post: "waits: waits on Block, which is turned off", Boss: "waits: waits on Post, which is waiting", Plate: "waits: waits on Boss, which is waiting" });
});

test("a member, a plate and a folded lip are no face to stand on yet, said in words, and a step beside them stays where it was drawn", () => {
  const rail: Step = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0, 0.5], to: [24, 0, 0.5] }, tray = plate(undefined, { name: "Tray", on: undefined });
  const lip: Step = { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 1, angle: 90, way: "up" }, free = plate(undefined, { on: undefined });
  for (const [name, kind] of [["Rail", "member"], ["Tray", "plate"], ["Lip", "flange"]] as const)
    assert.throws(() => put([rail, tray, lip, free], "Plate", `${name} > near`, [{ name: `${name} > near` }]), new RegExp(`^Refusal: "Plate" cannot stand on ${name} > near: ${name} is a ${kind}, and so far a step stands only on a flat end or a straight side of a solid pushed out of a sketch\\.$`));
  assert.deepEqual((buildDesign(design([{ ...rail, from: [0, 0, 5], to: [24, 0, 5] }, tray, lip, free])).design.drawn!.at(-1) as unknown as { at: number[] }).at, [2, 1, 1]);
});

test("what a step stands on is all of it: a side of another solid too, and a sketch's own distance by a named size", () => {
  const post = [outline("Post", rect(1, 4), [-3, 0, 0]), push("Wall", "Post", { way: "toward" })], held = plate({ face: "Block > near", right: side("Wall > l2", -4), bottom: side("Block > l1", 1) });
  assert.deepEqual(corner([...post, ...block(), held]), [2, 1, 1], "the wall's right side is at X -2, and the plate starts 4 in out from it");
  const off = [post[0]!, { ...post[1]!, off: true }, ...block(), held];
  assert.deepEqual(said(off), { Wall: "off: ", Plate: "waits: waits on Wall, which is turned off" });
  assert.throws(() => canMove(design([...block(), ...post, held]).drawn!, 4, 3), /Plate stands on Wall, so it stays after Wall/);
  const shape = { ...outline("Shape", rect(2, 2), [0, 0, 1]), toward: true, on: { face: "Block > near", left: { from: "Block > l4", in: "inset" }, bottom: { from: "Block > l1", in: 1 } } }, cover: Step = { kind: "plate", name: "Cover", stock: "sheet 11ga", sketch: "Shape" };
  assert.deepEqual(corner([...block(), shape, cover], { sizes: [{ name: "inset", value: 1.5 }] }), [1.5, 1, 1]);
});

test("placing a list writes to nothing it was given, a step that is off stays where it was drawn, and rounding is no move", () => {
  const moved = [...block([2, 0, 0]), plate()], list = [...moved] as unknown as DrawnStep[];
  assert.deepEqual((checkDrawn(list).at(-1) as unknown as { at: number[] }).at, [4, 1, 1]);
  assert.deepEqual(list, moved);
  const off = [...block([2, 0, 0]), { ...plate(), off: true }] as unknown as DrawnStep[];
  assert.equal(standing(off).drawn, off);
  // 0.1 and 0.2 are 0.30000000000000004 in a computer.
  const still = [...block([0.1, 0, 0]), plate({ face: "Block > near", left: side("Block > l4", 0.2), bottom: side("Block > l1", 1) }, { at: [0.3, 1, 1] })] as unknown as DrawnStep[];
  assert.equal(standing(still).drawn, still);
});
