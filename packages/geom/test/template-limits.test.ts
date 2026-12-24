// Templates refuse every setting whose build would fail a house-rule check (QA 2026-12-09, M16 and M15),
// and seeded property tests for the two beds and the wall panel: random settings inside a template's
// accepted ranges build with no FAIL and no SKIP, and random settings outside them are refused.
// Each limit is pinned here as a literal, with the rule it comes from (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bedPicket, bedPlatform, caseGoods, intentOf, Refusal, wallPanel, type Build, type Part } from "@gerarden-cad/core";
import { failed, runChecks, type Check } from "../src/index.ts";
import { makers, seeded, varied } from "./furniture-maker.ts";

/** Checks that SKIP on these templates today because what they check is not built yet: none. */
const KNOWN_SKIPS: string[] = [];

const checked = (template: string, build: (p: Record<string, unknown>) => Build, params: Record<string, unknown>) =>
  runChecks(build(params).parts, intentOf({ template, params }));
const problems = (cs: Check[]) => failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}`).filter((s) => !KNOWN_SKIPS.some((k) => s.startsWith(k)));
const refused = (build: (p: Record<string, unknown>) => unknown, params: Record<string, unknown>, words: RegExp) =>
  assert.throws(() => build(params), (e: unknown) => e instanceof Refusal && words.test(e.message), JSON.stringify(params));
const find = (cs: Check[], rule: string, name?: RegExp) => { const c = cs.find((x) => x.rule === rule && (!name || name.test(x.name))); assert.ok(c, rule); return c; };

const PICKET = "bed.picket@1", PLATFORM = "bed.platform@1", WALL = "wall.panel@1", CONSOLE = "case.console@1";
const king = { size: "king", finish: "gold-satin" };

// ---- M16: each setting the QA found accepted and then failed, refused in plain words

test("M16: a platform bed with vertical grain is refused (R48: bed panels are diagonal or chevron)", () => {
  refused(bedPlatform.build, { ...king, grain: "vertical" }, /vertical.*R48|R48.*vertical/);
  assert.deepEqual([...bedPlatform.GRAINS], ["chevron", "diagonal"]);
});

test("M16: rails under 1-3/4 are refused on both beds (R67: the 4-1/2 bed plates centred on the rail stay 1/2 off the floor)", () => {
  for (const build of [bedPicket.build, bedPlatform.build]) {
    refused(build, { ...king, rail_z: 1.5 }, /1-3\/4".*R67/);
    refused(build, { ...king, rail_z: 1.74 }, /1-3\/4".*R67/);
  }
  for (const [t, build] of [[PICKET, bedPicket.build], [PLATFORM, bedPlatform.build]] as const) {
    const cs = checked(t, build, { ...king, rail_z: 1.75 });
    assert.deepEqual(problems(cs), [], `${t} at 1-3/4`);
    assert.equal(find(cs, "R67").measured, "lowest sheet at z 0.500");
  }
});

test("M16: a headboard or footboard whose posts or legs would be longer than a 24 ft stick is refused (R16)", () => {
  refused(bedPicket.build, { ...king, head_h: 300 }, /288".*24 ft stick.*R16/);
  refused(bedPicket.build, { ...king, foot_h: 288.0625 }, /288".*24 ft stick.*R16/);
  assert.deepEqual(problems(checked(PICKET, bedPicket.build, { ...king, foot_h: 288 })), []);
  // The platform bed's legs stand under its 1" cap, so the board can be 289.
  refused(bedPlatform.build, { ...king, foot_h: 289.0625 }, /289".*24 ft stick.*R16/);
  assert.deepEqual(problems(checked(PLATFORM, bedPlatform.build, { ...king, foot_h: 289 })), []);
  // A 200" footboard is within every rule the checks know: it builds and passes (no house rule caps a footboard yet).
  assert.deepEqual(problems(checked(PICKET, bedPicket.build, { ...king, foot_h: 200 })), []);
});

test("M16: a wall panel wider than its straps' 58 blank allows (62-3/8) or taller than a 24 ft stick is refused (R16, R36)", () => {
  refused(wallPanel.build, { W: 70, H: 30 }, /62-3\/8".*58".*strap blank/);
  refused(wallPanel.build, { W: 62.4375, H: 30 }, /62-3\/8".*58".*strap blank/);
  assert.deepEqual(problems(checked(WALL, wallPanel.build, { W: 62.375, H: 30 })), []);
  refused(wallPanel.build, { W: 30, H: 288.0625 }, /288".*24 ft stick/);
  assert.deepEqual(problems(checked(WALL, wallPanel.build, { W: 30, H: 288 })), []);
});

const bays = (W: number, extra: Record<string, unknown> = {}) => [{ w: W - 6 - 4, ...extra }];
test("M16: a case whose side rails, side panel straps or drawer face straps would be longer than their stock is refused (R16)", () => {
  refused(caseGoods.build, { W: 40, D: 500, H: 30, bays: bays(40), back: "open", side_panels: "mesh" }, /side rails.*24 ft stick/);
  refused(caseGoods.build, { W: 40, D: 294.0625, H: 30, bays: bays(40), back: "open", side_panels: "mesh" }, /side rails.*24 ft stick/);
  refused(caseGoods.build, { W: 40, D: 70, H: 30, bays: bays(40), back: "open" }, /64-3\/8".*58".*strap blank/);
  refused(caseGoods.build, { W: 40, D: 70, H: 30, bays: bays(40), back: "open", side_panels: "hrpo" }, /64-3\/8".*58".*strap blank/);
  assert.deepEqual(problems(checked(CONSOLE, caseGoods.build, { W: 40, D: 64.375, H: 30, bays: bays(40), back: "open" })), []);
  assert.deepEqual(problems(checked(CONSOLE, caseGoods.build, { W: 40, D: 70, H: 30, bays: bays(40), back: "open", side_panels: "mesh" })), []);
  // A drawer face's straps are the bay + 1/8: a bay over 57-7/8 is refused.
  refused(caseGoods.build, { W: 68, D: 20, H: 30, bays: [{ w: 58, drawers: { faces: [7, 16.5] } }], back: "open" }, /57-7\/8".*58".*strap blank/);
  assert.deepEqual(problems(checked(CONSOLE, caseGoods.build, { W: 67.875, D: 20, H: 30, bays: [{ w: 57.875, drawers: { faces: [7, 16.5] } }], back: "open" })), []);
});

// ---- M15: slide plates against their own Blum mount blank

test("M15: drawers in a case 34 deep are refused, waiting on Dave: the plate would be longer than its 26 blank (R16)", () => {
  refused(caseGoods.build, { W: 40, D: 34, H: 30, bays: bays(40, { drawers: { faces: [7, 16.5] } }), back: "open" }, /29-1\/2".*26".*Blum mount blank.*R16.*Dave/);
  refused(caseGoods.build, { W: 40, D: 30.5625, H: 30, bays: bays(40, { drawers: { faces: [7, 16.5] } }), back: "open" }, /30-1\/2"/);
});

test("M15: drawers in a 24 deep case build, and R16 measures each plate against its own blank (an 18 slide's 24 blank)", () => {
  const cs = checked(CONSOLE, caseGoods.build, { W: 40, D: 24, H: 30, bays: bays(40, { drawers: { faces: [7, 16.5] } }), back: "open" });
  assert.deepEqual(problems(cs), []);
  assert.match(find(cs, "R16", /^No part longer/).expected, /slide plates within their Blum mount blank \(18, 20, 24 or 26\)/);
  // 30-1/2 deep: the plate is 26, exactly the 21 slide's 26 blank.
  const deep = checked(CONSOLE, caseGoods.build, { W: 40, D: 30.5, H: 30, bays: bays(40, { drawers: { faces: [7, 16.5] } }), back: "open" });
  assert.deepEqual(problems(deep), []);
});

// The test furniture sweep (tools/sweep.ts, 10 Dec 2026) found it: with a steel shelf behind a door the magnet catches on the
// shelf, its bolt run back from the door's latch tube to the shelf's front edge (R59), and on a door over an opening under
// 10-7/8 that bolt swings into the latch stile as the door opens (R68). The template took the design and the check failed it.
const narrow = (w: number, more: Record<string, unknown> = {}) => ({ W: w + 10, D: 20, H: 30, back: "open", side_panels: "mesh", bays: [{ w, door: { hinge: "L" } }], ...more });

test("sweep 10 Dec: a door over an opening under 10-7/8 with a steel shelf behind it is refused (R68: its magnet's bolt swings into the latch stile)", () => {
  refused(caseGoods.build, narrow(10.8125, { shelves: [12] }), /10-7\/8.*R68|R68.*10-7\/8/);
  refused(caseGoods.build, narrow(7.5, { shelves: [12] }), /10-7\/8/);
  // With dividers each bay carries its own shelves: the narrow door bay is refused the same way.
  refused(caseGoods.build, { W: 40, D: 20, H: 30, back: "open", side_panels: "mesh", dividers: true,
    bays: [{ w: 8, door: { hinge: "R" }, shelves: [12] }, { w: 20 }] }, /bay 1.*10-7\/8|10-7\/8.*bay 1/i);
});

test("sweep 10 Dec: at 10-7/8 the door clears its stile, and a narrow door with no shelf behind it still builds (its catch is the stile tab)", () => {
  assert.deepEqual(problems(checked(CONSOLE, caseGoods.build, narrow(10.875, { shelves: [12] }))), []);
  assert.deepEqual(problems(checked(CONSOLE, caseGoods.build, narrow(7.5))), []);
  // A shelf behind another bay's door does not touch a narrow door with none of its own.
  assert.deepEqual(problems(checked(CONSOLE, caseGoods.build, { W: 40, D: 20, H: 30, back: "open", side_panels: "mesh", dividers: true,
    bays: [{ w: 8, door: { hinge: "R" } }, { w: 20, door: { hinge: "L" }, shelves: [12] }] })), []);
});

test("M15: R16 fails a slide plate longer than its own blank, not the 58 strap blank", () => {
  const ps = caseGoods.build({ W: 40, D: 24, H: 30, bays: bays(40, { drawers: { faces: [7, 16.5] } }), back: "open" }).parts;
  const plate = ps.find((p) => p.role === "drawer.1-1.plate.L");
  assert.ok(plate && plate.shape === "linear");
  plate.length = 24.5;
  const r16 = find(runChecks(ps, { template: CONSOLE }), "R16", /^No part longer/);
  assert.equal(r16.state, "FAIL");
  assert.match(r16.measured, /1\/8 Slide Plate Drawer Top L 19.5x1.625 \(24-1\/2 > 24, its 18in Blum mount blank\)/);
});

// ---- seeded property tests: inside the ranges builds clean, outside is refused

const snap = (x: number) => Math.round(x * 16) / 16;
const SIZES = ["queen", "king", "cal-king"] as const;
const FINISHES = ["gold-satin", "black-matte", "raw-permalac"] as const;

test("picket bed: 60 random beds inside the ranges build with no FAIL and no SKIP; 60 outside are refused", () => {
  const rnd = seeded(20261209);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
  const bed = varied("picket bed", () => {
    // rail_z 1-3/4 up (R67); each board taller than rail_z + 4 (room for a picket) and at most 288 (R16); 1 to 40 pickets; 2 to 26 slats.
    const rail_z = snap(1.75 + 28 * rnd());
    return { size: pick(SIZES), finish: pick(FINISHES), rail_z, head_h: snap(rail_z + 4.0625 + (288 - rail_z - 4.0625) * rnd()),
      foot_h: snap(rail_z + 4.0625 + (288 - rail_z - 4.0625) * rnd()), pickets: 1 + Math.floor(40 * rnd()), slats: 2 + Math.floor(25 * rnd()) };
  });
  for (let i = 0; i < 60; i++) {
    const p = bed();
    assert.deepEqual(problems(checked(PICKET, bedPicket.build, p)), [], JSON.stringify(p));
  }
  for (let i = 0; i < 60; i++) {
    const base = { size: pick(SIZES), finish: pick(FINISHES) };
    const bad = pick([
      { rail_z: snap(1.7 * rnd()) }, { head_h: snap(288.0625 + 100 * rnd()) }, { foot_h: snap(288.0625 + 100 * rnd()) },
      { rail_z: 12, foot_h: snap(16 * rnd()) }, { slats: Math.floor(2 * rnd()) }, { slats: 30 + Math.floor(20 * rnd()) }, { pickets: 0 },
    ]);
    refused(bedPicket.build, { ...base, ...bad }, /./);
  }
});

test("platform bed: 60 random beds inside the ranges build with no FAIL and no SKIP; 60 outside are refused", () => {
  const rnd = seeded(91226);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
  const bed = varied("platform bed", () => {
    // rail_z 1-3/4 up (R67); the mid rail 2 above it; each board tall enough for its panel's two straps (R36) and at most 289 (R16).
    const rail_z = snap(1.75 + 18 * rnd()), head_mid_z = snap(rail_z + 2 + 20 * rnd());
    return { size: pick(SIZES), finish: pick(FINISHES), grain: pick(["chevron", "diagonal"]), rail_z, head_mid_z,
      head_h: snap(head_mid_z + 10.625 + (289 - head_mid_z - 10.625) * rnd()), foot_h: snap(rail_z + 10.625 + (289 - rail_z - 10.625) * rnd()),
      slats: 2 + Math.floor(25 * rnd()) };
  });
  for (let i = 0; i < 60; i++) {
    const p = bed();
    assert.deepEqual(problems(checked(PLATFORM, bedPlatform.build, p)), [], JSON.stringify(p));
  }
  for (let i = 0; i < 60; i++) {
    const base = { size: pick(SIZES), finish: pick(FINISHES) };
    const bad = pick([
      { rail_z: snap(1.7 * rnd()) }, { head_h: snap(289.0625 + 100 * rnd()) }, { foot_h: snap(289.0625 + 100 * rnd()) }, { grain: "vertical" },
      { foot_h: snap(16.5 * rnd()) }, { head_mid_z: snap(7.9 * rnd()) }, { slats: Math.floor(2 * rnd()) }, { slats: 30 + Math.floor(20 * rnd()) },
    ]);
    refused(bedPlatform.build, { ...base, ...bad }, /./);
  }
});

test("wall panel: 60 random panels inside the ranges build with no FAIL and no SKIP; 60 outside are refused", () => {
  const rnd = seeded(7122026);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
  // W 22 (two keyhole plates 16 apart, clear of the corners) to 62-3/8 (straps within the 58 blank, R36, R16); H 7-5/8 (R36) to 288 (R16).
  const panel = varied("wall panel", () => ({ W: snap(22 + (62.375 - 22) * rnd()), H: snap(7.625 + (288 - 7.625) * rnd()), finish: pick(FINISHES) }));
  for (let i = 0; i < 60; i++) {
    const p = panel();
    assert.deepEqual(problems(checked(WALL, wallPanel.build, p)), [], JSON.stringify(p));
  }
  for (let i = 0; i < 60; i++) {
    const bad = pick([
      { W: snap(62.4375 + 100 * rnd()), H: 30 }, { W: snap(21.9 * rnd()) + 0.0625, H: 30 },
      { W: 30, H: snap(288.0625 + 100 * rnd()) }, { W: 30, H: snap(7.5 * rnd()) + 0.0625 },
    ]);
    refused(wallPanel.build, bad, /./);
  }
});

test("case: 60 random cases the template takes build with no FAIL and no SKIP (shelf ledgers included since 10 Dec); the rest are refused in plain words (the sweep, 10 Dec)", () => {
  const { aCase } = makers(20261210);
  let built = 0;
  for (let i = 0; i < 60; i++) {
    const p = aCase();
    let cs: Check[];
    try { cs = checked(CONSOLE, caseGoods.build, p); } catch (e) { assert.ok(e instanceof Refusal, `${(e as Error).message} ${JSON.stringify(p)}`); continue; }
    built++;
    assert.deepEqual(problems(cs), [], JSON.stringify(p));
  }
  assert.ok(built >= 50, `only ${built} of 60 built: the maker should make cases the template takes`);
});

test("the random designs differ: over a long run, 3,000 cases and 3,000 leg tables, at most 1 in 100 is a repeat", () => {
  const { aCase, aLegTable } = makers(20261210);
  for (const [name, make] of [["cases", aCase], ["leg tables", aLegTable]] as const) {
    const different = new Set(Array.from({ length: 3000 }, () => JSON.stringify(make()))).size;
    assert.ok(different >= 2970, `only ${different} of 3000 ${name} are different`);
  }
});

test("a run stops when more than 1 in 100 designs is a repeat: 99 different of 100 pass, 98 stop, and a run of 60 allows none", () => {
  const run = (made: number, different: number) => () => { let i = 0; const make = varied("test", () => Math.min(i++, different - 1)); for (let k = 0; k < made; k++) make(); };
  assert.doesNotThrow(run(100, 99));
  assert.throws(run(100, 98), /designs are different, so this run would prove little/);
  assert.doesNotThrow(run(60, 60));
  assert.throws(run(60, 59), /Only 59 of 60 test designs are different/);
});

test("the ranges are shown with each template: every limit above is in the template's own words", () => {
  assert.match(bedPicket.LIMITS.rail_z!, /at least 1-3\/4.*R67/);
  assert.match(bedPicket.LIMITS.head_h!, /at most 288.*R16/);
  assert.match(bedPlatform.LIMITS.foot_h!, /at most 289.*R16/);
  assert.match(bedPlatform.LIMITS.grain!, /R48/);
  assert.match(wallPanel.LIMITS.W!, /22.*62-3\/8/);
  assert.match(caseGoods.LIMITS.D!, /294.*64-3\/8/);
  const parts: Part[] = bedPicket.build(king).parts;
  assert.ok(parts.length > 0);
});
