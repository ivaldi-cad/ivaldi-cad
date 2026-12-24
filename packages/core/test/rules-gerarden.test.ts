// Gerarden's rule set files (docs/rule-sets.md section 7). The shop numbers are pinned as
// literals here, never read from constants.ts or from the set (HANDOFF 8.3); they were made
// once from the shop table C at commit 070426e. The 17 rule fields that named a document or
// a job are written as "" in PINNED because they moved into the source (MOVED).
import { test } from "node:test";
import assert from "node:assert/strict";
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import sources from "../src/rules/gerarden.sources.json" with { type: "json" };
import fs from "node:fs";
import path from "node:path";
import { loadRuleSet } from "../src/rules/load.ts";
import { GERARDEN } from "../src/rules/gerarden.ts";
import { PROVENANCE } from "../src/rules/provenance.ts";
import { C, v } from "../src/constants.ts";

// [key, value, unit, rule]
const ENTERED = new Set(["CASTER_PLATE_T", "DRAWER_ROW_SLACK", "STUD_OC", "LT_MAX_SPAN", "LT_GUSSET_PITCH", "CONF_TOP_MAX_L", "CONF_TOP_MAX_W"]);
const PINNED: readonly (readonly [string, number, string, string])[] = [
  ["STEEL_DENSITY", 0.2836, "lb/in3", "Std 13"],
  ["WALL_16GA", 0.0598, "in", "R1, R2"],
  ["WALL_14GA", 0.0747, "in", ""],
  ["WALL_11GA", 0.1196, "in", ""],
  ["WALL_7GA", 0.1793, "in", ""],
  ["ANGLE_T", 0.125, "in", "R50"],
  ["SAW_KERF", 0.125, "in", "R16"],
  ["STICK_LENGTH", 288, "in", "R16"],
  ["STRAP_BLANK", 58, "in", "R36"],
  ["LASER_SHEET_W", 60, "in", ""],
  ["LASER_SHEET_L", 120, "in", ""],
  ["SHEET_OFF_FLOOR", 0.5, "in", "R67"],
  ["PINE_DENSITY", 0.0142, "lb/in3", ""],
  ["WALNUT_DENSITY", 0.0223, "lb/in3", ""],
  ["RED_OAK_DENSITY", 0.0255, "lb/in3", ""],
  ["WHITE_OAK_DENSITY", 0.0275, "lb/in3", ""],
  ["MAPLE_DENSITY", 0.0255, "lb/in3", ""],
  ["PANEL_UNDER", 0.625, "in", "R34, R43"],
  ["STRAP_UNDER", 0.375, "in", "R64, R36"],
  ["STRAP_W", 1.5, "in", "R36"],
  ["PANEL_T", 0.75, "in", "R36"],
  ["BOARD_W", 5, "in", "R48a"],
  ["BED_PLATE_SIDE_W", 2, "in", ""],
  ["BED_PLATE_SIDE_H", 4.5, "in", ""],
  ["BED_PLATE_SPINE_W", 4.5, "in", ""],
  ["BED_PLATE_SPINE_H", 1, "in", ""],
  ["BED_PLATE_CORNER_R", 0.25, "in", ""],
  ["BED_PLATE_HOLE_D", 0.3125, "in", ""],
  ["BED_PLATE_NOTCH_R", 0.0625, "in", ""],
  ["BED_SLAT_END_GAP", 0.125, "in", ""],
  ["LEG", 2, "in", "R1"],
  ["TOP_T", 1.5, "in", "R17"],
  ["TOP_EDGE_EASE", 0.125, "in", "R17"],
  ["TOP_OVERHANG", 1, "in", "R31"],
  ["TOE", 2, "in", "R32"],
  ["FACE_RECESS", 1, "in", "R6"],
  ["BACK_RECESS", 1, "in", ""],
  ["GUSSET_PER_RAIL", 3, "each", "R17"],
  ["GUSSET_BASE_W", 60, "in", "R17"],
  ["GUSSET_STEP_W", 16, "in", "R17"],
  ["GUSSET_SCREWS", 2, "each", "R17"],
  ["BUTCHER_STAVE_W", 1.5, "in", "R79a"],
  ["STILE_W", 2, "in", "R33"],
  ["DOOR_OVERLAP", 0.25, "in", "R9"],
  ["DOOR_REVEAL", 1.75, "in", "R10"],
  ["DOOR_MAX_W", 30, "in", "R58"],
  ["DOOR_CENTRE_TUBE", 1, "in", "R58"],
  ["DOOR_PAIR_GAP", 0.125, "in", "R58"],
  ["PAIR_FLANGE_W", 1, "in", "R58"],
  ["PAIR_FLANGE_LAP", 0.5, "in", "R58"],
  ["PAIR_FLANGE_BOTTOM", 0.25, "in", "R58"],
  ["PAIR_FLANGE_TOP", 0.75, "in", "R58"],
  ["PAIR_TAB_W", 2.5, "in", "R59"],
  ["PAIR_TAB_H", 1.25, "in", "R59"],
  ["DOOR_FRAME", 1, "in", "R36"],
  ["SIDE_RECESS", 1, "in", "R34"],
  ["SIDE_MID_RAIL", 2, "in", ""],
  ["SHELF_CATCH_MIN_BAY", 10.875, "in", "R68"],
  ["LEDGER_UNDER", 2, "in", "R42"],
  ["LEDGER_LONG_SHORT", 2, "in", "R42"],
  ["HINGE_FROM_END", 2.5, "in", "R52"],
  ["HINGE_THIRD_OVER", 60, "in", "R52"],
  ["HINGE_L", 3.15, "in", "R52"],
  ["HINGE_BARREL", 0.51, "in", "R52"],
  ["HINGE_RIDGE", 0.61, "in", "R52"],
  ["HINGE_BUSHING", 0.06, "in", "R52"],
  ["HINGE_PIN_UP", 1, "in", "R52"],
  ["MAGNET_D", 0.5, "in", "R59"],
  ["MAGNET_T", 0.125, "in", "R59"],
  ["MAGNET_TAB_W", 1.25, "in", "R59"],
  ["MAGNET_TAB_H", 1.5, "in", "R59"],
  ["HANDLE_BAR_L", 6, "in", "R38"],
  ["HANDLE_POST_CTRS", 4, "in", "R38"],
  ["HANDLE_D", 0.5, "in", "R38"],
  ["HANDLE_POST_H", 1.25, "in", "R38"],
  ["HANDLE_BAR_UP", 1.01, "in", "R38"],
  ["HANDLE_KITCHEN_END", 1.75, "in", "R38"],
  ["DRAWER_TWO_HANDLES_OVER", 30, "in", "R38"],
  ["HANG_RAIL", 2, "in", ""],
  ["CASTER_H", 3.955, "in", "R56"],
  ["CASTER_PLATE", 3, "in", "R56"],
  ["CASTER_PLATE_T", 0.25, "in", "R56"],
  ["DRAWER_ROW_SLACK", 0.5, "in", "R53"],
  ["STUD_OC", 16, "in", "CG wall"],
  ["LT_MAX_SPAN", 60, "in", "LT 2"],
  ["LT_GUSSET_PITCH", 24, "in", "R17"],
  ["CONF_TOP_MAX_L", 360, "in", ""],
  ["CONF_TOP_MAX_W", 120, "in", ""],
  ["MESH_T", 0.125, "in", "R49b"],
  ["GLASS_T", 0.1875, "in", "R61"],
  ["MIRROR_T", 0.25, "in", "R61"],
  ["WALL_SIDE_RAIL_UP", 2, "in", ""],
  ["CROWN_H", 3, "in", ""],
  ["CROWN_FASCIA_IN", 0.25, "in", ""],
  ["CROWN_CAP_OVER", 0.75, "in", ""],
  ["MESH_LB_SQFT", 0.86, "lb/sq ft", "R57"],
  ["PLANK_FLOOR_UNDER", 0.0625, "in", "R42"],
  ["PLANK_SHELF_UNDER", 0.3125, "in", "R42"],
  ["FLOOR_DEPTH_UNDER", 0.125, "in", "R42"],
  ["FLOOR_END_PLAY", 0.25, "in", "R42"],
  ["FLOOR_SPLIT_GAP", 0.0625, "in", "R42"],
  ["DIVIDER_DEPTH_UNDER", 0.0625, "in", "R57"],
  ["DIVIDER_UP", 1, "in", "R57"],
  ["BACKER_LAP", 0.75, "in", "R57"],
  ["BACKER_R", 0.25, "in", "R57"],
  ["BACKER_HOLE_D", 0.1875, "in", "R57"],
  ["BACKER_HOLE_EDGE", 0.25, "in", "R57"],
  ["BACKER_HOLE_MAX", 16, "in", "R57"],
  ["CORD_HOLE_D", 2, "in", "R62"],
  ["CORD_HOLE_UP", 1.5, "in", "R62"],
  ["CABLE_SLOT_R", 0.5, "in", "R62"],
  ["LED_CHANNEL_W", 0.5, "in", "R63"],
  ["LED_CHANNEL_H", 0.3125, "in", "R63"],
  ["LED_STRIP_W", 0.375, "in", "R63"],
  ["LED_STRIP_T", 0.0625, "in", "R63"],
  ["GROMMET_HOLE_D", 0.5, "in", "R63"],
  ["DRAWER_ROW_RAIL_H", 2, "in", "R33"],
  ["DRAWER_RAIL_H", 1, "in", "R16, R33"],
  ["SLIDE_PLATE_T", 0.125, "in", "R16"],
  ["SLIDE_PLATE_H", 1.625, "in", "R16"],
  ["SLIDE_PLATE_SHORT", 0.5, "in", "R16"],
  ["SLIDE_BLANK_12", 18, "in", "R16"],
  ["SLIDE_BLANK_15", 20, "in", "R16"],
  ["SLIDE_BLANK_18", 24, "in", "R16"],
  ["SLIDE_BLANK_21", 26, "in", "R16"],
  ["BOX_W_UNDER", 0.40625, "in", "R53"],
  ["BOX_H_UNDER", 1, "in", "R53"],
  ["BOX_UP", 0.5, "in", "R53"],
  ["BOX_SIDE_T", 0.625, "in", "R53"],
  ["BOX_BOTTOM_T", 0.5, "in", "R14, R53"],
  ["BOX_BOTTOM_UP", 0.5, "in", "R14"],
  ["SLIDE_OVER_BOX", 0.5, "in", "R53"],
  ["DRAWER_TOP_MIN", 6.5, "in", "R37"],
  ["DRAWER_TOP_MAX", 7.5, "in", "R37"],
  ["DOOR_SWING", 90, "deg", "R68"],
  ["SWING_STEP", 5, "deg", "R68"],
  ["TRAVEL_STEP", 0.5, "in", "R68"],
  ["APPLIANCE_HOLD_W", 25, "in", ""],
  ["APPLIANCE_HOLD_H", 35, "in", ""],
  ["ENCLOSURE_INSET", 0.125, "in", ""],
  ["ENCLOSURE_HEADER", 0.5, "in", ""],
  ["VENT_SLOT_W", 6, "in", ""],
  ["VENT_SLOT_H", 0.5, "in", ""],
  ["VENT_COL_GAP", 1.5, "in", ""],
  ["VENT_ROWS", 4, "each", ""],
  ["VENT_ROW_PITCH", 1.25, "in", ""],
  ["VENT_EDGE", 1.5, "in", ""],
  ["ON_FLOOR_GUSSET_Y", 8, "in", ""],
];

