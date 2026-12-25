// What each template takes, for an agent with no screen: every parameter's
// name, kind, default and allowed values. The templates in core have no
// parameter list of their own to read (their readParams keeps the names to
// itself), so this builds one from what each template module does export: its
// defaults(size), SIZES, FINISHES, GRAINS and PANEL_WOODS. Only the words
// ("about") and the kind are written here; a test proves the names and
// defaults are the template's own, so this cannot drift from it.
import { bar, bedPicket, bedPlatform, blank, cabinet, caseGoods, consoleCase, Refusal, tableConference, tableLeg, TEMPLATES } from "@gerarden-cad/core";

/** list: JSON text, as [{ "w": 12.5 }, ...]; yes/no: yes or no (true or false); yes/no/list: either, or a list as JSON (a case's dividers). */
/** "settings": a group of settings written as one JSON object (a case's hutch). */
export type Kind = "inches" | "count" | "choice" | "list" | "settings" | "yes/no" | "yes/no/list" | "text";
export interface ParamInfo {
  name: string;
  /** The setting's plain name, as the app shows it (the code name stays in `name`). */
  label: string;
  kind: Kind;
  /** Must be given: there is no default. */
  required: boolean;
  /** The default when it is the same for every size. */
  default?: unknown;
  /** The default per bed size, when it depends on the size. */
  defaultBySize?: Record<string, unknown>;
  /** The setting `defaultBySize` is keyed by; "size" when left out (the leg tables key it by their kind). */
  sizeBy?: string;
  /** The values a choice accepts. */
  allowed?: string[];
  about: string;
}
export interface TemplateInfo {
  id: string;
  title: string;
  about: string;
  sizes: Record<string, { W: number; L: number; mattress: string }>;
  params: ParamInfo[];
  /** Settings the template does not build yet, each with the words it is refused in. */
  notYet?: Record<string, string>;
}

/** Plain English names for every setting, by its code name (UX-05, 13 Dec 2026): what the app shows; the code name stays in the tooltip. */
const LABELS: Record<string, string> = {
  size: "Size", finish: "Finish", head_h: "Headboard height", foot_h: "Footboard height", rail_z: "Rail height", pickets: "Pickets", slats: "Slats",
  head_mid_z: "Headboard mid rail height", grain: "Panel grain", panel_wood: "Panel wood",
  W: "Width", D: "Depth", H: "Height", top_wood: "Top wood", top_stain: "Top stain", gusset_x: "Top gussets, lengthwise", gusset_y: "Top gussets, front to back",
  top_flush_ends: "Top flush at the ends", no_toe: "No toe space", kitchen: "Kitchen case", hang: "Hung on the wall", standing: "Standing on a base",
  holes_for_hutch: "Holes for a hutch", casters: "Casters", bays: "Bays", side_panels: "Side panels", back: "Back", dividers: "Dividers", floor: "Floor",
  shelf: "Shelf material", shelves: "Shelves", hutch: "Hutch", wall_unit: "Wall unit", side_split: "Split sides", drawer_row: "Drawer row", stack: "Stacked case",
  cord_holes: "Cord holes", slots: "Cable slots", lights: "Lights", feet: "Feet", color: "Powder coat color", top_l: "Custom top length", top_w: "Custom top width",
  sub_l: "Custom subframe length", sub_w: "Custom subframe width", plate_holes: "Plate holes",
  kind: "Kind of table", L: "Length", legs: "Legs", top_t: "Top thickness", lower: "Lower level", low_z: "Low frame height", stretcher_z: "Stretcher height",
};
// The first sentence stands alone on the screen. Size differs for beds and tables, so each gives its own below.
const LINES: Record<string, string> = {
  finish: "Picks the finish on the steel.",
  grain: "Picks the pattern of the wood panels.",
  panel_wood: "Picks the wood for the panels.",
  top_wood: "Picks the wood for the top.",
  top_stain: "Names the stain for the top.",
  gusset_x: "Places the top gussets from the left end.",
  gusset_y: "Places the top gussets from the front.",
  top_flush_ends: "Lines up the ends of the top with the legs.",
  no_toe: "Puts the bottom rails on the floor.",
  kitchen: "Picks a base or upper kitchen case.",
  hang: "Hangs the case on the wall.",
  standing: "Stands a hutch on a base.",
  holes_for_hutch: "Drills the top of the base for a hutch.",
  casters: "Puts the case on wheels.",
  bays: "Sets how wide each bay is and what is in it, left to right.",
  side_panels: "Picks what fills the side frames.",
  back: "Picks a closed, open or framed back.",
  dividers: "Picks which bays have a divider between them.",
  floor: "Picks steel or wood for the floor.",
  shelf: "Picks steel or wood for the shelves.",
  shelves: "Sets how high each shelf sits above the floor.",
  hutch: "Adds an open hutch on top.",
  wall_unit: "Adds a floor to ceiling unit behind the case.",
  side_split: "Splits each side into two panels, one above the other.",
  drawer_row: "Adds a row of drawers above the bays.",
  stack: "Adds open shelves above the doors.",
  cord_holes: "Places holes for cords in the back.",
  slots: "Places slots for cables in the back.",
  lights: "Adds light strips, and says where the driver and switch go.",
  feet: "Picks the feet under the pedestals.",
  color: "Names the colour of the powder coat.",
  plate_holes: "Picks slots or round holes for the mounting bolts.",
  kind: "Picks the kind of table and its usual sizes.",
  legs: "Picks the tube for the legs and the top frame.",
  lower: "Picks what goes between the table legs.",
};
const labelOf = (name: string): string => {
  const l = LABELS[name];
  if (!l) throw new Error(`the parameter "${name}" has no plain label in packages/cli/src/templates.ts`);
  return l;
};

