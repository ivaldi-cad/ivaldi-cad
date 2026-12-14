// The house-rule checks on Client E's vanity base with its two sinks (Client E master vanity wall v2), built
// as Dave picked on 9 Dec: the drawers to R37 (6-1/2, 6-1/2, 7, 8-1/2), and the front top gussets that
// would run into the sinks moved onto the side rails beside them, as the shop drew it. Every check
// passes or says why it does not apply; R17 counts the moved gussets with the front rail's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const SINK = { w: 21.1, d: 13.75, h: 7.25, cutout: [17.75, 12.75], y: 10.5, faucet: { holes: 3, d: 1.375, spread: 8 } };
const params = {
  W: 77, D: 24, H: 36, gusset_x: [5, 38.5, 72], finish: "black-matte", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5", side_panels: "wood", back: "open", dividers: true,
  bays: [{ w: 23, door: { hinge: "L" }, sink: SINK }, { w: 17, drawers: { faces: [6.5, 6.5, 7, 8.5] } }, { w: 23, door: { hinge: "R" }, sink: SINK }],
};

test("Client E's vanity with its sinks, as Dave picked it: every check passes or does not apply; nothing skips", () => {
  const d = { template: consoleCase.ID, params };
  const checks = runChecks(consoleCase.build(params).parts, intentOf(d));
  const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP");
  assert.deepEqual(bad.map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.match(checks.find((c) => c.rule === "R17")!.measured, /^front 3 \(2 moved onto the side rails beside the sinks, their slots with the grain as drawn\), back 3 on 71/);
});

test("a gusset on a side rail of a wide top with no sink is still a fault", () => {
  const plain = { ...params, bays: params.bays.map((b) => { const { sink: _s, ...rest } = b as Record<string, unknown>; return rest; }) };
  const parts = consoleCase.build(params).parts.filter((p) => !p.role.startsWith("sink."));
  void plain;
  const r17 = runChecks(parts, intentOf({ template: consoleCase.ID, params: plain })).find((c) => c.rule === "R17")!;
  assert.equal(r17.state, "FAIL");
  assert.ok(r17.parts!.some((x) => /Side L.*on a side rail with no sink/.test(x)), r17.parts!.join("; "));
});

test("the whole vanity wall, its wall unit behind the vanity: every check passes or does not apply; nothing skips (its shelf ledgers since 10 Dec)", () => {
  const wall = { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51.06, 64.06, 77.06] }, { w: 11, wood_shelves: [55.5, 73.5] }, { w: 26, door: { hinge: "R" }, shelves: [51.06, 64.06, 77.06] }] };
  const p = { ...params, wall_unit: wall };
  const checks = runChecks(consoleCase.build(p).parts, intentOf({ template: consoleCase.ID, params: p }));
  const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP");
  assert.deepEqual(bad.map((c) => `${c.state} ${c.rule} ${c.name}: ${(c.parts ?? []).join("; ")}`), []);
  assert.equal(checks.find((c) => c.name === "Wall unit shelf ledgers")!.measured,
    "8 wall unit shelves, each on 4 ledgers: one under each end against a divider or side, and one along its front and back, 2 short of the space");
  // The crown and the cubby shelves are boards, grain along their length (R48); every part carries its size (R50).
  assert.equal(checks.find((c) => c.rule === "R48")!.state, "PASS");
  assert.equal(checks.find((c) => c.rule === "R50")!.state, "PASS");
});

