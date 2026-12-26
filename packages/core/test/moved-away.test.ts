// Step 2.44h, after its review: a size between parts is given only while those parts stand where the sentence says. The
// reviewer's own moves, most of them 60 inches, each with what the shop's note and the customer's line say then. Step 2.44i: the same
// for a bar's gussets, the platform bed, the two tables and the wall panel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAround, buildDesign, caseGoods, SCHEMA, wallPanel } from "../src/index.ts";
import { boxesOf, oneReading } from "../src/templates/geom.ts";
import { CLIENT_C } from "./client-c-bar.ts";

type Params = Record<string, unknown>;
type Moves = [part: string, move: [number, number, number]][];
const design = (template: string, params: Params, moves: Moves = []) =>
  ({ schema: SCHEMA, customer: "House", job: "Moved", item: "Piece", version: "v1", qty: 1, template, params, overrides: moves.map(([part, move]) => ({ part, move, why: "test" })) });

const walls = { back: "closed", dividers: true } as const, open = { back: "closed", dividers: false } as const;
const TWO = { W: 48, D: 20, H: 36, ...walls, bays: [{ w: 16, shelves: [14, 24] }, { w: 20, shelves: [14] }] };
const THROUGH = { W: 48, D: 20, H: 36, ...open, shelves: [14, 24], bays: [{ w: 16 }, { w: 20 }] };
const HANGING = { W: 84, D: 12, H: 36, hang: true, ...open, bays: ["L", "R", "L", "R"].map((hinge) => ({ w: 17, door: { hinge, boxes: [{ fill: "glass", h: 30 }] } })) };
const TOWER = { W: 42, D: 24, H: 96, back: "closed", stack: { mid: 30, shelves: [31.75, 43.5, 69.5, 82] }, bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.5 }] } }] };
const ISLAND = { W: 72, D: 30, H: 36, casters: "weibida", ...open, bays: [{ w: 30 }, { w: 30 }] };
const VANITY = { W: 77, D: 24, H: 36, back: "open", dividers: true, bays: [{ w: 23 }, { w: 17 }, { w: 23 }],
  wall_unit: { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51, 64] }, { w: 11, wood_shelves: [55.5] }, { w: 26, door: { hinge: "R" }, shelves: [51] }] } };
const steel = (w: number, door: object) => ({ w, door: { ...door, boxes: [{ fill: "hrpo", h: 28 }] } });
const PAIR = { W: 144, D: 24, H: 36, ...open, bays: [steel(26, { hinge: "L" }), steel(27, { hinge: "L" }), steel(27, { hinge: "L" }), steel(48, { pair: true })] };
const KING = { size: "king", finish: "gold-satin" };
const [CASE, BAR, BED] = ["case.console@1", "case.bar@1", "bed.picket@1"];
const [PLATFORM, CONFERENCE, LEGS] = ["bed.platform@1", "table.conference@1", "table.leg@1"], BLACK = { finish: "black-matte" }, COFFEE = { kind: "coffee" }, SOFA = { kind: "sofa" };