/** Words for each parameter name, shared by the templates that use it. */
const WORDS: Record<string, { kind: Kind; about: string }> = {
  size: { kind: "choice", about: "Picks the mattress size, which sets the width and length. Width runs along X and length along Y" },
  finish: { kind: "choice", about: "Steel finish, chosen per bed" },
  head_h: { kind: "inches", about: "Headboard height, floor to top" },
  foot_h: { kind: "inches", about: "Footboard height, floor to top" },
  rail_z: { kind: "inches", about: "Height of the underside of the bed rails off the floor (the clear space under the bed)" },
  head_mid_z: { kind: "inches", about: "Height of the underside of the headboard mid rail off the floor" },
  pickets: { kind: "count", about: "Pickets in each of the headboard and footboard; the default spaces them about 3-1/2 apart" },
  slats: { kind: "count", about: "Slats across the bed" },
  grain: { kind: "choice", about: "Pattern of the wood panels (R48: beds are diagonal or chevron)" },
  panel_wood: { kind: "choice", about: "Wood of the panels (3/4 stock from the catalogue)" },
};

interface Source {
  id: string; title: string; about: string;
  SIZES: Record<string, { W: number; L: number; mattress: string }>;
  defaults: (size: never) => object;
  choices: Record<string, readonly string[]>;
  /** The template's own house range for a setting, in its words (QA 2026-12-09, M16), added to the words here. */
  limits: Readonly<Record<string, string>>;
}
const SOURCES: Source[] = [
  {
    id: bedPicket.ID, title: "Picket bed",
    about: "All steel: 2x2 posts and rails with 1x1 pickets in the headboard and footboard, standard 7 ga bed plates, wood slats.",
    SIZES: bedPicket.SIZES, defaults: bedPicket.defaults,
    choices: { size: Object.keys(bedPicket.SIZES), finish: bedPicket.FINISHES }, limits: bedPicket.LIMITS,
  },
  {
    id: bedPlatform.ID, title: "Platform bed",
    about: "The Etsy standard, no drawers: steel frame with a 2x1 cap and a 2\" reveal, wood panels in angle frames, standard 7 ga bed plates, wood slats (beds.md \"The platform bed\").",
    SIZES: bedPlatform.SIZES, defaults: bedPlatform.defaults,
    choices: { size: Object.keys(bedPlatform.SIZES), finish: bedPicket.FINISHES, grain: bedPlatform.GRAINS, panel_wood: bedPlatform.PANEL_WOODS }, limits: bedPlatform.LIMITS,
  },
];

