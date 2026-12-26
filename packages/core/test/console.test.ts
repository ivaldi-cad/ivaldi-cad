// The console template (case.console@1, turned on by Dave 8 Dec 2026): the case
// builder of chunks 5a, 5b and 5d behind a design file, so the app, the ivaldi
// command and the connector can build one. Drawers are refused in plain words
// until chunk 5c builds them.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, caseGoods, consoleCase, SCHEMA, TEMPLATES, type Design } from "../src/index.ts";
import { Refusal } from "../src/design.ts";
import { an } from "../src/templates/geom.ts";

const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/consoles/console.case.json"), "utf8")).params;
const design = (params: Record<string, unknown>): Design => ({ schema: SCHEMA, customer: "Client D", job: "Mae Media Console", item: "Console", version: "v3 r7", qty: 1, template: consoleCase.ID, params, overrides: [] });

test("the console is a template: case.console@1 builds Client D's console from a design file, part for part as the case builder does", () => {
  assert.equal(consoleCase.ID, "case.console@1");
  assert.ok(TEMPLATES[consoleCase.ID]);
  const b = buildDesign(design(CLIENT_D));
  const direct = caseGoods.build(CLIENT_D);
  assert.equal(b.parts.length, direct.parts.length);
  assert.deepEqual(b.parts.map((p) => [p.role, p.name]), direct.parts.map((p) => [p.role, p.name]));
  assert.deepEqual(b.notes, direct.notes);
});

test("the console takes drawers in a bay (chunk 5c) and refuses them anywhere else in plain words", () => {
  assert.throws(() => buildDesign(design({ ...CLIENT_D, drawers: 2 })), (e: unknown) => e instanceof Refusal && /^Drawers go in a bay/.test(e.message));
  assert.throws(() => buildDesign(design({ ...CLIENT_D, bays: [CLIENT_D.bays[0], { w: CLIENT_D.bays[1].w, drawers: [7, 7] }, CLIENT_D.bays[2]] })),
    (e: unknown) => e instanceof Refusal && /"drawers" gives the face heights/.test(e.message));
  // Client D's middle bay as three drawers: his 10-3/4 opening takes faces adding up to 10-1/4 (10-3/4 + 3 x 1/2 - 2 rails of 1).
  const drawers = { ...CLIENT_D, bays: [CLIENT_D.bays[0], { w: CLIENT_D.bays[1].w, drawers: { faces: [3.625, 3.625, 3] } }, CLIENT_D.bays[2]] };
  assert.throws(() => buildDesign(design(drawers)), (e: unknown) => e instanceof Refusal && /drawer 3: a 3" face holds a 2-3\/8" panel, too short for its top and bottom straps/.test(e.message));
});

// The customer's notes for the approval set (HANDOFF 4.5b), in the words of the shop's case-good approval sets (Client E's
// coffee bar, 11/15/2026: "Overall 45" W x 17" D x 84" H.", "Soft-close full-extension slides; stainless bar handles.",
// "Walnut plank side panels; open back.", "Steel: hot-rolled, satin clear coat. Wood: black walnut.", then numbered
// confirms). A design's own drawing.customer still wins.
test("the console writes its customer's SPECIFICATIONS and PLEASE CONFIRM from what it builds: Client D's", () => {
  const c = buildDesign(design(CLIENT_D)).customer!;
  assert.deepEqual(c.spec, [
    `Overall 57" W x 20" D x 17-1/4" H.`,
    `1-1/2" black walnut butcher block top, 1" overhang, Jacobean Oak stain.`,
    `2 doors, each a black walnut panel below a steel mesh panel; an 18" open bay between.`,
    `Stainless bar handles.`,
    `Black walnut plank side panels; steel back panel with 3 cord holes.`,
    `Steel: hot-rolled steel, satin clear coat. Wood: black walnut, Jacobean Oak stain.`,
  ]);
  assert.deepEqual(c.confirm, [
    `Overall size (57" W x 20" D x 17-1/4" H shown).`,
    `Bays left to right (12-1/2" door, 18" open, 12-1/2" door shown).`,
    `Open bay width for your equipment (18" clear shown).`,
    `Finish: hot-rolled steel, satin clear coat, or another colour?`,
  ]);
});