/** What was moved, and the words the note and the line that start so then have. */
const T: [template: string, params: Params, moves: Moves, says: [start: string, words: string][]][] = [
  // Past another member of the frame: never an opening wider than the piece.
  [BAR, CLIENT_C, [["face.stile.2", [-60, 0, 0]]], [["Door", " over an opening as drawn, "]]],
  [BAR, PAIR, [["face.centre.4", [60, 0, 0]]], [["Door 4", " over an opening as drawn, "], ["Door 5", " over an opening as drawn, "]]],
  // Off the rail, the wall, the door, the bay or the side it is told on, whichever way it went.
  [CASE, TWO, [["top.gusset.front.2", [60, 0, 0]]], [["Top", "; gussets as drawn on the front rail and at 10, 24, 38 on the back rail."]]],
  [CASE, TWO, [["top.gusset.front.2", [0, 60, 0]]], [["Top", "; gussets as drawn on the front rail and at 10, 24, 38 on the back rail."]]],
  [CASE, TWO, [["top.slab", [-60, 0, 0]]], [["Top", ", overhang as drawn, "], ["Top", "; gussets as drawn on the front and back rails."]]],
  [CASE, TWO, [["top.slab", [0, 0, 60]]], [["Top", ", overhang as drawn, "], ["1-1/2", ", overhang as drawn."]]],
  [CASE, HANGING, [["hang.plate.1", [0, -60, 0]]], [["Hangs on 2", " keyhole plates as drawn on "], ["Hangs on 2", "; it stands as drawn ("]]],
  [CASE, HANGING, [["hang.plate.1", [60, 0, 0]]], [["Hangs on 2", " keyhole plates as drawn on "], ["Hangs on 2", "; it stands as drawn ("]]],
  [CASE, TOWER, [["door.L.flange", [0, -60, 0]]], [["Bay 1", " doors meeting 1/8 apart "], ["Bay 1", " welded as drawn onto the back of Door L laps as drawn behind Door R"]]],
  [CASE, TOWER, [["door.L.flange", [0, 0, 60]]], [["Bay 1", " welded as drawn onto the back of Door L laps as drawn behind Door R"]]],
  [BAR, CLIENT_C, [["top.slab", [0, 60, 0]]], [["Bay 1", ": HOLD 24-1/2 in OPENING, its clear height as drawn."], ["Your fridge", "; an opening held as drawn)."]]],
  [BAR, CLIENT_C, [["face.stile.2", [0, -60, 0]]], [["Bays left", ": fridge as drawn, door as drawn, 24-1/2 freezer;"], ["Bays left", " (fridge as drawn, door as drawn, 24-1/2\" freezer shown)."], ["Bay 1", ": HOLD the OPENING as drawn, "], ["Door", " over an opening as drawn, "]]],
  [BED, KING, [["ledger.L", [60, 0, 0]]], [["15 pine", ", placed as drawn."], ["15 pine", " slats, as drawn."]]],
  [BED, KING, [["slat.4", [0, 0, 0.5]]], [["15 pine", ", placed as drawn."]]],
  [CASE, TWO, [["sidepanel.L.frame.top", [60, 0, 0]]], [["Bays left", " in one angle frame as drawn."]]],
  // The opening behind a door is the frame's, wherever the door goes.
  [CASE, TOWER, [["door.L.tube.right", [2, 0, 0]]], [["Door L", ": 18-3/16 x 26-1/2 over a 15-11/16 x 26 opening, "]]],
  // Shelves: over the mid rail where it stands, and each in its own bay of the wall unit, between its rails.
  [CASE, TOWER, [["face.rail.mid", [0, 0, 15]], ["back.rail.mid", [0, 0, 15]]], [["Stacked", " mid rail at 45 to 46; "], ["Stacked", "; 4 shelves above as drawn, "], ["Shelf heights", " (as drawn)."]]],
  [CASE, VANITY, [["wall.shelf.1.1", [40, 0, 0]]], [["Wall unit shelves", ": Mirror Bay L as drawn; bay 2 (open) in walnut at 55-1/2; Mirror Bay R at 51 "]]],
  [CASE, VANITY, [["wall.shelf.1.1", [0, 0, -40]]], [["Wall unit shelves", ": Mirror Bay L as drawn; "]]],
  // One list for the note and the line: a bay once, the lowest first, from the floor the case stands on.
  [CASE, TWO, [["shelf.1.1", [20, 0, 0]]], [["Shelves", ": bay 1 at 24; bay 2 at 14, 14 ("], ["Shelf heights", ` (bay 1 at 24"; bay 2 at 14", 14" shown).`]]],
  [CASE, TWO, [["shelf.1.1", [0, 0, 15]]], [["Shelves", ": bay 1 at 24, 29; bay 2 at 14 ("], ["Shelf heights", ` (bay 1 at 24", 29"; bay 2 at 14" shown).`]]],
  [CASE, THROUGH, [], [["Shelves", ": across the case at 14, 24 ("], ["Shelf heights", ` (14", 24" shown).`]]],
  [CASE, THROUGH, [["shelf.1.1", [20, 0, 0]]], [["Shelves", ": across the case at 24; bay 2 at 14 ("], ["Shelf heights", ` (across the case at 24"; bay 2 at 14" shown).`]]],
  [CASE, TWO, [["frame.leg.FL", [0, 0, -4]], ["shelf.1.1", [0, 0, -15]]], [["Shelves", ": bay 1 at 3, 28; bay 2 at 18 ("], ["Shelf heights", ` (bay 1 at 3", 28"; bay 2 at 18" shown).`]]],
  // Pickets that touch have no gap to give.
  [BED, KING, [["headboard.picket.3", [4.5294, 0, 0]]], [["Headboard:", ", spacing as drawn."], ["All steel", ", as drawn."]]],
  // Words that read on with "as drawn" in them, and a side the top is level with.
  [CASE, ISLAND, [["frame.leg.FL", [0, 0, -6]]], [["On 4", " the legs and bottom rails start as drawn, on the plates "]]],
  [CASE, TWO, [["frame.leg.FL", [0, 60, 0]]], [["Case", "; inside between the legs as drawn; "]]],
  [CASE, TWO, [["top.slab", [1, 0, 0]]], [["Top", `, overhang flush left, 2" right, 1" front, 1" back, `], ["1-1/2", `, overhang flush left, 2" right, 1" front, 1" back.`]]],
  [CASE, { W: 28, D: 20, H: 36, ...open, bays: [{ w: 18, door: { hinge: "L" } }] }, [], [["Door", " over an 18 x 29-1/2 opening, "]]],
  // Step 2.44i. A bar's gussets, each rail's own: the front rail stands over the middle bay alone.
  [BAR, CLIENT_C, [], [["Top", "; 3 gussets on the front rail at 32-11/16 [32.6667], 41, 49-5/16 [49.3333] and 4 on the back rail at 11-3/4, 31-1/4, 50-3/4, 70-1/4."]]],
  [BAR, CLIENT_C, [["top.gusset.front.2", [2, 0, 0]]], [["Top", "; 3 gussets on the front rail at 32-11/16 [32.6667], 43, 49-5/16 [49.3333] and 4 on the back rail at 11-3/4, "]]],
  [BAR, CLIENT_C, [["top.gusset.back.1", [0, 0, -60]]], [["Top", "; 3 gussets on the front rail at 32-11/16 [32.6667], 41, 49-5/16 [49.3333] and 4 on the back rail as drawn."]]],
  // The platform bed.
  [PLATFORM, { ...BLACK, size: "king" }, [["headboard.cap", [0, 0, 6]]], [["Headboard", ": 50 tall, "]]],
  [PLATFORM, { ...BLACK, size: "king" }, [["headboard.frame.L.top", [0, 0, 0.5]]], [["Headboard", ", angle OD 36 x 21 to 21-1/2, wood 35-3/8 x 20-3/8, "]]],
  [PLATFORM, { ...BLACK, size: "king" }, [["footboard.frame.R.left", [0, 60, 0]]], [["Footboard", ", angle OD as drawn, wood 35-3/8 x 8-3/8, "]]],
  [PLATFORM, { ...BLACK, size: "king" }, [["headboard.leg.L", [0, 0, -4]]], [["Headboard", ": 48 tall, "], ["Side rails", ' at 10-12" (10" clear under the bed)']]],
  [PLATFORM, { ...BLACK, size: "king" }, [["spine", [0, 0, -2]]], [["Side rails", ' at 6-8" (4" clear under the bed)']]],
  [PLATFORM, { ...BLACK, size: "king" }, [["side-rail.L", [0, 0, 60]]], [["Side rails", " at the heights as drawn ("], ["15 pine", ", placed as drawn."]]],
  // The conference table.
  [CONFERENCE, BLACK, [["top.slab", [0, 0, 4]]], [["10 ft", ", 35 high. "]]],
  [CONFERENCE, BLACK, [["pedestal.1.foot.left", [0, 0, -4]]], [["10 ft", ", 34-1/2 high. "]]],
  [CONFERENCE, BLACK, [["archway.front", [0.5, 0, 0]]], [["Twin", ", 1-1/4 [1.2393] to 1-3/4 [1.7393] from each pedestal's inside face; "]]],
  [CONFERENCE, BLACK, [["archway.front", [0, 0, 60]]], [["Twin", " long, as drawn from each pedestal's inside face; "]]],
  [CONFERENCE, BLACK, [["pedestal.2.face.outer", [0.5, 0, 0]]], [["Twin", "; pedestals 36 x 27 x 4 to 4-1/2 plate shells "]]],
  [CONFERENCE, BLACK, [["pedestal.2.face.outer", [0, 60, 0]]], [["Twin", "; pedestals 36 x 27 plate shells, their depth as drawn, "]]],
  [CONFERENCE, BLACK, [["subframe.channel.left", [-0.5, 0, 0]]], [["Subframe", " 96-1/2 x 26 x 2: "], ["Mounting", " across the subframe, placed as drawn, 2 slots "]]],
  [CONFERENCE, BLACK, [["subframe.channel.front", [60, 0, 0]]], [["Subframe", " as drawn: "]]],
  [CONFERENCE, { ...BLACK, size: "8ft", top_l: 108, top_w: 38 }, [["top.slab", [3, 0, 0]]], [["Subframe", " 80 x 26 x 2: "]]],
  // The leg tables.
  [LEGS, COFFEE, [["top.slab", [0.5, 0, 0]]], [["Coffee table 48 x 24 x 18", ', over the frame 1/2" left, 1-1/2" right, 1" front, 1" back, ']]],
  [LEGS, COFFEE, [["top.slab", [0, 0, 60]]], [["Coffee table 48 x 24 x 78", ", over the frame as drawn, "]]],
  [LEGS, COFFEE, [["frame.leg.FL", [0, 0, -4]]], [["Coffee table 48 x 24 x 22", "; 2x2 legs as drawn under a 46 x 22 2x1 frame"], ["Lower shelf", " in a low 2x1 frame 5-1/2 off the floor."]]],
  [LEGS, COFFEE, [["frame.rail.front", [60, 0, 0]]], [["Coffee table 107 x 24 x 18", " under a 2x1 frame on edge, as drawn, "], ["10 gussets", ": placed as drawn; 20 "]]],
  [LEGS, COFFEE, [["shelf.low", [0.125, 0, 0]]], [["Lower shelf", " (1/8 to 3/8 off the legs at each end, 1/8 under the 18 between the legs, R42), on four "]]],
  [LEGS, COFFEE, [["shelf.low", [0, 0, 60]]], [["Lower shelf", " (its ends as drawn, "], ["Lower shelf", ", placed as drawn, on four "]]],
  [LEGS, COFFEE, [["low.rail.front", [0, 60, 0]]], [["Lower shelf", " in a low 2x1 frame as drawn."]]],
  [LEGS, SOFA, [["frame.cross.1", [1, 0, 0]]], [["1 cross rail", " open spans of 56-1/2 to 58-1/2 (none over 60)."]]],
  [LEGS, SOFA, [["frame.cross.1", [5, 0, 0]]], [["1 cross rail", " open spans of 52-1/2 to 62-1/2."]]],
  [LEGS, SOFA, [["frame.cross.1", [0, 60, 0]]], [["1 cross rail", " open spans as drawn."]]],
  [LEGS, SOFA, [["stretcher.spine", [0, 0, 1]]], [["Spine", " stretcher 6 to 7 off the floor: "]]],
  [LEGS, SOFA, [["stretcher.end.L", [-60, 0, 0]]], [["Spine", " stretcher as drawn: "]]],
];
for (const [template, params, moves, says] of T) {
  test(`${says[0]![0]}: ${moves.map(([part, move]) => `${part} moved ${move}`).join(" and ") || "nothing moved"}`, () => {
    const { notes, customer } = buildDesign(design(template, params, moves)), all = [...notes, ...(customer ? [...customer.spec, ...customer.confirm] : [])];
    for (const [start, words] of says) assert.ok(all.some((l) => l.startsWith(start) && l.includes(words)), `no "${start}" line has "${words}":\n${all.filter((l) => l.startsWith(start)).join("\n")}`);
  });
}