// The console (case.console@1, Dave 8 Dec 2026): no sizes; the overall size and
// the bays are the customer's. Names, defaults and choices come from core's
// case builder; only the words and the kind are written here.
const CASE_WORDS: Record<string, { kind: Kind; about: string; required?: true }> = {
  W: { kind: "inches", required: true, about: "Overall width (X), the length of the top" },
  D: { kind: "inches", required: true, about: "Overall depth (Y), front to back of the top" },
  H: { kind: "inches", required: true, about: "Overall height (Z), floor to the top of the top" },
  finish: { kind: "choice", about: "Steel finish" },
  panel_wood: { kind: "choice", about: "Wood of the door and side panel boards" },
  top_wood: { kind: "choice", about: "The top, of the panel wood (R17): left out, a solid slab, 1-1/2 with straight edges eased 1/8 (the standard), in walnut only; the other woods' standard is their butcher block; a butcher block by name, a per-job option" },
  top_stain: { kind: "text", about: "Stain on the top, by name (for example Jacobean Oak); left out, none is named" },
  gusset_x: { kind: "list", about: "Top gusset centres from the left end, in inches, as JSON (for example [11.25, 28.5, 45.75]); left out, they are spaced evenly (R17)" },
  gusset_y: { kind: "list", about: "Only for a top deeper than it is wide: gusset centres from the front, as JSON; left out, spaced evenly" },
  top_flush_ends: { kind: "yes/no", about: "The client's choice: the top flush with the legs at the ends, not 1\" past them (R31); off unless given, printed as the client's choice" },
  stack: { kind: "settings", about: "A stacked case, as JSON: { \"mid\": the height of the 1x1 mid rail's underside, the top of the door bay; \"shelves\": each shelf's top above the floor in the open part above it }; open above, no front stiles, the back stiles split at the rail" },
  drawer_row: { kind: "settings", about: "A row of drawers across the top over the bays, as JSON: { \"face\": its face height, \"drawers\": how many, equal, between 2x1 stiles } (\"handle\" and \"fill\" as a bay's drawers); a 2x1 rail under it front and back, every bay below stops under the rail" },
  cord_holes: { kind: "list", about: "Cord holes in the backer by position, as JSON: each { \"x\": its centre from the case's left edge, \"z\": its centre above the floor, \"d\": its diameter, 2\" if left out }, for example [{ \"x\": 6, \"z\": 7 }, { \"x\": 21, \"z\": 18.75 }]. Each must sit wholly on the backer, clear of the screw holes and the other holes and slots, and not cut into the back frame (touching a stile or rail is allowed). A closed back only. A bay's \"cord_hole\": true still puts a 2\" hole on its centre line, 1-1/2\" above the floor (R62)" },
  slots: { kind: "list", about: "Cable slots in the backer by position, as JSON: each { \"x\", \"z\": its centre, from the case's left edge and above the floor; \"w\", \"h\": its width and height; \"r\": its corner radius, 1/2\" if left out; \"about\": a few words for the shop }, for example [{ \"x\": 21, \"z\": 7, \"w\": 15, \"h\": 5, \"about\": \"behind the receiver\" }]. Placed and checked as the cord holes are; named on the backer, as \"15x5 cable slot behind the receiver\". A closed back only" },
  lights: { kind: "settings", about: "Lights, if the client wants them (ask per job, R63), as JSON: { \"runs\": \"all\" (the default: under the front of every shelf and under the top) or the runs to build, \"top\" and shelf heights, for example [\"top\", 31.0598]; \"driver\" and \"switch\": where each sits, hidden under or inside the case, { \"x\", \"y\", \"z\" } in inches (no default); \"grommets\": the 1/2 grommeted holes the wire crosses steel through, [{ \"part\": the part's role (a tube, an angle or a 16 ga sheet), \"at\": { \"x\", \"y\", \"z\" } on it, and on an angle \"leg\": the way that leg's outer face looks (up, down, front, back, left or right), the hole centred across it }] }. Each run is 24 V LED strip in a 1/2 x 5/16 aluminum channel behind the front ledger, between the end ledgers; the driver is a 24 V Class 2 driver sized for the strip. Our electrician wires it and picks the models; his parts go on his own list. Not with a hutch or a wall unit, nor under the top over a drawer row" },
  standing: { kind: "yes/no", about: "A hutch standing on a base: no toe, each leg on a 1/8 plate, the front two tapped 5/16-18 for tie bolts up through the base's top, a 3/8 pin welded under each back plate. Not with hang or a kitchen" },
  holes_for_hutch: { kind: "settings", about: "A base with a hutch standing on it, as JSON: the hutch's width and depth, { \"W\": 92, \"D\": 23 }; the top is drilled 3/8 at the hutch's leg centres, the hutch centred and flush at the back" },
  hang: { kind: "yes/no", about: "The client's choice: the case hangs on the wall as a kitchen upper does (no toe, top flush at the back, 2x2 hanging rail on keyhole plates), its handles where a case's are; the legs stop on welded 1/8 end caps (R32). Not with a kitchen base" },
  casters: { kind: "choice", about: "On casters (R56): \"weibida\", the WBD WEIBIDA 3\" locking plate swivel caster under a 1/4 x 3 x 3 mount plate welded on each leg's foot; no toe, the legs and bottom rails start on the plates. Left out, the case stands on its legs. Not with hang, a kitchen upper, standing or no_toe" },
  no_toe: { kind: "yes/no", about: "The client's choice: every bottom rail on the floor, no 2\" toe (R32); off unless given, printed as the client's choice" },
  bays: { kind: "list", required: true, about: "Each bay left to right, as JSON: its clear opening between 2\" stiles and what is in it, for example [{ \"w\": 12.5, \"door\": { \"hinge\": \"L\", \"handle\": \"stainless\" }, \"cord_hole\": true }, { \"w\": 18, \"drawers\": { \"faces\": [7, 9.5, 12.5] } }, { \"w\": 12.5 }]. Bays and stiles fill the space between the legs. A bay holds a door, drawers or nothing (open); a door's angle boxes (\"boxes\": [{ \"fill\": \"wood\", \"mesh\", \"hrpo\" or \"glass\", \"h\": ... }]; glass is 3/16 plate, taped and glued, no straps; where one door would be over 30\", \"pair\": true and no \"hinge\" makes two doors on a 1x1 centre tube, R58; \"pair\": \"flange\" makes two doors meeting 1/8 apart with no centre member, a 1/8 x 1 flange on the left door's back lapping the right door (so the right door opens first) and one magnet tab under the rail for both, whatever shelf is behind them) and the drawer faces (\"fill\": \"wood\" or \"hrpo\") take a 16 ga HRPO panel; drawer faces are listed top to bottom and add up to the opening + 1/2 a face, less 1\" for each rail between two drawers. Drawers need a case 17\" deep, no floor goes under them, and a cord hole goes in a door or open bay. With dividers, a door or open bay takes \"shelves\": its shelf heights, each the shelf's top above the floor, for example [12, 20]" },
  side_panels: { kind: "choice", about: "What fills the side frames: wood boards, mesh, or a 16 ga HRPO sheet on two straps (hrpo)" },
  back: { kind: "choice", required: true, about: "Closed (a 16 ga backer on the outside of the back frame, R57), open, or framed (where the back is seen, as an island: a panel like the sides in each back opening, in a 1x1x1/8 angle frame on two straps, R43 and R36, no backer). Not framed on a case that hangs, with a drawer row, stacked, as a wall unit, or with cord holes or slots" },
  dividers: { kind: "yes/no/list", about: "16 ga dividers behind the bay stiles (R57); must be given with two or more bays: yes for one behind every bay stile, no for none (the inside open through), or the stiles that take one as JSON, numbered as the parts name them (\"2x1 Stile 2\" stands between bays 1 and 2), for example [3, 4] for the two stiles beside the middle bay of five. Bays with no divider between them share one floor, and one shelf at each height: give them the same \"shelves\"" },
  floor: { kind: "choice", about: "The floor: 16 ga steel (R57), or a 3/4 plank of the panel wood if the client asks (R42), 1/16 under the depth, on four angle ledgers" },
  shelf: { kind: "choice", about: "The shelves: 16 ga steel (R42), or 3/4 of the panel wood, a per-job choice (R42), 5/16 under the depth, on four angle ledgers; behind wood shelves a door keeps its catch tab (R59)" },
  kitchen: { kind: "choice", about: "A kitchen's case: base (a door's handle near its top) or upper (near its bottom), the bar's end 1-3/4 from the door's end (R38). An upper hangs: no toe, its top flush at the back, a 2x2 back top rail flush with the back legs carrying two keyhole plates 16\" apart, pads on the back legs' feet, the backer stopping under the rail. Left out, the handle is at mid-height" },
  side_split: { kind: "yes/no", about: "Split each side at a 2x2 mid rail into two stacked panels, as on the house tall dresser; off unless given" },
  shelves: { kind: "list", about: "Only when the inside is open through (one bay, or no dividers): the shelf heights as JSON, each the shelf's top above the floor (for example [12, 20]); each is one 16 ga panel across the case (R42). Its ledgers are not built yet, so a case with shelves cannot be released until they are" },
  hutch: { kind: "settings", about: "An open hutch on the top, as JSON: { \"d\": its depth, \"h\": the top of the hutch above the floor, \"shelves\": each shelf's top above the floor }, for example { \"d\": 7, \"h\": 84, \"shelves\": [52.5, 67.5] }. A 1x1 post frame (R42a) with its back posts flush with the back of the top; the shelves and hutch top are the top's wood. How it is fastened to the base is not decided yet. Leave it out for no hutch" },
  wall_unit: { kind: "settings", about: "A wall unit behind the case, floor to ceiling, as JSON: { \"d\": its depth, \"h\": the top of its posts, \"mid\": the top of the rail over its doors, \"bays\": each bay left to right between 2\" stiles, \"crown\": \"plain\" (the default) or \"none\" }, for example { \"d\": 12, \"h\": 104, \"mid\": 90, \"bays\": [{ \"w\": 26, \"door\": { \"hinge\": \"L\" }, \"shelves\": [51.06, 64.06, 77.06] }, { \"w\": 11, \"wood_shelves\": [55.5, 73.5] }, { \"w\": 26, \"door\": { \"hinge\": \"R\" }, \"shelves\": [51.06, 64.06, 77.06] }] }. A 2x2 post frame with wood side panels below and above the counter; a door bay takes a 1/4 mirror door over 16 ga shelves, an open bay walnut cubby shelves; a cubby band runs over the doors. The crown is a plain box of the panel wood until its profile is picked. The shelves' ledgers are not built yet, so it cannot be released until they are. Not with a hutch" },
};
const CASE_CHOICES: Record<string, readonly string[]> = {
  finish: caseGoods.FINISHES, panel_wood: caseGoods.PANEL_WOODS, top_wood: caseGoods.TOP_WOODS,
  side_panels: caseGoods.SIDE_FILLS, back: ["closed", "open", "framed"], casters: ["weibida"], floor: ["steel", "plank"], shelf: ["steel", "wood"], kitchen: ["base", "upper"],
};

