// The carcass rules of chunk 5a (R6, the back frame recess, the R32 toe, R31,
// R17) on Client D's carcass and on random carcass sizes, and proof that each
// one fails when its rule is broken on purpose. Shop numbers pinned as literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, placement, type Part, type SheetPart } from "@gerarden-cad/core";
import { failed, runChecks, type Check } from "../src/index.ts";
import { seeded, varied } from "./furniture-maker.ts";

const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/consoles/console.carcass.json"), "utf8")).params;
const T = "case.console@1";
const clientD = () => caseGoods.carcass(CLIENT_D).parts;
const state = (cs: Check[], rule: string, name?: string) => {
  const c = cs.find((x) => x.rule === rule && (!name || x.name.startsWith(name)));
  assert.ok(c, `no check ${rule} ${name ?? ""}`);
  return c;
};
const role = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p && p.shape !== "item", r); return p; };
const move = (ps: Part[], r: string, d: [number, number, number]) => { const p = role(ps, r); const o = p.place.o; p.place = { ...p.place, o: [o[0] + d[0], o[1] + d[1], o[2] + d[2]] }; };
const broken = (mut: (ps: Part[]) => void) => { const ps = clientD(); mut(ps); return runChecks(ps, { template: T }); };
/** Door and drawer travel (chunk 5e) is not checked yet; it still says so. */
const STILL_SKIP: string[] = []; // R68 is real since chunk 5e

test("Client D's carcass: R6, the back recess, the toe, R31 and R17 pass with their numbers; only the 5e check still SKIPs", () => {
  const cs = runChecks(clientD(), { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`).sort(), STILL_SKIP);
  assert.equal(state(cs, "R6").measured, "4 of 4 face-frame members at 1.000 behind the leg face");
  assert.equal(state(cs, "CG 1").measured, "4 of 4 back-frame members at 1.000 in from the leg face");
  assert.equal(state(cs, "R32", "Toe").measured, "bottom rail at z 2.000");
  assert.equal(state(cs, "R31").measured, "left 1.000, right 1.000, front 1.000, back 1.000; top 0.000 above the leg tops");
  assert.match(state(cs, "R17").measured, /^front 3, back 3 on 51 rails \(a 57 top\); 6 gussets/);
  assert.match(state(cs, "R17").expected, /^3 on each long rail/);
  for (const r of ["R6", "CG 1", "R31", "R17", "R48", "R83", "R50", "R16", "R67"]) assert.equal(state(cs, r).state, "PASS", r);
  assert.equal(state(cs, "R32", "Toe").state, "PASS");
  assert.equal(state(cs, "R32", "Legs").state, "PASS");
  assert.equal(state(cs, "4.3", "No two parts overlap").state, "PASS");
  assert.equal(state(cs, "4.3", "Nothing floats").state, "PASS");
});

test("random carcass sizes across the case-goods size tables: every carcass check passes, no overlap, nothing floats", () => {
  // Deterministic pseudo-random sizes: W 24 to 144 (Client B's 144 base), D 12 to 30 and never more than W, H 16 to 48.
  const rnd = seeded(20261208);
  const snap = (x: number) => Math.round(x * 16) / 16;
  const size = varied("carcass", () => { const W = snap(24 + 120 * rnd()); return { W, D: snap(12 + (Math.min(30, W) - 12) * rnd()), H: snap(16 + 32 * rnd()) }; });
  for (let i = 0; i < 120; i++) {
    const { W, D, H } = size();
    const n = caseGoods.gussetsPerRail(W - 6); // on the rail, 6 shorter than the top
    const gusset_x = Array.from({ length: n }, (_, k) => 3 + (W - 6) * (k + 0.5) / n); // the test's own spacing
    const cs = runChecks(caseGoods.carcass({ W, D, H, gusset_x }).parts, { template: T });
    assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`).sort(), STILL_SKIP, `${W} x ${D} x ${H}`);
    assert.match(state(cs, "R17").measured, new RegExp(`^front ${n}, back ${n} `), `${W} x ${D} x ${H}`);
  }
});

