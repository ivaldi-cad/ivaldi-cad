// The case-goods carcass (chunk 5a): frame math, the R17 gusset count, the
// shop gusset outline, refusals, the cut list and the weight. Shop numbers are
// pinned here as literals, never read from constants.ts (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, cutList, OUTLINES, outlineArea, segPoints, weight, worldBox, type LinearPart, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";
import { C } from "../src/constants.ts";
import { toSixteenths } from "../src/units.ts";

// Client D's r7 top is butcher block, his job's choice (the slab is the standard since DECISIONS 2026-12-08).
const CLIENT_D = { W: 57, D: 20, H: 17.25, top_wood: "walnut butcher block 1.5", top_stain: "Jacobean Oak", gusset_x: [11.25, 28.5, 45.75] };
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const byRole = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p, r); return p; };
const even = (W: number, n: number) => Array.from({ length: n }, (_, i) => 3 + (W - 6) * (i + 0.5) / n); // test's own spacing, not a house rule

test("the case-goods carcass constants hold their pinned values", () => {
  assert.equal(C.LEG.value, 2);
  assert.equal(C.TOP_T.value, 1.5);
  assert.equal(C.TOP_OVERHANG.value, 1);
  assert.equal(C.TOE.value, 2);
  assert.equal(C.FACE_RECESS.value, 1);
  assert.equal(C.BACK_RECESS.value, 1);
  assert.equal(C.GUSSET_PER_RAIL.value, 3);
  assert.equal(C.GUSSET_BASE_W.value, 60);
  assert.equal(C.GUSSET_STEP_W.value, 16);
  assert.equal(C.GUSSET_SCREWS.value, 2);
  assert.equal(C.BUTCHER_STAVE_W.value, 1.5);
});

test("the fronts and sides constants (chunk 5b) hold their pinned values", () => {
  const want: [keyof typeof C, number][] = [["STILE_W", 2], ["DOOR_OVERLAP", 0.25], ["DOOR_REVEAL", 1.75], ["DOOR_MAX_W", 30], ["DOOR_FRAME", 1],
    ["SIDE_RECESS", 1], ["HINGE_FROM_END", 2.5], ["HINGE_THIRD_OVER", 60], ["HINGE_L", 3.15], ["HINGE_BARREL", 0.51], ["HINGE_RIDGE", 0.61],
    ["HINGE_BUSHING", 0.06], ["HINGE_PIN_UP", 1], ["MAGNET_D", 0.5], ["MAGNET_T", 0.125], ["MAGNET_TAB_W", 1.25], ["MAGNET_TAB_H", 1.5],
    ["MESH_T", 0.125], ["MESH_LB_SQFT", 0.86], ["HANDLE_BAR_L", 6], ["HANDLE_POST_CTRS", 4], ["HANDLE_D", 0.5], ["HANDLE_POST_H", 1.25], ["HANDLE_BAR_UP", 1.01]];
  for (const [k, x] of want) assert.equal(C[k].value, x, k);
});

test("frame math matches the worked example in case-goods-common section 1 (72 x 16 x 34)", () => {
  const f = caseGoods.frameMath(72, 16, 34);
  assert.equal(f.fx1 - f.fx0, 70, "frame outside width W - 2");
  assert.equal(f.fy1 - f.fy0, 14, "frame outside depth D - 2");
  assert.equal(f.fh, 32.5, "leg height H - 1.5");
  assert.equal(f.ix1 - f.ix0, 66, "inside between legs W - 6");
  assert.equal((f.fy1 - 2) - (f.fy0 + 2), 10, "inside depth D - 6");
  assert.equal(f.zb, 4, "opening bottom 4");
  assert.equal(f.zt, 31.5, "opening top H - 2.5");
  assert.equal(f.zt - f.zb, 27.5, "full-height opening H - 6.5");
  assert.equal(f.faceY, 2, "face frame 1 behind the legs (R6), legs 1 in from the top edge (R31)");
  assert.equal(f.backY, 14, "back frame 1 in from the back legs");
});