function caseParams(id: string): ParamInfo[] {
  const names = (consoleCase.PARAMS as readonly string[]).filter((k) => !(k in caseGoods.NOT_YET));
  const defaults = caseGoods.DEFAULTS as Readonly<Record<string, unknown>>;
  return names.map((name): ParamInfo => {
    const w = CASE_WORDS[name];
    if (!w) throw new Error(`${id}: the parameter "${name}" has no words in packages/cli/src/templates.ts`);
    return {
      name, label: labelOf(name), kind: w.kind, required: w.required === true,
      ...(name in defaults ? { default: defaults[name] } : {}),
      ...(CASE_CHOICES[name] ? { allowed: [...CASE_CHOICES[name]!] } : {}),
      about: withRange(name, w.about, caseGoods.LIMITS[name]),
    };
  });
}

function consoleInfo(): TemplateInfo {
  const params = caseParams(consoleCase.ID);
  return {
    id: consoleCase.ID, title: "Console",
    about: "Case goods: a 2x2 steel carcass with a wood top on gussets, 2x1 bay stiles, doors of angle boxes with wood or mesh, drawers, wood or mesh side panels, a 16 ga floor, shelves on welded angle ledgers, dividers and backer.",
    sizes: {}, params, notYet: { ...caseGoods.NOT_YET },
  };
}