test("caught: a wall unit shelf with a ledger taken away, or one dropped below its shelf", () => {
  const wall = { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51.06, 64.06, 77.06] }, { w: 11, wood_shelves: [55.5, 73.5] }, { w: 26, door: { hinge: "R" }, shelves: [51.06, 64.06, 77.06] }] };
  const p = { ...params, wall_unit: wall };
  const run = (mut: (ps: ReturnType<typeof consoleCase.build>["parts"]) => void) => {
    const ps = consoleCase.build(p).parts; mut(ps);
    return runChecks(ps, intentOf({ template: consoleCase.ID, params: p })).find((c) => c.name === "Wall unit shelf ledgers")!;
  };
  const gone = run((ps) => ps.splice(ps.findIndex((x) => x.role === "wall.woodledger.2.1.R"), 1));
  assert.equal(gone.state, "FAIL");
  assert.equal(gone.parts!.length, 1);
  assert.match(gone.parts![0]!, /^Walnut Cubby Shelf [\d.]+x8x1\.5 z54: no ledger under its right end$/);
  const low = run((ps) => { const q = ps.find((x) => x.role === "wall.ledger.1.1.L")!; if (q.shape !== "item") q.place = { ...q.place, o: [q.place.o[0], q.place.o[1], q.place.o[2] - 0.25] }; });
  assert.deepEqual(low.parts, ["1x1x1/8 Angle Shelf Ledger Mirror Bay L 6: its top 0.250 below the shelf"]);
});

test("caught (Dave, 11 Dec: every shelf on four ledgers): a wall unit shelf's front ledger taken away, a back one dropped, one cut short, one moved off the edge", () => {
  const wall = { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51.06, 64.06, 77.06] }, { w: 11, wood_shelves: [55.5, 73.5] }, { w: 26, door: { hinge: "R" }, shelves: [51.06, 64.06, 77.06] }] };
  const p = { ...params, wall_unit: wall };
  type Ps = ReturnType<typeof consoleCase.build>["parts"];
  const run = (mut: (ps: Ps) => void) => {
    const ps = consoleCase.build(p).parts; mut(ps);
    return runChecks(ps, intentOf({ template: consoleCase.ID, params: p })).find((c) => c.name === "Wall unit shelf ledgers")!;
  };
  const move = (ps: Ps, role: string, d: [number, number, number]) => {
    const q = ps.find((x) => x.role === role)!;
    if (q.shape !== "item") q.place = { ...q.place, o: [q.place.o[0] + d[0], q.place.o[1] + d[1], q.place.o[2] + d[2]] };
  };
  const gone = run((ps) => ps.splice(ps.findIndex((x) => x.role === "wall.ledger.1.2.F"), 1));
  assert.equal(gone.state, "FAIL");
  assert.deepEqual(gone.parts, ["16ga Shelf Mirror Bay L 28.4701x7.875: no ledger along its front edge"]);
  const woodGone = run((ps) => ps.splice(ps.findIndex((x) => x.role === "wall.woodledger.2.2.F"), 1));
  assert.deepEqual(woodGone.parts, ["Walnut Cubby Shelf 12.9402x8x1.5 z72: no ledger along its front edge"]);
  const low = run((ps) => move(ps, "wall.woodledger.2.1.B", [0, 0, -0.125]));
  assert.deepEqual(low.parts, ["1x1x1/8 Angle Shelf Ledger Cubby Walnut Back 10.9402: its top 0.125 below the shelf"]);
  const short = run((ps) => { const q = ps.find((x) => x.role === "wall.ledger.3.1.B")!; if (q.shape === "linear") q.length = 20; });
  assert.equal(short.parts!.length, 1, short.parts!.join("\n"));
  assert.match(short.parts![0]!, /^1x1x1\/8 Angle Shelf Ledger Mirror Bay R Back 26\.9701: 20 long, wanted 27 \(2 short of the space, R42\)$/);
  const fwd = run((ps) => move(ps, "wall.ledger.1.1.F", [0, -0.25, 0]));
  assert.deepEqual(fwd.parts, ["1x1x1/8 Angle Shelf Ledger Mirror Bay L Front 26.9701: 0.250 off the depth ID's front"]);
  // An end ledger taken away is still caught with the front and back ledgers spanning the shelf's ends.
  const end = run((ps) => ps.splice(ps.findIndex((x) => x.role === "wall.ledger.1.3.L"), 1));
  assert.deepEqual(end.parts, ["16ga Shelf Mirror Bay L 28.4701x7.875: no ledger under its left end"]);
});
