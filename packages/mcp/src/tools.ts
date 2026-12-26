// The connector's tools (docs/phase6/mcp-plan.md): one per ivaldi command,
// named ivaldi_<command>, each with the input schema the plan gives. A tool
// call only turns its inputs into the argument list the command line would
// get; the command's own run() does the rest, so the two cannot drift.
// Nothing here touches money: price is one of the internal tools, offered only
// when the server starts with --internal, and its answer comes from run().
import { COMMANDS } from "@gerarden-cad/cli";

export type Schema = {
  type?: "object" | "string" | "number" | "integer" | "boolean" | "array";
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  enum?: string[];
  oneOf?: Schema[];
};
type Input = Record<string, unknown>;

export interface ToolDef {
  /** ivaldi_<command> */
  name: string;
  command: string;
  /** Offered only when the server starts with --internal. */
  internal: boolean;
  why?: string;
  inputSchema: Schema & { type: "object" };
  /** The argument list the command line would get (without "ivaldi"). */
  argv(input: Input): string[];
}

// ---- schema pieces, as the plan writes them

const length = (description?: string): Schema => ({ oneOf: [{ type: "number" }, { type: "string" }], ...(description ? { description } : {}) });
const str = (description?: string): Schema => ({ type: "string", ...(description ? { description } : {}) });
const DESIGN = str("a design file (.json), as a full path");
// A list parameter (a console's bays, gusset_x) may come as a JSON array or as
// JSON text, and a yes/no one as true or false or as text: an agent writes them
// either way (docs/phase6/end-to-end.md). The command line gets them as text.
const PARAMS: Schema = {
  type: "object", additionalProperties: { oneOf: [{ type: "number" }, { type: "string" }, { type: "boolean" }, { type: "array" }, { type: "object" }] },
  description: 'setting name to value, as { "size": "king", "foot_h": "26-1/2" }; {} for none; lengths in inches as a number or a text; a list as a JSON array, as { "bays": [{ "w": 12.5 }, { "w": 18 }] }; yes or no as true or false',
};
const BY = str("who, by name");
const WHY = str("the reason, in a few words");
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema & { type: "object" } =>
  ({ type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false });

// ---- inputs to the argument list

/** A positional value: never one that the command line would read as an option. */
function word(input: Input, key: string): string[] {
  const v = input[key];
  if (v === undefined) return [];
  const s = String(v);
  if (s.startsWith("--")) throw new InputRefusal(`${key} "${s}" starts with --, so the command would read it as an option. Give the ${key} itself.`);
  return [s];
}
/** --key value, when given. */
const opt = (input: Input, key: string, flag = `--${key}`): string[] => (input[key] === undefined ? [] : [flag, String(input[key])]);
/** --key, when true. */
const flag = (input: Input, key: string): string[] => (input[key] === true ? [`--${key}`] : []);
/** One parameter value as the command line writes it: a list as JSON text, true or false as yes or no. */
const paramText = (v: unknown): string => (typeof v === "boolean" ? (v ? "yes" : "no") : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));
const params = (input: Input): string[] =>
  Object.entries((input.params as Record<string, unknown> | undefined) ?? {}).flatMap(([k, v]) => ["--param", `${k}=${paramText(v)}`]);

