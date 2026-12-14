// The house checks on a door pair with no centre member (DECISIONS 2026-12-10 "Client A 8", 2026-12-11 "Client A tower: pair
// catch and flange"): the doors meet 1/8 apart at the opening's centre, so that edge has no stile for R9's 1/4 overlap; the
// flange on the left door's back closes the gap instead, from 1/4 over the opening's bottom to 3/4 under its top. Both magnets
// close on one shared tab welded under the rail (R59), and the left door swings with the right one open, since its flange laps
// behind it (R68). Every check passes or does not apply; none skips; a missing or short flange is caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, intentOf, type Part } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const wood = { top_wood: "ebony oak butcher block 1.5", side_panels: "wood", panel_wood: "ebony oak 3/4", back: "closed" };
const TOWER = { W: 42, D: 24, H: 96, ...wood, shelf: "wood", shelves: [17.25], bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 88 }] } }] };
const run = (parts: Part[]) => runChecks(parts, intentOf({ template: caseGoods.ID, params: TOWER }));
const at = (cs: ReturnType<typeof run>, rule: string, re: RegExp) => cs.find((c) => c.rule === rule && re.test(c.name))!;

test("Client A's tower pair with a flange: every check passes or does not apply; nothing skips", () => {
  const cs = run(caseGoods.build(structuredClone(TOWER)).parts);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.equal(at(cs, "R9", /^Doors/).measured, "2 of 2 doors; overlaps 0.250; 1 pair meeting 0.125 apart with a flange behind them");
  assert.equal(at(cs, "R10", /Reveal/).measured, "2 of 2 door edges beside a leg at 1.750");
  assert.equal(at(cs, "R59", /catch/).measured, "2 of 2 doors with a magnet closing on a tab or a shelf");
  assert.equal(at(cs, "R68", /travel/).state, "PASS");
});

test("caught: a pair meeting with no centre member and no flange", () => {
  const parts = caseGoods.build(structuredClone(TOWER)).parts.filter((p) => p.role !== "door.L.flange");
  const r9 = at(run(parts), "R9", /^Doors/);
  assert.equal(r9.state, "FAIL");
  assert.deepEqual(r9.parts, ["Door L and Door R: meet 0.125 apart with no centre member and no flange behind them"]);
});

test("caught: a flange stopping short of 3/4 under the opening's top", () => {
  // Cut 2 short: the laser part's height runs up the door from its bottom edge.
  const parts = caseGoods.build(structuredClone(TOWER)).parts.map((p) => p.role === "door.L.flange" && p.shape === "sheet" ? { ...p, h: p.h - 2 } : p);
  const r9 = at(run(parts), "R9", /^Doors/);
  assert.equal(r9.state, "FAIL");
  assert.deepEqual(r9.parts, ["1/8 Flange 1x88.5 - Door L: z 4.250 to 90.750; wanted 4.250 to 92.750 (1/4 over the opening's bottom, 3/4 under its top), on one door's back and lapping the other a full 0.500"]);
});

test("caught: a flange lapping the right door only 3/8 (welded 1/2 on the left)", () => {
  const parts = caseGoods.build(structuredClone(TOWER)).parts.map((p) => p.role === "door.L.flange" && p.shape === "sheet" ? { ...p, place: { ...p.place, o: [p.place.o[0] - 0.125, p.place.o[1], p.place.o[2]] as [number, number, number] } } : p);
  const r9 = at(run(parts), "R9", /^Doors/);
  assert.equal(r9.state, "FAIL");
  assert.deepEqual(r9.parts, ["1/8 Flange 1x88.5 - Door L: laps the other door 0.375; wanted 0.500 (DECISIONS 2026-12-11)"]);
});

test("a flange pair over a steel shelf (Dave, 2026-12-11, \"Shared tab, as Client A\"): every check passes or does not apply; nothing skips", () => {
  const params = { ...TOWER, shelf: "steel" };
  const cs = runChecks(caseGoods.build(structuredClone(params)).parts, intentOf({ template: caseGoods.ID, params }));
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.equal(at(cs, "R59", /catch/).measured, "2 of 2 doors with a magnet closing on a tab or a shelf");
});

test("caught: the shared tab left off", () => {
  const parts = caseGoods.build(structuredClone(TOWER)).parts.filter((p) => p.role !== "door.L-R.tab");
  const r59 = at(run(parts), "R59", /catch/);
  assert.equal(r59.state, "FAIL");
  assert.deepEqual(r59.parts, ["Door L: nothing for the magnet to close on", "Door R: nothing for the magnet to close on"]);
});