test("a drawer console's customer notes: drawers, slides and shelves in the customer's words; nothing only the shop should see", () => {
  const clientE = { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" };
  const c = buildDesign(design(clientE)).customer!;
  assert.ok(c.spec.includes(`3 drawers with vertical 3/4" black walnut plank faces.`), c.spec.join("\n"));
  assert.ok(c.spec.includes(`Soft-close full-extension slides; stainless bar handles.`), c.spec.join("\n"));
  assert.ok(c.spec.includes(`Black walnut plank side panels; open back.`), c.spec.join("\n"));
  const shelved = { ...CLIENT_D, bays: CLIENT_D.bays.map((b: Record<string, unknown>, i: number) => ({ ...b, cord_hole: false, shelves: i === 0 ? [9] : i === 1 ? [7, 11] : [] })) };
  const s = buildDesign(design(shelved)).customer!;
  assert.ok(s.spec.some((x) => /^3 steel shelves\b/.test(x)), s.spec.join("\n"));
  assert.ok(s.confirm.includes(`Shelf heights (bay 1 at 9"; bay 2 at 7", 11" shown).`), s.confirm.join("\n"));
  const shop = [/\bR\d{1,3}\b/, /\bga\b|gauge/i, /\b(45|90)\/(45|90)\b|\bmiter|long point|\bLP\b/i, /\bBlum\b|Permalac/i, /\bhold\b/i, /\$|\bcost|\bmargin|\bprice|\brate\b/i];
  for (const x of [c, s]) for (const line of [...x.spec, ...x.confirm]) for (const re of shop) assert.ok(!re.test(line), `${re}: ${line}`);
  const own = buildDesign({ ...design(CLIENT_D), drawing: { customer: { confirm: ["Cord hole places."] } } }).customer!;
  assert.deepEqual(own.confirm, ["Cord hole places."]);
  assert.equal(own.spec[0], `Overall 57" W x 20" D x 17-1/4" H.`);
});

// Step 2.44g: a part moved by hand changes every size the customer reads, in each line that says it.
type Moves = [string, [number, number, number]][];
const moved = (params: Record<string, unknown>, ...moves: Moves) => buildDesign({ ...design(params), overrides: moves.map(([part, move]) => ({ part, move, why: "test" })) }).customer!;
const line = (list: string[], start: string) => list.find((l) => l.startsWith(start));
const TWO = { W: 48, D: 20, H: 36, back: "closed", dividers: true, bays: [{ w: 16, shelves: [14, 24] }, { w: 20, shelves: [14] }] };

test("the shelf heights the customer confirms are the shelves' own", () => {
  const heights = (params: Record<string, unknown>, ...moves: Moves) => line(moved(params, ...moves).confirm, "Shelf heights");
  const one = { W: 45, D: 24, H: 36, back: "closed", bays: [{ w: 35 }], shelves: [14, 22] };
  assert.equal(heights(one), `Shelf heights (14", 22" shown).`);
  assert.equal(heights(one, ["shelf.1.1", [0, 0, 4]]), `Shelf heights (18", 22" shown).`);
  assert.equal(heights(one, ["shelf.1.1", [0, 0, 12]]), `Shelf heights (22", 26" shown).`, "low to high");
  assert.equal(heights(TWO), `Shelf heights (bay 1 at 14", 24"; bay 2 at 14" shown).`);
  assert.equal(heights(TWO, ["shelf.2.1", [0, 0, 2.5]]), `Shelf heights (bay 1 at 14", 24"; bay 2 at 16-1/2" shown).`);
  // A shelf is told in the bay it stands in.
  assert.equal(heights(TWO, ["shelf.1.2", [20, 0, 0]]), `Shelf heights (bay 1 at 14"; bay 2 at 14", 24" shown).`);
  // One that left the case, or its place in it, has no height to sign: beside it, behind it, under the floor, up from behind the doors.
  for (const move of [[60, 0, 0], [0, 50, 0], [0, 0, -20], [0, 0, 30]] as const) assert.equal(heights(TWO, ["shelf.1.1", [...move]]), "Shelf heights (as drawn).", String(move));
  assert.equal(heights(one, ["shelf.1.1", [60, 0, 0]]), "Shelf heights (as drawn).");
  // A stacked case: behind the doors and open above.
  const stacked = { W: 42, D: 24, H: 96, back: "closed", shelves: [17.25], stack: { mid: 30, shelves: [43.5, 69.5] }, bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.5 }] } }] };
  assert.equal(heights(stacked, ["shelf.1.1", [0, 0, 1]], ["shelf.open.2", [0, 0, -3]]), `Shelf heights (18-1/4" behind the doors; 43-1/2", 66-1/2" open above shown).`);
  assert.equal(heights(stacked, ["shelf.1.1", [0, 0, 25]]), "Shelf heights (as drawn).");
  assert.equal(heights(stacked, ["shelf.open.1", [0, 0, -20]]), "Shelf heights (as drawn).");
});