// The cabinet (case.cabinet@1): the case builder's settings, as the console's, for china cabinets, hutches, towers and displays.
function cabinetInfo(): TemplateInfo {
  return {
    id: cabinet.ID, title: "Cabinet",
    about: "China cabinets and their hutches, towers and display cases on the case builder (the console's settings): glass, wood or mesh doors, a hutch that stands on its base, a drawer row over the doors, open shelves above a door bay, a door pair with a flange, cord holes and slots, lights, hung or on the floor.",
    sizes: {}, params: caseParams(cabinet.ID), notYet: { ...caseGoods.NOT_YET },
  };
}

// The bar (case.bar@1, switched on 12 Dec 2026): the case builder's settings; a bay may hold an appliance.
function barInfo(): TemplateInfo {
  const params = caseParams(bar.ID).map((p) => p.name === "bays" ? { ...p, about: `${p.about} A bay may hold the customer's appliance instead: {"w": 25, "appliance": {"kind": "fridge", "model": "XO XOU24BCGSX", "w": 24, "h": 34.25, "on_floor": true}} (kind fridge or freezer; model, w and h when known; on_floor when it stands on the room floor). An end bay on the floor may be "enclosure": true.` } : p);
  return {
    id: bar.ID, title: "Bar",
    about: "Wet bars, wine fridge bars and coffee bars on the case builder (the console's settings), with fridge and freezer bays: the opening held for the customer's appliance, nothing built across it so it vents; the appliance on a 16 ga floor or on the room floor.",
    sizes: {}, params, notYet: { ...caseGoods.NOT_YET },
  };
}

