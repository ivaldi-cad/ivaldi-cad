// Step 2.46g, row E40: how big a wood or mesh panel may be, and how far out a plate may stand. One limit, the 1000 in a solid
// step has (2.46e). A design saved past it before there was a limit still opens, and says which step is wrong.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAround, buildDesign, checkDesign, checkKept, Refusal, SCHEMA, type Design } from "../src/index.ts";

const design = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
const PANEL = { kind: "plate", name: "Panel", stock: "walnut 3/4", grain: "lengthwise", plane: "top", at: [0, 0, 0], w: 48, h: 20 };
const MESH = { kind: "plate", name: "Panel", stock: "mesh #9 1/8", plane: "front", at: [0, 0, 0], w: 48, h: 20 };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0, 0.5], to: [24, 0, 0.5] };
const refusedAs = (d: Design, words: RegExp, read: (d: Design) => unknown = buildDesign) => assert.throws(() => read(d), (e: unknown) => e instanceof Refusal && words.test(e.message), String(words));

for (const [what, plate] of [["wood", PANEL], ["mesh", MESH]] as const) {
  test(`E40: a ${what} panel is taken up to 1000 in either way, and one past it is refused in words that name it and the limit`, () => {
    for (const side of ["w", "h"]) {
      assert.doesNotThrow(() => buildDesign(design([{ ...plate, [side]: 1000 }])));
      for (const [bad, read] of [[1000.0625, "1000-1/16"], [100000, "100000"]] as const) {
        const size = side === "w" ? `${read} x 20` : `48 x ${read}`;
        refusedAs(design([{ ...plate, [side]: bad }]), new RegExp(`^"Panel": at ${size} it is too big; each side must be at most 1000 in, the farthest anything here may be\\.$`));
      }
      refusedAs(design([{ ...plate, [side]: 1e21 }]), /^"Panel": it is too big; each side must be at most 1000 in/); // no figure a person can read
      for (const bad of [0, -1, 1e-7, "", "1/0", "abc", NaN, Infinity, null]) refusedAs(design([{ ...plate, [side]: bad }]), /Panel/);
    }
  });
}

test("E40: a named size that takes a panel past the limit is refused with the size in the words", () => {
  refusedAs(design([{ ...PANEL, w: "long * 2" }], { sizes: [{ name: "long", value: 501 }] }), /^"Panel": at 1002 x 20 it is too big; .* \(Named sizes in use: long = 501\.\)$/);
});

test("E40: a plate past the limit with anything else wrong in it is refused, never kept: no saved design holds a size that is not a number", () => {
  for (const far of [{ ...PANEL, w: 1200 }, { ...PANEL, at: [100000, 0, 0] }]) for (const wrong of [{ h: null }, { h: -1 }, { r: "" }, { chamfer: "" }, { grain: "sideways" }, { holes: [{ x: 1, y: 1, d: null }] }, { width: 4 }]) {
    refusedAs(design([{ ...far, ...wrong }]), /Panel/, checkKept);
  }
});

test("E40: a design saved with a plate past the limit still opens, names that step, builds the rest and can be saved, and no shop file is made of it", () => {
  for (const [bad, words] of [[{ ...PANEL, w: 1200 }, /^"Panel": at 1200 x 20 it is too big/], [{ ...MESH, h: 1200 }, /^"Panel": at 48 x 1200 it is too big/],
    [{ ...PANEL, at: [0, 0, 100000] }, /^"Panel": its corner is at Z 100000, more than 1000 in from the origin/]] as const) {
    const d = design([bad, RAIL]);
    assert.deepEqual(checkKept(structuredClone(d)), d, "every byte of it is kept");
    const { steps, parts } = buildAround(d);
    assert.deepEqual(steps.map((s) => `${s.name} ${s.state}`), ["Panel broken", "Rail built"]);
    assert.match(steps[0]!.why!, words);
    assert.deepEqual(parts.map((p) => p.where), ["Rail"]);
    for (const read of [checkDesign, buildDesign]) refusedAs(d, words, read);
  }
});