// The 17 keys whose rule field named a document or a job, and what it named.
const MOVED: Readonly<Record<string, string>> = {
  SIDE_MID_RAIL: "dressers-and-nightstands.md",
  HANG_RAIL: "hanging",
  WALL_SIDE_RAIL_UP: "drawn",
  CROWN_H: "drawn",
  CROWN_FASCIA_IN: "drawn",
  CROWN_CAP_OVER: "drawn",
  APPLIANCE_HOLD_W: "bars.md",
  APPLIANCE_HOLD_H: "bars.md",
  ENCLOSURE_INSET: "bars: enclosure",
  ENCLOSURE_HEADER: "bars: enclosure",
  VENT_SLOT_W: "bars: enclosure",
  VENT_SLOT_H: "bars: enclosure",
  VENT_COL_GAP: "bars: enclosure",
  VENT_ROWS: "bars: enclosure",
  VENT_ROW_PITCH: "bars: enclosure",
  VENT_EDGE: "bars: enclosure",
  ON_FLOOR_GUSSET_Y: "Client C v7 job note",
};

// [check, code, name]
const RULES: readonly (readonly [string, string, string])[] = [
  ["base.z0", "R83", "Z up, base at Z = 0"],
  ["legs.floor", "R32", "Legs to the floor"],
  ["parts.named", "R50", "Every part named with its size and length"],
  ["parts.finish", "R82", "Every part has a material and finish"],
  ["stock.length", "R16", "No part longer than its stock"],
  ["cutlist.sixteenths", "R64", "Cut list lengths to 1/16 (rounding from the model)"],
  ["sheet.off_floor", "R67", "Sheet parts 1/2 off the floor"],
  ["panel.grain", "R48", "Grain on every wood panel"],
  ["panel.fit", "R43", "Panel = angle OD - 5/8; straps = OD - 3/8, two per panel (R36)"],
  ["panel.straps_flush", "R36", "Straps flush with the panel's top and bottom edges"],
  ["panel.boards", "R48a", "Panel boards: full 5\" boards centred, equal fillers"],
  ["parts.overlap", "4.3", "No two parts overlap"],
  ["parts.float", "4.3", "Nothing floats"],
  ["wall.angle_frame", "R34", "Wall panel: one angle frame fills the opening, its flange 1 behind the face (R34)"],
  ["wall.keyholes", "CG wall", "Wall panel: Keyhole plates on studs 16 o.c. on the top tube, a pad under each"],
  ["carcass.face_recess", "R6", "Face frame recessed 1 behind the legs"],
  ["carcass.back_recess", "CG 1", "Back frame recessed 1 in from the back legs"],
  ["carcass.toe", "R32", "Toe 2: bottom face-frame rail 2 off the floor"],
  ["top.overhang", "R31", "Top overhang 1 each side"],
  ["top.gussets", "R17", "Top gussets"],
  ["legtable.overhang", "R31", "Top overhang 1 each side"],
  ["legtable.span", "LT 2", "Open spans along the frame 60 or under"],
  ["legtable.gussets", "R17", "Top gussets"],
  ["legtable.shelf_fit", "R42", "Lower shelf fits between the legs, never notched"],
  ["legtable.ledgers", "R42", "Lower shelf ledgers"],
  ["interior.floor", "R42", "Floor and dividers fit the case"],
  ["interior.shelves", "R42", "Shelves fit the case"],
  ["interior.ledgers", "R42", "Shelf ledgers"],
  ["wallunit.ledgers", "R42", "Wall unit shelf ledgers"],
  ["back.backer", "R57", "Backer laps 3/4"],
  ["travel.clear", "R68", "Doors and drawers clear their travel"],
  ["drawer.overlap", "R9", "Drawer faces overlap their opening 1/4 on every side"],
  ["drawer.slide_plates", "R16", "Slide plates: 1/8 x 1-5/8, the face-frame depth - 1/2, on the rails"],
  ["drawer.boxes", "R53", "Drawer boxes: plate opening - 13/32 by the opening - 1; box and slide inside the carcass"],
  ["drawer.graduated", "R37", "Drawer faces graduated, the top 6-1/2 to 7-1/2"],
  ["drawer.handles", "R38", "Drawer handles centred on the face at mid-height, horizontal"],
  ["drawer.strap", "CG 3", "A 1-1/2 strap under every drawer box"],
  ["door.full_overlay", "R8", "Doors flush with the legs (full overlay)"],
  ["door.overlap", "R9", "Doors overlap their opening 1/4 on every side"],
  ["door.reveal", "R10", "Reveal 1-3/4 from the leg to the door edge"],
  ["door.max_width", "R58", "No single door wider than 30"],
  ["door.hinges", "R52", "Hinges: 2 a door (3 over 60), 2-1/2 from the ends"],
  ["door.hinge_stile", "R3", "Hinges only on a 2x1 stile"],
  ["door.catch", "R59", "A catch on every door"],
  ["door.mesh_no_handle", "R13", "No handle on a mesh door"],
  ["door.handle", "R38", "Handle on the latch tube at mid-height, vertical"],
  ["side.angle_frame", "R34", "Side panels: one angle frame, 1 in from the legs"],
  ["mesh.where", "R12", "No mesh on drawer faces or shelves"],
  ["mesh.diamonds", "4.3", "Mesh diamonds tall"],
  ["casters.locking", "R56", "Casters: locking on all four, on 1/4 mount plates"],
  ["lights.runs", "R63", "Lights: a strip in a channel on every run, a driver and a switch, a 1/2 hole for every grommet"]
];

