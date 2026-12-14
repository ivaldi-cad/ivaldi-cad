// A door pair with no centre member (DECISIONS 2026-12-10 "Client A 8" and 2026-12-11 "Client A tower: pair catch and flange"):
// "door": { "pair": "flange" }. The two doors meet 1/8 apart at the opening's centre, as Client A's fireplace tower
// (goldens/cabinets/client_a_tower.json: Door L 4.75 to 20.9375, Door R 21.0625 to 37.25 over a 32 opening at 5 to 37), each 1/4
// over its outer stile (R9). The left door carries the flange, 1/8 x 1 laser cut from 1/8 plate, welded 3/8 onto its back so a
// full 1/2 laps behind the right door past the 1/8 gap (DECISIONS 2026-12-11 "Client A tower flange: lap, cut, catch"), from 1/4
// above the opening's bottom to 3/4 under its top, so the right door opens first. Both magnets close on his shared 2-1/2 x 1-1/4
// 11 ga tab under the rail at the top of the opening, a steel shelf behind it or not. A pair on its centre tube (pair: true) stays the
// default way (Client B kitchen 4). Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, consoleCase, worldBox, type ItemPart, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const wood = { top_wood: "ebony oak butcher block 1.5", side_panels: "wood", panel_wood: "ebony oak 3/4", back: "closed" };
/** Client A's tower as the builder makes it: one 32 bay in a 42 case (opening x 5 to 37, z 4 to 93.5). */
const TOWER = { W: 42, D: 24, H: 96, ...wood, shelf: "wood", shelves: [17.25], bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 88 }] } }] };
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => caseGoods.build(p), (e: unknown) => e instanceof Refusal && re.test((e as Error).message), String(re));
const r4 = (b: readonly number[]) => b.map((x) => +x.toFixed(4));
const solids = (ps: Part[], re: RegExp) => ps.filter((p) => p.shape !== "item" && re.test(p.role)).map((p) => r4(worldBox(p as Exclude<Part, ItemPart>)));
const span = (ps: Part[], re: RegExp) => {
  const bs = solids(ps, re);
  return [Math.min(...bs.map((b) => b[0]!)), Math.max(...bs.map((b) => b[1]!)), Math.min(...bs.map((b) => b[2]!)), Math.max(...bs.map((b) => b[3]!)), Math.min(...bs.map((b) => b[4]!)), Math.max(...bs.map((b) => b[5]!))];
};
const bodies = (ps: Part[], role: string) => ps.filter((p): p is ItemPart => p.shape === "item" && p.role === role).flatMap((p) => (p.bodies ?? []).map((b) => r4(b.box)));

test("Client A's tower pair: his door boxes across and deep, meeting 1/8 apart, no centre tube", () => {
  const b = caseGoods.build(structuredClone(TOWER));
  assert.deepEqual(solids(b.parts, /^face\.centre\./), []);
  // His Door L 4.75 to 20.9375 and Door R 21.0625 to 37.25, both y 1 to 2; ours 1/4 over the opening top and bottom (R9).
  assert.deepEqual(span(b.parts, /^door\.L\.tube\./), [4.75, 20.9375, 1, 2, 3.75, 93.75]);
  assert.deepEqual(span(b.parts, /^door\.R\.tube\./), [21.0625, 37.25, 1, 2, 3.75, 93.75]);
  // His tube lengths, 16.188 across (his names round to 3 places; the house names give 16.1875).
  assert.ok(b.parts.some((p) => p.name === "1x1 Tube - Door L Bottom 16.1875 LP"));
  assert.ok(b.parts.some((p) => p.name === "1x1 Tube - Door R Top 16.1875 LP"));
});

test("the left door carries a 1/8 x 1 flange: 3/8 on its back, lapping a full 1/2 behind the right door, 1/4 over the opening's bottom to 3/4 under its top", () => {
  const b = caseGoods.build(structuredClone(TOWER));
  const fl = b.parts.filter((p) => /flange/.test(p.role));
  assert.deepEqual(fl.map((p) => p.role), ["door.L.flange"]);
  const f = fl[0]!;
  // Laser cut from 1/8 plate (Dave: "that flange is cut from 1/8\" steel"): a 1/8 strap's 58 blank is shorter than a door.
  assert.equal(f.name, "1/8 Flange 1x88.5 - Door L");
  assert.equal(f.shape, "sheet");
  assert.equal(f.shape === "sheet" ? `${f.stock} ${f.laser} ${f.w}x${f.h}` : "", "plate 1/8 Door Flange 1x88.5");
  assert.equal(f.process, "laser");
  assert.equal(f.assembly, "Doors");
  // Welded steel on the door: finished like its tube.
  assert.equal((f as { finish: string }).finish, (b.parts.find((p) => p.role === "door.L.tube.left") as { finish: string }).finish);
  // Door L's edge at 20.9375: 3/8 on it, the 1/8 gap, then a full 1/2 behind Door R (21.0625 to 21.5625).
  assert.deepEqual(solids(b.parts, /^door\.L\.flange$/), [[20.5625, 21.5625, 2, 2.125, 4.25, 92.75]]);
  assert.match(b.notes.join("\n"), /Bay 1: a pair of doors meeting 1\/8 apart with no centre member; a 1\/8 x 1 flange welded 3\/8 onto the back of Door L laps a full 1\/2 behind Door R, so Door R opens first/);
});