// Step 2.10: a plate's or a member's settings by their design file names, and a plate's cut-outs as the file holds them.
/** A list of exactly so many, or the same typed as the command takes it, with commas. */
const listOf = (items: Schema, n: number): Schema => ({ oneOf: [{ type: "array", items, minItems: n, maxItems: n }, str()] });
const XYZ = listOf(length(), 3); // CAD: x, y and z
const SETTINGS: Schema = {
  type: "object", properties: { at: XYZ, from: XYZ, to: XYZ, ends: listOf(str(), 2) },
  additionalProperties: { oneOf: [{ type: "number" }, { type: "string" }, { type: "boolean" }] },
  description: 'setting name to value: stock, at ([x, y, z]), w, h, r, plane for a plate; stock, from, to ([x, y, z]), ends ([from end, to end]) and turn for a member; finish, color, assembly, and name to rename. A size is a number or a text, a named size by its name; "none" takes off a finish, colour or assembly',
};
// Step 2.4a: what a bought part takes, and what a file is opened with.
const BOUGHT = { name: str("its name in the design"), at: XYZ, turn: XYZ, weight: length("pounds each"), material: str("what it is made of, to work its weight out") };
const rowsOf = (keys: string[], optional: number, description: string): Schema => ({
  type: "array", items: obj(Object.fromEntries(keys.map((k) => [k, k === "edge" ? { enum: ["bottom", "right", "top", "left"] } : length()])), keys.slice(0, keys.length - optional)), description,
});
/** name=value words; a place or a pair of ends goes to the command line with commas. */
const settings = (input: Input): string[] =>
  Object.entries((input.params as Record<string, unknown> | undefined) ?? {}).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(",") : paramText(v)}`);
/** A list of cut-outs as the command's flags, one each; an empty list takes them all off. */
function cuts(input: Input, key: string, flagName: string, keys: string[]): string[] {
  const list = input[key] as Input[] | undefined;
  if (list === undefined) return [];
  if (!list.length) return [`${key}=none`];
  // The command splits a row at its commas, so one inside a value would move every value after it along.
  const one = (k: string, v: string) => {
    if (v.includes(",")) throw new InputRefusal(`${key} ${k} is ${JSON.stringify(v)}: give one size there, with no comma.`);
    return v;
  };
  return list.flatMap((row) => [flagName, keys.filter((k) => row[k] !== undefined).map((k) => one(k, String(row[k]))).join(",")]);
}
const HOLE = ["x", "y", "d"], SLOT = ["x", "y", "w", "h", "r"], NOTCH = ["edge", "at", "w", "depth"], CORNER = ["x", "y", "r"];
// Step 2.8e: the settings of a sketch or a solid step by their names on the command line.
const NAMES = { sketch: str("the sketch it is made from"), into: str("the part it changes"), name: str("its new name, with change") };
const BY_NAME = "or a formula with named sizes, kept as typed";
const AXIS: Schema = { enum: ["X", "Y", "Z"], description: "the four edges that run along this axis" };
const NEW_PART = { op: { enum: ["new", "join", "cut", "intersect"], description: "a new part (unless given), or joined to, cut from or crossed with the part into names; intersect with add only" }, material: str("what a new part is made of") };
/** The tool of one solid command, or of a flange: add, change or remove a step by its name. shapes: a sketch's own lists, and what they give the command. */
const solid = (command: string, about: string, settings_: Record<string, Schema>, shapes: Record<string, Schema> = {}, flags: (i: Input) => string[] = () => []): ToolDef => ({
  name: `ivaldi_${command}`, command, internal: false,
  inputSchema: obj({
    design: DESIGN, action: { enum: ["add", "change", "remove"] }, name: str(about), params: { ...obj(settings_), description: "setting name to value, for add and change; with change only what is to change" }, ...shapes,
    by: BY, why: WHY, version: str("the new version's name"), out: OUT,
  }, ["design", "action", "name", "by", "why"]),
  argv: (i) => drawnArgs(command, i, [...settings(i), ...flags(i)]),
});
const RECT = ["x", "y", "wide", "high"], CIRCLE = ["x", "y", "size"], LONG = ["x", "y", "long", "wide"], POLYGON = ["x", "y", "sides", "size"];
/** A sketch's shapes as flags. The four lists together are the whole sketch, so an empty one says nothing. */
const shapeFlags = (i: Input): string[] => ([["rects", "--rect", RECT], ["circles", "--circle", CIRCLE], ["slots", "--slot", LONG], ["polygons", "--polygon", POLYGON]] as const)
  .flatMap(([key, name, keys]) => ((i[key] as unknown[] | undefined)?.length ? cuts(i, key, name, [...keys]) : []));
const OUT = str("the .json file to write, as a full path in the designs folder (where ivaldi_new puts a design); leave it out for the usual place");
/** What every drawn-step call starts with and ends with. */
const drawnArgs = (command: string, i: Input, more: string[] = []): string[] =>
  [command, ...word(i, "design"), ...word(i, "action"), ...word(i, "name"), ...more, ...["by", "why", "version", "out"].flatMap((k) => opt(i, k))];

/** A refusal in plain words about the inputs, before the command runs. */
export class InputRefusal extends Error {
  override name = "Refusal";
}

export const TOOLS: ToolDef[] = [
  {
    name: "ivaldi_help", command: "help", internal: false,
    inputSchema: obj({ command: str("one command, to see it in full") }),
    argv: (i) => ["help", ...word(i, "command")],
  },
  {
    name: "ivaldi_templates", command: "templates", internal: false,
    inputSchema: obj({ template: str("one template, as bed.platform@1; without it, every template with every setting, which is very long") }),
    argv: (i) => ["templates", ...word(i, "template")],
  },
  {
    // Reads, checks and drafts. Load, built-in and approve are not here: a person does those at a terminal (step AI3).
    name: "ivaldi_rules", command: "rules", internal: false,
    inputSchema: obj({
      action: { enum: ["on", "check", "draft", "drafts", "show", "history"], description: "on: whose rules are on; check: a rule file; draft: ask for one change; drafts: those not approved; show: a draft or a rule; history: every change" },
      what: str("the file for check, TOE=3 or door.catch=off for draft, a draft's number or a rule for show, a rule for history"), by: BY, why: WHY,
    }, ["action"]),
    argv: (i) => ["rules", ...word(i, "action"), ...word(i, "what"), ...opt(i, "by"), ...opt(i, "why")],
  },
  {
    name: "ivaldi_precedents", command: "precedents", internal: false,
    inputSchema: obj({
      type: str("a furniture type, as console or bed"), text: str("words every match must have"), size: length("overall size in inches, nearest first"),
      near: str("a design file: its type, and the builds nearest its overall size first"), all: { type: "boolean", description: "every match, not the best 12" },
    }),
    argv: (i) => ["precedents", ...opt(i, "type"), ...opt(i, "text"), ...opt(i, "size"), ...opt(i, "near"), ...flag(i, "all")],
  },
  {
    name: "ivaldi_new", command: "new", internal: false,
    inputSchema: obj({
      template: str("as bed.picket@1"), params: PARAMS, customer: str(), job: str(), item: str(), by: BY, why: WHY,
      version: str("default v1"), qty: { type: "integer", minimum: 1 }, source: str("where the sizes came from"), out: OUT,
    }, ["template", "params", "customer", "job", "item", "by", "why"]),
    argv: (i) => ["new", ...word(i, "template"), ...params(i), ...["customer", "job", "item", "by", "why", "version", "qty", "source", "out"].flatMap((k) => opt(i, k))],
  },
  {
    name: "ivaldi_set", command: "set", internal: false,
    inputSchema: obj({ design: DESIGN, params: PARAMS, materials: { type: "object", additionalProperties: { type: "string" }, description: "what each modelled solid is made of, as { \"Block\": \"aluminum\" }" }, by: BY, why: WHY, version: str("the new version's name"), out: OUT },
      ["design", "by", "why"]),
    argv: (i) => ["set", ...word(i, "design"), ...params(i), ...Object.entries((i.materials as Record<string, string> | undefined) ?? {}).flatMap(([k, v]) => ["--material", `${k}=${v}`]), ...["by", "why", "version", "out"].flatMap((k) => opt(i, k))],
  },
  {
    name: "ivaldi_override", command: "override", internal: false,
    inputSchema: obj({
      design: DESIGN, action: { enum: ["add", "remove", "list"] }, part: str("the part's role (slat.2) or full name; for add and remove"),
      move: { type: "array", items: length(), minItems: 3, maxItems: 3, description: "[x, y, z] in inches, for add" },
      why: WHY, by: BY, force: { type: "boolean", description: "write it even though a check that passed now fails" },
      version: str("the new version's name"), out: OUT,
    }, ["design", "action"]),
    argv: (i) => ["override", ...word(i, "design"), ...word(i, "action"), ...word(i, "part"),
      ...(i.move === undefined ? [] : ["--move", (i.move as unknown[]).map(String).join(",")]),
      ...["why", "by", "version", "out"].flatMap((k) => opt(i, k)), ...flag(i, "force")],
  },
  {
    name: "ivaldi_plate", command: "plate", internal: false,
    inputSchema: obj({
      design: DESIGN, action: { enum: ["add", "change", "remove"] }, name: str("the plate's name"), params: SETTINGS,
      holes: rowsOf(HOLE, 0, "the plate's holes: the middle of each from its lower left corner, and d, its size across; [] for none"),
      slots: rowsOf(SLOT, 1, "slots and cut-outs: the middle, w its length, h its width, r its corner radius (round ends when left out, 0 for square); [] for none"),
      notches: rowsOf(NOTCH, 0, "notches: the edge, how far along it (at), how wide and how deep; [] for none"),
      corners: rowsOf(CORNER, 1, "the outline drawn corner by corner from the lower left, r rounding one; [] for none"),
      by: BY, why: WHY, version: str("the new version's name"), out: OUT,
    }, ["design", "action", "name", "by", "why"]),
    argv: (i) => drawnArgs("plate", i, [...settings(i), ...cuts(i, "holes", "--hole", HOLE), ...cuts(i, "slots", "--slot", SLOT), ...cuts(i, "notches", "--notch", NOTCH), ...cuts(i, "corners", "--corner", CORNER)]),
  },
  {
    name: "ivaldi_member", command: "member", internal: false,
    inputSchema: obj({
      design: DESIGN, action: { enum: ["add", "change", "remove", "frame"] }, name: str("the member's or the frame's name"), params: SETTINGS,
      by: BY, why: WHY, version: str("the new version's name"), out: OUT,
    }, ["design", "action", "name", "by", "why"]),
    argv: (i) => drawnArgs("member", i, settings(i)),
  },
  solid("flange", "the flange's name", {
    plate: str("the plate it bends an edge of"), edge: { enum: ["bottom", "right", "top", "left"], description: "as you look at the plate, its lower left corner at its at" },
    height: length("the leg's outside height: inches as a number or a text, or a formula with named sizes, kept as typed"), angle: length("degrees from flat, 90 when left out"),
    way: { enum: ["up", "down"], description: "up, toward you as you look at the plate's plane, when left out" },
    from: length("how far it stops short of the start of its edge, going round the plate the way a clock does not"), to: length("how far it stops short of the end of its edge"), name: NAMES.name,
  }, { holes: rowsOf(HOLE, 0, "x along the original edge as for from, y up the outside leg, d across. [] clears holes"), slots: rowsOf(SLOT, 1, "same centre as a hole, w along the edge, h up the lip, optional corner radius r. [] clears slots") }, i => [...cuts(i, "holes", "--hole", HOLE), ...cuts(i, "slots", "--slot", SLOT)]),
  {
    name: "ivaldi_step", command: "step", internal: false,
    inputSchema: obj({
      design: DESIGN, action: { enum: ["list", "earlier", "later", "off", "on", "remove"] }, name: str("the step's name (all but list)"),
      by: BY, why: WHY, version: str("the new version's name"), out: OUT,
    }, ["design", "action"]),
    argv: (i) => drawnArgs("step", i),
  },
  {
    name: "ivaldi_size", command: "size", internal: false,
    inputSchema: obj({
      design: DESIGN, action: { enum: ["list", "add", "change", "remove"] }, name: str("the named size (all but list)"),
      params: { ...obj({ value: length("inches as a number or a text, or a formula with other named sizes, kept as typed"), note: str("a few words about it"), name: str("its new name, with change") }), description: "what to set, for add and change" },
      by: BY, why: WHY, version: str("the new version's name"), out: OUT,
    }, ["design", "action"]),
    argv: (i) => drawnArgs("size", i, settings(i)),
  },
  solid("sketch", "the sketch's name", { plane: { enum: ["top", "front", "side"] }, at: XYZ, name: NAMES.name }, {
    rects: rowsOf(RECT, 0, "rectangles: the lower left corner of each, how wide and how high"),
    circles: rowsOf(CIRCLE, 0, "circles: the middle of each and its size across"),
    slots: rowsOf(LONG, 0, "slots with round ends: the middle of each, its whole length and its width"),
    polygons: rowsOf(POLYGON, 0, "even-sided shapes: the middle of each, 3 to 12 sides, and the size across the circle its corners stand on"),
  }, shapeFlags),
  solid("extrude", "the step's name, and the part's when it is a new one", { ...NAMES, distance: length("how far it is pushed: inches as a number or a text, or a formula with named sizes, kept as typed"), way: { enum: ["away", "toward", "both"] }, ...NEW_PART }),
  solid("revolve", "the step's name, and the part's when it is a new one", { ...NAMES, axis: { enum: ["x", "y"], description: "the line it turns about: across or up through the sketch's zero point" }, angle: length(`degrees, all the way round when left out; ${BY_NAME}`), ...NEW_PART }),
  solid("hole", "the step's name", { ...NAMES, depth: length(`inches, or "through"; ${BY_NAME}`),
    counterbore: { ...listOf(length(), 2), description: `a wider top with a flat bottom on every hole, for a bolt head: [across, deep], each inches ${BY_NAME}; "none" takes it off` },
    countersink: length('a wider top with sloped sides on every hole, for a flat head screw: how far across at the face, or "1,90" for one 1 in across that is not at 82 degrees; each may be a formula with named sizes; "none" takes it off') }), // CAD: an example, and the angle core COUNTERSINK has
  solid("fillet", "the step's name", { into: NAMES.into, edges: AXIS, r: length(`the radius; ${BY_NAME}`), name: NAMES.name }),
  solid("chamfer", "the step's name", { into: NAMES.into, edges: AXIS, d: length(`how far along each face; ${BY_NAME}`), name: NAMES.name }),
  solid("shell", "the step's name", { into: NAMES.into, open: { enum: ["top", "bottom", "front", "back", "left", "right"], description: "the face that is left open" }, thickness: length(`the wall; ${BY_NAME}`), name: NAMES.name }),
  solid("combine", "the step's name", { op: { enum: ["join", "cut", "intersect"] }, into: str("the part that is kept"), tool: str("the part that is used up"), name: NAMES.name }),
  {
    name: "ivaldi_open", command: "open", internal: false,
    inputSchema: obj({
      design: DESIGN, file: str("the supplier's STEP (.step, .stp) or DXF (.dxf) file, as a full path"),
      params: { ...obj({ ...BOUGHT, unit: { enum: ["in", "ft", "mm", "cm", "m"], description: "only when the file names none, or the name and the length it gives do not agree" }, plane: { enum: ["front", "top", "side"], description: "for a DXF" } }), description: "setting name to value: name and at ([x, y, z]) for both, turn (degrees about X, Y and Z), weight or material for a STEP, plane for a DXF" },
      by: BY, why: WHY, version: str("the new version's name"), out: OUT,
    }, ["design", "file", "by", "why"]),
    argv: (i) => ["open", ...word(i, "design"), ...word(i, "file"), ...settings(i), ...["by", "why", "version", "out"].flatMap((k) => opt(i, k))],
  },
  {
    name: "ivaldi_bought", command: "bought", internal: false,
    inputSchema: obj({
      design: DESIGN, action: { enum: ["change"] }, name: str("the bought part's name"), params: { ...obj(BOUGHT), description: 'setting name to value; "none" takes one off' },
      by: BY, why: WHY, version: str("the new version's name"), out: OUT,
    }, ["design", "action", "name", "params", "by", "why"]),
    argv: (i) => drawnArgs("bought", i, settings(i)),
  },
  {
    name: "ivaldi_check", command: "check", internal: false,
    inputSchema: obj({ design: DESIGN }, ["design"]),
    argv: (i) => ["check", ...word(i, "design")],
  },
  {
    name: "ivaldi_cutlist", command: "cutlist", internal: false,
    inputSchema: obj({ design: DESIGN }, ["design"]),
    argv: (i) => ["cutlist", ...word(i, "design")],
  },
  {
    name: "ivaldi_parts", command: "parts", internal: false,
    inputSchema: obj({ design: DESIGN }, ["design"]),
    argv: (i) => ["parts", ...word(i, "design")],
  },
  {
    name: "ivaldi_save", command: "save", internal: false,
    inputSchema: obj({
      design: DESIGN, what: { enum: ["part", "face", "sketch"] }, name: str("the part's name, number or role, or the sketch's name"),
      as: { enum: ["step", "stl"], description: "for a part; step when left out" }, face: str("for a face: its name, or top, bottom, front, back, left or right; leave it out for the outline the laser cuts"),
      out: str("the file to write, ending in .step, .stl or .dxf, as a full path in the designs folder; leave it out to put it beside the design"),
    }, ["design", "what", "name"]),
    argv: (i) => ["save", ...word(i, "design"), ...word(i, "what"), ...word(i, "name"), ...["as", "face", "out"].flatMap((k) => opt(i, k))],
  },
  {
    name: "ivaldi_shop", command: "shop", internal: true, why: "shop files: makes shop drawings and laser files on this PC",
    inputSchema: obj({
      pieces: { type: "array", minItems: 1, items: obj({ design: DESIGN, qty: { type: "integer", minimum: 1 }, tag: str("a short name for the piece, as Queens; give qty with it") }, ["design"]) },
      drawn: str("who drew it, for the title block"), name: str("the job name"), subtitle: str(), date: str("as 12/8/2026"), saw: str("who saws"),
      out: str("the folder to write into, as a full path"), why: WHY,
    }, ["pieces", "drawn"]),
    argv: (i) => ["shop", ...(i.pieces as Input[]).map((p, n) => piece(p, n)), ...["drawn", "name", "subtitle", "date", "saw", "out", "why"].flatMap((k) => opt(i, k))],
  },
  {
    name: "ivaldi_render", command: "render", internal: true, why: "shop files: renders pictures in Blender on this PC",
    // Every option the command takes (QA 2026-12-09 M21: preset, frame, look, mattress and keep were refused).
    inputSchema: obj({
      design: DESIGN, preset: { enum: ["approval", "lit", "staged"] }, view: { enum: ["iso-left", "front", "iso-right", "back", "all"] },
      frame: str("the framing box, as 80x85x44 (inches)"), look: str("render one wood as another, as walnut=oak (render only)"),
      mattress: { type: "boolean" }, keep: { type: "boolean" }, width: { type: "integer" }, samples: { type: "integer" },
      device: { enum: ["auto", "gpu", "cpu"] }, out: str("the folder to write into, as a full path"),
    }, ["design"]),
    argv: (i) => ["render", ...word(i, "design"), ...["preset", "view", "frame", "look", "width", "samples", "device", "out"].flatMap((k) => opt(i, k)), ...flag(i, "mattress"), ...flag(i, "keep")],
  },
  {
    name: "ivaldi_price", command: "price", internal: true, why: "money: cost, price and margin",
    inputSchema: obj({ design: DESIGN, qty: { type: "integer", minimum: 1 } }, ["design"]),
    argv: (i) => ["price", ...word(i, "design").map((d) => (i.qty === undefined ? d : `${d}:${String(i.qty)}`))],
  },
  {
    name: "ivaldi_record", command: "record", internal: true, why: "job record: writes it, and copies it to the company Drive",
    inputSchema: obj({
      kind: { enum: ["design", "correction", "customer-change", "approval", "backup"] }, design: str("a design file, as a full path (all but backup)"),
      by: BY, why: WHY, set: str("the approval PDF's name"),
    }, ["kind"]),
    argv: (i) => ["record", ...word(i, "kind"), ...word(i, "design"), ...["by", "why", "set"].flatMap((k) => opt(i, k))],
  },
  {
    name: "ivaldi_compare", command: "compare", internal: false,
    inputSchema: obj({ a: str("the before design file"), b: str("the after design file") }, ["a", "b"]),
    argv: (i) => ["compare", ...word(i, "a"), ...word(i, "b")],
  },
  {
    name: "ivaldi_history", command: "history", internal: false,
    inputSchema: obj({ job: str('a job name, as "Codey Gerarden Airbnb beds", or a design file') }, ["job"]),
    argv: (i) => ["history", ...word(i, "job")],
  },
];

/** One shop piece as the command line writes it: design.json[:qty[:tag]]. */
function piece(p: Input, n: number): string {
  const [design] = word(p, "design");
  const qty = p.qty === undefined ? undefined : String(p.qty);
  const tag = p.tag === undefined ? undefined : String(p.tag);
  // The command takes design.json[:qty[:tag]]: a tag only after a quantity ("file.json:King" is refused by the shop tool).
  if (tag !== undefined && qty === undefined) {
    throw new InputRefusal(`pieces[${n}]: a tag goes after the qty (the command takes design.json:qty:tag). Give qty too (1 for one piece), or leave the tag out.`);
  }
  return [design!, ...(qty !== undefined ? [qty] : []), ...(tag !== undefined ? [tag] : [])].join(":");
}

/** The tool's description: the command's own words from guide.ts, so the guide, "ivaldi help" and the tools say the same. */
export function description(t: ToolDef): string {
  const i = COMMANDS[t.command]!;
  return [
    i.summary,
    ...(i.details.length ? ["", ...i.details] : []),
    "",
    `Command line: ${i.usage}`,
    `Example${i.examples.length > 1 ? "s" : ""} (command line): ${i.examples.join("   ")}`,
    "",
    "The inputs are boxes, not a command line: what the command takes as name=value goes inside params, and --rect, --circle, --hole and the like are lists beside it (rects, circles, holes). The answer is the command's plain words, with its --json object as the structured content. A refusal comes back as an error with the reason in plain words: fix what it names and call again.",
  ].join("\n");
}

// ---- checking the inputs against the schema, in plain words

const kind = (v: unknown): string => (Array.isArray(v) ? "array" : v === null ? "null" : Number.isInteger(v) ? "integer" : typeof v);
const fits = (s: Schema, v: unknown): boolean => {
  if (s.oneOf) return s.oneOf.filter((x) => fits(x, v)).length === 1;
  if (s.enum) return typeof v === "string" && s.enum.includes(v);
  if (!s.type) return true;
  const k = kind(v);
  return s.type === k || (s.type === "number" && k === "integer");
};
const said = (s: Schema): string => (s.enum ? `one of ${s.enum.join(", ")}` : s.oneOf ? s.oneOf.map(said).join(" or ") : s.type === "integer" ? "a whole number" : `${/^[aeiou]/.test(s.type ?? "") ? "an" : "a"} ${s.type}`);

/** Every problem with the inputs, in plain words (none when they fit). */
export function inputProblems(s: Schema, v: unknown, at: string): string[] {
  if (!fits(s, v)) return [`${at} must be ${said(s)}, not ${JSON.stringify(v)}.`];
  if (s.oneOf) return inputProblems(s.oneOf.find((x) => fits(x, v))!, v, at); // held to the length and items of the form it took
  const out: string[] = [];
  if (typeof v === "number" && s.minimum !== undefined && v < s.minimum) out.push(`${at} must be ${s.minimum} or more, not ${v}.`);
  if (Array.isArray(v)) {
    if (s.minItems !== undefined && v.length < s.minItems) out.push(`${at} needs at least ${s.minItems} item${s.minItems === 1 ? "" : "s"}.`);
    if (s.maxItems !== undefined && v.length > s.maxItems) out.push(`${at} takes at most ${s.maxItems} items.`);
    if (s.items) v.forEach((x, i) => out.push(...inputProblems(s.items!, x, `${at}[${i}]`)));
  }
  if (s.type === "object" && v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Input, props = s.properties ?? {};
    for (const k of s.required ?? []) if (o[k] === undefined) out.push(`${at === "" ? "" : `${at}.`}${k} is required.`);
    for (const [k, x] of Object.entries(o)) {
      const name = at === "" ? k : `${at}.${k}`;
      if (k in props) out.push(...inputProblems(props[k]!, x, name));
      else if (s.additionalProperties === false) out.push(`"${name}" is not an input here. The inputs: ${Object.keys(props).join(", ") || "none"}.`);
      else if (typeof s.additionalProperties === "object") out.push(...inputProblems(s.additionalProperties, x, name));
    }
  }
  return out;
}