test("the bay widths the customer reads are those between the parts as they stand, at the narrowest", () => {
  const read = (...moves: Moves) => { const c = moved(TWO, ...moves); return [line(c.spec, "2 open bays"), line(c.confirm, "Bays left"), line(c.confirm, "Open bay")]; };
  assert.deepEqual(read(), [`2 open bays (16", 20").`, `Bays left to right (16" open, 20" open shown).`, `Open bay widths for your equipment (16", 20" clear shown).`]);
  const both: Moves = [["face.stile.2", [3, 0, 0]], ["back.stile.2", [3, 0, 0]], ["divider.1", [3, 0, 0]]];
  assert.deepEqual(read(...both), [`2 open bays (19", 17").`, `Bays left to right (19" open, 17" open shown).`, `Open bay widths for your equipment (19", 17" clear shown).`]);
  // The front stile alone, the back one, the divider, a plank of the side: the narrowest place, where the equipment has to pass.
  assert.equal(read(["face.stile.2", [0.5, 0, 0]])[1], `Bays left to right (16" open, 19-1/2" open shown).`);
  assert.equal(read(["back.stile.2", [-2, 0, 0]])[1], `Bays left to right (14" open, 20" open shown).`);
  assert.equal(read(["divider.1", [4, 0, 0]])[2], `Open bay widths for your equipment (16", 17" clear shown).`);
  assert.equal(read(["sidepanel.L.plank.1", [6, 0, 0]])[1], `Bays left to right (12-1/8" open, 20" open shown).`);
  // A bay closed up by its stile has no width to sign.
  assert.deepEqual(read(["face.stile.2", [-20, 0, 0]], ["back.stile.2", [-20, 0, 0]], ["divider.1", [-20, 0, 0]]),
    [`2 open bays (as drawn, 40").`, `Bays left to right (open as drawn, 40" open shown).`, `Open bay widths for your equipment (as drawn, 40" clear shown).`]);
  assert.equal(read(["face.stile.2", [30, 0, 0]])[1], `Bays left to right (16" open, open as drawn).`);
  // One open bay between two doors, as Client D's.
  const d = moved(CLIENT_D, ["face.stile.3", [-2, 0, 0]], ["back.stile.3", [-2, 0, 0]], ["divider.2", [-2, 0, 0]]);
  assert.equal(line(d.spec, "2 doors"), `2 doors, each a black walnut panel below a steel mesh panel; a 16" open bay between.`);
  assert.equal(line(moved(CLIENT_D, ["face.stile.3", [-20, 0, 0]]).spec, "2 doors"), `2 doors, each a black walnut panel below a steel mesh panel; an open bay between, as drawn.`);
  assert.equal(moved({ W: 30, D: 20, H: 36, back: "closed", bays: [{ w: 20 }] }).spec[2], `A 20" open bay.`);
  assert.equal(line(d.confirm, "Bays left"), `Bays left to right (12-1/2" door, 16" open, 14-1/2" door shown).`);
  assert.equal(line(d.confirm, "Open bay"), `Open bay width for your equipment (16" clear shown).`);
});

