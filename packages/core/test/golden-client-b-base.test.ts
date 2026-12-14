// Client B's kitchen base v8 r2 r3, rebuilt through the bar (goldens/kitchens): every body of his Fusion file matched by
// name and box but the differences pinned below, each with its cause (Dave's answers of 10 and 11 Dec, DECISIONS.md, and the
// house rules). His names are mapped to the house names on the test side (client-b-base-rename.ts); the golden file is never
// changed. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bar, compareToGolden, goldenParts, worldBox, type Part } from "../src/index.ts";
import { CLIENT_B_BASE } from "./client-b-kitchen.ts";
import { clientBBaseName } from "./client-b-base-rename.ts";

const G = path.resolve(import.meta.dirname, "../../../goldens/kitchens");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, f), "utf8"));
const golden = goldenParts(read("client-b-base-v8r2-r3.json"), read("client-b-base-v8r2-r3.rules.json")).map((g) => ({ ...g, name: clientBBaseName(g.name, g.box) }));
const H80 = "Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size))";

test("his base, rebuilt: every Fusion body matched by name and box but the differences pinned here", () => {
  const c = compareToGolden(bar.build(CLIENT_B_BASE).parts, golden, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  const strap = (who: string, len: string) => [`box 1/8x1.5 Strap Bottom - ${who} ${len}`, `box 1/8x1.5 Strap Top - ${who} ${len}`];
  const door = (n: string, w: string, tube: string, ang: string) => [
    `missing 1/8x1.5 Strap Bottom - Base Door ${n} ${w}`, `missing 1/8x1.5 Strap Top - Base Door ${n} ${w}`,
    ...["Bottom", "Top"].map((s) => `missing 1x1 Tube - Base Door ${n} ${s} ${tube} LP`), ...["Left", "Right"].map((s) => `missing 1x1 Tube - Base Door ${n} ${s} 30 LP`),
    ...["Bottom", "Top"].map((s) => `missing 1x1x1/8 Angle - Base Door ${n} ${s} ${ang} LP`), ...["Left", "Right"].map((s) => `missing 1x1x1/8 Angle - Base Door ${n} ${s} 28 LP`),
    `missing 16ga HRPO Panel - Base Door ${n} 11.125x27.375`, `missing Hinge X-04838 weld-on barrel 3in - Base Door ${n} 1`, `missing Hinge X-04838 weld-on barrel 3in - Base Door ${n} 2`,
    ...["bar", "post (bottom)", "post (top)"].map((p) => `missing Stainless Handle - Door ${n} (his pair under 30) - ${p}`),
  ];
  assert.deepEqual(left, [
    // The straps follow the HRPO panels (R36), 3/16 off his.
    ...strap("Door C", "21.625"), ...strap("Door R", "21.625"), ...strap("Side L", "17.625"), ...strap("Side R", "17.625"),
    ...["Bottom", "Mid", "Top"].flatMap((d) => strap(`Drawer ${d}`, "34.125")),
    // R17: 6 on the front rails (he has 7) and 7 on the back (he has 8), spaced evenly; over his fridge one gusset on the side rail,
    // 8 back (the house rule on the room floor; his is 12 back), and none on the right side rail (he has one).
    ...Array.from({ length: 7 }, () => "box 11ga Top Gusset 3.72x1 Back"), "missing 11ga Top Gusset 3.72x1 Back",
    ...Array.from({ length: 6 }, () => "box 11ga Top Gusset 3.72x1 Front"), "missing 11ga Top Gusset 3.72x1 Front",
    "box 11ga Top Gusset 3.72x1 Side L", "missing 11ga Top Gusset 3.72x1 Side R",
    // Dividers 1 up off the floor and their tops at the stile tops (R42); his stop 1 lower. The fridge's: 1/2 off the floor, as his.
    "box 16ga Divider C 17.9375x28.5", "box 16ga Divider Fridge 17.9375x33 (1/2 off floor)", "box 16ga Divider R 17.9375x28.5",
    // Floors and shelves 1/8 under the depth ID and 1/4 off a side or a divider beside the fridge (R42).
    "box 16ga Floor 2 28.9402x17.875", "box 16ga Floor 4 50.4701x17.875", "box 16ga Shelf 2 28.9402x17.875", "box 16ga Shelf 4 50.4701x17.875",
    // His 27-1/2 bay is a pair of doors; pairs only where one door would be over 30 (Dave 2026-12-10): one door here.
    ...door("1", "11.375", "13.75", "11.75"), ...door("2", "11.375", "13.75", "11.75"), "missing 1x1 Door Center L 29.5",
    ...strap("Door L", "25.625").map((s) => s.replace(/^box/, "extra")), "extra 16ga HRPO Panel - Door L 25.375x27.375",
    ...["Bottom", "Top"].map((s) => `extra 1x1 Tube - Door L ${s} 28 LP`), ...["Left", "Right"].map((s) => `extra 1x1 Tube - Door L ${s} 30 LP`),
    ...["Bottom", "Top"].map((s) => `extra 1x1x1/8 Angle - Door L ${s} 26 LP`), ...["Left", "Right"].map((s) => `extra 1x1x1/8 Angle - Door L ${s} 28 LP`),
    ...["bar", "post (bottom)", "post (top)"].map((p) => `extra Stainless Handle - Door L - ${p}`),
    // The house hinge and catch; his are placeholder barrels and no catch.
    ...["1", "2"].flatMap((k) => [`missing Hinge X-04838 weld-on barrel 3in - Door C ${k}`, `missing Hinge X-04838 weld-on barrel 3in - Door R ${k}`]),
    ...["Door C", "Door L", "Door R"].flatMap((d) => ["Bottom", "Top"].flatMap((h) => ["brass bushing", "door half", "frame half (pin)"].map((b) => `extra ${H80} - ${d} ${h} - ${b}`))),
    ...["Door C", "Door L", "Door R"].map((d) => `extra Door Catch Magnet 1/2 on 1/4-20 Bolt - ${d}`),
    // The back stiles at the ends stay on every back frame (DECISIONS 2026-12-09).
    "extra 2x1 Back Stile R 29.5",
    // His river top (two walnut slabs and a teal epoxy river) is an option still to come; the house top is one butcher block.
    "missing Teal Epoxy River 1.5 thick, full length (PMS 3272)", "missing Walnut Butcher Block Top - Back slab 144x1.5 (river edge)",
    "missing Walnut Butcher Block Top - Front slab 144x1.5 (river edge)", "extra Black Walnut Butcher Block Top 144x24x1.5",
    // Every shelf also on a ledger along its front and back (Dave 2026-12-11, "Add front and back ledgers"), 2 short of the space
    // (R42; Dave 2026-12-11, "2 short, as R42"; wall to wall they were 29.4402 and 50.9701).
    ...[["2", "27.4402"], ["4", "48.9701"]].flatMap(([k, l]) => [`extra 1x1x1/8 Angle Shelf Ledger ${k} Back ${l}`, `extra 1x1x1/8 Angle Shelf Ledger ${k} Front ${l}`]),
    // Two handles on each 34-1/2 drawer face (centres at x 63-1/2 and 80-1/2, a quarter of the 34 opening in from each side), where
    // his file has one centred at 72 (R38;
    // DECISIONS 2026-12-11, "Two handles over 30"). Dave, 2026-12-11, "Yes, two on both" (KNOWN-DIFFERENCES).
    ...["Bottom", "Mid", "Top"].flatMap((d) => ["bar", "post (left)", "post (right)"].flatMap((b) => [
      `missing Stainless Handle - Drawer ${d} - ${b}`, `extra Stainless Handle - Drawer ${d} (left) - ${b}`, `extra Stainless Handle - Drawer ${d} (right) - ${b}`])),
  ].sort());
  assert.equal(c.goldenCount, 195);
  assert.equal(c.matched, 117 - 9); // less his 3 drawer handles' 9 bodies (two on each face since Dave's "Yes, two on both", 2026-12-11)
});

test("his base: the fridge bay, the drawers and the 48 pair match his boxes", () => {
  const ps = bar.build(CLIENT_B_BASE).parts;
  const box = (ps: Part[], role: string) => { const p = ps.find((q) => q.role === role)!; assert.ok(p && p.shape !== "item", role); return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4)); };
  const his = (name: string) => golden.find((g) => g.name === name)!.box.map((x) => +x.toFixed(4));
  assert.deepEqual(box(ps, "appliance.1.back"), his("16ga HRPO Fridge Back Panel 20.5x34 (16 vent slots 6x0.5, 1/2 off floor)"));
  assert.deepEqual(box(ps, "face.centre.4"), his("1x1 Door Center 29.5"));
  assert.deepEqual(box(ps, "face.stile.L"), his("2x1 Stile L 34.5"));
});
