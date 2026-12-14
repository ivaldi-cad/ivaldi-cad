// A drawer row across the top of a case (Client A 3, DECISIONS 2026-12-10): its drawers are measured like a bay's (R9, R16, R53),
// the floors and shelves below its 2x1 rail are not under its drawers (R42), and it is the top drawer of every column (R37).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf, type Part } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const T16 = 0.0598;
const B = { W: 96, D: 25, H: 37.5, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
  dividers: [3, 4], drawer_row: { face: 6.5, drawers: 2 },
  bays: [ { w: 14, door: { hinge: "L" }, shelves: [15.5 + T16] }, { w: 14, door: { hinge: "R" }, shelves: [15.5 + T16] }, { w: 22, drawers: { faces: [10.5, 12.5] } },
    { w: 14, door: { hinge: "L" }, shelves: [15.5 + T16] }, { w: 14, door: { hinge: "R" }, shelves: [15.5 + T16] } ] };
const check = (ps: Part[]) => runChecks(ps, intentOf({ template: consoleCase.ID, params: B }));
const named = (ps: Part[], name: string) => check(ps).find((c) => c.name === name)!;

test("a base with a drawer row: every check passes or does not apply; nothing skips; the row's drawers are measured", () => {
  const cs = check(consoleCase.build(B).parts);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.match(cs.find((c) => c.rule === "R9" && /Drawer faces/.test(c.name))!.measured, /^4 of 4 drawer faces/);
  assert.equal(cs.find((c) => c.rule === "R37")!.measured, "bay 3: 6-1/2 (the drawer row), 10-1/2, 12-1/2 top to bottom; the drawer row: 6-1/2, 6-1/2");
});

test("caught: with the row's rail taken away, the floors stand under the row's drawers (R42)", () => {
  const ps = consoleCase.build(B).parts.filter((p) => p.role !== "face.rail.drawerrow");
  const c = named(ps, "Floor and dividers fit the case");
  assert.equal(c.state, "FAIL");
  assert.ok(c.parts!.some((x) => /under the drawers in Drawer Long L/.test(x)), c.parts!.join("\n"));
});

test("caught: a stack under the row whose top drawer is shorter than the row's (R37, not graduated)", () => {
  const bad = { ...B, drawer_row: { face: 7.5, drawers: 2 }, bays: B.bays.map((b, i) => i === 2 ? { w: 22, drawers: { faces: [6.5, 15.5] } } : b) };
  const c = runChecks(consoleCase.build(bad).parts, intentOf({ template: consoleCase.ID, params: bad })).find((x) => x.rule === "R37")!;
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["bay 3: 7-1/2 (the drawer row), 6-1/2, 15-1/2 top to bottom, not graduated (shortest on top)"]);
});

// R57: the backer's screw holes run "along the perimeter, plus any back mid rail" (the fault found 11 Dec, client-a-differences.md
// base group 4: Brandon's r3 has a row of 7 along the drawer row's back rail at z 28, ours had none). The row taken out is caught.
test("the backer: a row of 7 screw holes along the drawer row's back rail (27 in all, Brandon's r3); the row taken out is caught (R57)", () => {
  const r57 = (ps: Part[]) => check(ps).find((c) => c.rule === "R57" && /^Backer/.test(c.name))!;
  const ok = r57(consoleCase.build(B).parts);
  assert.equal(ok.state, "PASS");
  assert.equal(ok.measured, "1 backer, 87-1/2 x 32-1/2 on a 86 x 31 opening; 27 screw holes, 0 cord holes");
  const ps = consoleCase.build(B).parts.map((p) => p.role === "back.backer" && p.shape === "sheet" ? { ...p, holes: p.holes.filter((h) => Math.abs(h.y - 24.75) > 1e-6) } : p);
  const bad = r57(ps);
  assert.equal(bad.state, "FAIL");
  // The edges then lose their holes at the rail too, 19-3/4 apart.
  assert.deepEqual(bad.parts, ["left", "right"].map((s) => `16ga Backer 87.5x32.5 (27 screw holes): ${s} edge holes at 0.250, 12.500, 32.250, wanted 1/4 in from each corner and at most 16 apart`)
    .concat(["16ga Backer 87.5x32.5 (27 screw holes): 2x1 Back Drawer Rail (under the drawer row) 86 holes at none, wanted 1/4 in from each corner and at most 16 apart"]));
});
