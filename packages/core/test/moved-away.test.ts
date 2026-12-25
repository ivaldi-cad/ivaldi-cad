// Step 2.44h, after its review: a size between parts is given only while those parts stand where the sentence says. The
// reviewer's own moves, most of them 60 inches, each with what the shop's note and the customer's line say then.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAround, buildDesign, caseGoods, SCHEMA } from "../src/index.ts";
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
];
for (const [template, params, moves, says] of T) {
  test(`${says[0]![0]}: ${moves.map(([part, move]) => `${part} moved ${move}`).join(" and ") || "nothing moved"}`, () => {
    const { notes, customer } = buildDesign(design(template, params, moves)), all = [...notes, ...customer!.spec, ...customer!.confirm];
    for (const [start, words] of says) assert.ok(all.some((l) => l.startsWith(start) && l.includes(words)), `no "${start}" line has "${words}":\n${all.filter((l) => l.startsWith(start)).join("\n")}`);
  });
}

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
