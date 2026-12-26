// The engine's side of a rule set (docs/rule-sets.md sections 3, 5 and 8): the format it reads,
// each number it reads with its unit, kind and range, the checks it has, and the checks it always
// runs. A set read at run time is checked against this by loadRuleSet (load.ts). Nothing here is a
// shop's number: the ranges are sanity bounds by unit, never a shop rule.

export const RULE_FORMAT = "ivaldi-rules@1";

/** The only units a set may use: lengths, angles, counts and weights, never money (section 8). */
export const RULE_UNITS = ["in", "deg", "each", "lb/in3", "lb/sq ft", "lb/ft"] as const;
export type RuleUnit = (typeof RULE_UNITS)[number];

export const RULE_STATUSES = ["estimate", "stand-in", "to-confirm", "waiting"] as const;
export type RuleStatus = (typeof RULE_STATUSES)[number];

/** The formats of a place for a number in a rule's name, written {KEY:format} (section 3). */
export const PLACE_FORMATS = ["frac", "in", "n3", "dec", "ft", "deg", "n"] as const;

export type RuleKind = "size" | "limit" | "count" | "density" | "step" | "angle";
export interface KeySpec { readonly section: "numbers" | "laser" | "saw"; readonly unit: RuleUnit; readonly kind: RuleKind; readonly required: boolean }

const spec = (unit: RuleUnit, kind: RuleKind, section: KeySpec["section"] = "numbers"): KeySpec => Object.freeze({ section, unit, kind, required: true });

/**
 * Every number the engine reads, in the order of Gerarden's set (numbers, then machines.laser,
 * then machines.saw). Each is required: the engine reads all 148 through C and v(). The unit is
 * the one the shop table has always given the key; the kind says what a mutation test steps
 * (section 12) and the unit sets the range.
 */