// The conference table (table.conference@1, DECISIONS 2026-12-09): a size, a finish, the top's wood and the feet.
function conferenceInfo(): TemplateInfo {
  const t = tableConference, d = t.defaults() as Record<string, unknown>;
  const words: Record<string, { kind: Kind; about: string; allowed: readonly string[] }> = {
    size: { kind: "choice", about: "Picks the length of the table top. Length of the top: 8, 10 or 12 ft, 42 wide, 31 high (the subframe 80, 96 or 120 x 26; the 8 ft archway, or the 10/12 ft one)", allowed: Object.keys(t.SIZES) },
    finish: { kind: "choice", about: "Steel finish", allowed: t.FINISHES },
    top_wood: { kind: "choice", about: "The top, 1-1/2 thick: a walnut slab, or a butcher block in any wood offered (a slab in walnut only)", allowed: t.TOP_WOODS },
    feet: { kind: "choice", about: "Feet: threaded hex feet", allowed: t.FEET },
    color: { kind: "text", about: "The powder coat's colour by name (for example red), with finish powder-coat", allowed: [] },
    top_l: { kind: "inches", about: "A custom top's length, border included (for example 108 on the 8 ft base); everything stays centred on it", allowed: [] },
    top_w: { kind: "inches", about: "A custom top's width, border included (for example 38)", allowed: [] },
    sub_l: { kind: "inches", about: "A custom subframe's length (for example 92)", allowed: [] },
    sub_w: { kind: "inches", about: "A custom subframe's width; its inside width is the mounting plates' length (for example 26.578, a 24-9/16 plate)", allowed: [] },
    plate_holes: { kind: "choice", about: "The mounting plates' bolt holes", allowed: t.PLATE_HOLES },
  };
  const params = Object.entries(words).map(([name, w]): ParamInfo => ({
    name, label: labelOf(name), kind: w.kind, required: name === "finish", ...(name in d ? { default: d[name] } : {}), ...(w.allowed.length ? { allowed: [...w.allowed] } : {}), about: withRange(name, w.about, t.LIMITS[name]),
  }));
  return {
    id: t.ID, title: "Conference table",
    about: "The standard conference table: twin 1/4 laser archways bolted between two 1/4 plate pedestals (36 x 27 x 4 shells on threaded hex feet), a 2x1 channel subframe on 1/4 mounting plates and a 1-1/2 walnut top; a custom top and subframe on a standard base. The steel border is not available yet.",
    sizes: {}, params,
  };
}

