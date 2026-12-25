// Step 2.46g, row E40: how big a wood or mesh panel may be, and how far out a plate may stand. One limit, the 1000 in a solid
// step has (2.46e). A side is asked where a plate is made or changed: a design saved with a longer one opens and builds as it did.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAround, buildDesign, checkDesign, checkKept, checkRange, Refusal, SCHEMA, type Design } from "../src/index.ts";

const design = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
const PANEL = { kind: "plate", name: "Panel", stock: "walnut 3/4", grain: "lengthwise", plane: "top", at: [0, 0, 0], w: 48, h: 20 };
const MESH = { kind: "plate", name: "Panel", stock: "mesh #9 1/8", plane: "front", at: [0, 0, 0], w: 48, h: 20 };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0, 0.5], to: [24, 0, 0.5] };
const refusedAs = (d: Design, words: RegExp, read: (d: Design) => unknown = buildDesign) => assert.throws(() => read(d), (e: unknown) => e instanceof Refusal && words.test(e.message), String(words));
const NOTHING = design([]);
/** A save of these drawn steps, from a design with those. */
const saved = (next: unknown[], old: unknown[] = []) => checkRange(design(old), design(next));
const refusedSave = (next: unknown[], old: unknown[], words: RegExp) => refusedAs(design(next), words, (d) => checkRange(design(old), d));

for (const [what, plate] of [["wood", PANEL], ["mesh", MESH]] as const) {
  test(`E40: a ${what} panel is made up to 1000 in either way, and one past it is refused in words that name it and the limit`, () => {
    for (const [side, named] of [["w", "width"], ["h", "height"]] as const) {
      const made = (x: unknown) => design([{ ...plate, [side]: x }]), save = (d: Design) => checkRange(NOTHING, d);
      assert.doesNotThrow(() => { buildDesign(made(1000)); save(made(1000)); });
      // Never said as the limit itself: 1000.01 is not "1000 in", nor is the next number after 1000.
      for (const [bad, read] of [[1000.0625, "1000.0625"], [1000.01, "1000.01"], [1000.000001, "1000.000001"], [100000, "100000"]] as const) {
        refusedAs(made(bad), new RegExp(`^"Panel": its ${named} is ${read} in; it must be at most 1000 in, the farthest anything here may be\\.$`), save);
      }
      refusedAs(made(1e21), new RegExp(`^"Panel": its ${named} is far too big; it must be at most 1000 in`), save); // no figure a person can read
      for (const bad of [0, -1, 1e-7, "", "1/0", "abc", NaN, Infinity, null]) refusedAs(made(bad), /Panel/);
    }
  });
}

test("E40: a named size that takes a panel past the limit is refused", () => {
  const sized = (value: number) => design([{ ...PANEL, w: "long * 2" }], { sizes: [{ name: "long", value }] });
  assert.doesNotThrow(() => checkRange(sized(24), sized(500)));
  assert.throws(() => checkRange(sized(24), sized(501)), /^Refusal: "Panel": its width is 1002 in;/);
});

test("E40: a design saved with a panel past the limit opens, builds and draws as one within it", () => {
  for (const old of [{ ...PANEL, w: 1200 }, { ...MESH, h: 1200 }]) {
    const d = design([old, RAIL]);
    assert.deepEqual(checkDesign(structuredClone(d)), d);
    const { steps, parts } = buildAround(d);
    assert.deepEqual(steps.map((s) => `${s.name} ${s.state}`), ["Panel built", "Rail built"]);
    assert.equal(parts.length, 2);
    assert.doesNotThrow(() => buildDesign(d));
  }
});

test("E40: a plate's corner past 1000 in from the origin is refused where a design is read, and never said as 1000", () => {
  for (const [at, read] of [[[100000, 0, 0], "X 100000"], [[0, -1000.000001, 0], "Y -1000.000001"], [[0, 0, 1000.01], "Z 1000.01"]] as const) {
    for (const go of [checkDesign, checkKept, buildDesign]) refusedAs(design([{ ...PANEL, at }]), new RegExp(`^"Panel": its corner is at ${read}, more than 1000 in from the origin`), go);
  }
});

test("E40: a flange that cannot be is refused with its plate 2000 in out, and never kept", () => {
  const base = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "top", at: [2000, 0, 0], w: 12, h: 8 };
  const lip = { kind: "flange", name: "Lip", plate: "Base", edge: "left", height: 2, angle: 90, way: "up" };
  assert.doesNotThrow(() => checkKept(design([{ ...base, at: [0, 0, 0] }, lip])));
  for (const wrong of [{ height: null }, { height: -5 }, { edge: "middle" }, { angle: 500 }, { colour: "red" }]) refusedAs(design([base, { ...lip, ...wrong }]), /Lip|Base/, checkKept);
});

test("E40: a save lets an old panel past the limit be, shorter or by another name, and refuses it longer, or a copy of it", () => {
  const old = { ...PANEL, w: 1200 }, two = { ...PANEL, name: "Panel 2", w: 1200 };
  const shelf = { ...PANEL, name: "Shelf", w: 24, h: 12 };
  for (const next of [[old], [{ ...old, w: 1100 }], [{ ...old, h: 900, at: [6, 0, 0] }], [{ ...old, name: "Top Panel" }], [{ ...old, name: "panel" }], [shelf, { ...old, name: "Top Panel" }], [{ ...old, off: true }]]) assert.doesNotThrow(() => saved(next, [old]), JSON.stringify(next));
  assert.doesNotThrow(() => saved([old], [{ ...old, off: true }]), "turned on again, as long as it was");
  assert.doesNotThrow(() => saved([{ ...PANEL, w: 48 }, two, shelf, RAIL], [old, two]), "one put right while the other is still too long");
  assert.doesNotThrow(() => saved([{ ...old, name: "A", w: 1500 }, { ...old, name: "B" }], [old, { ...two, w: 1500 }]), "both renamed");
  refusedSave([{ ...old, w: 1200.5 }], [old], /^"Panel": its width is 1200.5 in;/);
  refusedSave([{ ...old, h: 1001 }], [old], /^"Panel": its height is 1001 in;/);
  refusedSave([{ ...old, name: "Top Panel", w: 1201 }], [old], /^"Top Panel": its width is 1201 in;/);
  refusedSave([old, two], [old], /^"Panel 2": its width is 1200 in;/);
  refusedSave([{ ...old, name: "A" }, { ...old, name: "B" }], [old], /^"B": its width is 1200 in;/); // one was renamed, one is new
  refusedSave([{ ...old, off: true }], [], /^"Panel": its width is 1200 in;/); // turned off, it would be turned on later as an old one
});

test("E40: a mesh plate made from a sketch is held to the same side, by how far its sketch reaches", () => {
  const drawn = (w: number, h: number) => [{ kind: "sketch", name: "S", plane: "front", at: [-500, 0, -500], points: { p1: [0, 0], p2: [w, 0], p3: [w, h], p4: [0, h] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } } },
    { kind: "plate", name: "Net", stock: "mesh #9 1/8", sketch: "S" }];
  assert.doesNotThrow(() => { buildDesign(design(drawn(1000, 1000))); saved(drawn(1000, 1000)); });
  assert.doesNotThrow(() => buildDesign(design(drawn(1200, 40))), "an old one still builds");
  refusedSave(drawn(1200, 40), [], /^"Net": its width is 1200 in; it must be at most 1000 in/);
  refusedSave(drawn(40, 1400), drawn(40, 1200), /^"Net": its height is 1400 in;/);
  assert.doesNotThrow(() => saved(drawn(40, 1200), drawn(40, 1200)));
});