test("R17 gusset count (Dave 8 Dec): 3 per long rail up to 60, plus one per rail for each full 16 beyond", () => {
  const cases: [number, number][] = [[24, 3], [57, 3], [60, 3], [75.9, 3], [76, 4], [84, 4], [91.9, 4], [92, 5], [108, 6], [144, 8]];
  for (const [W, n] of cases) assert.equal(caseGoods.gussetsPerRail(W), n, `W ${W}`);
});

test("the gusset outline is the shop file's: 3.72 x 1 tab, R0.10 and R0.50 corners, 1.59 short edge, one 1/4 x 5/8 slot across the width", () => {
  const g = OUTLINES.gusset;
  near(g.w, 3.7172, 0.0001, "width over the R0.10 rounds (R17 calls it 3.72)");
  assert.equal(g.h, 1);
  const pts = [...g.outer.flatMap((s) => segPoints(s, 4096))];
  near(Math.min(...pts.map((p) => p[0])), 0, 1e-6, "x from 0");
  near(Math.max(...pts.map((p) => p[0])), 3.7172, 0.0001, "x to w");
  near(Math.min(...pts.map((p) => p[1])), 0, 1e-9, "y from 0");
  near(Math.max(...pts.map((p) => p[1])), 1, 1e-9, "y to 1");
  // Short edge: the straight run between the two R0.50 rounds, at y = 0 (R17: 1.59).
  const short = g.outer.filter((s) => s.kind === "line" && Math.abs(s.a[1]) < 1e-9 && Math.abs(s.b[1]) < 1e-9);
  assert.equal(short.length, 1);
  near(Math.abs(short[0]!.a[0] - short[0]!.b[0]), 1.59, 0.005, "short edge");
  const radii = g.outer.filter((s) => s.kind === "arc").map((s) => s.kind === "arc" ? Math.round(Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]) * 1e4) / 1e4 : 0).sort();
  assert.deepEqual(radii, [0.1, 0.1, 0.5, 0.5, 0.5, 0.5, 0.5819], "two R0.10, two R0.50 corners, two R0.50 and the scallop arc");
  // Slot: across the 1" width (along local y), 1/4 wide, 5/8 long overall.
  assert.equal(g.holes.length, 1);
  const sp = g.holes[0]!.flatMap((s) => segPoints(s, 4096));
  near(Math.max(...sp.map((p) => p[0])) - Math.min(...sp.map((p) => p[0])), 0.25, 1e-4, "slot width");
  near(Math.max(...sp.map((p) => p[1])) - Math.min(...sp.map((p) => p[1])), 0.625, 1e-4, "slot length");
  // Scallop about 0.10 deep into the long edge (R17).
  const mid = pts.filter((p) => Math.abs(p[0] - g.w / 2) < 0.01).map((p) => p[1]);
  near(1 - Math.max(...mid), 0.10, 0.005, "scallop depth");
});

