// A framed back where the back is seen (DECISIONS 2026-12-10, Client B kitchen 8: "a framed back where the back is seen (islands),
// the R57 backer otherwise"; "a framed back like the sides"). Each opening of the back frame, between its stiles and rails, takes
// one angle frame filled as the side panels are (wood boards, mesh, or 16 ga HRPO on two straps), sized by R43 (angle OD - 5/8)
// with R36's straps; the angle's flange flush with the back frame's back face, as a side panel's sits in its side (Client B
// Client B's island v5: three framed HRPO back panels, his "Back 1" to "Back 3"). No backer. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type ItemPart, type Part, type SheetPart } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const door = (hinge: string) => ({ hinge, boxes: [{ fill: "hrpo", h: 28 }] });
const CASE = { W: 72, D: 30, H: 36, side_panels: "hrpo", back: "framed", dividers: true,
  bays: [{ w: 18, door: door("L") }, { w: 22, door: door("L") }, { w: 18, door: door("R") }] };
const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}`);
  return worldBox(p as Exclude<Part, ItemPart>).map((x) => +x.toFixed(4));
};
const refused = (params: Record<string, unknown>, words: RegExp) =>
  assert.throws(() => consoleCase.build(params), (e: unknown) => e instanceof Refusal && words.test(e.message), JSON.stringify(params));

test("a framed back: one angle frame in each back opening, between the back stiles and rails, flush with the frame's back face", () => {
  const ps = consoleCase.build(CASE).parts;
  // Bay 1 is 5 to 23 between the end stile and stile 2; the back frame is y 27 to 28, its rails' opening 4 to 33-1/2.
  assert.deepEqual(box(ps, "backpanel.L.frame.bottom"), [5, 23, 27, 28, 4, 5]);
  assert.deepEqual(box(ps, "backpanel.L.frame.top"), [5, 23, 27, 28, 32.5, 33.5]);
  assert.deepEqual(box(ps, "backpanel.L.frame.left"), [5, 6, 27, 28, 4, 33.5]);
  assert.deepEqual(box(ps, "backpanel.C.frame.right"), [46, 47, 27, 28, 4, 33.5]);
  assert.deepEqual(box(ps, "backpanel.R.frame.left"), [49, 50, 27, 28, 4, 33.5]);
  assert.deepEqual(["bottom", "top", "left", "right"].map((k) => ps.find((p) => p.role === `backpanel.C.frame.${k}`)!.name),
    ["1x1x1/8 Angle - Back C Bottom 22 LP", "1x1x1/8 Angle - Back C Top 22 LP", "1x1x1/8 Angle - Back C Left 29.5 LP", "1x1x1/8 Angle - Back C Right 29.5 LP"]);
});

test("each back panel as the sides: 16 ga HRPO at angle OD - 5/8 behind the flange, on two straps OD - 3/8 (R43, R36)", () => {
  const ps = consoleCase.build(CASE).parts;
  const hp = ps.find((p) => p.role === "backpanel.L.hrpo") as SheetPart;
  assert.equal(hp.name, "16ga HRPO Panel - Back L 17.375x28.875");
  assert.equal(hp.laser, "Back panel");
  assert.deepEqual(box(ps, "backpanel.L.hrpo"), [5.3125, 22.6875, 27.8152, 27.875, 4.3125, 33.1875]);
  assert.equal(ps.find((p) => p.role === "backpanel.C.hrpo")!.name, "16ga HRPO Panel - Back C 21.375x28.875");
  assert.deepEqual(["bottom", "top"].map((k) => ps.find((p) => p.role === `backpanel.L.strap.${k}`)!.name), ["1/8x1.5 Strap Bottom - Back L 17.625", "1/8x1.5 Strap Top - Back L 17.625"]);
  assert.deepEqual(box(ps, "backpanel.L.strap.bottom"), [5.1875, 22.8125, 27.6902, 27.8152, 4.3125, 5.8125]);
});

test("no backer and no backer screws behind a framed back; the notes and the customer's say so", () => {
  const b = consoleCase.build(CASE);
  assert.equal(b.parts.some((p) => p.role === "back.backer" || p.role === "backer-screws"), false);
  assert.ok(b.notes.some((n) => /framed back: 3 panels of 16 ga HRPO like the sides/.test(n)), b.notes.join("\n"));
  const { spec } = consoleCase.customer(CASE);
  assert.ok(spec.some((s) => s === "Steel panel sides; steel panel back, framed like the sides."), spec.join("\n"));
});

test("a framed back of wood boards or mesh, as the sides", () => {
  const wood = consoleCase.build({ ...CASE, side_panels: "wood" }).parts;
  assert.ok(wood.some((p) => p.role === "backpanel.R.plank.1" && p.name.startsWith("Walnut Plank 3/4 - Back R ")));
  const mesh = consoleCase.build({ ...CASE, side_panels: "mesh" }).parts;
  assert.ok(mesh.some((p) => p.role === "backpanel.C.mesh"));
  assert.equal(mesh.some((p) => p.role.startsWith("backpanel.C.strap.")), false);
});

test("refused in plain words: cord holes and slots (cut in a backer), a case that hangs, a drawer row or a stacked case", () => {
  refused({ ...CASE, bays: [{ ...CASE.bays[0], cord_hole: true }, CASE.bays[1], CASE.bays[2]] }, /cut in the backer.*framed/);
  refused({ ...CASE, cord_holes: [{ x: 14, z: 10 }] }, /cut in the backer.*framed/);
  refused({ ...CASE, kitchen: "upper", H: 37.5, D: 23 }, /framed back.*hangs/);
  refused({ ...CASE, drawer_row: { face: 7, drawers: 2 } }, /framed back.*drawer row.*not decided/);
  refused({ ...CASE, dividers: false, bays: [{ w: 62, door: { pair: true, boxes: [{ fill: "hrpo", h: 22 }] } }], stack: { mid: 24, shelves: [30] } }, /framed back.*stacked.*not decided/);
  refused({ ...CASE, back: "glass" }, /"back": "closed", "open" or "framed"/);
});