test("the top's overhang the customer reads is the one it has over the legs", () => {
  const top = (params: Record<string, unknown>, ...moves: Moves) => moved(params, ...moves).spec[1]!.replace(/^.*eased 1\/8, /, "");
  assert.equal(top(TWO), `1" overhang.`);
  assert.equal(top(TWO, ["top.slab", [0, 0, 1]]), `1" overhang.`);
  assert.equal(top(TWO, ["top.slab", [0.5, 0, 0]]), `overhang 1/2" left, 1-1/2" right, 1" front, 1" back.`);
  assert.equal(top(TWO, ["frame.leg.FL", [0, 0.25, 0]]), `overhang 1" left, 1" right, 1" to 1-1/4" front, 1" back.`);
  // A top flush at the ends by choice is not told there, until it is moved.
  const flush = { ...TWO, W: 46, top_flush_ends: true };
  assert.equal(top(flush), `1" overhang.`);
  assert.equal(top(flush, ["frame.leg.FL", [1, 0, 0]], ["frame.leg.BL", [1, 0, 0]]), `overhang 1" left, flush right, 1" front, 1" back.`);
  assert.equal(top({ W: 45, D: 24, H: 36, back: "closed", hang: true, bays: [{ w: 35 }] }, ["frame.leg.BL", [0, -1, 0]], ["frame.leg.BR", [0, -1, 0]]), `overhang 1" left, 1" right, 1" front, 1" back.`);
  // A leg level with an edge that had an overhang is flush there; one out past the top has no number.
  assert.equal(top(TWO, ["top.slab", [1, 0, 0]]), `overhang flush left, 2" right, 1" front, 1" back.`);
  assert.equal(top(flush, ["top.slab", [1, 0, 0]]), "overhang as drawn.");
});

test("the height of a hutch's top the customer reads is its top's own", () => {
  const hutch = { W: 45, D: 24, H: 36, back: "closed", bays: [{ w: 35 }], hutch: { d: 8, h: 84, shelves: [50] } };
  const its = (...moves: Moves) => /its top (.*?)(?: above the floor)?:/.exec(moved(hutch, ...moves).spec[1]!)![1];
  assert.equal(its(), `84"`);
  assert.equal(its(["hutch.top", [0, 0, -4]]), `80"`);
  assert.equal(its(["hutch.shelf.1", [0, 0, 35]]), `84"`);
});

test("a size takes a or an as it is spoken", () => {
  for (const s of [`8"`, `8-1/2"`, `11"`, `11-3/4"`, `11/16"`, `18"`, `18-1/4"`, `80"`, `84-1/2"`, `89"`, "open bay"]) assert.equal(an(s), `an ${s}`);
  for (const s of [`1"`, `1-1/8"`, `7/8"`, `10"`, `16"`, `20"`, `28"`, `78"`, `90"`, `110"`, `118"`, `180"`, "door"]) assert.equal(an(s), `a ${s}`);
});

// Step 2.44h: the shop's notes give the sizes of the finished parts, as the customer's lines and the drawing beside them do.
const shop = (params: Record<string, unknown>, start: string, ...moves: Moves) =>
  line(buildDesign({ ...design(params), overrides: moves.map(([part, move]) => ({ part, move, why: "test" })) }).notes, start)!;
const has = (note: string, ...words: string[]) => { for (const w of words) assert.ok(note.includes(w), `"${w}" is not in: ${note}`); };
const SEE = " As drawn: see the elevations.";

test("the shop's note on the case gives its size, its frame and its opening as the parts stand (step 2.44h)", () => {
  const first = (...moves: Moves) => shop(TWO, "Case ", ...moves);
  assert.equal(first(), "Case 48 W x 20 D x 36 H; frame 46 x 18 x 34-1/2; inside between the legs 42 x 14; opening 29-1/2 tall (4 to 33-1/2 off the floor).");
  has(first(["top.slab", [0, 0, 1]]), "Case 48 W x 20 D x 37 H; frame 46 x 18 x 34-1/2;");
  has(first(["frame.leg.FL", [2, 0, 0]], ["frame.leg.BL", [2, 0, 0]]), "frame 44 x 18 x 34-1/2; inside between the legs 40 x 14;");
  has(first(["face.rail.bottom", [0, 0, 2]]), "opening 27-1/2 tall (6 to 33-1/2 off the floor).");
  assert.equal(first(["face.rail.bottom", [0, 0, 40]]), `Case 48 W x 20 D x 44 H; frame 46 x 18 x 34-1/2; inside between the legs 42 x 14; opening as drawn.${SEE}`);
});