test("the gusset's steel area: exact arcs agree with a fine polygon and with the hand count", () => {
  const g = OUTLINES.gusset;
  const shoelace = (pts: (readonly [number, number])[]) => pts.reduce((n, p, i) => { const q = pts[(i + 1) % pts.length]!; return n + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);
  const fine = shoelace(g.outer.flatMap((s) => segPoints(s, 200000))) - Math.abs(shoelace(g.holes[0]!.flatMap((s) => segPoints(s, 200000))));
  near(outlineArea(g), fine, 1e-7, "Green's theorem vs 200000-gon");
  // Hand count: a 4 x 1 trapezoid with 45 ends is 3.0; less two R0.10 rounds on 45 corners, r^2 (cot 22.5 - 3pi/8),
  // and two R0.50 rounds on 135 corners, r^2 (cot 67.5 - pi/8); less the slot, 0.25 x 0.375 + pi 0.125^2.
  const roundOff = 2 * 0.01 * (1 / Math.tan(Math.PI / 8) - 3 * Math.PI / 8) + 2 * 0.25 * (1 / Math.tan(3 * Math.PI / 8) - Math.PI / 8);
  const slot = 0.25 * 0.375 + Math.PI * 0.125 ** 2;
  const scallop = 3.0 - roundOff - slot - outlineArea(g);
  assert.ok(scallop > 0.02 && scallop < 0.06, `the scallop takes a sliver off the long edge: ${scallop}`);
});

test("Client D's carcass: the frame, top and gussets, every rail and stile 90/90", () => {
  const { parts, notes } = caseGoods.carcass(CLIENT_D);
  const roles = parts.map((p) => p.role).sort();
  assert.deepEqual(roles, [
    "back.rail.bottom", "back.rail.top", "back.stile.L", "back.stile.R",
    "face.rail.bottom", "face.rail.top", "face.stile.L", "face.stile.R",
    "frame.leg.BL", "frame.leg.BR", "frame.leg.FL", "frame.leg.FR", "leg-plugs",
    "side.rail.L.bottom", "side.rail.L.top", "side.rail.R.bottom", "side.rail.R.top",
    "top-screws", "top.gusset.back.1", "top.gusset.back.2", "top.gusset.back.3",
    "top.gusset.front.1", "top.gusset.front.2", "top.gusset.front.3", "top.slab",
  ]);
  for (const p of parts.filter((x): x is LinearPart => x.shape === "linear")) assert.deepEqual(p.ends, [{ angle: 90 }, { angle: 90 }], p.name);
  assert.equal(byRole(parts, "top.slab").name, "Black Walnut Butcher Block Top 57x20x1.5 (Jacobean Oak stain)");
  const top = byRole(parts, "top.slab");
  assert.ok(top.shape === "panel" && top.grain === "lengthwise" && top.process === "bought panel" && top.orderedBy === "Brandon");
  const screws = byRole(parts, "top-screws");
  assert.ok(screws.shape === "item" && screws.qty === 12 && screws.orderedBy === "Kyle or Tone", "2 GRK screws a gusset (R17), fasteners to Kyle or Tone");
  const plugs = byRole(parts, "leg-plugs");
  assert.ok(plugs.shape === "item" && plugs.qty === 4, "plastic plugs on the leg bottoms (R32)");
  assert.match(notes.join(" "), /inside between the legs 51 x 14; opening 10-3\/4 tall/);
});

test("Client D's carcass steel lines are the saw list's (Nov 16, steel unchanged to r7), less the bay stiles of chunk 5b", () => {
  const cl = cutList(caseGoods.carcass(CLIENT_D).parts);
  const ours = cl.steel.map((l) => [l.member, l.qty, toSixteenths(l.length) / 16, l.cut, l.where]);
  // Saw Cut List PDF, member by member; "Stile, front + back" is 8 there: 4 end stiles here, 4 bay stiles in 5b.
  assert.deepEqual(ours, [
    ["2x2 tube", 4, 15.75, "90/90", "Leg"],
    ["2x2 tube", 2, 14, "90/90", "Side bottom rail"],
    ["2x1 tube", 2, 51, "90/90", "Bottom rail, front + back"],
    ["2x1 tube", 2, 14, "90/90", "Side top rail"],
    ["2x1 tube", 4, 10.75, "90/90", "Stile, front + back"],
    ["1x1 tube", 2, 51, "90/90", "Top rail, front + back"],
  ]);
  assert.deepEqual(cl.laser.map((l) => [l.qty, l.material]), [[6, "11 ga"]]);
  assert.deepEqual(cl.wood.map((l) => [l.qty, l.sizeText]), [[1, "57 x 20 x 1-1/2"]]);
});

test("Client D's carcass weighs what its true sections say (pinned areas, independent arithmetic)", () => {
  const { parts } = caseGoods.carcass(CLIENT_D);
  const a2x2 = 4 - 1.8804 ** 2, a2x1 = 2 - 1.8804 * 0.8804, a1x1 = 1 - 0.8804 ** 2;
  const steel = a2x2 * (4 * 15.75 + 2 * 14) + a2x1 * (2 * 51 + 2 * 14 + 4 * 10.75) + a1x1 * (2 * 51);
  const gusset = 6 * outlineArea(OUTLINES.gusset) * 0.1196;
  // Walnut dried, SG 0.55 at 12% (DECISIONS 2026-12-11, "Walnut density"): the top went 35.23 -> 38.13 lb,
  // x 0.0223 / 0.0206 = 1.0825; the steel is unchanged.
  const top = 57 * 20 * 1.5 * 0.0223;
  const want = (steel + gusset) * 0.2836 + top;
  const got = parts.reduce((n, p) => n + weight(p), 0);
  near(got, want, 1e-9, "carcass lb");
  near(want, 74.09, 0.01, "about 74 lb: 38 lb of walnut top and 36 lb of steel");
});

test("the carcass sits on the floor with its top's left front corner at the datum, every part inside the top's footprint", () => {
  for (const [W, D, H] of [[57, 20, 17.25], [72, 16, 34], [144, 24, 36], [24, 12, 20]] as const) {
    const { parts } = caseGoods.carcass({ W, D, H, gusset_x: even(W, caseGoods.gussetsPerRail(W - 6)) });
    for (const p of parts) {
      if (p.shape === "item") continue;
      const b = worldBox(p);
      assert.ok(b[0] >= -1e-9 && b[1] <= W + 1e-9 && b[2] >= -1e-9 && b[3] <= D + 1e-9 && b[4] >= -1e-9 && b[5] <= H + 1e-9, `${W}x${D}x${H} ${p.name}: ${b}`);
    }
  }
});

test("R17 placement (Dave 8 Dec): with no stated positions the gussets are spaced evenly along the rail, half a pitch at each end", () => {
  const xs = (ps: Part[], s: string) => ps.filter((p) => p.role.startsWith(`top.gusset.${s}.`)).map((p) => { const b = worldBox(p as Exclude<Part, { shape: "item" }>); return (b[0] + b[1]) / 2; });
  // Client D's size: rail 3 to 54 (51 long), pitch 17: centres 11.5, 28.5, 45.5 (8.5 from each rail end).
  const auto = caseGoods.carcass({ W: 57, D: 20, H: 17.25 }).parts;
  for (const s of ["front", "back"]) xs(auto, s).forEach((x, i) => near(x, [11.5, 28.5, 45.5][i]!, 1e-9, `${s} ${i}`));
  // 84 wide: 4 a rail on a 78 rail, pitch 19.5: 12.75, 32.25, 51.75, 71.25.
  const w84 = caseGoods.carcass({ W: 84, D: 20, H: 30 }).parts;
  xs(w84, "front").forEach((x, i) => near(x, [12.75, 32.25, 51.75, 71.25][i]!, 1e-9, `84 ${i}`));
  // A design may still state them: Client D's stated 11.25, 28.5, 45.75 are kept.
  xs(caseGoods.carcass(CLIENT_D).parts, "front").forEach((x, i) => near(x, [11.25, 28.5, 45.75][i]!, 1e-9, `Client D ${i}`));
  assert.match(caseGoods.carcass({ W: 57, D: 20, H: 17.25 }).notes.join(" "), /3 gussets on each long rail at 11-1\/2, 28-1\/2, 45-1\/2 \(spaced evenly, half a pitch at each end\)/);
});

test("a top deeper than wide (Dave 8 Dec): grain along the depth, gussets on the long (side) rails, counted by the depth", () => {
  const { parts, notes } = caseGoods.carcass({ W: 18, D: 20, H: 30 });
  const top = byRole(parts, "top.slab");
  assert.ok(top.shape === "panel" && top.grain === "lengthwise");
  assert.deepEqual(top.place.x, [0, 1, 0], "grain (local x) along Y, the longer side");
  assert.equal(top.w, 20, "length 20 along the grain");
  assert.equal(top.h, 18);
  assert.deepEqual(worldBox(top).map((x) => +x.toFixed(9)), [0, 18, 0, 20, 28.5, 30]);
  assert.equal(top.name, "Black Walnut Slab Top 18x20x1.5", "no top named: the standard slab (DECISIONS 2026-12-08)");
  const g = parts.filter((p) => p.role.startsWith("top.gusset."));
  assert.deepEqual(g.map((p) => p.role).sort(), ["top.gusset.left.1", "top.gusset.left.2", "top.gusset.left.3", "top.gusset.right.1", "top.gusset.right.2", "top.gusset.right.3"]);
  // Side top rails run y 3 to 17 (14 long), pitch 14/3: centres 5-1/3, 10, 14-2/3; long edge on the rail's inside face (x 3 and 15).
  for (const [s, xEdge, xIn] of [["left", 3, 4], ["right", 15, 14]] as const) {
    g.filter((p) => p.role.startsWith(`top.gusset.${s}.`)).forEach((p, i) => {
      const b = worldBox(p as Exclude<Part, { shape: "item" }>);
      near((b[2] + b[3]) / 2, 3 + 14 * (i + 0.5) / 3, 1e-9, `${s} ${i} y`);
      near(Math.min(b[0], b[1]), Math.min(xEdge, xIn), 1e-9, `${s} ${i} x0`);
      near(Math.max(b[0], b[1]), Math.max(xEdge, xIn), 1e-9, `${s} ${i} x1`);
      near(b[5], 28.5, 1e-9, "flush under the top");
    });
  }
  assert.match(notes.join(" "), /grain along the depth.*3 gussets on each side top rail/);
  const screws = byRole(parts, "top-screws");
  assert.ok(screws.shape === "item" && screws.qty === 12, "2 GRK screws a gusset (R17)");
  // A deep top counts its gussets on its side rails, D - 6 (Dave, 8 Dec: the rail): 3 up to a 60 rail, one more for each full 16 beyond.
  assert.equal(caseGoods.carcass({ W: 30, D: 76, H: 30 }).parts.filter((p) => p.role.startsWith("top.gusset.left.")).length, 3, "70 rails");
  assert.equal(caseGoods.carcass({ W: 30, D: 82, H: 30 }).parts.filter((p) => p.role.startsWith("top.gusset.left.")).length, 4, "76 rails");
  // A design may state them, along the depth from the front of the top.
  const stated = caseGoods.carcass({ W: 18, D: 20, H: 30, gusset_y: [6, 10, 14] }).parts.filter((p) => p.role.startsWith("top.gusset.left."));
  stated.forEach((p, i) => { const b = worldBox(p as Exclude<Part, { shape: "item" }>); near((b[2] + b[3]) / 2, [6, 10, 14][i]!, 1e-9, `stated ${i}`); });
});

test("the carcass refuses in plain words what does not fit", () => {
  const r = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => caseGoods.carcass(p), (e: unknown) => e instanceof Refusal && re.test(e.message), JSON.stringify(p));
  r({ W: 15, D: 12, H: 17.25 }, /15" top is too narrow for 3 gussets spaced evenly on its 9" rails: make it at least 17-3\/16" wide/);
  r({ W: 12, D: 14, H: 30 }, /14" deep top is too short for 3 gussets spaced evenly on its 8" side rails: make it at least 17-3\/16" deep/);
  r({ ...CLIENT_D, gusset_y: [5, 10, 15] }, /"gusset_y" is for a top deeper than it is wide/);
  r({ W: 18, D: 20, H: 30, gusset_x: [5, 9, 13] }, /deeper \(20"\) than it is wide \(18"\), so its gussets go on the side rails.*"gusset_y"/);
  r({ ...CLIENT_D, gusset_x: [11.25, 45.75] }, /51" long rail takes 3 gussets.*lists 2/);
  r({ ...CLIENT_D, W: 84, gusset_x: [10, 30, 50] }, /78" long rail takes 4 gussets/);
  r({ ...CLIENT_D, gusset_x: [4, 28.5, 45.75] }, /runs past the rail: centres go from 4-7\/8" to 52-1\/8"/);
  r({ ...CLIENT_D, gusset_x: [20, 22, 45.75] }, /overlap/);
  r({ ...CLIENT_D, H: 7 }, /too low.*at least 7-1\/2"/);
  r({ ...CLIENT_D, W: 10.5, gusset_x: [] }, /too narrow.*at least 11"/);
  r({ ...CLIENT_D, D: 7.5 }, /too shallow.*at least 8"/);
  r({ ...CLIENT_D, W: "57" }, /"W" must be a number/);
  r({ ...CLIENT_D, finish: "chrome" }, /Pick a finish/);
  r({ ...CLIENT_D, legs: "1x1" }, /no setting called "legs"/);
  r({ ...CLIENT_D, top_wood: "oak" }, /Pick a top/);
});
