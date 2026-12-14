// The woods Gerarden offers (DECISIONS 2026-12-10, "Client A 14: Ebony Oak", Dave in a popup): walnut,
// Ebony-stained red oak, Jacobean-stained oak, white oak, red oak and maple. Tops (DECISIONS 2026-12-11,
// "Tops for the new woods"): butcher block in every wood; a slab in walnut only until Brandon names a slab
// supplier for the others. Densities are the USDA Wood Handbook (FPL-GTR-282, 2021, Table 5-3b) specific
// gravity at 12% moisture content, times 1.12 for the water in the wood at 12%, times water (62.43 lb/ft3,
// 0.036127 lb/in3), as PINE_DENSITY was made. Shop numbers are literals here, never read from
// constants.ts (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, caseGoods, consoleCase, cutList, Refusal, SCHEMA, stock, weight, type Design, type Part } from "../src/index.ts";
import { C } from "../src/constants.ts";
import { PROVENANCE } from "../src/rules/provenance.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const CLIENT_D = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params as Record<string, unknown>;
/** Client D's console, no top or stain named: his doors carry a wood box and his sides are wood, so every wood part is here. */
const { top_wood: _t, top_stain: _s, ...CASE } = CLIENT_D;
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

/** Each wood offered: its panel stock, its butcher block, the shop's body name, the species and its density (lb/in3). */
const WOODS = [
  { panel: "walnut 3/4", block: "walnut butcher block 1.5", name: "Walnut", top: "Black Walnut", species: "black walnut", density: 0.0223 },
  { panel: "ebony oak 3/4", block: "ebony oak butcher block 1.5", name: "Ebony Oak", species: "red oak", stain: "Ebony", density: 0.0255 },
  { panel: "jacobean oak 3/4", block: "jacobean oak butcher block 1.5", name: "Jacobean Oak", species: "red oak", stain: "Jacobean", density: 0.0255 },
  { panel: "white oak 3/4", block: "white oak butcher block 1.5", name: "White Oak", species: "white oak", density: 0.0275 },
  { panel: "red oak 3/4", block: "red oak butcher block 1.5", name: "Red Oak", species: "red oak", density: 0.0255 },
  { panel: "maple 3/4", block: "maple butcher block 1.5", name: "Maple", species: "sugar maple", density: 0.0255 },
] as const;

test("the wood densities hold their pinned values, each with the Wood Handbook as its source", () => {
  assert.equal(C.WALNUT_DENSITY.value, 0.0223);
  assert.equal(C.RED_OAK_DENSITY.value, 0.0255);
  assert.equal(C.WHITE_OAK_DENSITY.value, 0.0275);
  assert.equal(C.MAPLE_DENSITY.value, 0.0255);
  for (const k of ["WALNUT_DENSITY", "RED_OAK_DENSITY", "WHITE_OAK_DENSITY", "MAPLE_DENSITY"] as const) {
    assert.equal(C[k].unit, "lb/in3", k);
    assert.match(PROVENANCE[k].source, /FPL-GTR-282/, k);
    assert.match(PROVENANCE[k].source, /Table 5-3b/, k);
    assert.match(PROVENANCE[k].source, /12% MC/, k);
  }
});

test("walnut weighs dried, SG 0.55 at 12% (Wood Handbook Table 5-3b), not green, SG 0.51 (DECISIONS 2026-12-11, \"Walnut density\")", () => {
  // Walnut was 0.0206, the green SG 0.51 run through the 12% sum while its source said 12%. Dave, 2026-12-11:
  // fix it to the dried value from the same table. Walnut parts weigh 0.0223 / 0.0206 = 1.0825 of what they did
  // (0.55 / 0.51 = 1.078 before the rounding to four places).
  assert.match(PROVENANCE.WALNUT_DENSITY.source, /SG 0\.55 at 12% MC/);
  assert.match(PROVENANCE.WALNUT_DENSITY.source, /0\.55 x 1\.12 x 0\.036127/);
  assert.match(PROVENANCE.WALNUT_DENSITY.source, /Dave 2026-12-11/);
  assert.equal(PROVENANCE.WALNUT_DENSITY.date, "2026-12-11");
  // Client D's 57 x 20 top in the walnut slab, 1-1/2 thick: 1710 in3 x 0.0223 = 38.133 lb (it read 35.226 lb green).
  const { parts } = caseGoods.build({ ...CASE, panel_wood: "walnut 3/4", top_wood: "walnut slab 1.5" });
  near(weight(parts.find((p) => p.stock === "walnut slab 1.5")!), 38.133, 1e-9, "walnut slab top");
  // A 3/4 walnut plank 5 x 20: 75 in3 x 0.0223 = 1.6725 lb.
  const plank = stock("walnut 3/4");
  near(75 * (plank.kind === "wood" ? plank.density : 0), 1.6725, 1e-12, "a 5 x 20 walnut plank");
});

