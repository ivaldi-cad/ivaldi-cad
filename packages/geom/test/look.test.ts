// The house looks match the house sources: the Fusion appearances the shop
// approved, not values picked by eye. Each pinned number names where it came from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STOCK, type Part } from "@gerarden-cad/core";
import { LOOKS, WOOD_LOOKS, look, type HouseLook } from "../src/index.ts";

const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

test("satin gold is Fusion's \"Gerarden Gold Powder Coat - Satin\", 196/156/72 (HANDOFF 4.5e, Codey's beds)", () => {
  assert.deepEqual(rgb(LOOKS["gold-satin"].color), [196, 156, 72]);
  assert.ok(LOOKS["gold-satin"].metalness >= 0.5, "powder over steel reads as a metal");
});

test("raw steel is \"Gerarden HRPO - Permalac Satin\": metal_f0 88/88/90, roughness 0.38, dark charcoal (R49b)", () => {
  assert.deepEqual(rgb(LOOKS.raw.color), [88, 88, 90]);
  assert.equal(LOOKS.raw.roughness, 0.38);
  assert.ok(LOOKS.raw.metalness >= 0.9, "metal_f0 is a metal's colour, so the look is a metal");
});

test("an oak look exists for Jacobean Oak stain: a dark brown wood, not a metal, darker than the house walnut", () => {
  const oak = LOOKS.oak;
  assert.ok(oak, "LOOKS has oak");
  assert.equal(oak.metalness, 0);
  const [r, g, b] = rgb(oak.color);
  assert.ok(r > g && g > b, `brown: ${r}/${g}/${b}`);
  const sum = (c: number) => rgb(c).reduce((a, x) => a + x, 0);
  assert.ok(sum(oak.color) < sum(LOOKS.walnut.color), "Jacobean is darker than the house walnut");
});

test("stainless is Fusion's \"Stainless Steel - Brushed Linear Short\" (Client Z v4 pulls): metal_f0 203/203/203, roughness 0.55, a metal", () => {
  const s = (LOOKS as Record<string, { color: number; metalness: number; roughness: number }>).stainless;
  assert.ok(s, "LOOKS has stainless");
  assert.deepEqual(rgb(s.color), [203, 203, 203]);
  assert.equal(s.metalness, 1);
  assert.ok(Math.abs(s.roughness - 0.548) < 0.01, `roughness ${s.roughness}`);
});

test("black powder coat is near-black charcoal, no metal sheen (Dave, 8 Dec: \"Switch to charcoal\")", () => {
  assert.deepEqual([LOOKS["black-matte"].color, LOOKS["black-matte"].metalness], [0x2e2f33, 0]);
});

test("adding a look changes none of the others (pinned to their sources)", () => {
  const pinned: Record<string, [number, number, number]> = {
    "black-matte": [0x2e2f33, 0, 0.75], "gold-satin": [0xc49c48, 0.85, 0.35], raw: [0x58585a, 1, 0.38],
    walnut: [0x5e4029, 0, 0.7], pine: [0xdcbf8e, 0, 0.8], oak: [0x462e1e, 0, 0.65],
  };
  for (const [k, [c, m, r]] of Object.entries(pinned)) {
    const l = (LOOKS as Record<string, { color: number; metalness: number; roughness: number }>)[k]!;
    assert.deepEqual([l.color, l.metalness, l.roughness], [c, m, r], k);
  }
});

// Every wood the shop offers draws as a wood (DECISIONS 2026-12-10 and 2026-12-11, the six woods): until then only
// walnut and pine had looks, so Ebony Oak, Jacobean Oak, white oak, red oak and maple fell through to the steel's look.
const WOOD_STOCK = [...STOCK.values()].filter((s) => s.kind === "wood").map((s) => s.id);
const lookOf = (stock: string, finish = "raw-permalac") => look({ stock, finish } as unknown as Part);
const isWoodLook = (l: string) => (WOOD_LOOKS as readonly string[]).includes(l) && LOOKS[l as HouseLook].metalness === 0;

test("every wood stock draws as a wood look, never a steel finish, whatever the steel's finish", () => {
  assert.ok(WOOD_STOCK.length >= 14, `wood stock ${WOOD_STOCK.join(", ")}`);
  for (const id of WOOD_STOCK) {
    for (const finish of ["raw-permalac", "black-matte", "gold-satin"]) {
      const l = lookOf(id, finish);
      assert.ok(isWoodLook(l), `${id} (${finish} steel) draws as "${l}", not a wood`);
    }
  }
});

test("the five woods added beside walnut each have their own colour, apart from each other and from walnut and pine", () => {
  const added = ["ebony oak", "jacobean oak", "white oak", "red oak", "maple"];
  const colours = added.map((w) => LOOKS[lookOf(`${w} 3/4`)].color);
  assert.equal(new Set([...colours, LOOKS.walnut.color, LOOKS.pine.color]).size, added.length + 2, colours.map((c) => c.toString(16)).join(", "));
  const sum = (c: number) => rgb(c).reduce((a, x) => a + x, 0);
  // Jacobean is the house oak look (Fusion's "Jacobean Oak (stain)"); Ebony is a near-black stain, darker still.
  assert.equal(lookOf("jacobean oak 3/4"), "oak");
  assert.ok(sum(LOOKS[lookOf("ebony oak 3/4")].color) < sum(LOOKS.oak.color), "Ebony is darker than Jacobean");
  // The unstained woods are light, maple the palest; red oak pinker than white oak.
  for (const w of ["white oak", "red oak", "maple"]) assert.ok(sum(LOOKS[lookOf(`${w} 3/4`)].color) > sum(LOOKS.walnut.color) * 1.8, `${w} is light`);
  assert.ok(sum(LOOKS[lookOf("maple 3/4")].color) > sum(LOOKS[lookOf("white oak 3/4")].color), "maple is paler than white oak");
  const [rr, rg, rb] = rgb(LOOKS[lookOf("red oak 3/4")].color);
  const [wr, wg, wb] = rgb(LOOKS[lookOf("white oak 3/4")].color);
  assert.ok(rr - rb > wr - wb && rr - rg > wr - wg, "red oak is pinker than white oak");
});

test("a wood's butcher block (and walnut's slab) draws in the same colour as its 3/4 panel", () => {
  const panels = WOOD_STOCK.filter((id) => id.endsWith(" 3/4"));
  assert.ok(panels.length >= 6, panels.join(", "));
  for (const panel of panels) {
    const wood = panel.slice(0, -" 3/4".length);
    const tops = WOOD_STOCK.filter((id) => id.startsWith(`${wood} `) && id !== panel);
    assert.ok(tops.length >= 1, `${panel} has a top`);
    for (const top of tops) assert.equal(lookOf(top), lookOf(panel), `${top} vs ${panel}`);
  }
});