// The leg table (table.leg@1, DECISIONS 2026-12-11, Leg tables 1 to 7): coffee, end and sofa tables; its kind sets the defaults.
function legTableInfo(): TemplateInfo {
  const t = tableLeg;
  const byKind = Object.fromEntries(t.KINDS.map((k) => [k, t.defaults(k) as Record<string, unknown>]));
  const words: Record<string, { kind: Kind; about: string; allowed: readonly (string | number)[] }> = {
    kind: { kind: "choice", about: "The kind of table; it sets the size and the lower level left out", allowed: t.KINDS },
    L: { kind: "inches", about: "Length of the top (X), along its grain", allowed: [] },
    D: { kind: "inches", about: "Depth of the top (Y)", allowed: [] },
    H: { kind: "inches", about: "Height, floor to the top of the top", allowed: [] },
    legs: { kind: "choice", about: "Legs and top frame: 2x2 legs under a 2x1 frame on edge, or 1-1/2 legs and frame", allowed: t.LEGS },
    top_wood: { kind: "choice", about: "The top's wood, a butcher block; a wood shelf is the same", allowed: t.TOP_WOODS },
    top_t: { kind: "inches", about: "The top's thickness", allowed: [] },
    lower: { kind: "choice", about: "The lower level", allowed: t.LOWERS },
    low_z: { kind: "inches", about: "The low frame's bottom off the floor (1-1/2 on an earlier table)", allowed: [] },
    stretcher_z: { kind: "inches", about: "The spine stretcher's bottom off the floor (6)", allowed: [] },
    finish: { kind: "choice", about: "Steel finish (raw HRPO with Permalac satin, R5, by default)", allowed: t.FINISHES },
    color: { kind: "text", about: "The powder coat's colour by name (for example red), with finish powder-coat", allowed: [] },
  };
  const params = Object.entries(words).map(([name, w]): ParamInfo => {
    const values = t.KINDS.map((k) => byKind[k]![name]);
    const same = values.every((x) => JSON.stringify(x) === JSON.stringify(values[0]));
    const def = name in byKind.coffee! ? (same ? { default: values[0] } : { defaultBySize: Object.fromEntries(t.KINDS.map((k, i) => [k, values[i]])) }) : {};
    return { name, label: labelOf(name), kind: w.kind, required: false, ...def, ...("defaultBySize" in def ? { sizeBy: "kind" } : {}), ...(w.allowed.length ? { allowed: w.allowed.map(String) } : {}), about: withRange(name, w.about, t.LIMITS[name]) };
  });
  return {
    id: t.ID, title: "Coffee, end or sofa table",
    about: "Tables on legs: 2x2 legs under a 2x1 frame on edge mitred 45/45, a butcher block top 1 in over all round on 11 ga gussets; a wood or 16 ga shelf in a low frame, or a 2x2 spine stretcher. Coffee 48 x 24 x 18 with a shelf, end 24 x 24 x 21-1/2, sofa 120 x 16 x 35 with a cross rail and a spine stretcher. The defaults by size are by kind. A shop drawing set; no customer approval set yet.",
    sizes: {}, params,
  };
}