test("each density is its specific gravity at 12% x 1.12 x water, to four places (Wood Handbook Table 5-3b)", () => {
  const water = 62.43 / 1728;
  const fromSG = (sg: number) => Math.round(sg * 1.12 * water * 1e4) / 1e4;
  assert.equal(fromSG(0.55), 0.0223, "black walnut, SG 0.55");
  assert.equal(fromSG(0.63), 0.0255, "northern red oak, SG 0.63");
  assert.equal(fromSG(0.68), 0.0275, "white oak, SG 0.68");
  assert.equal(fromSG(0.63), 0.0255, "sugar maple, SG 0.63");
  assert.equal(fromSG(0.35), 0.0142, "eastern white pine, SG 0.35: the way PINE_DENSITY was made");
});

test("every wood offered is in the catalogue: 3/4 panel boards 5 wide, and a butcher block 1-1/2 thick on 1-1/2 staves", () => {
  for (const w of WOODS) {
    const p = stock(w.panel), b = stock(w.block);
    assert.ok(p.kind === "wood" && p.t === 0.75 && p.w === 5 && p.species === w.species && p.density === w.density, w.panel);
    assert.ok(b.kind === "wood" && b.t === 1.5 && b.w === 1.5 && b.species === w.species && b.density === w.density, w.block);
    assert.equal(p.kind === "wood" ? p.stain : "", "stain" in w ? w.stain : undefined, `${w.panel} stain`);
    assert.equal(b.kind === "wood" ? b.stain : "", "stain" in w ? w.stain : undefined, `${w.block} stain`);
  }
});

test("the templates offer the six woods as panels, a butcher block in each, and a slab in walnut only (Dave 2026-12-11)", () => {
  assert.deepEqual(caseGoods.PANEL_WOODS, WOODS.map((w) => w.panel));
  assert.deepEqual(caseGoods.TOP_WOODS, ["walnut slab 1.5", ...WOODS.map((w) => w.block)]);
});

test("a case in each wood, panels and butcher block top: every wood part weighs its size times the wood's density", () => {
  for (const w of WOODS) {
    const { parts } = caseGoods.build({ ...CASE, panel_wood: w.panel, top_wood: w.block });
    const wood = parts.filter((p) => p.stock === w.panel || p.stock === w.block);
    const planks = wood.filter((p) => p.stock === w.panel), top = wood.filter((p) => p.stock === w.block);
    assert.ok(planks.length >= 4, `${w.panel}: door and side planks`);
    assert.equal(top.length, 1, `${w.block}: one top`);
    for (const p of wood) {
      assert.ok(p.shape === "panel", p.name);
      const t = p.stock === w.panel ? 0.75 : 1.5;
      near(weight(p), p.w * p.h * t * w.density, 1e-9, p.name);
    }
    near(weight(top[0]!), 57 * 20 * 1.5 * w.density, 1e-9, `${w.block} top`);
    for (const p of planks) assert.match(p.name, new RegExp(`^${w.name} Plank 3/4 - `), p.name);
    assert.equal(top[0]!.name, `${"top" in w ? w.top : w.name} Butcher Block Top 57x20x1.5`);
    assert.equal(top[0]!.process, "bought panel");
    // No other wood slipped in: every wood part is this wood.
    const others = parts.filter((p: Part) => p.shape === "panel" && stock(p.stock).kind === "wood" && p.stock !== w.panel && p.stock !== w.block);
    assert.deepEqual(others.map((p) => p.name), [], w.panel);
  }
});

