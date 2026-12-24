// Tall dressers' split sides (dressers-and-nightstands.md: "tall dressers use two stacked side panels per side (split at a mid
// rail)"; earlier and showroom tall dresser prints draw it as a 2x2 side rail centred in the side opening with two equal
// panels, 22-3/4 each in their 47-1/2). Dave's pick 5, provisional, 9 Dec night: build the mid rail from the drawing, an
// option that is off unless the design asks for it (prep question 11a).
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, consoleCase, intentOf, Refusal } from "../src/index.ts";

// The house tall dresser, 36 x 18 x 55: the drawn faces (7, 7, 7, 8-1/2, 12-1/2) add up to 42 and the opening takes 47, so
// Dave picked on 10 Dec to grow them under the house 1x1 rails, shortest on top: 7, 7-1/2, 8-1/2, 10, 14.
const TALL = { W: 36, D: 18, H: 55, side_panels: "wood", back: "closed", bays: [{ w: 26, drawers: { faces: [7, 7.5, 8.5, 10, 14] } }] };
const build = (p: Record<string, unknown>) => caseGoods.build(p);
const box = (p: { place: { o: number[] } }) => p.place.o;

test("without side_split a case's sides are one panel, exactly as before", () => {
  const a = build(TALL).parts.map((p) => p.name);
  const b = build({ ...TALL, side_split: false }).parts.map((p) => p.name);
  assert.deepEqual(b, a);
  assert.equal(a.filter((n) => /Side L Lower|Side L Upper|Mid Rail/.test(n)).length, 0);
});

test("side_split: a 2x2 mid rail centred in each side's opening, and two equal panels, each framed and strapped", () => {
  const b = build({ ...TALL, side_split: true });
  const mids = b.parts.filter((p) => /^side\.rail\.(L|R)\.mid$/.test(p.role));
  assert.deepEqual(mids.map((p) => p.name), ["2x2 Side L Mid Rail 12", "2x2 Side R Mid Rail 12"]);
  for (const m of mids) assert.equal(m.stock, "tube 2x2 16ga");
  // The side opening runs 4 to 52-1/2 (48-1/2); the rail sits at 27-1/4 to 29-1/4, each panel opening 23-1/4.
  const plain = build(TALL);
  const one = plain.parts.filter((p) => p.role.startsWith("sidepanel.L."));
  const two = b.parts.filter((p) => p.role.startsWith("sidepanel.L."));
  assert.ok(two.some((p) => /Side L Lower/.test(p.name)) && two.some((p) => /Side L Upper/.test(p.name)), two.map((p) => p.name).join("; "));
  assert.equal(two.length, 2 * one.length, "each half is a whole side panel: frame, boards and straps");
  assert.ok(b.notes.some((n) => /split at a 2x2 mid rail at 27-1\/4 to 29-1\/4: two panel openings 23-1\/4 tall each/.test(n)), b.notes.join("\n"));
  void box;
});

test("a split side passes every house check, and its parts do not run into each other", async () => {
  const { runChecks } = await import("../../geom/src/index.ts");
  const p = { ...TALL, side_split: true };
  const checks = runChecks(consoleCase.build(p).parts, intentOf({ template: consoleCase.ID, params: p }));
  assert.deepEqual(checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}`), []);
});

test("side_split refuses what it cannot build, in plain words", () => {
  assert.throws(() => build({ ...TALL, side_split: "yes" }), (e: unknown) => e instanceof Refusal && /"side_split" is true or false/.test(e.message));
  assert.throws(() => build({ ...TALL, H: 15, bays: [{ w: 26 }], side_split: true }),
    (e: unknown) => e instanceof Refusal && /too low to split/.test(e.message));
});

test("a split side with its mid rail taken away fails R34", async () => {
  const { runChecks } = await import("../../geom/src/index.ts");
  const p = { ...TALL, side_split: true };
  const parts = consoleCase.build(p).parts.filter((x) => x.role !== "side.rail.L.mid");
  const r34 = runChecks(parts, intentOf({ template: consoleCase.ID, params: p })).find((c) => c.rule === "R34")!;
  assert.equal(r34.state, "FAIL");
  assert.deepEqual(r34.parts, ["side L: split, but no mid rail between its panels"]);
});