test("both magnets on the top tube close on his shared 2-1/2 x 1-1/4 tab under the rail; no tab on a stile", () => {
  const b = caseGoods.build(structuredClone(TOWER));
  // His magnets: on the latch tubes' centre lines at the top tube's height, on the doors' backs.
  assert.deepEqual(bodies(b.parts, "door.L.magnet"), [[20.1875, 20.6875, 2, 2.125, 93, 93.5]]);
  assert.deepEqual(bodies(b.parts, "door.R.magnet"), [[21.3125, 21.8125, 2, 2.125, 93, 93.5]]);
  const tabs = b.parts.filter((p) => /\.tab$/.test(p.role));
  assert.deepEqual(tabs.map((p) => p.role), ["door.L-R.tab"]);
  assert.equal(tabs[0]!.name, "11ga Magnet Tab 2.5x1.25 under the Rail (both doors) - Door L and R");
  assert.equal(tabs[0]!.shape === "sheet" ? tabs[0]!.laser : "", "Pair Magnet Tab");
  // His tab: x 19.75 to 22.25, 1/8 behind the doors, 1-1/4 down from the rail.
  assert.deepEqual(solids(b.parts, /^door\.L-R\.tab$/), [[19.75, 22.25, 2.125, 2.2446, 92.25, 93.5]]);
});

test("a pair on its centre tube is still the default way (Client B kitchen 4)", () => {
  const b = caseGoods.build({ ...structuredClone(TOWER), bays: [{ w: 32, door: { pair: true, boxes: [{ fill: "mesh", h: 88 }] } }] });
  assert.equal(solids(b.parts, /^face\.centre\.1$/).length, 1);
  assert.equal(b.parts.filter((p) => /flange/.test(p.role)).length, 0);
});

test("misuse of the flange pair is refused in plain words", () => {
  const door = (d: Record<string, unknown>) => ({ ...structuredClone(TOWER), bays: [{ w: 32, door: d }] });
  refuses(door({ pair: "flang" }), /The door on bay 1: "pair" is true \(two doors on a centre tube\), "flange" \(two doors meeting 1\/8 apart, a flange on the left door's back, no centre member\) or left out\./);
  refuses(door({ pair: "flange", hinge: "R" }), /The door on bay 1: a pair hinges on its outer stiles, and the left door carries the flange: leave "hinge" out\./);
  refuses(door({ hinge: "L", flange: true }), /The door on bay 1 has no setting called "flange"/);
  // Only where one door would be over 30 (R58), as a pair on its centre tube.
  refuses({ ...structuredClone(TOWER), W: 38, bays: [{ w: 28, door: { pair: "flange" } }] }, /Bay 1: one door would be 28-1\/2" wide, inside the 30" a single door may be \(R58\)/);
  // Each door over 30 (R58): split the bay.
  refuses({ ...structuredClone(TOWER), W: 72, bays: [{ w: 62, door: { pair: "flange" } }] }, /Bay 1: each door of the pair would be 31-3\/16" wide, over the 30" a door may be \(R58\): split the bay\./);
});

test("over a steel shelf a flange pair still catches on the shared tab, not on the shelf (Dave, 2026-12-11, \"Shared tab, as Client A\")", () => {
  const b = caseGoods.build({ ...structuredClone(TOWER), shelf: "steel" });
  assert.deepEqual(bodies(b.parts, "door.L.magnet"), [[20.1875, 20.6875, 2, 2.125, 93, 93.5]]);
  assert.deepEqual(bodies(b.parts, "door.R.magnet"), [[21.3125, 21.8125, 2, 2.125, 93, 93.5]]);
  assert.deepEqual(b.parts.filter((p) => /\.tab$/.test(p.role)).map((p) => p.role), ["door.L-R.tab"]);
  assert.equal(b.parts.filter((p) => /^shelf\./.test(p.role)).length, 1);
});

test("the console builds the flange pair too, and its customer sheet counts two doors", () => {
  const p = { W: 54, D: 24, H: 36, side_panels: "hrpo", back: "closed", dividers: false, bays: [{ w: 44, door: { pair: "flange", boxes: [{ fill: "hrpo", h: 28 }] } }] };
  const b = consoleCase.build(p);
  assert.deepEqual(span(b.parts, /^door\.L\.tube\./).slice(0, 2), [4.75, 26.9375]);
  assert.deepEqual(span(b.parts, /^door\.R\.tube\./).slice(0, 2), [27.0625, 49.25]);
  assert.match(consoleCase.customer(p).spec.join("\n"), /^2 doors, each a steel panel\.$/m);
});
