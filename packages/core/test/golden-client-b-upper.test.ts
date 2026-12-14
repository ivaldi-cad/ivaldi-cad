// Client B's kitchen upper v8 r2 r3 (goldens/kitchens, QTY 2, one drawn as "Upper L"), rebuilt in house terms from
// CLIENT_B_UPPER. Every body of his Fusion file is matched by name and box but the differences Dave's decisions make (DECISIONS
// 2026-12-10 and 2026-12-11: how an upper hangs, its top flush at the back, door pairs, R13, R17, R36, R42, ledgers, back
// stiles), each pinned below and waiting on his dated OK in goldens/KNOWN-DIFFERENCES.md. His names are mapped to the house
// names here only (the golden file itself is never changed). Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { consoleCase, compareToGolden, goldenParts, worldBox, type Part } from "../src/index.ts";
import { CLIENT_B_UPPER } from "./client-b-kitchen.ts";

const G = path.resolve(import.meta.dirname, "../../../goldens/kitchens");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, f), "utf8"));
/** His names, as the house names the same part. "Upper L" is his cabinet label; the outer stiles of his door pair are the
 * house door's stiles. A depth member's length becomes the house's so the pair is compared by box: the 1 in shows there. */
const RENAME: [RegExp, string][] = [
  [/ - Upper L /, " - "], [/^(11ga Top Gusset 3\.72x1) Upper L /, "$1 "], [/^Walnut Butcher Block Top /, "Black Walnut Butcher Block Top "],
  [/^(1x1 Tube|1x1x1\/8 Angle) - Door L Left /, "$1 - Door Left "], [/^(1x1 Tube|1x1x1\/8 Angle) - Door R Right /, "$1 - Door Right "],
  [/^(2x[12] Side [LR] (Top|Bottom) Rail) 17$/, "$1 18"], [/^(1x1x1\/8 Angle - Side [LR] (Top|Bottom)) 17 LP$/, "$1 18 LP"],
  [/^(16ga HRPO Panel - Side [LR]) 16\.375x32\.375$/, "$1 17.375x32.375"], [/^(1\/8x1\.5 Strap (Top|Bottom) - Side [LR]) 16\.625$/, "$1 17.625"],
];
/** His four ledgers carry one name; the house names each by its shelf (from the bottom) and its end. */
const ledger = (name: string, b: readonly number[]) =>
  name === "1x1x1/8 Angle Shelf Ledger Upper L 15" ? `1x1x1/8 Angle Shelf Ledger ${b[4]! < 18 ? 1 : 2} ${b[0]! < 18 ? "Left" : "Right"} 16` : name;
const golden = goldenParts(read("client-b-upper-v8r2-r3.json"), read("client-b-upper-v8r2-r3.rules.json"))
  .map((g) => ({ ...g, name: ledger(RENAME.reduce((n, [re, to]) => n.replace(re, to), g.name), g.box) }));
const box = (ps: Part[], role: string) => { const p = ps.find((q) => q.role === role)!; assert.ok(p && p.shape !== "item", role); return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4)); };

