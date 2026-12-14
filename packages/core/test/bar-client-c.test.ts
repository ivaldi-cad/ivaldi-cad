// Client C's wet bar v8, rebuilt (Dave, 2026-12-10, Client C question 1: her three job choices become settings, off
// unless a job asks): "top_flush_ends", "no_toe", and an appliance "on_floor". Every body of her Fusion file is matched
// by name and box, but the differences Dave OK'd on 10 Dec (goldens/KNOWN-DIFFERENCES.md), each pinned below.
// Her names are mapped to the house names here (the golden file itself is never changed). Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bar, compareToGolden, goldenParts, worldBox, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";
import { CLIENT_C } from "./client-c-bar.ts";

const G = path.resolve(import.meta.dirname, "../../../goldens/bars");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, f), "utf8"));
/** Her names, as the house names the same part (the bay names become stile numbers, "Sink Bay Door" the door). */
const RENAME: [RegExp, string][] = [
  [/ \(on the floor\)$/, ""], [/^1x1 Front Top Rail - Sink Bay /, "1x1 Front Top Rail "], [/^2x1 Front Bottom Rail - Sink Bay /, "2x1 Front Bottom Rail "],
  [/^2x1 (Back )?Stile Fridge\|Sink /, "2x1 $1Stile 2 "], [/^2x1 (Back )?Stile Sink\|Freezer /, "2x1 $1Stile 3 "],
  [/^2x1 (Top|Bottom) Depth Rail Fridge\|Sink 25$/, "2x1 $1 Depth Rail 2 24"], [/^2x1 (Top|Bottom) Depth Rail Sink\|Freezer 25$/, "2x1 $1 Depth Rail 3 24"],
  [/^(11ga Top Gusset 3\.72x1) Side ([LR]) \d+$/, "$1 Side $2"], [/^(11ga Top Gusset 3\.72x1) Depth Rail Fridge side \d+$/, "$1 Depth Rail 2"],
  [/^(11ga Top Gusset 3\.72x1) Depth Rail Freezer side \d+$/, "$1 Depth Rail 3"], [/^(11ga Top Gusset 3\.72x1) (Front) Sink Rail \d+$/, "$1 $2"], [/^(11ga Top Gusset 3\.72x1) Back \d+$/, "$1 Back"],
  [/^Wood Top 82x30x1\.5 .*$/, "Black Walnut Slab Top 82x30x1.5"], [/^Strap - Side ([LR]) 1 /, "1/8x1.5 Strap Bottom - Side $1 "], [/^Strap - Side ([LR]) 2 /, "1/8x1.5 Strap Top - Side $1 "],
  [/^(1x1x1\/8 Angle - Side [LR]) Front /, "$1 Left "], [/^(1x1x1\/8 Angle - Side [LR]) Back /, "$1 Right "],
  [/ - Sink Bay Door /, " - Door "], [/^#9 Expanded Mesh - Door /, "#9 Expanded Mesh 1/8 - Door "],
];
const golden = goldenParts(read("Client_C_Bar_v8_shop.json"), read("client-c-v8.rules.json"))
  .map((g) => ({ ...g, name: RENAME.reduce((n, [re, to]) => n.replace(re, to), g.name) }));
const box = (ps: Part[], role: string) => { const p = ps.find((q) => q.role === role)!; assert.ok(p && p.shape !== "item", role); return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4)); };
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => bar.build(p), (e: unknown) => e instanceof Refusal && re.test((e as Error).message), String(re));