test("the shop's note on the top gives its overhang, and a gusset moved by hand where it stands (step 2.44h)", () => {
  const top = (...moves: Moves) => shop(TWO, "Top: ", ...moves);
  has(top(), `, 1" overhang all round, `, "; 3 gussets on each long rail at 10, 24, 38 (spaced evenly, half a pitch at each end).");
  has(top(["top.slab", [0.5, 0, 0]]), `, overhang 1/2" left, 1-1/2" right, 1" front, 1" back, `, "; gussets at 9-1/2, 23-1/2, 37-1/2 on the front and back rails, from the top's left end.");
  has(top(["top.gusset.front.2", [3, 0, 0]]), `, 1" overhang all round, `, "; gussets at 10, 27, 38 on the front rail and at 10, 24, 38 on the back rail, from the top's left end.");
  has(top(["top.slab", [15, 0, 0]]), "; gussets as drawn on the front and back rails.", SEE);
});

test("the shop's notes on bays, shelves and sides give what the parts leave (step 2.44h)", () => {
  const bays = (...moves: Moves) => shop(TWO, "Bays left", ...moves), shelves = (...moves: Moves) => shop(TWO, "Shelves", ...moves);
  has(bays(), "Bays left to right: 16 open, 20 open; 3 stiles front and back. ", ` in one angle frame 14 x 29-1/2, 1" in from the legs.`);
  has(bays(["face.stile.2", [-1, 0, 0]]), "Bays left to right: 15 open, 20 open;");
  has(bays(["face.stile.2", [-20, 0, 0]]), "Bays left to right: open as drawn, 20 open;", SEE);
  has(bays(["sidepanel.L.frame.top", [0, 0, 1]]), "in one angle frame 14 x 29-1/2 to 30-1/2, ");
  has(shelves(), "Shelves: bay 1 at 14, 24; bay 2 at 14 (tops above the floor)");
  has(shelves(["shelf.1.1", [0, 0, 2.53]]), "Shelves: bay 1 at 16-1/2 [16.53], 24; bay 2 at 14 (tops above the floor)");
  has(shelves(["shelf.1.1", [0, 50, 0]]), "Shelves: bay 1 as drawn; bay 2 at 14 (tops above the floor)", SEE);
});

test("the shop's note on a door gives the door, its boxes, the opening behind it and the shelf it closes on (step 2.44h)", () => {
  const door = (...moves: Moves) => shop(CLIENT_D, "Door L", ...moves);
  has(door(), "Door L: 13 x 11-1/4 over a 12-1/2 x 10-3/4 opening, ", "bottom to top walnut 4-3/4, mesh 4-1/2;");
  has(door(["door.L.tube.top", [0, 0, 1]]), "Door L: 13 x 12-1/4 over a 12-1/2 x 10-3/4 opening, ");
  has(door(["face.rail.top", [0, 0, -1]], ["face.stile.2", [-1, 0, 0]]), "Door L: 13 x 11-1/4 over an 11-1/2 x 9-3/4 opening, ");
  has(door(["back.stile.2", [-1, 0, 0]], ["divider.1", [-1, 0, 0]]), "Door L: 13 x 11-1/4 over a 12-1/2 x 10-3/4 opening, "); // the front frame's, which the door lies over
  has(door(["door.L.box2.frame.top", [0, 0, 0.5]]), "walnut 4-3/4, mesh 5;");
  const one = { W: 30, D: 20, H: 36, back: "closed", shelves: [18], bays: [{ w: 20, door: { hinge: "L" } }] };
  has(shop(one, "Door"), "magnet catching on the shelf at 18;");
  has(shop(one, "Door", ["shelf.1.1", [0, 0, 5]]), "magnet as drawn, its shelf moved away;", SEE);
  // A pair on a flange: the gap, the weld and the lap.
  const pair = { W: 42, D: 24, H: 96, back: "closed", shelves: [17.25], stack: { mid: 30, shelves: [43.5, 69.5] }, bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.5 }] } }] };
  has(shop(pair, "Bay 1"), "doors meeting 1/8 apart ", " welded 3/8 onto ", " laps a full 1/2 behind ");
  has(shop(pair, "Bay 1", ["door.L.flange", [0.125, 0, 0]]), "doors meeting 1/8 apart ", " welded 1/4 onto ", " laps a full 5/8 behind ");
  has(shop(pair, "Stacked"), "mid rail at 30 to 31;", "2 shelves above at 43-1/2, 69-1/2,");
  has(shop(pair, "Stacked", ["face.rail.mid", [0, 0, 1]]), "below a 1x1 mid rail as drawn; open above", SEE);
  has(shop(pair, "Stacked", ["face.rail.mid", [0, 0, 1]], ["back.rail.mid", [0, 0, 1]], ["shelf.open.1", [0, 0, -2]]), "mid rail at 31 to 32;", "2 shelves above at 41-1/2, 69-1/2,");
});