test("a walnut case takes the walnut slab, the standard, and it weighs its size times walnut's density", () => {
  const { parts } = caseGoods.build({ ...CASE, panel_wood: "walnut 3/4", top_wood: "walnut slab 1.5" });
  const top = parts.filter((p) => p.stock === "walnut slab 1.5");
  assert.equal(top.length, 1);
  assert.equal(top[0]!.name, "Black Walnut Slab Top 57x20x1.5");
  near(weight(top[0]!), 57 * 20 * 1.5 * 0.0223, 1e-9, "walnut slab");
});

test("left out, the top is the walnut slab on walnut and the butcher block of the panel wood on every other wood", () => {
  for (const w of WOODS) {
    const top = caseGoods.carcass({ W: 60, D: 18, H: 30, panel_wood: w.panel }).parts.find((p) => p.role === "top.slab")!;
    assert.equal(top.stock, w.panel === "walnut 3/4" ? "walnut slab 1.5" : w.block, w.panel);
  }
});

test("a slab in any wood but walnut is refused in plain words naming Dave's 2026-12-11 decision", () => {
  for (const w of WOODS.filter((x) => x.panel !== "walnut 3/4")) {
    const wood = w.panel.replace(" 3/4", "");
    assert.throws(() => caseGoods.carcass({ W: 60, D: 18, H: 30, panel_wood: w.panel, top_wood: `${wood} slab 1.5` }),
      (e: unknown) => e instanceof Refusal && e.message ===
        `There is no ${wood} slab: a slab top comes in walnut only until Brandon names a slab supplier for the other woods (Dave, 2026-12-11, "Tops for the new woods"). Pick ${w.block}, its butcher block.`,
      w.panel);
  }
});

test("the top still matches the panel wood (R17): a red oak case does not take a walnut or a maple top", () => {
  for (const top of ["walnut slab 1.5", "walnut butcher block 1.5", "maple butcher block 1.5"]) {
    assert.throws(() => caseGoods.carcass({ W: 60, D: 18, H: 30, panel_wood: "red oak 3/4", top_wood: top }),
      (e: unknown) => e instanceof Refusal && e.message === "Pick a top: red oak butcher block 1.5 (a butcher block; a slab comes in walnut only, Dave 2026-12-11).", top);
  }
});

test("the cut list names the wood and the weight counts it", () => {
  const { parts } = caseGoods.carcass({ W: 60, D: 18, H: 30, panel_wood: "white oak 3/4" });
  assert.deepEqual(cutList(parts).wood.map((l) => [l.qty, l.part, l.sizeText]), [[1, "White Oak Butcher Block panel, lengthwise", "60 x 18 x 1-1/2"]]);
});

test("the customer's words name the stain with the wood: Ebony-stained red oak", () => {
  const design = (params: Record<string, unknown>): Design => ({ schema: SCHEMA, customer: "Test", job: "Woods", item: "Console", version: "v1", qty: 1, template: consoleCase.ID, params, overrides: [] });
  const spec = buildDesign(design({ ...CASE, panel_wood: "ebony oak 3/4" })).customer!.spec;
  assert.ok(spec.includes("Steel: hot-rolled steel, satin clear coat. Wood: Ebony-stained red oak."), spec.join("\n"));
  assert.ok(spec.includes("2 doors, each an Ebony-stained red oak panel below a steel mesh panel; an 18\" open bay between."), spec.join("\n"));
  assert.ok(spec.some((s) => /^1-1\/2" ebony oak butcher block top, 1" overhang\.$/.test(s)), spec.join("\n"));
  const plain = buildDesign(design({ ...CASE, panel_wood: "maple 3/4" })).customer!.spec;
  assert.ok(plain.includes("Steel: hot-rolled steel, satin clear coat. Wood: sugar maple."), plain.join("\n"));
});