test("her v8, rebuilt: every Fusion body matched by name and box but the differences Dave OK'd on 10 Dec", () => {
  const c = compareToGolden(bar.build(CLIENT_C).parts, golden, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  assert.deepEqual(left, [
    // The back frame 1 in in (Dave 8 Dec, "House way"); the depth rails run to it, so each is 24, not her 25.
    "box 1x1 Back Top Rail 78", "box 2x1 Back Bottom Rail 78", "box 2x1 Back Stile 2 31.5", "box 2x1 Back Stile 3 31.5",
    "box 2x1 Bottom Depth Rail 2 24", "box 2x1 Bottom Depth Rail 3 24", "box 2x1 Top Depth Rail 2 24", "box 2x1 Top Depth Rail 3 24",
    // The back stiles at the ends stay on every back frame (DECISIONS 2026-12-09).
    "extra 2x1 Back Stile L 31.5", "extra 2x1 Back Stile R 31.5",
    // R17: 3 on her 25 front rail (she has 2) and 4 on the 78 back rail (she has 5), spaced evenly.
    ...Array.from({ length: 4 }, () => "box 11ga Top Gusset 3.72x1 Back"), "missing 11ga Top Gusset 3.72x1 Back",
    "box 11ga Top Gusset 3.72x1 Front", "box 11ga Top Gusset 3.72x1 Front", "extra 11ga Top Gusset 3.72x1 Front",
    // One backer across (Client C question 4), no openings unless a job gives them (7), no sink (6).
    "extra 16ga Backer 75.5x33 (20 screw holes)", "missing 16ga Backer - Freezer Bay 26x33 (outside, 10 x 3/16 holes, 14x14 opening)",
    "missing 16ga Backer - Fridge Bay 26x33 (outside, 10 x 3/16 holes, 14x14 opening)", "missing 16ga Backer - Sink Bay 26.5x33 (outside, 10 x 3/16 holes, 12x10 opening)",
    // Dividers 1 up and 1/16 under the depth ID (question 5); the sink floor 1/4 off each divider (R42).
    "extra 16ga Divider L 23.9375x30.5", "extra 16ga Divider R 23.9375x30.5", "missing 16ga Divider Fridge|Sink 24.9375x31.44", "missing 16ga Divider Sink|Freezer 24.9375x31.44",
    "extra 16ga Floor C 26.4402x23.875", "missing 16ga Floor - Sink Bay 27x24.875",
    // The straps follow the HRPO panels (R36), 3/16 off hers.
    "box 1/8x1.5 Strap Bottom - Side L 23.625", "box 1/8x1.5 Strap Bottom - Side R 23.625", "box 1/8x1.5 Strap Top - Side L 23.625", "box 1/8x1.5 Strap Top - Side R 23.625",
    // The house catch and real hinges; hers are a 1.5 x 1.56 tab and placeholder blocks.
    "extra 11ga Magnet Tab 1.25x1.5 - Door", "extra Door Catch Magnet 1/2 on 1/4-20 Bolt - Door",
    ...["Bottom", "Top"].flatMap((h) => ["brass bushing", "door half", "frame half (pin)"].map((b) => `extra Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size)) - Door ${h} - ${b}`)),
    "missing Hinge X-04838 (placeholder) - Door 1 (right)", "missing Hinge X-04838 (placeholder) - Door 2 (right)",
    "missing Magnet 1/2 Neodymium - Door (catches magnet tab)", "missing Magnet Catch Bolt 1/4-20 - Sink Bay Door", "missing Magnet Tab 11ga 1.5x1.56 - on back of Fridge|Sink stile",
  ].sort());
  assert.equal(c.goldenCount, 66);
  assert.equal(c.matched, 36);
});

test("her three choices: the top flush at the ends, the bottom rails on the floor, the fridge and freezer on the room floor", () => {
  const ps = bar.build(CLIENT_C).parts;
  assert.deepEqual([box(ps, "frame.leg.FL")[0], box(ps, "frame.leg.FR")[1], box(ps, "top.slab")[0], box(ps, "top.slab")[1]], [0, 82, 0, 82]);
  for (const r of ["side.rail.L.bottom", "side.rail.R.bottom", "back.rail.bottom", "face.rail.bottom.2"]) assert.deepEqual(box(ps, r).slice(4), [0, 2], r);
  // Nothing across the fridge and freezer bays' fronts, and no floor under them; the front rails run over the sink bay only.
  assert.deepEqual(box(ps, "face.rail.top.2").slice(0, 2), [28.5, 53.5]);
  assert.equal(ps.filter((p) => /^floor\./.test(p.role)).length, 1);
  assert.equal(ps.filter((p) => p.role === "face.stile.L" || p.role === "face.stile.R").length, 0);
  // The stiles beside them run floor to the top's underside, tied back by a flat 2x1 depth rail top and bottom (Dave, 10 Dec: "Flat, 2 wide").
  for (const s of ["2", "3"]) {
    assert.deepEqual(box(ps, `face.stile.${s}`).slice(4), [0, 34.5]);
    assert.deepEqual(box(ps, `depth.rail.${s}.top`).slice(2), [3, 27, 33.5, 34.5]);
    assert.deepEqual(box(ps, `depth.rail.${s}.bottom`).slice(2), [3, 27, 0, 1]);
    assert.equal(box(ps, `depth.rail.${s}.bottom`)[1]! - box(ps, `depth.rail.${s}.bottom`)[0]!, 2);
  }
  // A gusset on each rail beside the bays, 8 back from the top's front edge (her v7 note).
  const g = ps.filter((p) => /^top\.gusset\.(side|depth)\./.test(p.role));
  assert.equal(g.length, 4);
  for (const p of g) { const b = box(ps, p.role); assert.equal(+((b[2]! + b[3]!) / 2).toFixed(4), 8, p.name); }
});

test("each choice is printed on the notes as the client's, leaving a house rule", () => {
  const notes = bar.build(CLIENT_C).notes.join("\n");
  assert.match(notes, /The client's choices, each leaving a house rule \(Dave, 2026-12-10: settings, off unless a job asks\): the top flush with the legs at the ends \(R31 puts it 1" past them\); every bottom rail on the floor, no toe \(R32 sets them 2" up\); the fridge and freezer on the room floor/);
  assert.match(notes, /Bay 1, fridge XO XOU24BCGSX \(24 W x 34-1\/4 H\): HOLD 24-1\/2 in OPENING, 34-1\/2" clear from the floor to the top's underside \(on the room floor\)/);
});

test("left out, nothing changes: the house bar keeps its overhang, toe, rails and floors", () => {
  const house = { ...CLIENT_C, W: 89, D: 25, H: 42, top_flush_ends: undefined, no_toe: undefined, bays: [{ w: 25, appliance: { kind: "fridge" } }, { w: 25, door: { hinge: "R", boxes: [{ fill: "mesh", h: 34 }], handle: "none" } }, { w: 25, appliance: { kind: "freezer" } }] };
  const ps = bar.build(house).parts;
  assert.deepEqual([box(ps, "frame.leg.FL")[0], box(ps, "face.rail.bottom")[4]], [1, 2]);
  assert.equal(ps.filter((p) => /^floor\./.test(p.role)).length, 3);
  assert.equal(ps.filter((p) => /^depth\.rail\./.test(p.role) || /^top\.gusset\.(side|depth)\./.test(p.role)).length, 0);
  assert.doesNotMatch(bar.build(house).notes.join("\n"), /client's choices/);
});

test("refused in plain words: a choice that is not true, and an appliance on the floor too tall for the top", () => {
  refuses({ ...CLIENT_C, no_toe: "yes" }, /"no_toe" is true \(the client's choice\) or left out/);
  refuses({ ...CLIENT_C, bays: [{ ...CLIENT_C.bays[0], appliance: { ...CLIENT_C.bays[0]!.appliance, on_floor: "yes" } }, CLIENT_C.bays[1], CLIENT_C.bays[2]] }, /"on_floor" is true/);
  refuses({ ...CLIENT_C, bays: [{ ...CLIENT_C.bays[0], appliance: { ...CLIENT_C.bays[0]!.appliance, h: 35 } }, CLIENT_C.bays[1], CLIENT_C.bays[2]] },
    /Bay 1 holds a fridge 35" tall on the room floor, but the top's underside is 34-1\/2" up: make the bar at least 36-1\/2" tall/);
});
