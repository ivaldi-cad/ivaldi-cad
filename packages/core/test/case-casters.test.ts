// A case on casters (DECISIONS 2026-12-10, Client B kitchen 9: "No toe on casters (R56 lifts it)"; design-standards R56: "Casters:
// locking on all four, plate mount, on 1/4" steel mount plates (R57)", the WBD WEIBIDA 3" plate swivel caster for islands and
// heavy pieces). Placed as Client B's island v5 draws them: a 1/4 x 3 x 3 mount plate centred under each leg (his laser
// file "Caster Mount Plate 3 x 3 - 1-4in - QTY 4"), the caster under it reaching the floor (the house's Casters Rev1 part in his
// file, 3.955 floor to its top plate), the legs and bottom rails starting on the plates: no toe. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, consoleCase, worldBox, type ItemPart, type Part, type SheetPart } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const CASE = { W: 72, D: 30, H: 36, casters: "weibida", side_panels: "hrpo", back: "closed", bays: [{ w: 62 }] };
const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}`);
  return worldBox(p as Exclude<Part, ItemPart>).map((x) => +x.toFixed(4));
};
const refused = (params: Record<string, unknown>, words: RegExp) =>
  assert.throws(() => consoleCase.build(params), (e: unknown) => e instanceof Refusal && words.test(e.message), JSON.stringify(params));

test("on casters: the legs and bottom rails start on the plates, 4.205 up; no toe, no leg plugs", () => {
  const ps = consoleCase.build(CASE).parts;
  assert.deepEqual(box(ps, "frame.leg.FL"), [1, 3, 1, 3, 4.205, 34.5]);
  assert.equal(ps.find((p) => p.role === "frame.leg.BR")!.name, "2x2 Leg BR 30.295");
  assert.deepEqual(box(ps, "face.rail.bottom"), [3, 69, 2, 3, 4.205, 6.205]);
  assert.deepEqual(box(ps, "back.rail.bottom"), [3, 69, 27, 28, 4.205, 6.205]);
  assert.deepEqual(box(ps, "side.rail.L.bottom"), [1, 3, 3, 27, 4.205, 6.205]);
  // The bays open from the bottom rails' top, 6.205, to the top rail, 33.5 (his island's 27.295 stiles).
  assert.deepEqual(box(ps, "face.stile.L"), [3, 5, 2, 3, 6.205, 33.5]);
  assert.equal(ps.find((p) => p.role === "leg-plugs"), undefined);
});

test("a 1/4 x 3 x 3 mount plate centred under each leg, and a locking WEIBIDA caster under each plate, to the floor", () => {
  const ps = consoleCase.build(CASE).parts;
  const plates = ps.filter((p) => p.role.startsWith("caster.plate."));
  assert.deepEqual(plates.map((p) => p.name), ["FL", "FR", "BL", "BR"].map((k) => `1/4 Caster Mount Plate 3x3 ${k}`));
  assert.deepEqual(box(ps, "caster.plate.FL"), [0.5, 3.5, 0.5, 3.5, 3.955, 4.205]);
  assert.deepEqual(box(ps, "caster.plate.BR"), [68.5, 71.5, 26.5, 29.5, 3.955, 4.205]);
  const pl = plates[0] as SheetPart;
  assert.equal(pl.stock, "plate 1/4");
  assert.equal(pl.process, "laser");
  assert.deepEqual([pl.w, pl.h, pl.holes.length], [3, 3, 0]);
  const casters = ps.filter((p): p is ItemPart => p.shape === "item" && /^caster\.[FB][LR]$/.test(p.role));
  assert.equal(casters.length, 4);
  for (const c of casters) {
    assert.equal(c.stock, "caster weibida 3");
    assert.equal(c.qty, 1);
    assert.equal(c.orderedBy, "Brandon");
  }
  const bl = casters.find((c) => c.role === "caster.BL")!;
  assert.match(bl.name, /WEIBIDA 3in plate swivel caster, locking/);
  assert.deepEqual(bl.bodies!.map((b) => `${b.name} ${b.what} ${b.box.map((x) => +x.toFixed(4)).join(",")}`), ["WEIBIDA 3in Locking Plate Caster - BL caster 0.5,3.5,26.5,29.5,0,3.955"]);
});

test("the notes say it rolls: 4 locking casters on 1/4 plates, no toe", () => {
  const { notes } = consoleCase.build(CASE);
  assert.ok(notes.some((n) => /^On 4 locking casters \(R56/.test(n) && /1\/4 x 3 x 3 mount plate/.test(n) && /no toe/.test(n)), notes.join("\n"));
});

test("refused in plain words: a caster the house docs give no height for, a caster not named, and casters with hang, an upper, standing or no_toe", () => {
  refused({ ...CASE, casters: "shepherd" }, /Shepherd.*height.*Kyle/);
  refused({ ...CASE, casters: true }, /"casters" is "weibida"/);
  refused({ ...CASE, hang: true }, /on casters stands on the floor/);
  refused({ ...CASE, kitchen: "upper" }, /on casters stands on the floor/);
  refused({ ...CASE, standing: true }, /on casters stands on the floor/);
  refused({ ...CASE, no_toe: true }, /no toe already/);
  // Too low once the casters lift it: a frame needs 1 between its rails, above the 4.205 the casters and plates take.
  refused({ ...CASE, H: 9 }, /at least 9-3\/4" tall on casters/);
});

test("a bar with an appliance on the room floor is not decided on casters", () => {
  const BAR = { W: 72, D: 24, H: 36, casters: "weibida", side_panels: "hrpo", back: "closed", dividers: true,
    bays: [{ w: 18.5, appliance: { kind: "fridge", w: 15.75, h: 33.5, on_floor: true } }, { w: 41.5, door: { pair: true } }] };
  assert.throws(() => bar.build(BAR), (e: unknown) => e instanceof Refusal && /on the room floor.*casters/.test(e.message));
});
