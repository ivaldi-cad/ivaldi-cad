// The house checks on a kitchen upper (Dave, 2026-12-10, in popups): each check measures the upper's way and says so: no toe
// (R32), its top flush at the back (R31), its 2x2 hanging rail flush with the back legs' backs (CG 1), the backer stopping under
// the rail (R57), and, as it hangs, no sheet need stand 1/2 off a floor (R67). A base checked as an upper still fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const UPPER = { W: 36, D: 23, H: 36, kitchen: "upper", side_panels: "hrpo", back: "closed", dividers: false,
  bays: [{ w: 26, door: { hinge: "L", boxes: [{ fill: "mesh", h: 30 }] }, shelves: [13.0598, 24.0598] }] };
const run = (built: Record<string, unknown>, checked: Record<string, unknown>) => runChecks(consoleCase.build(built).parts, intentOf({ template: consoleCase.ID, params: checked }));
const one = (cs: ReturnType<typeof run>, rule: string) => cs.find((c) => c.rule === rule && (rule !== "R32" || /Toe/.test(c.name)))!;

test("an upper: every check passes or does not apply; nothing skips; each says it is an upper's", () => {
  const cs = run(UPPER, UPPER);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.match(one(cs, "R32").measured, /at z 0\.000 \(a kitchen upper: no toe\)/);
  assert.match(one(cs, "R31").measured, /back 0\.000.*\(a kitchen upper: flush at the back\)/);
  assert.match(one(cs, "CG 1").measured, /the 2x2 hanging rail flush with the back legs \(a kitchen upper\)/);
  assert.match(one(cs, "R57").measured, /stopping under the hanging rail \(a kitchen upper\)/);
  assert.equal(one(cs, "R67").state, "N/A");
  // Its legs stand on welded 1/8 end caps (R32; Dave 2026-12-11, "Yes, caps on every hung case").
  assert.equal(cs.find((c) => c.name === "Legs to the floor")!.measured, "4 of 4 legs reach the floor, 4 on a welded end cap (it hangs, R32)");
});

test("caught R32 (Dave, 11 Dec): a hung case's leg with its end cap taken away stands 1/8 off the floor", () => {
  const ps = consoleCase.build(UPPER).parts;
  ps.splice(ps.findIndex((p) => p.role === "frame.leg.FL.cap"), 1);
  const c = runChecks(ps, intentOf({ template: consoleCase.ID, params: UPPER })).find((x) => x.name === "Legs to the floor")!;
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["2x2 Leg FL 34.375: 0.125 off the floor with no end cap under it"]);
});

test("a case that hangs without the kitchen setting (Client A's wall display): every check passes or does not apply; nothing skips; each says it hangs", () => {
  const D = { W: 84, D: 12, H: 36, hang: true, side_panels: "wood", back: "closed", dividers: false,
    bays: [17, 17, 17, 17].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 30 }] } })) };
  const cs = run(D, D);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.match(one(cs, "R32").measured, /at z 0\.000 \(a case that hangs: no toe\)/);
  assert.match(one(cs, "CG 1").measured, /the 2x2 hanging rail flush with the back legs \(a case that hangs\)/);
  assert.equal(one(cs, "R67").state, "N/A");
});

test("a base checked as an upper fails, and an upper checked as a base fails", () => {
  const base = { ...UPPER, kitchen: "base", bays: [{ w: 26, door: { hinge: "L", boxes: [{ fill: "mesh", h: 28 }] }, shelves: [13.0598, 24.0598] }] };
  const asUpper = run(base, UPPER);
  for (const r of ["R32", "R31", "CG 1"]) assert.equal(one(asUpper, r).state, "FAIL", r);
  const asBase = run(UPPER, { ...UPPER, kitchen: "base" });
  for (const r of ["R32", "R31", "CG 1", "R57"]) assert.equal(one(asBase, r).state, "FAIL", r);
});
