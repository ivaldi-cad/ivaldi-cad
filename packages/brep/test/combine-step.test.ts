// Roadmap step 2.2: a Combine step joins, cuts or intersects any two modelled parts. Every volume is worked by hand, and
// one of the two solids in each set is not a plain box.
import { test, before, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { getOC, Solid } from "replicad";
import { SCHEMA, sketchTools as T, walk, type Design } from "@gerarden-cad/core";
import { initKernel, replayDrawn, volumeOf } from "../src/index.ts";

before(() => initKernel());

type P = [number, number];
/** Two steps: a rectangle drawn on the front (x, z), pushed `depth` inches with half each way from y = 0. */
const block = (name: string, a: P, b: P, depth = 4) => [T.rectangle(T.newSketch(`${name} sketch`, "front", [0, 0, 0]), a, b).sketch,
  { kind: "extrude", name, sketch: `${name} sketch`, distance: depth, way: "both" }];
/** Two steps: a rectangle drawn on the front, turned about the Z axis. */
const turned = (name: string, a: P, b: P) => [T.rectangle(T.newSketch(`${name} sketch`, "front", [0, 0, 0]), a, b).sketch,
  { kind: "revolve", name, sketch: `${name} sketch`, axis: "y" }];
const combine = (op: string, into: string, tool: string) => ({ kind: "combine", name: "Combined", op, into, tool });

function build(...steps: unknown[]) {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: steps } as unknown as Design;
  const { infos, drawn } = walk(design);
  assert.deepEqual(infos.filter((i) => i.state === "broken").map((i) => i.why), []);
  return replayDrawn(drawn);
}
/** The one part left, under the kept name, with its last step built. */
function volume(op: string, into: string, tool: string, ...steps: unknown[]) {
  const parts = build(...steps, combine(op, into, tool));
  assert.deepEqual([...parts.keys()], [into], `${op}: ${[...parts.values()].map((p) => p.steps.at(-1)!.message).join()}`);
  const last = parts.get(into)!.steps.at(-1)!;
  assert.equal(last.status, "ok", last.message);
  assert.deepEqual(parts.get(into)!.consumed!.map((c) => c.name), [tool]);
  return last.volume!;
}
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-6, `${got}, worked by hand ${want}`);

// Block: 4 wide x 2 high x 4 deep = 32. Pin: radius 1, from z 1 to z 4 = 3 pi. In common: z 1 to z 2 = 1 pi.
const pinned = [...block("Block", [-2, 0], [2, 2]), ...turned("Pin", [0, 1], [1, 4])];
// Slab: x 0 to 4 x 2 high x 4 deep = 32, over the right half of the block and 2 in past it.
const slab = block("Slab", [0, 0], [4, 2]);
// Drilled: the block less a 1 in hole down its middle: 32 - pi x 0.5^2 x 2 = 32 - pi / 2. The slab covers half of the hole.
const drilled = [...block("Block", [-2, 0], [2, 2]), T.circle(T.newSketch("Circle", "top", [0, 0, 0]), [0, 0], [0.5, 0]).sketch,
  { kind: "hole", name: "Hole", sketch: "Circle", into: "Block", depth: "through" }, ...slab];
// Rounded: the block with 1/2 in rounds on its 4 upright edges. One corner loses (1 - pi / 4) x 0.5^2 x 2 = (4 - pi) / 8,
// so two corners lose (4 - pi) / 4. The slab covers the two corners on the right.
const rounded = [...block("Block", [-2, 0], [2, 2]), { kind: "fillet", name: "Rounds", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 }, ...slab];

test("join: a box and a turned pin, a drilled box and a slab, a filleted box and a slab", () => {
  near(volume("join", "Block", "Pin", ...pinned), 32 + 3 * Math.PI - Math.PI); // the part they share counts once
  near(volume("join", "Block", "Slab", ...drilled), 6 * 2 * 4 - Math.PI / 4); // x -2 to 4, with the slab filling half of the hole
  near(volume("join", "Block", "Slab", ...rounded), 6 * 2 * 4 - (4 - Math.PI) / 4); // the slab squares off the two right corners
});

test("cut: the kept solid loses the tool's shape, and swapping the two gives the other answer", () => {
  near(volume("cut", "Block", "Pin", ...pinned), 32 - Math.PI); // a round pocket 1 in deep
  near(volume("cut", "Pin", "Block", ...pinned), 3 * Math.PI - Math.PI); // the pin above the block
  near(volume("cut", "Block", "Slab", ...drilled), 2 * 2 * 4 - Math.PI / 4); // the left half with half of the hole
  near(volume("cut", "Block", "Slab", ...rounded), 2 * 2 * 4 - (4 - Math.PI) / 4); // the left half with its two rounds
  near(volume("cut", "Slab", "Block", ...rounded), 2 * 2 * 4 + (4 - Math.PI) / 4); // x 2 to 4, and the two bits outside the rounds
});