/** A setting's words with its house range when the template gives one ("Footboard height, floor to top; ... at most 288" ..."). */
function withRange(name: string, about: string, range: string | undefined) {
  const detail = range ? `${about}; ${range}` : about;
  return LINES[name] ? `${LINES[name]} ${detail}` : detail;
}

function info(s: Source): TemplateInfo {
  const sizes = Object.keys(s.SIZES);
  const bySize = Object.fromEntries(sizes.map((z) => [z, s.defaults(z as never) as Record<string, unknown>]));
  const names = [...new Set([...Object.keys(bySize[sizes[0]!]!), "finish"])];
  const params = names.map((name): ParamInfo => {
    const w = WORDS[name];
    if (!w) throw new Error(`${s.id}: the parameter "${name}" has no words in packages/cli/src/templates.ts`);
    const p: ParamInfo = { name, label: labelOf(name), kind: w.kind, required: name === "size" || name === "finish", about: withRange(name, w.about, s.limits[name]) };
    if (!p.required) {
      const values = sizes.map((z) => bySize[z]![name]);
      if (values.every((x) => JSON.stringify(x) === JSON.stringify(values[0]))) p.default = values[0];
      else p.defaultBySize = Object.fromEntries(sizes.map((z, i) => [z, values[i]]));
    }
    if (s.choices[name]) p.allowed = [...s.choices[name]!];
    // Key order as the JSON shows it.
    return { name: p.name, label: p.label, kind: p.kind, required: p.required, ...("default" in p ? { default: p.default } : {}), ...(p.defaultBySize ? { defaultBySize: p.defaultBySize } : {}), ...(p.allowed ? { allowed: p.allowed } : {}), about: p.about };
  });
  return { id: s.id, title: s.title, about: s.about, sizes: { ...s.SIZES }, params };
}

/** Every template core can build, described. */
export function describeTemplates(): TemplateInfo[] {
  return Object.keys(TEMPLATES).map(describeTemplate);
}

/** One template, by its id; a plain-words refusal for an id core does not know. */
export function describeTemplate(id: string): TemplateInfo {
  if (id === consoleCase.ID && TEMPLATES[id]) return consoleInfo();
  if (id === cabinet.ID && TEMPLATES[id]) return cabinetInfo();
  if (id === bar.ID && TEMPLATES[id]) return barInfo();
  if (id === tableConference.ID && TEMPLATES[id]) return conferenceInfo();
  if (id === tableLeg.ID && TEMPLATES[id]) return legTableInfo();
  if (id === blank.ID && TEMPLATES[id]) return {
    id: blank.ID, title: "From scratch",
    about: "A design with no template under it: every part is drawn (Sketch, Draw a plate, in the app; or the design file's \"drawn\" list). It takes no settings.",
    sizes: {}, params: [],
  };
  const s = SOURCES.find((x) => x.id === id);
  if (!s || !TEMPLATES[id]) throw new Refusal(`There is no template called "${id}". Known: ${Object.keys(TEMPLATES).join(", ")}. See "ivaldi templates".`);
  return info(s);
}

/** The template id for what was typed: the id itself, or the id without its @version when only one matches. */
export function resolveTemplate(typed: string): string {
  if (TEMPLATES[typed]) return typed;
  const hits = Object.keys(TEMPLATES).filter((id) => id.split("@")[0] === typed);
  if (hits.length === 1) return hits[0]!;
  throw new Refusal(`There is no template called "${typed}". Known: ${Object.keys(TEMPLATES).join(", ")}. See "ivaldi templates".`);
}