test("tops deeper than wide (Dave 8 Dec): R17 counts the gussets on the side rails by the depth, R48 wants the grain along the depth", () => {
  const rnd = seeded(8122026);
  const snap = (x: number) => Math.round(x * 16) / 16;
  const size = varied("deep carcass", () => { const W = snap(18 + 30 * rnd()); return { W, D: snap(W + 0.0625 + 60 * rnd()), H: snap(16 + 32 * rnd()) }; });
  // The random sizes seldom reach a rail long enough for five gussets, so one is always here.
  const five = { W: 40, D: 100, H: 30 };
  assert.equal(caseGoods.gussetsPerRail(five.D - 6), 5);
  for (const { W, D, H } of [five, ...Array.from({ length: 40 }, size)]) {
    const n = caseGoods.gussetsPerRail(D - 6);
    const cs = runChecks(caseGoods.carcass({ W, D, H }).parts, { template: T });
    assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`).sort(), STILL_SKIP, `${W} x ${D} x ${H}`);
    assert.match(state(cs, "R17").measured, new RegExp(`^left ${n}, right ${n} on `), `${W} x ${D} x ${H}`);
    assert.match(state(cs, "R17").expected, new RegExp(`^${n} on each long rail`));
  }
  const deep = () => caseGoods.carcass({ W: 18, D: 40, H: 30 }).parts;
  const cs = runChecks(deep(), { template: T });
  assert.equal(state(cs, "R17").state, "PASS");
  assert.match(state(cs, "R17").measured, /^left 3, right 3 on 34 rails \(a 40 top\)/);
  // Broken on purpose: a side gusset slid off its rail, one missing, and the top turned so its grain runs across the depth.
  const off = deep(); move(off, "top.gusset.left.2", [0.5, 0, 0]);
  assert.ok(state(runChecks(off, { template: T }), "R17").parts!.some((x) => /long edge not on the inside face of a long top rail/.test(x)));
  const gone = deep(); gone.splice(gone.findIndex((p) => p.role === "top.gusset.right.3"), 1);
  assert.deepEqual(state(runChecks(gone, { template: T }), "R17").parts, ["2 on the right rail, 3 wanted"]);
  const across = deep();
  const top = role(across, "top.slab");
  if (top.shape !== "panel") throw new Error("top");
  top.w = 18; top.h = 40; top.place = placement([0, 0, 28.5], [1, 0, 0], [0, 1, 0]);
  const r48 = state(runChecks(across, { template: T }), "R48");
  assert.equal(r48.state, "FAIL");
});

test("caught R6: a face-frame stile 1/16 proud of its place; a face frame missing is SKIP, not PASS", () => {
  const cs = broken((ps) => move(ps, "face.stile.L", [0, -0.0625, 0]));
  assert.equal(state(cs, "R6").state, "FAIL");
  assert.match(state(cs, "R6").measured, /^3 of 4 .* 0\.938/);
  const none = broken((ps) => { for (let i = ps.length - 1; i >= 0; i--) if (ps[i]!.role.startsWith("face.")) ps.splice(i, 1); });
  assert.equal(state(none, "R6").state, "SKIP");
});

test("caught the back frame flush with the back legs (Client C v8's way, which the house does not build)", () => {
  const cs = broken((ps) => { for (const r of ["back.rail.top", "back.rail.bottom", "back.stile.L", "back.stile.R"]) move(ps, r, [0, 1, 0]); });
  assert.equal(state(cs, "CG 1").state, "FAIL");
  assert.match(state(cs, "CG 1").measured, /^0 of 4 back-frame members at 0\.000/);
});

test("caught R32: the bottom face-frame rail 1 off the floor (the 1 toe is a named precedent, not the house default)", () => {
  const cs = broken((ps) => move(ps, "face.rail.bottom", [0, 0, -1]));
  assert.equal(state(cs, "R32", "Toe").state, "FAIL");
});

test("caught R31: a top 1/2 too far left, and a top lifted 1/8 off the legs; a top in two slabs is measured as one top", () => {
  assert.equal(state(broken((ps) => move(ps, "top.slab", [-0.5, 0, 0])), "R31").state, "FAIL");
  const lifted = broken((ps) => move(ps, "top.slab", [0, 0, 0.125]));
  assert.equal(state(lifted, "R31").state, "FAIL");
  assert.match(state(lifted, "R31").measured, /top 0\.125 above the leg tops/);
  // Two slabs side by side, 28.5 each, are one 57 top with a 1 overhang all round.
  const ps = clientD();
  const top = role(ps, "top.slab");
  if (top.shape !== "panel") throw new Error("top");
  top.w = 28.5;
  ps.push({ ...top, id: "slab2", role: "top.slab.2", place: placement([28.5, 0, top.place.o[2]], [1, 0, 0], [0, 1, 0]) });
  assert.equal(state(runChecks(ps, { template: T }), "R31").state, "PASS");
});

test("caught R17: a gusset missing, one dropped 1/8 below the top, one turned so its slot runs with the grain, one off the rail", () => {
  const gone = broken((ps) => ps.splice(ps.findIndex((p) => p.role === "top.gusset.back.2"), 1));
  assert.equal(state(gone, "R17").state, "FAIL");
  assert.match(state(gone, "R17").measured, /^front 3, back 2 /);
  assert.deepEqual(state(gone, "R17").parts, ["2 on the back rail, 3 wanted"]);
  assert.equal(state(broken((ps) => move(ps, "top.gusset.front.1", [0, 0, -0.125])), "R17").state, "FAIL");
  const turned = broken((ps) => {
    const g = role(ps, "top.gusset.front.2") as SheetPart;
    g.place = placement(g.place.o, [0, 1, 0], [1, 0, 0]);
  });
  assert.ok(state(turned, "R17").parts!.some((x) => /slot runs with the grain/.test(x)));
  const off = broken((ps) => move(ps, "top.gusset.front.3", [0, 0.5, 0]));
  assert.ok(state(off, "R17").parts!.some((x) => /long edge not on the inside face of a long top rail/.test(x)));
  // An 84 top wants 4 a rail; built with Client D's 3 it fails.
  const ps = caseGoods.carcass({ ...CLIENT_D, W: 84, gusset_x: [12, 30, 54, 72] }).parts;
  ps.splice(ps.findIndex((p) => p.role === "top.gusset.front.4"), 1);
  assert.match(state(runChecks(ps, { template: T }), "R17").expected, /^4 on each long rail/);
  assert.equal(state(runChecks(ps, { template: T }), "R17").state, "FAIL");
});

test("caught R48: a top with its grain across its width, and a chevron panel on a case good (R20)", () => {
  const across = broken((ps) => { const t = role(ps, "top.slab"); if (t.shape === "panel") t.grain = "vertical"; });
  assert.equal(state(across, "R48").state, "FAIL");
  const chevron = broken((ps) => { const t = role(ps, "top.slab"); if (t.shape === "panel") t.grain = "chevron"; });
  assert.equal(state(chevron, "R48").state, "FAIL");
});

test("R17 counts by the rail, as Dave picked on 8 Dec (QA 2026-12-09, H6): a 77 in top has 71 in rails, so 3 a rail", () => {
  const rails = (ps: Part[], r: string) => { const p = role(ps, r); return p.shape === "linear" ? p.length : NaN; };
  const ps = caseGoods.carcass({ W: 77, D: 24, H: 30 }).parts;
  assert.equal(rails(ps, "face.rail.top"), 71);
  assert.equal(ps.filter((p) => p.role.startsWith("top.gusset.front.")).length, 3, "3 on the front rail");
  assert.equal(ps.filter((p) => p.role.startsWith("top.gusset.back.")).length, 3, "3 on the back rail");
  const cs = runChecks(ps, { template: T });
  assert.equal(state(cs, "R17").state, "PASS");
  assert.match(state(cs, "R17").measured, /^front 3, back 3 on 71 rails/);
  // Four a rail, by hand: a fourth front gusset is one too many by the rail.
  assert.throws(() => caseGoods.carcass({ W: 77, D: 24, H: 30, gusset_x: [12, 30, 47, 65] }), /71" long rail takes 3 gussets/);
  const four = caseGoods.carcass({ W: 77, D: 24, H: 30 }).parts;
  const g = role(four, "top.gusset.front.1");
  four.push({ ...g, id: "extra", role: "top.gusset.front.4", name: `${g.name} extra`, place: { ...g.place, o: [g.place.o[0] + 6, g.place.o[1], g.place.o[2]] } } as Part);
  const r17 = state(runChecks(four, { template: T }), "R17");
  assert.equal(r17.state, "FAIL");
  assert.match(r17.measured, /^front 4, back 3/);
  // A deep top: 76 in deep has 70 in side rails, so 3 a rail.
  const deep = caseGoods.carcass({ W: 30, D: 76, H: 30 }).parts;
  assert.equal(deep.filter((p) => p.role.startsWith("top.gusset.left.")).length, 3);
  assert.equal(state(runChecks(deep, { template: T }), "R17").state, "PASS");
});
