// The house checks on a backer with cord holes and a cable slot by position (DECISIONS 2026-12-10, "Client A 15: cord holes"):
// Client A's stacked tower with his seven 2" holes and his 15 x 5 slot behind the receiver. R57's backer check takes a cord hole of
// any size over 3/16 and a slot, each wholly on the backer, clear of the back frame (touching a member is allowed: his holes at
// x 6 and 36 touch the stiles) and clear of the screw holes and each other. Every check passes or does not apply; none skips;
// a slot moved onto a back stile, or a hole run into the slot, is caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, intentOf, type Part, type SheetPart } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const wood = { top_wood: "ebony oak butcher block 1.5", side_panels: "wood", panel_wood: "ebony oak 3/4", back: "closed" };
const TOWER = { W: 42, D: 24, H: 96, ...wood, shelf: "wood", shelves: [17.25], stack: { mid: 30, shelves: [31.75, 43.5, 69.5, 82] },
  bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.5 }] } }],
  cord_holes: [{ x: 6, z: 7 }, { x: 36, z: 7 }, ...[18.75, 33.25, 45, 71, 83.5].map((z) => ({ x: 21, z }))],
  slots: [{ x: 21, z: 7, w: 15, h: 5, about: "behind the receiver" }] };
const run = (parts: Part[]) => runChecks(parts, intentOf({ template: caseGoods.ID, params: TOWER }));
const r57 = (cs: ReturnType<typeof run>) => cs.find((c) => c.rule === "R57" && /^Backer/.test(c.name))!;
const NAME = "16ga Backer 33.5x91 (20 screw holes, 7 x 2in cord holes, 15x5 cable slot behind the receiver)";
const edit = (f: (p: SheetPart) => SheetPart) => caseGoods.build(structuredClone(TOWER)).parts.map((p) => p.role === "back.backer" && p.shape === "sheet" ? f(p) : p);

test("Client A's stacked tower with his cord holes and slot: every check passes or does not apply; nothing skips", () => {
  const cs = run(caseGoods.build(structuredClone(TOWER)).parts);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.equal(r57(cs).state, "PASS");
  assert.equal(r57(cs).measured, "1 backer, 33-1/2 x 91 on a 32 x 89-1/2 opening; 20 screw holes, 7 cord holes, 1 slot");
});

test("caught: the slot moved onto the left back stile (and so into the cord hole beside it)", () => {
  const parts = edit((p) => ({ ...p, slots: p.slots!.map((s) => ({ ...s, x: s.x - 9 })) }));
  const c = r57(run(parts));
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, [
    `${NAME}: the 2" cord hole at x 6, z 7 and the 15x5 slot at x 12, z 7 run into each other`,
    `${NAME}: the 15x5 slot at x 12, z 7 cuts into 2x1 Back Stile L 26`,
  ]);
});

test("caught: a cord hole off the backer, and one run into a screw hole", () => {
  const parts = edit((p) => ({ ...p, holes: [...p.holes, { x: 16.75, y: 90.5, d: 2 }, { x: 1.1, y: 13.75, d: 2 }] }));
  const c = r57(run(parts));
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, [
    `${NAME}: the 2" cord hole at x 21, z 93.75 is not wholly on the backer`,
    `${NAME}: the 2" cord hole at x 5.35, z 17 runs into a 3/16 screw hole at x 4.5, z 17`,
    `${NAME}: the 2" cord hole at x 21, z 93.75 cuts into 1x1 Back Top Rail 36`,
    `${NAME}: the 2" cord hole at x 5.35, z 17 cuts into 2x1 Back Stile L 26`,
  ]);
});

test("a cord hole of a size the job lists passes; one of a size it does not list is caught", () => {
  const params = { ...TOWER, cord_holes: [{ x: 21, z: 18.75, d: 2.5 }, { x: 21, z: 45 }] };
  const cs = runChecks(caseGoods.build(structuredClone(params)).parts, intentOf({ template: caseGoods.ID, params }));
  assert.equal(r57(cs).state, "PASS");
  assert.equal(r57(cs).measured, "1 backer, 33-1/2 x 91 on a 32 x 89-1/2 opening; 20 screw holes, 2 cord holes, 1 slot");
  const odd = r57(run(edit((p) => ({ ...p, holes: [...p.holes, { x: 16.75, y: 60, d: 1.5 }] }))));
  assert.equal(odd.state, "FAIL");
  assert.deepEqual(odd.parts, [`${NAME}: 1 holes neither 3/16 screw holes nor 2 cord holes`]);
});