test("his upper, rebuilt: every Fusion body matched by name and box but the differences Dave's decisions make", () => {
  const c = compareToGolden(consoleCase.build(CLIENT_B_UPPER).parts, golden, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  assert.deepEqual(left, [
    // The top flush at the back (DECISIONS 2026-12-10, "Kitchen upper top"): his 23 top is 1 over his back legs, so on the
    // same top the house frame is 1 deeper. The back legs and back bottom rail sit 1 further back; every depth member is 1
    // longer (side rails, side panel angles and panels 18 and 17-3/8, not his 17 and 16-3/8; ledgers 16, not his 15).
    "box 2x1 Back Bottom Rail 30",
    // A hung case's legs on welded 1/8 end caps, 1/8 shorter (R32; Dave 2026-12-11, "Yes, caps on every hung case").
    ...["FL", "FR", "BL", "BR"].flatMap((k) => [`missing 2x2 Leg ${k} 36`, `extra 2x2 Leg ${k} 35.875`, `extra 1/8 End Cap 2x2 ${k} (bottom of leg, R32)`]),
    "box 2x1 Side L Top Rail 18", "box 2x1 Side R Top Rail 18", "box 2x2 Side L Bottom Rail 18", "box 2x2 Side R Bottom Rail 18",
    "box 1x1x1/8 Angle - Side L Bottom 18 LP", "box 1x1x1/8 Angle - Side L Top 18 LP", "box 1x1x1/8 Angle - Side L Right 33 LP",
    "box 1x1x1/8 Angle - Side R Bottom 18 LP", "box 1x1x1/8 Angle - Side R Top 18 LP", "box 1x1x1/8 Angle - Side R Right 33 LP",
    "box 16ga HRPO Panel - Side L 17.375x32.375", "box 16ga HRPO Panel - Side R 17.375x32.375",
    "box 1x1x1/8 Angle Shelf Ledger 1 Left 16", "box 1x1x1/8 Angle Shelf Ledger 1 Right 16", "box 1x1x1/8 Angle Shelf Ledger 2 Left 16", "box 1x1x1/8 Angle Shelf Ledger 2 Right 16",
    // The straps follow the HRPO panels (R36), 3/16 off his, and 1 longer with the panel.
    "box 1/8x1.5 Strap Bottom - Side L 17.625", "box 1/8x1.5 Strap Bottom - Side R 17.625", "box 1/8x1.5 Strap Top - Side L 17.625", "box 1/8x1.5 Strap Top - Side R 17.625",
    // An upper hangs (2026-12-10): a 2x2 back top rail flush with the back legs' backs, not his 1x1; two 11 ga keyhole
    // plates on it and two 11 ga pads on the back legs' feet, none in his.
    "missing 1x1 Back Top Rail 30", "extra 2x2 Back Top Rail (hanging) 30",
    "extra 11ga Mounting Plate - keyhole 2x2 (x 10)", "extra 11ga Mounting Plate - keyhole 2x2 (x 26)",
    "extra 11ga Spacer Pad 2x2 - back leg L", "extra 11ga Spacer Pad 2x2 - back leg R",
    // The back stiles at the ends stay on every back frame (DECISIONS 2026-12-09).
    "extra 2x1 Back Stile L 32", "extra 2x1 Back Stile R 32",
    // R17 (Client B kitchen 7; 2026-12-11, both rails of a hung case): 3 on each 30 rail spaced evenly (he has 2 on each), and
    // no side gussets on a top wider than it is deep (he has one each side).
    "box 11ga Top Gusset 3.72x1 Front", "box 11ga Top Gusset 3.72x1 Front", "extra 11ga Top Gusset 3.72x1 Front",
    "box 11ga Top Gusset 3.72x1 Back", "box 11ga Top Gusset 3.72x1 Back", "extra 11ga Top Gusset 3.72x1 Back",
    "missing 11ga Top Gusset 3.72x1 Side L", "missing 11ga Top Gusset 3.72x1 Side R",
    // Door pairs only where one door would be over 30 (Client B kitchen 4): one 26-1/2 door on the 26 bay, not his pair of 13s
    // on a 1x1 centre tube. Its outer stiles match his (renamed above); his inner stiles, rails, centre tube and meshes do not.
    "missing 1x1 Door Center 33",
    "missing 1x1 Tube - Door L Bottom 13 LP", "missing 1x1 Tube - Door L Top 13 LP", "missing 1x1 Tube - Door L Right 33.5 LP",
    "missing 1x1 Tube - Door R Bottom 13 LP", "missing 1x1 Tube - Door R Top 13 LP", "missing 1x1 Tube - Door R Left 33.5 LP",
    "missing 1x1x1/8 Angle - Door L Bottom 11 LP", "missing 1x1x1/8 Angle - Door L Top 11 LP", "missing 1x1x1/8 Angle - Door L Right 31.5 LP",
    "missing 1x1x1/8 Angle - Door R Bottom 11 LP", "missing 1x1x1/8 Angle - Door R Top 11 LP", "missing 1x1x1/8 Angle - Door R Left 31.5 LP",
    "missing #9 Expanded Mesh - Door L 10.375x30.875 (hand cut)", "missing #9 Expanded Mesh - Door R 10.375x30.875 (hand cut)",
    "extra 1x1 Tube - Door Bottom 26.5 LP", "extra 1x1 Tube - Door Top 26.5 LP", "extra 1x1x1/8 Angle - Door Bottom 24.5 LP", "extra 1x1x1/8 Angle - Door Top 24.5 LP",
    "extra #9 Expanded Mesh 1/8 - Door 23.875x30.875",
    // No handle on a mesh door (R13, Client B kitchen 6): his two stainless handles (Body1 to Body3 each) have no house part.
    "missing Body1", "missing Body1", "missing Body2", "missing Body2", "missing Body3", "missing Body3",
    // The house hinge (Gerarden weld-on bullet hinge) and magnet catch; his are X-04838 placeholder barrels, a pair a door.
    ...["Bottom", "Top"].flatMap((h) => ["brass bushing", "door half", "frame half (pin)"].map((b) => `extra Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size)) - Door ${h} - ${b}`)),
    "extra Door Catch Magnet 1/2 on 1/4-20 Bolt - Door",
    "missing Hinge X-04838 weld-on barrel 3in - Door L 1", "missing Hinge X-04838 weld-on barrel 3in - Door L 2",
    "missing Hinge X-04838 weld-on barrel 3in - Door R 1", "missing Hinge X-04838 weld-on barrel 3in - Door R 2",
    // The floor and shelves fit by R42 (29-1/2 x 17-7/8, 1/4 off each end, on the shelf ledgers of 2026-12-10), his full
    // 30 x 17 floor and 29-3/4 x 16-15/16 shelves.
    "missing 16ga Cabinet Floor 30x17", "extra 16ga Floor 29.5x17.875",
    "missing 16ga Shelf Upper L 29.75x16.938", "missing 16ga Shelf Upper L 29.75x16.938", "extra 16ga Shelf 29.5x17.875", "extra 16ga Shelf 29.5x17.875",
    // The R57 backer on the back frame, stopping under the hanging rail (2026-12-10), not his 30 x 36 sheet floor to top.
    "missing 16ga Backer (HRPO) 30x36 R0.25 6 holes", "extra 16ga Backer 27.5x32.75 (10 screw holes)",
    // Every shelf also on a ledger along its front and back (Dave 2026-12-11, "Add front and back ledgers"), 2 short of the space
    // (R42; Dave 2026-12-11, "2 short, as R42"; wall to wall they were 30).
    ...["1", "2"].flatMap((j) => [`extra 1x1x1/8 Angle Shelf Ledger ${j} Back 28`, `extra 1x1x1/8 Angle Shelf Ledger ${j} Front 28`]),
  ].sort());
  assert.equal(c.goldenCount, 72);
  // Both front legs, the front frame, the side panels' front angles, the door's outer stiles and the top.
  assert.equal(c.matched, 11); // 13 until the front legs went on end caps (R32, Dave 2026-12-11)
});

test("how it hangs and where the top sits: the 2x2 rail, the plates and pads flush with the back legs and the top's back edge", () => {
  const ps = consoleCase.build(CLIENT_B_UPPER).parts;
  // The top is his, 36 x 23 at 36 up; its back edge (y 23) is flush with the back legs' backs, where his legs stop at 22.
  assert.deepEqual(box(ps, "top.slab"), [0, 36, 0, 23, 36, 37.5]);
  assert.deepEqual(box(ps, "frame.leg.BL"), [1, 3, 21, 23, 0.125, 36]);
  assert.deepEqual(box(ps, "frame.leg.BR"), [33, 35, 21, 23, 0.125, 36]);
  assert.deepEqual(golden.find((g) => g.name === "2x2 Leg BL 36")!.box, [1, 3, 20, 22, 0, 36]);
  // The 2x2 hanging rail between the back legs, flush with their backs, its top under the top; his is a 1x1 1 in further in.
  assert.deepEqual(box(ps, "back.rail.top"), [3, 33, 21, 23, 34, 36]);
  assert.deepEqual(golden.find((g) => g.name === "1x1 Back Top Rail 30")!.box, [3, 33, 20, 21, 35, 36]);
  // Two keyhole plates on the rail's back, 16 apart and centred (x 10 and 26); two pads on the back legs' feet; all 11 ga.
  assert.deepEqual(box(ps, "hang.plate.1"), [9, 11, 23, 23.1196, 34, 36]);
  assert.deepEqual(box(ps, "hang.plate.2"), [25, 27, 23, 23.1196, 34, 36]);
  assert.deepEqual(box(ps, "hang.pad.L"), [1, 3, 23, 23.1196, 0, 2]);
  assert.deepEqual(box(ps, "hang.pad.R"), [33, 35, 23, 23.1196, 0, 2]);
  // The back stiles and the backer stop under the rail.
  assert.deepEqual(box(ps, "back.stile.L"), [3, 5, 21, 22, 2, 34]);
  assert.deepEqual(box(ps, "back.backer"), [4.25, 31.75, 22, 22.0598, 1.25, 34]);
});