export const NUMBER_SCHEMA: Readonly<Record<string, KeySpec>> = Object.freeze({
  STEEL_DENSITY: spec("lb/in3", "density"),
  WALL_16GA: spec("in", "size"),
  WALL_14GA: spec("in", "size"),
  WALL_11GA: spec("in", "size"),
  WALL_7GA: spec("in", "size"),
  ANGLE_T: spec("in", "size"),
  STRAP_BLANK: spec("in", "size"),
  SHEET_OFF_FLOOR: spec("in", "size"),
  PINE_DENSITY: spec("lb/in3", "density"),
  WALNUT_DENSITY: spec("lb/in3", "density"),
  RED_OAK_DENSITY: spec("lb/in3", "density"),
  WHITE_OAK_DENSITY: spec("lb/in3", "density"),
  MAPLE_DENSITY: spec("lb/in3", "density"),
  PANEL_UNDER: spec("in", "size"),
  STRAP_UNDER: spec("in", "size"),
  STRAP_W: spec("in", "size"),
  PANEL_T: spec("in", "size"),
  BOARD_W: spec("in", "size"),
  BED_PLATE_SIDE_W: spec("in", "size"),
  BED_PLATE_SIDE_H: spec("in", "size"),
  BED_PLATE_SPINE_W: spec("in", "size"),
  BED_PLATE_SPINE_H: spec("in", "size"),
  BED_PLATE_CORNER_R: spec("in", "size"),
  BED_PLATE_HOLE_D: spec("in", "size"),
  BED_PLATE_NOTCH_R: spec("in", "size"),
  BED_SLAT_END_GAP: spec("in", "size"),
  LEG: spec("in", "size"),
  TOP_T: spec("in", "size"),
  TOP_EDGE_EASE: spec("in", "size"),
  TOP_OVERHANG: spec("in", "size"),
  TOE: spec("in", "size"),
  FACE_RECESS: spec("in", "size"),
  BACK_RECESS: spec("in", "size"),
  GUSSET_PER_RAIL: spec("each", "count"),
  GUSSET_BASE_W: spec("in", "size"),
  GUSSET_STEP_W: spec("in", "size"),
  GUSSET_SCREWS: spec("each", "count"),
  BUTCHER_STAVE_W: spec("in", "size"),
  STILE_W: spec("in", "size"),
  DOOR_OVERLAP: spec("in", "size"),
  DOOR_REVEAL: spec("in", "size"),
  DOOR_MAX_W: spec("in", "limit"),
  DOOR_CENTRE_TUBE: spec("in", "size"),
  DOOR_PAIR_GAP: spec("in", "size"),
  PAIR_FLANGE_W: spec("in", "size"),
  PAIR_FLANGE_LAP: spec("in", "size"),
  PAIR_FLANGE_BOTTOM: spec("in", "size"),
  PAIR_FLANGE_TOP: spec("in", "size"),
  PAIR_TAB_W: spec("in", "size"),
  PAIR_TAB_H: spec("in", "size"),
  DOOR_FRAME: spec("in", "size"),
  SIDE_RECESS: spec("in", "size"),
  SIDE_MID_RAIL: spec("in", "size"),
  SHELF_CATCH_MIN_BAY: spec("in", "size"),
  LEDGER_UNDER: spec("in", "size"),
  LEDGER_LONG_SHORT: spec("in", "size"),
  HINGE_FROM_END: spec("in", "size"),
  HINGE_THIRD_OVER: spec("in", "size"),
  HINGE_L: spec("in", "size"),
  HINGE_BARREL: spec("in", "size"),
  HINGE_RIDGE: spec("in", "size"),
  HINGE_BUSHING: spec("in", "size"),
  HINGE_PIN_UP: spec("in", "size"),
  MAGNET_D: spec("in", "size"),
  MAGNET_T: spec("in", "size"),
  MAGNET_TAB_W: spec("in", "size"),
  MAGNET_TAB_H: spec("in", "size"),
  HANDLE_BAR_L: spec("in", "size"),
  HANDLE_POST_CTRS: spec("in", "size"),
  HANDLE_D: spec("in", "size"),
  HANDLE_POST_H: spec("in", "size"),
  HANDLE_BAR_UP: spec("in", "size"),
  HANDLE_KITCHEN_END: spec("in", "size"),
  DRAWER_TWO_HANDLES_OVER: spec("in", "size"),
  HANG_RAIL: spec("in", "size"),
  CASTER_H: spec("in", "size"),
  CASTER_PLATE: spec("in", "size"),
  CASTER_PLATE_T: spec("in", "size"),
  DRAWER_ROW_SLACK: spec("in", "size"),
  STUD_OC: spec("in", "size"),
  LT_MAX_SPAN: spec("in", "size"),
  LT_GUSSET_PITCH: spec("in", "size"),
  CONF_TOP_MAX_L: spec("in", "limit"),
  CONF_TOP_MAX_W: spec("in", "limit"),
  MESH_T: spec("in", "size"),
  GLASS_T: spec("in", "size"),
  MIRROR_T: spec("in", "size"),
  WALL_SIDE_RAIL_UP: spec("in", "size"),
  CROWN_H: spec("in", "size"),
  CROWN_FASCIA_IN: spec("in", "size"),
  CROWN_CAP_OVER: spec("in", "size"),
  MESH_LB_SQFT: spec("lb/sq ft", "density"),
  PLANK_FLOOR_UNDER: spec("in", "size"),
  PLANK_SHELF_UNDER: spec("in", "size"),
  FLOOR_DEPTH_UNDER: spec("in", "size"),
  FLOOR_END_PLAY: spec("in", "size"),
  FLOOR_SPLIT_GAP: spec("in", "size"),
  DIVIDER_DEPTH_UNDER: spec("in", "size"),
  DIVIDER_UP: spec("in", "size"),
  BACKER_LAP: spec("in", "size"),
  BACKER_R: spec("in", "size"),
  BACKER_HOLE_D: spec("in", "size"),
  BACKER_HOLE_EDGE: spec("in", "size"),
  BACKER_HOLE_MAX: spec("in", "size"),
  CORD_HOLE_D: spec("in", "size"),
  CORD_HOLE_UP: spec("in", "size"),
  CABLE_SLOT_R: spec("in", "size"),
  LED_CHANNEL_W: spec("in", "size"),
  LED_CHANNEL_H: spec("in", "size"),
  LED_STRIP_W: spec("in", "size"),
  LED_STRIP_T: spec("in", "size"),
  GROMMET_HOLE_D: spec("in", "size"),
  DRAWER_ROW_RAIL_H: spec("in", "size"),
  DRAWER_RAIL_H: spec("in", "size"),
  SLIDE_PLATE_T: spec("in", "size"),
  SLIDE_PLATE_H: spec("in", "size"),
  SLIDE_PLATE_SHORT: spec("in", "size"),
  SLIDE_BLANK_12: spec("in", "size"),
  SLIDE_BLANK_15: spec("in", "size"),
  SLIDE_BLANK_18: spec("in", "size"),
  SLIDE_BLANK_21: spec("in", "size"),
  BOX_W_UNDER: spec("in", "size"),
  BOX_H_UNDER: spec("in", "size"),
  BOX_UP: spec("in", "size"),
  BOX_SIDE_T: spec("in", "size"),
  BOX_BOTTOM_T: spec("in", "size"),
  BOX_BOTTOM_UP: spec("in", "size"),
  SLIDE_OVER_BOX: spec("in", "size"),
  DRAWER_TOP_MIN: spec("in", "limit"),
  DRAWER_TOP_MAX: spec("in", "limit"),
  DOOR_SWING: spec("deg", "angle"),
  SWING_STEP: spec("deg", "step"),
  TRAVEL_STEP: spec("in", "step"),
  APPLIANCE_HOLD_W: spec("in", "size"),
  APPLIANCE_HOLD_H: spec("in", "size"),
  ENCLOSURE_INSET: spec("in", "size"),
  ENCLOSURE_HEADER: spec("in", "size"),
  VENT_SLOT_W: spec("in", "size"),
  VENT_SLOT_H: spec("in", "size"),
  VENT_COL_GAP: spec("in", "size"),
  VENT_ROWS: spec("each", "count"),
  VENT_ROW_PITCH: spec("in", "size"),
  VENT_EDGE: spec("in", "size"),
  ON_FLOOR_GUSSET_Y: spec("in", "size"),
  LASER_SHEET_W: spec("in", "limit", "laser"),
  LASER_SHEET_L: spec("in", "limit", "laser"),
  SAW_KERF: spec("in", "size", "saw"),
  STICK_LENGTH: spec("in", "size", "saw"),
});

