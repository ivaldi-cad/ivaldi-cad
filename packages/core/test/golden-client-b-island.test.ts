// Client B's island v5 (goldens/kitchens), rebuilt on the case builder from CLIENT_B_ISLAND: every body of his Fusion file
// matched by name and box but the differences pinned below, each with its cause (DECISIONS 2026-12-10 Client B kitchen 4, 7, 8,
// 9 and 10, 2026-12-11 ledgers, and the house rules). Every group OK'd by Dave 2026-12-11 ("OK, log them") and
// logged on goldens/KNOWN-DIFFERENCES.md (docs/phase5/island-differences.md lists them). His names are mapped to the house
// names on the test side (client-b-island-rename.ts); the golden file is never changed. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { consoleCase, compareToGolden, goldenParts, worldBox, type Part } from "../src/index.ts";
import { CLIENT_B_ISLAND } from "./client-b-kitchen.ts";
import { clientBIslandName } from "./client-b-island-rename.ts";

const G = path.resolve(import.meta.dirname, "../../../goldens/kitchens");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, f), "utf8"));
const golden = goldenParts(read("client-b-island-v5.json"), read("client-b-island-v5.rules.json")).map((g) => ({ ...g, name: clientBIslandName(g.name, g.box) }));
const H80 = "Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size))";
const RIVER = ["missing Teal Epoxy River 1.5 thick, full length (PMS 3272)", "missing Walnut Butcher Block Top - Back slab 72x1.5 (river edge)",
  "missing Walnut Butcher Block Top - Front slab 72x1.5 (river edge)", "extra Black Walnut Butcher Block Top 72x30x1.5"];