test("intersect: only what the two share is kept, whichever is the target", () => {
  near(volume("intersect", "Block", "Pin", ...pinned), Math.PI); // radius 1, 1 in tall
  near(volume("intersect", "Pin", "Block", ...pinned), Math.PI);
  near(volume("intersect", "Block", "Slab", ...drilled), 2 * 2 * 4 - Math.PI / 4); // the right half less half of the hole
  near(volume("intersect", "Block", "Slab", ...rounded), 2 * 2 * 4 - (4 - Math.PI) / 4); // the right half with its two rounds
});

/** A refused Combine keeps both parts as they were and gives the reason. */
function refused(op: string, steps: unknown[], into: string, tool: string, why: RegExp) {
  const before = build(...steps), parts = build(...steps, combine(op, into, tool));
  assert.deepEqual([...parts.keys()], [...before.keys()]);
  const { steps: [...rows] } = parts.get(into)!, last = rows.pop()!;
  assert.equal(last.status, "broken");
  assert.match(last.message!, why);
  for (const [name, part] of before) assert.equal(rows.length && parts.get(name)!.steps.filter((s) => s.status === "ok").at(-1)!.volume, part.steps.at(-1)!.volume);
}

test("solids that do not touch are refused in plain words by all three", () => {
  const apart = [...block("Block", [-2, 0], [2, 2]), ...turned("Pin", [0, 5], [1, 6])];
  refused("join", apart, "Block", "Pin", /Pin does not touch the part along a face/);
  refused("cut", apart, "Block", "Pin", /Pin does not overlap the part it cuts, so nothing would be taken out/);
  refused("intersect", apart, "Block", "Pin", /leaves nothing/);
});

test("solids that meet on a face join into one; solids that only meet along an edge do not", () => {
  near(volume("join", "Block", "Pin", ...block("Block", [-2, 0], [2, 2]), ...turned("Pin", [0, 2], [1, 4])), 32 + 2 * Math.PI);
  const edge = [...block("Block", [-2, 0], [2, 2]), ...block("Next", [2, 2], [4, 4])];
  refused("join", edge, "Block", "Next", /does not touch the part along a face/);
  refused("cut", edge, "Block", "Next", /does not overlap/);
});

test("a cut that leaves nothing, and a cut or an intersect that leaves two pieces, are refused in plain words", () => {
  const inside = [...block("Block", [-2, 0], [2, 2]), ...turned("Pin", [0, 0.5], [1, 1.5])];
  refused("cut", inside, "Pin", "Block", /the cut leaves nothing: Block covers the whole part/);
  const through = [...turned("Pin", [0, 0], [1, 6]), ...block("Slice", [-2, 2], [2, 3])];
  refused("cut", through, "Pin", "Slice", /the cut leaves 2 separate pieces, and a part must be one piece/);
  refused("cut", drilled, "Slab", "Block", /2 separate pieces/); // the half round that stood in the hole comes loose
  const ring = [...turned("Ring", [2, 0], [3, 1]), ...block("Bar", [-4, 0], [4, 1], 1)];
  refused("intersect", ring, "Ring", "Bar", /the intersect leaves 2 separate pieces/);
});

/** Every cut the modeller makes gives the part back uncut, on the first try and on every other way it is tried after. */
function noCuts(t: TestContext) {
  t.mock.method(Solid.prototype, "cut", function (this: Solid) { return this.clone(); });
  const oc = getOC() as unknown as Record<string, unknown>, real = oc.BRepAlgoAPI_Cut;
  let tries = 0;
  oc.BRepAlgoAPI_Cut = class {
    part: unknown;
    SetArguments(list: { First(): unknown }) { this.part = list.First(); tries++; }
    SetTools() {} Build() {} SimplifyResult() {} delete() {}
    HasErrors() { return false; }
    Shape() { return this.part; }
  };
  t.after(() => { oc.BRepAlgoAPI_Cut = real; });
  return () => tries;
}

test("a result of the wrong volume is refused, not kept, however it is tried again", (t) => {
  const tries = noCuts(t);
  refused("cut", pinned, "Block", "Pin", /did not produce one valid solid of the expected volume/);
  refused("intersect", pinned, "Block", "Pin", /did not produce one valid solid of the expected volume/);
  assert.ok(tries() > 0, "the other ways met the faked cut too");
});