/** What was moved on a wall panel, and what its notes then say. No design file holds one, so its parts are moved here. */
const WALL: [part: string, move: [number, number, number], says: string][] = [
  ["frame.tube.right", [1, 0, 0], "Wall panel 51 W x 36 H x "],
  ["hang.pad.1", [0, 1, 0], ' H x 3-1/8 [3.1196] off the wall; '],
  ["panel.frame.top", [0, 0.5, 0], '; angle frame 46 x 32 with its flange 1 to 1-1/2" back from the face.'],
  ["panel.frame.top", [0, 0, 60], "; angle frame as drawn with its flange as drawn."],
  ["panel.plank.1", [-0.25, 0, 0], "Panel: 45-5/8 x 31-3/8 walnut "],
  ["panel.plank.4", [0, 0, 60], "Panel: as drawn walnut "],
  ["panel.strap.top", [0, 0, -3], "; two straps 45-5/8, placed as drawn (R36)."],
  ["hang.plate.1", [1, 0, 0], '2 keyhole plates 15" apart (at x 18 and 33), '],
  ["hang.plate.1", [0, 0, -60], "2 keyhole plates as drawn, "],
  ["hang.pad.1", [60, 0, 0], "; 2 pads as drawn."],
];
for (const [part, move, says] of WALL) test(`Wall panel: ${part} moved ${move}`, () => {
  const b = wallPanel.build({ W: 50, H: 36 }), p = b.parts.find((q) => q.role === part)!;
  assert.ok(p.shape !== "item");
  p.place = { ...p.place, o: [p.place.o[0] + move[0], p.place.o[1] + move[1], p.place.o[2] + move[2]] };
  assert.ok(b.notes.some((n) => n.includes(says)), `no note has "${says}":\n${b.notes.join("\n")}`);
});

test("a reading inside another leaves what the outer one has measured", () => {
  const { parts } = buildDesign(design(CASE, TWO)), leg = () => boxesOf(parts, /^frame\.leg\.FL$/)[0];
  oneReading(() => {
    const first = leg();
    oneReading(leg);
    assert.equal(leg(), first, "measured again");
  });
  assert.notEqual(leg(), leg(), "kept after the reading");
});

test("a build's notes are written once, at the first read, and kept; a template's build is plain data", () => {
  for (const b of [buildDesign(design(CASE, TWO)), buildDesign(design(BAR, CLIENT_C)), buildDesign(design(BED, KING)), buildAround(design(CASE, TWO)), caseGoods.build(TWO), caseGoods.carcass({ W: 48, D: 20, H: 36 })]) {
    const first = [...b.notes];
    b.parts.splice(0, 1);
    b.notes.push("added");
    assert.deepEqual(b.notes, [...first, "added"]);
  }
  const plain = caseGoods.build(TWO), copy = structuredClone(plain);
  assert.deepEqual(Object.keys(copy).sort(), ["frame", "notes", "parts"]);
  assert.deepEqual([copy.notes, copy.parts.length], [plain.notes, plain.parts.length]);
});
