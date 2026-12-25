// Step 2.48: equal parts in different places are one laser file and one row of the saw list, also when their size is on the half of
// a rounding step (packages/core/test/equal-parts.test.ts has the cut list and the drawer order).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA, type LinearPart } from "@gerarden-cad/core";
import { laserPack, sawList } from "@gerarden-cad/shop";

const piece = (params: object) => { const b = buildDesign({ schema: SCHEMA, customer: "House", job: "Lists", item: "Equal parts", version: "v1", qty: 1, template: "case.console@1", params, overrides: [] }); return { design: b.design, parts: b.parts }; };
const CASE = { D: 24, H: 36, back: "open", side_panels: "wood" }, to7 = (x: number) => Number(x.toFixed(7));

test("equal steel drawer faces in a row are one laser file, not two and not a refusal over their name", () => {
  for (const drawers of [2, 3, 4, 5]) for (let k = 0; k < 30; k++) for (const half of [0.00005, 0.000005]) {
    const w = to7((9 + k * 0.17 + half) * drawers + 2 * (drawers - 1));
    const files = laserPack([piece({ ...CASE, W: to7(w + 10), bays: [{ w }], drawer_row: { face: 6.5, drawers, fill: "hrpo" } })]).files.filter((f) => f.part === "Drawer face panel");
    assert.deepEqual(files.map((f) => f.qty), [drawers], `${w}: ${files.map((f) => f.name).join(", ")}`);
  }
});

test("equal rails in two bays are cut to one length", () => {
  const bay = { w: 20.53125, drawers: { faces: [13, 16.5] } }, at = piece({ ...CASE, W: 14.1 + 2 * bay.w + 14, dividers: true, bays: [{ w: 14.1 }, bay, bay] });
  const rails = sawList([at]).members.flatMap((m) => m.rows).filter((r) => r.where.includes("Drawer rail"));
  assert.deepEqual(rails.map((r) => [r.qty, r.lengthText]), [[4, "20-9/16"]]);
  // A drawn stick keeps its own length to 1e-5, and two pieces with the same stick share a row.
  const stick = at.parts.find((p): p is LinearPart => p.shape === "linear")!;
  const drawn = (length: number) => ({ ...at, parts: [{ ...stick, role: "drawn.stick", length }] });
  assert.deepEqual(sawList([drawn(20.000005 - 4e-15), drawn(20.000005 + 4e-15)]).members.flatMap((m) => m.rows.map((r) => r.qty)), [2]);
});