test("the shop's notes on drawers, a hutch and a wall unit give their sizes as they stand (step 2.44h)", () => {
  const chest = { W: 30, D: 24, H: 36, back: "closed", bays: [{ w: 20, drawers: { faces: [10, 19.5] } }] };
  has(shop(chest, "Drawers"), "faces top to bottom 10, 19-1/2;");
  has(shop(chest, "Drawers", ["drawer.1-1.face.frame.top", [0, 0, 0.5]]), "faces top to bottom 10-1/2, 19-1/2;");
  const hutch = { W: 45, D: 24, H: 36, back: "closed", bays: [{ w: 35 }], hutch: { d: 8, h: 84, shelves: [50] } };
  has(shop(hutch, "Hutch"), `Hutch: 8" deep post frame (R42a) on the top, 84" to the top of its `, "shelves at 50 (tops above the floor);");
  has(shop(hutch, "Hutch", ["hutch.top", [0, 0, -4]], ["hutch.shelf.1", [0, 0, 5]], ["hutch.post.FL", [0, -1, 0]]), `Hutch: 9" deep `, `, 80" to the top of its `, "shelves at 55 (tops");
  const wall = { W: 77, D: 24, H: 36, back: "open", dividers: true, bays: [{ w: 23 }, { w: 17 }, { w: 23 }],
    wall_unit: { d: 12, h: 104, mid: 90, bays: [{ w: 26, door: { hinge: "L" }, shelves: [51, 64] }, { w: 11, wood_shelves: [55.5] }, { w: 26, door: { hinge: "R" }, shelves: [51] }] } };
  has(shop(wall, "Wall unit: "), "Wall unit: 75 x 12, posts floor to 104, a plain walnut crown to 107-3/4 ", "bays left to right 26 mirror door, 11 open, 26 mirror door;", "to the mid rail at 90, ");
  has(shop(wall, "Wall unit: ", ["wall.post.FR", [2, 0, 0]], ["wall.divider.1", [-1, 0, 0]], ["wall.rail.mid.front", [0, 0, -2]]), "Wall unit: 77 x 12, ", "bays left to right 25 mirror door, 11 open, 26 mirror door;", "to the mid rail at 88, ");
  has(shop(wall, "Wall unit: ", ["wall.crown.cap", [0, 0, 2]]), " crown to 109-3/4 ");
  has(shop(wall, "Wall unit shelves"), "Mirror Bay L at 51, 64; bay 2 (open) in ", " at 55-1/2; Mirror Bay R at 51 (tops above the floor)");
  has(shop(wall, "Wall unit shelves", ["wall.shelf.1.2", [0, 0, 3]]), "Mirror Bay L at 51, 67;");
  has(shop(wall, "Mirror Door L", ["wall.rail.mid.front", [0, 0, -2]]), " over a 26 x 50 opening, ");
});

test("a leg let down under the floor counts in the shop's overall height and in the customer's alike (step 2.44h)", () => {
  const down: Moves = [["frame.leg.FL", [0, 0, -4]]];
  has(shop(TWO, "Case ", ...down), "Case 48 W x 20 D x 40 H; frame 46 x 18 x 38-1/2;", "opening 29-1/2 tall (8 to 37-1/2 off the floor).");
  has(shop(TWO, "Shelves", ...down), "bay 1 at 18, 28; bay 2 at 18 (tops above the floor)");
  const c = moved(TWO, ...down);
  assert.equal(c.spec[0], `Overall 48" W x 20" D x 40" H.`);
  assert.equal(c.confirm[0], `Overall size (48" W x 20" D x 40" H shown).`);
  assert.equal(line(c.confirm, "Shelf heights"), `Shelf heights (bay 1 at 18", 28"; bay 2 at 18" shown).`);
});
