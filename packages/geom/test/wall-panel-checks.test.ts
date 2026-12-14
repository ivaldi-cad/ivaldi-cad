// The wall panel (wall.panel@1) through every house check, hung on the wall (case-goods-common.md
// "Wall-hung framed panel"): R43, R36 and R48a measured on its angle frame, wood and straps; R67 does
// not apply to a wall-hung piece. Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { wallPanel, type Part } from "@gerarden-cad/core";
import { failed, runChecks } from "../src/index.ts";

const CLIENT_C = { W: 32, H: 32, label: "Dart Panel", finish: "black-matte" };
const shift = (p: Part, d: [number, number, number]): Part => "place" in p ? { ...p, place: { ...p.place, o: [p.place.o[0] + d[0], p.place.o[1] + d[1], p.place.o[2] + d[2]] } } as Part : p;

test("every house check passes on the panel, hung on the wall (R67 does not apply), with R43, R36 and R48a measured", () => {
  for (const p of [CLIENT_C, { W: 48, H: 30 }, { W: 24, H: 60 }]) {
    const cs = runChecks(wallPanel.build(p).parts, { template: wallPanel.ID, wallHung: true });
    assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).slice(0, 3).join("; ")}`), [], JSON.stringify(p));
    for (const r of ["R43", "R36", "R48a"]) assert.equal(cs.find((c) => c.rule === r)!.state, "PASS", `${r} ${JSON.stringify(p)}`);
    assert.equal(cs.find((c) => c.rule === "R67")!.state, "N/A");
  }
});


test("a wall panel has no legs, face frame or top: those carcass rules are N/A and say why, never SKIP", () => {
  const cs = runChecks(wallPanel.build(CLIENT_C).parts, { template: wallPanel.ID, wallHung: true });
  for (const [rule, nm] of [["R32", "Legs to the floor"], ["R6", "Face frame recessed 1 behind the legs"], ["CG 1", "Back frame recessed 1 in from the back legs"],
    ["R32", "Toe 2: bottom face-frame rail 2 off the floor"], ["R31", "Top overhang 1 each side"], ["R17", "Top gussets"]]) {
    const c = cs.find((x) => x.rule === rule && x.name === nm)!;
    assert.equal(c.state, "N/A", nm);
    assert.match(c.measured, /^a wall panel /, nm);
  }
});

test("the wall panel's own rules are measured, and each fails when broken on purpose", () => {
  const get = (parts: Part[], nm: RegExp) => runChecks(parts, { template: wallPanel.ID, wallHung: true }).find((c) => nm.test(c.name))!;
  const ANG = /angle frame fills the opening, its flange 1 behind the face/, HANG = /Keyhole plates on studs 16 o\.c\./;
  assert.equal(get(wallPanel.build(CLIENT_C).parts, ANG).state, "PASS");
  assert.equal(get(wallPanel.build(CLIENT_C).parts, HANG).state, "PASS");
  assert.equal(get(wallPanel.build(CLIENT_C).parts, HANG).measured, "2 plates on the top tube at x 8 and 24 (16 apart); 2 pads on the bottom tube under them");
  // The angle frame pushed 1/8 further back: the flange is 1-1/8 behind the face.
  const deep = wallPanel.build(CLIENT_C).parts.map((p) => p.role.startsWith("panel.") ? shift(p, [0, 0.125, 0]) : p);
  assert.equal(get(deep, ANG).state, "FAIL");
  // One plate slid 1 to the right: 17 apart.
  const off = wallPanel.build(CLIENT_C).parts.map((p) => p.role === "hang.plate.2" ? shift(p, [1, 0, 0]) : p);
  assert.equal(get(off, HANG).state, "FAIL");
  // A pad dropped: the plate above it has nothing below.
  const noPad = wallPanel.build(CLIENT_C).parts.filter((p) => p.role !== "hang.pad.1");
  assert.equal(get(noPad, HANG).state, "FAIL");
  // Not a wall panel: the rules are not run at all.
  assert.equal(runChecks(wallPanel.build(CLIENT_C).parts, { template: "case.carcass@1" }).find((c) => ANG.test(c.name)), undefined);
});