for (const offset of [0.0008, 0.000008]) {
  test(`two 1/16 in plates ${offset} in out of line: a second try never loses the offset`, (t) => {
    // 4 x 1/16 x 12 in, the second 2 in along and the offset up, so they share 2 x (1/16 - offset) x 12.
    const plates = [...block("One", [0, 0], [4, 0.0625], 12), ...block("Two", [2, offset], [6, 0.0625 + offset], 12)];
    const cut = Solid.prototype.cut;
    let cuts = 0;
    t.mock.method(Solid.prototype, "cut", function (this: Solid, ...args: Parameters<typeof cut>) { return cuts++ ? cut.apply(this, args) : this.clone(); });
    const parts = build(...plates, combine("intersect", "One", "Two")), last = parts.get("One")!.steps.at(-1)!;
    assert.ok(cuts > 0, "the first check met the faked cut");
    if (last.status === "ok") near(last.volume!, 24 * (0.0625 - offset));
    else assert.deepEqual([...parts.values()].map((p) => volumeOf(p.body!).toFixed(6)), ["3.000000", "3.000000"], "a refusal keeps both");
  });
}

test("a cut that did not happen is refused, however little the tool enters", (t) => {
  // The pin enters the 32 cu in block by 0.00005 in, so they share pi x 0.00005 = 0.000157 cu in, under 1 part in 10,000 of the pin's 3 pi.
  const graze = [...block("Block", [-2, 0], [2, 2]), ...turned("Pin", [0, 1.99995], [1, 4.99995])];
  near(volume("cut", "Block", "Pin", ...graze), 32 - Math.PI * 0.00005);
  noCuts(t);
  refused("cut", graze, "Block", "Pin", /did not produce one valid solid of the expected volume/);
});

test("a tool too small to measure against the part is refused by all three, and both solids stay", (t) => {
  // A 1,000 in cube (1e9 cu in) and a 0.1 x 0.1 x 0.001 in chip that enters it by 0.000005 in: they share 5e-8 cu in,
  // and 1e9 + 5e-8 is 1e9 in the computer's numbers.
  const chip = [...block("Cube", [-500, -500], [500, 500], 1000), ...block("Chip", [0, 499.999995], [0.1, 500.000995], 0.1)];
  noCuts(t);
  for (const op of ["cut", "join", "intersect"]) refused(op, chip, "Cube", "Chip", /too small beside the other to check/);
});

test("a 1/8 in pin in a 96 x 48 x 1 in top: cut, join and intersect all work", () => {
  const top = [...block("Top", [-48, 0], [48, 1], 48), ...turned("Pin", [0, 0.5], [0.0625, 1.5])]; // half in, half out: pi / 256 x 1/2 each
  const half = Math.PI / 512;
  near(volume("cut", "Top", "Pin", ...top), 4608 - half);
  near(volume("join", "Top", "Pin", ...top), 4608 + half);
  near(volume("intersect", "Top", "Pin", ...top), half);
  const buried = [...block("Top", [-48, 0], [48, 1], 48), ...turned("Pin", [0, 0.25], [0.0625, 0.75])];
  near(volume("join", "Top", "Pin", ...buried), 4608); // wholly inside, so nothing is added
});

test("a kernel failure names the step and the tool", (t) => {
  t.mock.method(Solid.prototype, "cut", () => { throw new Error("synthetic cut failure"); });
  refused("cut", pinned, "Block", "Pin", /\(combine\): the modeller could not cut Pin \(synthetic cut failure\)/);
});

test("a combined part takes later steps and can be combined again", () => {
  const parts = build(...block("Block", [-2, 0], [2, 2]), ...slab, combine("intersect", "Block", "Slab"), // 2 x 2 x 4 = 16, a plain box again
    { kind: "fillet", name: "Rounds", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 }, // less 4 corners: (4 - pi) / 2
    ...block("Cap", [0, 1], [2, 3]), { ...combine("join", "Cap", "Block"), name: "Again" }); // cap 2 x 2 x 4 = 16; the lower 1 in of the block is added
  assert.deepEqual([...parts.keys()], ["Cap"]);
  near(parts.get("Cap")!.steps.at(-1)!.volume!, 16 + (16 - (4 - Math.PI) / 2) / 2);
  assert.deepEqual(parts.get("Cap")!.consumed!.map((c) => c.name).sort(), ["Block", "Slab"]);
});
