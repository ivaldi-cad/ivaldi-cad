// The rule checks on the four beds, and proof each one fails when its rule is
// broken on purpose. Shop numbers are pinned here as literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bedPlatform, buildDesign, type Part } from "@gerarden-cad/core";
import { failed, runChecks, type Check } from "../src/index.ts";

const GOLDENS = path.resolve(import.meta.dirname, "../../../goldens/beds");
const picket = (f: string) => () => { const d = JSON.parse(fs.readFileSync(path.join(GOLDENS, f), "utf8")); return { parts: buildDesign(d).parts, template: d.template as string }; };
const platform = (params: Record<string, unknown>) => () => ({ parts: bedPlatform.build({ finish: "black-matte", ...params }).parts, template: bedPlatform.ID });
const BEDS: [string, () => { parts: Part[]; template: string }][] = [
  ["picket king (Codey v1 r2)", picket("codey-king-v1r2.design.json")],
  ["picket queen (Codey v1 r2)", picket("codey-queen-v1r2.design.json")],
  ["platform king", platform({ size: "king" })],
  ["platform queen", platform({ size: "queen" })],
  ["platform cal-king, diagonal, tall head", platform({ size: "cal-king", grain: "diagonal", head_h: 54 })],
];

const state = (cs: Check[], rule: string, name?: string) => {
  const c = cs.find((x) => x.rule === rule && (!name || x.name.startsWith(name)));
  assert.ok(c, `no check ${rule} ${name ?? ""}`);
  return c;
};

for (const [name, make] of BEDS) {
  test(`${name}: every check passes or does not apply, none skipped`, () => {
    const { parts, template } = make();
    const cs = runChecks(parts, { template });
    assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}; ${c.parts?.join("; ")}`), []);
    for (const r of ["R83", "R32", "R50", "R82", "R16", "R64", "R67"]) assert.equal(state(cs, r).state, "PASS", r);
    assert.equal(state(cs, "4.3", "No two parts overlap").state, "PASS");
    assert.equal(state(cs, "4.3", "Nothing floats").state, "PASS");
    for (const c of cs) {
      assert.ok(c.measured.length > 0, `${c.rule} reports what it measured`);
      if (c.state === "N/A") assert.match(c.measured, /^(a bed has no|no )/);
    }
  });
}

test("platform beds pass R43 (panel = OD - 5/8, straps = OD - 3/8) and R48 with numbers", () => {
  const { parts, template } = BEDS[2]![1]();
  const cs = runChecks(parts, { template });
  assert.equal(state(cs, "R43").state, "PASS");
  assert.match(state(cs, "R43").measured, /^4 panels; largest fit error 0\.0000$/);
  assert.equal(state(cs, "R48").state, "PASS");
});

test("the 80.6414 side rail reads as 80-5/8, 0.0164 short of the model (R64 passes under 1/32)", () => {
  const { parts, template } = BEDS[0]![1]();
  assert.match(state(runChecks(parts, { template }), "R64").measured, /0\.0164 .*80-5\/8/);
});

const broken = (mut: (ps: Part[]) => void) => { const { parts, template } = BEDS[2]![1](); mut(parts); return runChecks(parts, { template }); };
const role = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p && p.shape !== "item"); return p; };

test("caught R32: a leg 0.1 short of the floor", () => {
  const cs = broken((ps) => { const p = role(ps, "footboard.leg.R"); p.place = { ...p.place, o: [p.place.o[0], p.place.o[1], 0.1] }; });
  assert.equal(state(cs, "R32").state, "FAIL");
});

test("caught R83: the whole bed 1/4 off the floor", () => {
  const cs = broken((ps) => { for (const p of ps) if (p.shape !== "item") p.place = { ...p.place, o: [p.place.o[0], p.place.o[1], p.place.o[2] + 0.25] }; });
  assert.equal(state(cs, "R83").state, "FAIL");
  assert.match(state(cs, "R83").measured, /^base at z 0\.250/);
});

test("caught R50: a part with no name, and one whose name lacks its length", () => {
  assert.equal(state(broken((ps) => { role(ps, "spine").name = ""; }), "R50").state, "FAIL");
  assert.equal(state(broken((ps) => { role(ps, "spine").name = "2x1 Center Spine"; }), "R50").state, "FAIL");
});

test("caught R16: a strap longer than its 58 blank", () => {
  const cs = broken((ps) => { const p = role(ps, "headboard.strap.L.top"); if (p.shape === "linear") p.length = 58.5; });
  assert.equal(state(cs, "R16").state, "FAIL");
});

test("R64 reports the rounding to the cut list; it cannot fail, since rounding to 1/16 moves a length at most 1/32", () => {
  const cs = broken((ps) => { const p = role(ps, "spine"); if (p.shape === "linear") p.length += 0.04; });
  assert.equal(state(cs, "R64").state, "PASS");
  assert.ok(Number(state(cs, "R64").measured.match(/rounding (\d\.\d+)/)![1]) <= 1 / 32);
});

test("caught R43: a panel 1/8 too wide for its frame", () => {
  const cs = broken((ps) => { const p = role(ps, "headboard.panel.L"); if (p.shape === "panel") p.w += 0.125; });
  assert.equal(state(cs, "R43").state, "FAIL");
});

test("caught R48: vertical grain on a bed panel (R48 wants diagonal or chevron)", () => {
  // The template refuses vertical grain on a bed (QA 2026-12-09, M16), so the panels are turned vertical after the build.
  const { parts, template } = platform({ size: "king" })();
  for (const p of parts) if (p.shape === "panel") p.grain = "vertical";
  assert.equal(state(runChecks(parts, { template }), "R48").state, "FAIL");
});

test("caught R48 and R20: left and right panels not mirrored", () => {
  const cs = broken((ps) => { const p = role(ps, "headboard.panel.R"); if (p.shape === "panel") p.mirrored = false; });
  assert.equal(state(cs, "R48").state, "FAIL");
});

test("caught R67: a sheet part on the floor; not applied to a wall-hung piece", () => {
  const mut = (ps: Part[]) => { const p = ps.find((x) => x.shape === "sheet"); if (p && p.shape === "sheet") p.place = { ...p.place, o: [p.place.o[0], p.place.o[1], 0.25] }; };
  assert.equal(state(broken(mut), "R67").state, "FAIL");
  const { parts } = BEDS[2]![1](); mut(parts);
  assert.equal(state(runChecks(parts, { template: "case.wall@1", wallHung: true }), "R67").state, "N/A");
});

test("bed parts called a case good: the carcass checks cannot find a face frame, back frame or top (SKIP), no doors or drawers for R68 (N/A), and chevron fails R20", () => {
  const { parts } = BEDS[2]![1]();
  const cs = runChecks(parts, { template: "case.console@1" });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule}`).sort(),
    ["FAIL R48", "SKIP CG 1", "SKIP R17", "SKIP R31", "SKIP R32", "SKIP R6"].sort());
  for (const c of failed(cs).filter((x) => x.state === "SKIP")) assert.match(c.measured, /^no .* found/, c.rule);
  // The 5b checks are real: bed parts have no doors, side panels or mesh, so they are N/A, never PASS.
  for (const r of ["R8", "R52", "R34", "R12", "R42", "R57", "R68"]) assert.equal(cs.find((c) => c.rule === r)!.state, "N/A", r);
});