/** What the stock list and every weight are worked out from: these cannot wait for a value (rules-load.test.ts keeps the list true). */
export const STOCK_NUMBERS: readonly string[] = Object.freeze([
  "STEEL_DENSITY", "WALL_16GA", "WALL_14GA", "WALL_11GA", "WALL_7GA", "ANGLE_T", "PINE_DENSITY", "WALNUT_DENSITY", "RED_OAK_DENSITY",
  "WHITE_OAK_DENSITY", "MAPLE_DENSITY", "STRAP_W", "PANEL_T", "BOARD_W", "TOP_T", "BUTCHER_STAVE_W", "MESH_T", "MESH_LB_SQFT", "SLIDE_PLATE_T", "SLIDE_PLATE_H",
]);

/** The materials a bend row may be for (tables.BENDS), as bends.json has them. */
export const BEND_MATERIALS: readonly string[] = Object.freeze(["steel", "stainless", "aluminum"]);

/** The engine's check ids, in the order of Gerarden's rules list (docs/rules-map.md section 5.0). */
export const CHECK_IDS: readonly string[] = Object.freeze([
  "base.z0", "legs.floor", "parts.named", "parts.finish", "stock.length", "cutlist.sixteenths", "sheet.off_floor",
  "panel.grain", "panel.fit", "panel.straps_flush", "panel.boards", "parts.overlap", "parts.float",
  "wall.angle_frame", "wall.keyholes", "carcass.face_recess", "carcass.back_recess", "carcass.toe",
  "top.overhang", "top.gussets", "legtable.overhang", "legtable.span", "legtable.gussets", "legtable.shelf_fit",
  "legtable.ledgers", "interior.floor", "interior.shelves", "interior.ledgers", "wallunit.ledgers", "back.backer",
  "travel.clear", "drawer.overlap", "drawer.slide_plates", "drawer.boxes", "drawer.graduated", "drawer.handles",
  "drawer.strap", "door.full_overlay", "door.overlap", "door.reveal", "door.max_width", "door.hinges",
  "door.hinge_stile", "door.catch", "door.mesh_no_handle", "door.handle", "side.angle_frame", "mesh.where",
  "mesh.diamonds", "casters.locking", "lights.runs",
]);

/**
 * The checks the engine runs on every set (section 5, D-24), with the code and name a set gets
 * when it leaves one out. A set may give them its own code and name, never switch one off.
 */
export const ALWAYS_RUN: Readonly<Record<string, { readonly code: string; readonly name: string }>> = Object.freeze({
  "base.z0": Object.freeze({ code: "R83", name: "Z up, base at Z = 0" }),
  "parts.overlap": Object.freeze({ code: "4.3", name: "No two parts overlap" }),
  "parts.float": Object.freeze({ code: "4.3", name: "Nothing floats" }),
  "parts.finish": Object.freeze({ code: "R82", name: "Every part has a material and finish" }),
  "stock.length": Object.freeze({ code: "R16", name: "No part longer than its stock" }),
});

/**
 * Words that read as money (section 8: the customer filter's money words, plus labour and hours).
 * The loader tests every key and string of a set against it, with "_" and "." read as spaces, so
 * STEEL_PRICE is caught and "accurate" is not.
 */
export const MONEY = /\$|\bcost|\bmargin|\bprice|\brates?\b|\bmarkup|\bprofit|\blabou?r|\bhours?\b/i;