const flat = { ...gerarden.numbers, ...gerarden.machines.laser, ...gerarden.machines.saw } as Record<string, { value: number; unit: string; rule: string; status?: string }>;
const src = { ...sources.numbers, ...sources.machines.laser, ...sources.machines.saw } as Record<string, { source: string; date: string; dated: string; note?: string }>;

test("Gerarden's set holds the 148 numbers (the 141 of the shop table at 070426e, then CASTER_PLATE_T, DRAWER_ROW_SLACK, STUD_OC, LT_MAX_SPAN, LT_GUSSET_PITCH, RS3 D-10, then the two conference top limits, step 2.21): value, unit and rule, key by key", () => {
  assert.equal(PINNED.length, 148);
  assert.deepEqual(Object.keys(flat).sort(), PINNED.map(([k]) => k).sort());
  for (const [k, value, unit, rule] of PINNED) assert.deepEqual([flat[k]!.value, flat[k]!.unit, flat[k]!.rule], [value, unit, rule], k);
});
test("the four machine numbers sit under machines.laser and machines.saw; the other 144 under numbers", () => {
  assert.deepEqual(Object.keys(gerarden.machines), ["laser", "saw"]);
  assert.deepEqual(Object.keys(gerarden.machines.laser), ["LASER_SHEET_W", "LASER_SHEET_L"]);
  assert.deepEqual(Object.keys(gerarden.machines.saw), ["SAW_KERF", "STICK_LENGTH"]);
  assert.equal(Object.keys(gerarden.numbers).length, 144);
});
test("the 17 rule fields that named a document or job moved into the source (D-17); 38 numbers now name no code", () => {
  for (const [k, doc] of Object.entries(MOVED)) { assert.equal(flat[k]!.rule, "", k); assert.ok(src[k]!.source.startsWith(`${doc}. `), k); }
  assert.equal(Object.values(flat).filter((e) => e.rule === "").length, 38);
});
test("status: estimate on the five wood weights, to-confirm on the caster height, none elsewhere", () => {
  const want: Record<string, string> = { PINE_DENSITY: "estimate", WALNUT_DENSITY: "estimate", RED_OAK_DENSITY: "estimate", WHITE_OAK_DENSITY: "estimate", MAPLE_DENSITY: "estimate", CASTER_H: "to-confirm" };
  assert.deepEqual(Object.fromEntries(Object.entries(flat).filter(([, e]) => e.status !== undefined).map(([k, e]) => [k, e.status])), want);
});
test("every number keeps its source and date from the shop table, dated sourced (CASTER_PLATE_T entered, D-10), the notes with them", () => {
  assert.deepEqual(Object.keys(src).sort(), Object.keys(flat).sort());
  for (const [k, s] of Object.entries(src)) { assert.ok(s.source.length > 10, k); assert.match(s.date, /^2026-1[12]-\d{2}$/, k); assert.equal(s.dated, ENTERED.has(k) ? "entered" : "sourced", k); }
  assert.deepEqual(Object.keys(src).filter((k) => src[k]!.note !== undefined).sort(),
    ["CABLE_SLOT_R", "CASTER_H", "CORD_HOLE_UP", "MAPLE_DENSITY", "PINE_DENSITY", "RED_OAK_DENSITY", "WALNUT_DENSITY", "WHITE_OAK_DENSITY"]);
  assert.equal(sources.id, "gerarden");
});
test("the header: ivaldi-rules@1, gerarden, version 4 of 2026-12-24 (step 2.21), Gerarden Fabrication", () => {
  assert.deepEqual([gerarden.format, gerarden.id, gerarden.version, gerarden.date, gerarden.name], ["ivaldi-rules@1", "gerarden", 4, "2026-12-24", "Gerarden Fabrication"]);
});
test("the rules: the 51 engine checks with today's codes and names, all on; R32 on two checks (D-1)", () => {
  assert.deepEqual(gerarden.rules.map((r) => [r.check, r.code, r.name]), RULES);
  assert.ok(gerarden.rules.every((r) => r.on === true));
  assert.deepEqual(gerarden.rules.filter((r) => r.code === "R32").map((r) => r.check), ["legs.floor", "carcass.toe"]);
});
test("Gerarden's loaded set reads every pinned number, key by key", () => {
  assert.deepEqual([...GERARDEN.keys()].sort(), PINNED.map(([k]) => k).sort());
  for (const [k, value, unit, rule] of PINNED) assert.deepEqual([GERARDEN.num(k), GERARDEN.entry(k).unit, GERARDEN.entry(k).rule], [value, unit, rule], k);
  assert.deepEqual([GERARDEN.rule("legs.floor")!.code, GERARDEN.rule("carcass.toe")!.code], ["R32", "R32"]);
});
test("PROVENANCE gives each of the 148 numbers its source and date, the moved document names and the notes with them", () => {
  assert.deepEqual(Object.keys(PROVENANCE).sort(), PINNED.map(([k]) => k).sort());
  assert.ok(PROVENANCE.ON_FLOOR_GUSSET_Y.source.startsWith("Client C v7 job note. Over an appliance on the room floor"));
  assert.ok(PROVENANCE.CASTER_H.note!.startsWith("the WEIBIDA's own mounted height"));
  assert.ok(Object.isFrozen(PROVENANCE) && Object.isFrozen(PROVENANCE.TOE));
});
test("every shipped set loads with its own sources file, and is named by its id", () => {
  const dir = path.resolve(import.meta.dirname, "../src/rules");
  const sets = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && !f.endsWith(".sources.json"));
  assert.ok(sets.length >= 1);
  for (const f of sets) {
    const id = f.slice(0, -".json".length);
    const set = loadRuleSet(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), JSON.parse(fs.readFileSync(path.join(dir, `${id}.sources.json`), "utf8")));
    assert.equal(set.id, id, f);
  }
});
test("core's index does not export the provenance, so no app bundle can hold it", async () => {
  const core = await import("../src/index.ts");
  assert.equal("PROVENANCE" in core, false);
  assert.equal("GERARDEN" in core, true);
});
test("C and v() give every pinned number, and C carries value, unit and rule only, frozen", () => {
  assert.equal(Object.keys(C).length, 148);
  for (const [k, value, unit, rule] of PINNED) { assert.deepEqual(C[k as keyof typeof C], { value, unit, rule }, k); assert.equal(v(k as keyof typeof C), value, k); }
  assert.ok(Object.isFrozen(C) && Object.isFrozen(C.TOE));
});

test("every rule field and check code in a shipped set is a rule code, never a document, job or customer name (F-4, F-8)", () => {
  // These fields reach the page bundle; the names they once held moved into the server-only sources (D-17).
  // A code is R and 1 to 3 digits with an optional letter, Std N, CG N or CG wall, LT N, or a section number N.N.
  const CODE = /^(R\d{1,3}[a-z]?|Std \d+|CG (\d+|wall)|LT \d+|\d+\.\d+)$/;
  const dir = path.resolve(import.meta.dirname, "../src/rules");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json") && !x.endsWith(".sources.json"))) {
    const set = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    const entries: [string, { rule: string }][] = [set.numbers, set.machines.laser, set.machines.saw].flatMap((s) => Object.entries(s));
    for (const [k, e] of entries) for (const code of e.rule === "" ? [] : e.rule.split(", ")) assert.match(code, CODE, `${f} ${k} rule "${e.rule}"`);
    for (const r of set.rules as { check: string; code: string }[]) assert.match(r.code, CODE, `${f} rule ${r.check} code "${r.code}"`);
  }
});