test("his island, rebuilt: every Fusion body matched by name and box but the differences pinned here (each OK'd by Dave 2026-12-11)", () => {
  const c = compareToGolden(consoleCase.build(CLIENT_B_ISLAND).parts, golden, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  const strap = (who: string, len: string) => [`extra 1/8x1.5 Strap Bottom - ${who} ${len}`, `extra 1/8x1.5 Strap Top - ${who} ${len}`];
  const pairHalf = (n: "CL" | "CR", inner: "Left" | "Right") => [
    ...["Bottom 11", "Top 11", `${inner} 27.795`].map((s) => `missing 1x1 Tube - Door ${n} ${s} LP`),
    ...["Bottom 9", "Top 9", `${inner} 25.795`].map((s) => `missing 1x1x1/8 Angle - Door ${n} ${s} LP`),
    `missing 16ga HRPO Panel - Door ${n} 8.75x25.545`,
    ...["bar", "post (bottom)", "post (top)"].map((p) => `missing Stainless Handle - Door ${n} (his pair under 30) - ${p}`),
  ];
  assert.deepEqual(left, [
    // 1. The straps (R36; Client B kitchen 8): two on every HRPO panel, doors, sides and back. He has none on the island.
    ...strap("Side L", "23.625"), ...strap("Side R", "23.625"), ...strap("Back L", "17.625"), ...strap("Back C", "21.625"), ...strap("Back R", "17.625"),
    ...strap("Door L", "16.125"), ...strap("Door C", "20.125"), ...strap("Door R", "16.125"),
    // 2. The panels at R43's size, angle OD - 5/8 (Client B kitchen 8); his are OD - 1/4, so each is 3/16 off on every edge.
    "box 16ga HRPO Panel - Side L 23.375x26.67", "box 16ga HRPO Panel - Side R 23.375x26.67",
    "box 16ga HRPO Panel - Back L 17.375x26.67", "box 16ga HRPO Panel - Back C 21.375x26.67", "box 16ga HRPO Panel - Back R 17.375x26.67",
    "box 16ga HRPO Panel - Door L 15.875x25.17", "box 16ga HRPO Panel - Door R 15.875x25.17",
    // 3. R17's count (Client B kitchen 7): 3 on each 66 rail, spaced evenly (his 2 match the outer two).
    "extra 11ga Top Gusset 3.72x1 Front", "extra 11ga Top Gusset 3.72x1 Back",
    // 4. Dividers 1 up off the floor and to the stile tops (R57, Client C bar 5, 2026-12-10); his stand on his floor.
    "box 16ga Divider L 23.9375x26.295", "box 16ga Divider R 23.9375x26.295",
    // 5. The floor and shelves by R42 (2026-12-08; Client A 12): one floor a bay, 1/8 under the depth ID; his floor is one 66 x 24.
    "missing 16ga Cabinet Floor 66x24", "extra 16ga Floor L 20.7188x23.875", "extra 16ga Floor C 23.9375x23.875", "extra 16ga Floor R 20.7188x23.875",
    "box 16ga Shelf L 20.7188x23.875", "box 16ga Shelf C 23.9375x23.875", "box 16ga Shelf R 20.7188x23.875",
    // 6. Ledgers 2 short of the space (R42; 2026-12-11), and along every shelf's front and back too (2026-12-11).
    ...["L", "C", "R"].flatMap((b) => [`box 1x1x1/8 Angle Shelf Ledger ${b} Left 22`, `box 1x1x1/8 Angle Shelf Ledger ${b} Right 22`]),
    ...[["L", "18.9701"], ["C", "21.9402"], ["R", "18.9701"]].flatMap(([b, l]) => [`extra 1x1x1/8 Angle Shelf Ledger ${b} Back ${l}`, `extra 1x1x1/8 Angle Shelf Ledger ${b} Front ${l}`]),
    // 7. Pairs only over 30 (Client B kitchen 4): one 22-1/2 door on the 22 bay, not his pair of 11s; its outer stiles are his.
    ...pairHalf("CL", "Right"), ...pairHalf("CR", "Left"),
    "extra 1x1 Tube - Door C Bottom 22.5 LP", "extra 1x1 Tube - Door C Top 22.5 LP", "extra 1x1x1/8 Angle - Door C Bottom 20.5 LP", "extra 1x1x1/8 Angle - Door C Top 20.5 LP",
    "extra 16ga HRPO Panel - Door C 19.875x25.17", ...["bar", "post (bottom)", "post (top)"].map((p) => `extra Stainless Handle - Door C - ${p}`),
    // 8. The house hinge and catch (as his base and upper, and the Client C bar's logged differences); his are placeholder barrels.
    ...["Door L", "Door C", "Door R"].flatMap((d) => ["Bottom", "Top"].flatMap((h) => ["brass bushing", "door half", "frame half (pin)"].map((b) => `extra ${H80} - ${d} ${h} - ${b}`))),
    ...["Door L", "Door C", "Door R"].map((d) => `extra Door Catch Magnet 1/2 on 1/4-20 Bolt - ${d}`),
    ...["L", "R", "CL", "CR"].flatMap((d) => [`missing Hinge X-04838 weld-on barrel 3in - Door ${d} 1`, `missing Hinge X-04838 weld-on barrel 3in - Door ${d} 2`]),
    // 9. His river top waits (Client B kitchen 10: after the cabinet parts); the house top is one walnut butcher block.
    ...RIVER,
    // 10. The casters (R56; Client B kitchen 9): one WEIBIDA envelope a corner; his "Casters Rev1" is four bodies a corner. Its
    // mounted height (3.955) is his Rev1's until Kyle measures a WEIBIDA (Dave 2026-12-11, "His 3.955 until measured").
    ...["FL", "FR", "BL", "BR"].flatMap((k) => [1, 2, 3, 4].map((b) => `missing Casters Rev1 - ${k} - Body${b}`)),
    ...["FL", "FR", "BL", "BR"].map((k) => `extra WEIBIDA 3in Locking Plate Caster - ${k}`),
  ].sort());
  assert.equal(c.goldenCount, 140);
  // The legs, the caster plates, the whole front, back and side frames, the side, back and door angle frames, the door tubes
  // (the middle door's outer two his pair's), his two outer handles and two gussets each rail.
  assert.equal(c.matched, 74);
  // Without his river top (3 bodies, Client B kitchen 10): 74 of his 137 cabinet bodies.
  assert.equal(c.mismatches.filter((m) => RIVER.includes(`${m.kind} ${m.name}`)).length, 4);
});

test("his island: the caster plates, the legs on them and the framed back match his boxes", () => {
  const ps = consoleCase.build(CLIENT_B_ISLAND).parts;
  const box = (role: string) => { const p = ps.find((q) => q.role === role)!; assert.ok(p && p.shape !== "item", role); return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4)); };
  const his = (name: string) => golden.find((g) => g.name === name)!.box.map((x) => +x.toFixed(4));
  assert.deepEqual(box("caster.plate.FL"), his("1/4 Caster Mount Plate 3x3 FL"));
  assert.deepEqual(box("frame.leg.BR"), his("2x2 Leg BR 30.295"));
  assert.deepEqual(box("backpanel.L.frame.left"), his("1x1x1/8 Angle - Back L Left 27.295 LP"));
  assert.deepEqual(box("backpanel.R.frame.top"), his("1x1x1/8 Angle - Back R Top 18 LP"));
});
