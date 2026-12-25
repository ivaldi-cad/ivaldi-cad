// The one reader of a solid step (roadmap step 2.46d). A design comes from commands, files and an AI as well as from the
// screen, and a step read carelessly builds a wrong shape without a word: a missing number read as 0, a spare one dropped,
// "4" counted as 4, a misspelt field skipped. So every field of a step is read here before the modeller sees it, and a value
// it cannot use is refused in words that name the step, the place and what was read, and say what to give.
import { BOX_CLEARANCE, DRILL_ROW, Refusal, sweep } from "@gerarden-cad/core";
import { FARTHEST, either, isObject, knownKeys, listed } from "@gerarden-cad/core/drawn-common";
import type { Feature, PathStep } from "./features.ts";

type Pt = readonly [number, number];
type Fields = Record<string, unknown>;

const one = (x: unknown) => (x === undefined || x === null ? "nothing" : typeof x === "number" ? String(x) : JSON.stringify(x));
/** What was read, cut short. */
const seen = (v: unknown) => `(${(Array.isArray(v) ? Array.from(v) : [v]).map(one).join(", ").slice(0, 60)})`; // CAD: a count of letters
const quoted = (words: readonly string[]) => listed(words.map((w) => `"${w}"`));
function no(why: string): never { throw new Refusal(why); }

/** Exactly `count` numbers, or refused: a spare one dropped, or a missing one read as 0, would change the shape. */
function numbers(v: unknown, count: number, what: string, give: string): number[] {
  return Array.isArray(v) && v.length === count && Array.from(v).every((x) => Number.isFinite(x)) ? v : no(`${what} ${seen(v)}. ${give}`);
}
/** One number, or refused. "4" is not 4, and a size left out is not 0. */
function finite(v: unknown, what: string, give: string) {
  if (!Number.isFinite(v)) no(`${what} ${seen(v)}. ${give}`);
}
const FAR = `at most ${FARTHEST} in, the farthest anything here may be`;
/** A distance or a place: one number of inches, no farther than a design may reach. A shape far bigger holds the modeller for ever. */
function number(v: unknown, what: string, give = "Give one number, in inches.") {
  finite(v, what, give);
  if (Math.abs(v as number) > FARTHEST) no(`${what} ${seen(v)}. ${give} It must be ${FAR}.`);
}
/** A point or a step in inches: `numbers`, each no farther than a design may reach. */
function places(v: unknown, count: number, what: string, give: string): number[] {
  const at = numbers(v, count, what, give);
  return at.every((x) => Math.abs(x) <= FARTHEST) ? at : no(`${what} ${seen(v)}. ${give} Each must be ${FAR}.`);
}
const NONE = `${BOX_CLEARANCE.toFixed(7)} or less counts as 0`; // CAD: the places it takes to write that number
/** A size: one number above 0. One of 0, or a hair from it, can hold the modeller for ever, and one below 0 is built as if it were above. */
function size(v: unknown, what: string, give = "Give one number, in inches.") {
  number(v, what, give);
  if (!((v as number) > BOX_CLEARANCE)) no(`${what} ${seen(v)}. ${give} It must be above 0; ${NONE}.`);
}
/** Degrees to turn by, below 0 the other way. Past a full turn the modeller starts again, so 361 would build a sliver of 1 degree. */
function turn(v: unknown, what: string) {
  finite(v, what, DEGREES);
  const by = Math.abs(v as number);
  if (!(by > BOX_CLEARANCE && by <= FULL_TURN)) no(`${what} ${seen(v)}. ${DEGREES} It must be at most ${FULL_TURN} either way, and not 0; ${NONE}.`);
}
function word(v: unknown, what: string, words: readonly string[]) {
  if (!words.includes(v as string)) no(`${what} ${seen(v)}. Give ${either(words)}.`);
}
/** Every place of a list, an empty one too: `forEach` alone would step over it. */
function list(v: unknown, what: string, least: number, give: string): unknown[] {
  return Array.isArray(v) && v.length >= least ? Array.from(v) : no(`${what} ${seen(v)}. ${give}`);
}
/** A thing with named fields, none this does not read: a misspelt one skipped would change the shape. */
function fields(v: unknown, place: string, keys: readonly string[], give = `Give it with ${quoted(keys)}.`): Fields {
  if (!isObject(v)) no(`${place} is ${seen(v)}. ${give}`);
  known(v, place, keys);
  return v;
}
/** Only fields that are read, each with something in it: the steps are built by which are there, so an empty one would be taken for a real one. */
function known(v: Fields, place: string, keys: readonly string[]) {
  knownKeys("unknown field", place, v, keys);
  const empty = Object.keys(v).find((k) => v[k] === undefined);
  if (empty !== undefined) no(`${place}'s ${empty} is ${seen(undefined)}. Give it a value, or take the field out.`);
}

const XYZ = "Give three numbers: X, Y and Z.";
const UV = "Give two numbers: across the plane and up it.";
const DEGREES = "Give one number of degrees.";
const FULL_TURN = 360; // CAD: degrees
const FLAT = 180; // CAD: degrees; a countersink this wide is no cone
/** Most copies one step may make, the first included. The Hole tool's own row stops at 32, and on the shop's server 100 holes took 27 s to cut and 200 took over 40 s. */
const MOST_COPIES = 100; // CAD: a count
const SQUARE = 1e-5; // CAD: how far off square two directions typed to six places can be
const MODES = ["new", "join", "cut", "intersect"];
const AXES = ["X", "Y", "Z"];
const PLANES = ["XY", "XZ", "YZ"];

/** A point or a step in space. */
const space = (v: unknown, what: string) => places(v, 3, what, XYZ); // CAD: X, Y and Z
/** Which way, or how far on: numbers that are not all 0. How long a direction is does not count. */
function way(v: unknown, what: string, count = 3, give = XYZ) { // CAD: X, Y and Z
  if (!(Math.hypot(...numbers(v, count, what, give)) > BOX_CLEARANCE)) no(`${what} ${seen(v)}. ${give} They must not all be 0; ${NONE}.`);
}

function plane(v: unknown, place: string) {
  const p = fields(v, place, ["origin", "x", "normal"]);
  space(p.origin, `${place}'s origin is`);
  way(p.x, `${place}'s x direction is`);
  way(p.normal, `${place}'s normal is`);
  const [x, n] = [p.x, p.normal] as [number[], number[]];
  const lean = x.reduce((sum, c, k) => sum + (c / Math.hypot(...x)) * (1 / Math.hypot(...n)) * n[k]!, 0);
  if (!(Math.abs(lean) <= SQUARE)) no(`${place}'s x direction is ${seen(x)}, which is not square to its normal ${seen(n)}. Give an x that lies in the plane.`);
}

const SHAPES = ["rect", "circle", "polygon", "loop", "slot"];
function outline(v: unknown, place: string) {
  const o = fields(v, place, SHAPES, `Give it as one of ${either(SHAPES)}.`), given = SHAPES.filter((k) => o[k] !== undefined);
  if (given.length !== 1) no(`${place} has ${given.length ? quoted(given) : "no shape"}. Give it one of ${either(SHAPES)}.`);
  const kind = given[0]!, at = `${place}'s ${kind}`;
  if (kind === "rect") {
    const what = `${place}'s rectangle is`, give = "Give four numbers: left, bottom, right and top (x0, y0, x1, y1).";
    const [x0, y0, x1, y1] = places(o.rect, 4, what, give) as [number, number, number, number]; // CAD: two corners, two numbers each
    if (!(Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0)) > BOX_CLEARANCE)) no(`${what} ${seen(o.rect)}. ${give} Its width and its height must not be 0; ${NONE}.`);
  }
  else if (kind === "polygon") list(o.polygon, `${at} is`, 3, "Give at least 3 corners.").forEach((c, j) => places(c, 2, `${place}'s corner ${j + 1} is`, UV)); // CAD: the fewest corners that close
  else if (kind === "loop") list(o.loop, `${at} is`, 1, "Give its lines and arcs.").forEach((g, j) => segment(g, `${place}'s piece ${j + 1}`));
  else {
    const keys = kind === "circle" ? ["x", "y", "r"] : ["x", "y", "w", "h", "r"], s = fields(o[kind], at, keys);
    for (const k of keys) (k === "x" || k === "y" || (k === "r" && kind === "slot") ? number : size)(s[k], `${at} ${k} is`);
    if (kind !== "slot") return;
    const r = s.r as number, half = Math.min(s.w as number, s.h as number) / 2;
    if (r !== 0 && !(r > BOX_CLEARANCE && r <= half + BOX_CLEARANCE)) no(`${at} r is ${seen(r)}. Give one number, in inches: 0 for square corners, or more, up to half the smaller side (${half}); above 0, ${NONE}.`);
  }
}
const FLAT_ARC = 5e-8; // CAD: a share of its length. An arc that rises less than this is a line: on ones twice as flat the modeller can hang
/** Refuses an arc that leaves the room a design has, as one does whose points send it the long way round. Its radius does not matter: a gentle arch has a big one. */
function stays(a: Pt, b: Pt, c: Pt, ccw: boolean, what: string) {
  const r = Math.hypot(a[0] - c[0], a[1] - c[1]), from = Math.atan2(a[1] - c[1], a[0] - c[0]), by = sweep({ kind: "arc", a, b, c, ccw }), whole = 2 * Math.PI;
  // The four sides of its circle, where the arc gets that far round. Its ends are read as places already.
  const out = Math.max(0, ...([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).map(([u, w]) => {
    const turn = (((Math.atan2(w, u) - from) * Math.sign(by)) % whole + whole) % whole;
    return turn <= Math.abs(by) ? c[0] * u + c[1] * w + r : 0;
  }));
  if (out > FARTHEST * (1 + FLAT_ARC)) no(`${what} reaches out to (${Math.round(out)}) in. Give its points in the order it meets them, or it goes round the long way. It must stay ${FAR}.`);
}
function segment(v: unknown, place: string) {
  if (!isObject(v)) no(`${place} is ${seen(v)}. Give a line (kind, a, b) or an arc (kind, a, b, c, ccw).`);
  word(v.kind, `${place}'s kind is`, ["line", "arc"]);
  const points = v.kind === "arc" ? ["a", "b", "c"] : ["a", "b"];
  fields(v, place, ["kind", ...points, ...(v.kind === "arc" ? ["ccw"] : [])]);
  // An arc's middle is no place on the part: a gentle arch has it far outside.
  for (const k of points) (k === "c" ? numbers : places)(v[k], 2, `${place}'s ${k} is`, UV);
  if (v.kind !== "arc") return;
  if (typeof v.ccw !== "boolean") no(`${place}'s ccw is ${seen(v.ccw)}. Give true or false.`);
  const [a, c] = [v.a, v.c] as [Pt, Pt];
  if (!(Math.hypot(a[0] - c[0], a[1] - c[1]) > BOX_CLEARANCE)) no(`${place} is an arc of no radius: its a and its c are both ${seen(c)}. Give its middle as c, away from its ends.`);
  stays(a, v.b as unknown as Pt, c, v.ccw, `${place}, an arc,`);
}
/** An outline with holes. `of` names the loft section it belongs to, and `what` it is called in the step. */
function region(v: unknown, what: string, of = "") {
  const r = fields(v, `${of}the ${what}`, ["outer", "holes"]);
  if (r.outer === undefined) no(`${of}the ${what} has no "outer". Give its outline.`);
  outline(r.outer, `${of}the outline`);
  if (r.holes !== undefined) list(r.holes, `${of}holes is`, 0, "Give a list of outlines, or leave it out.").forEach((h, k) => outline(h, `${of}hole ${k + 1}`));
}

/** `ways` is what the step takes: a drilled hole takes a row alone, with a count of its own. */
function copies(v: unknown, ways: readonly string[] = ["row", "circle"], { least, most }: { least: number; most: number } = { least: 1, most: MOST_COPIES }) {
  const give = `Give a ${ways.join(" or a ")}.`, c = fields(v, "copies", ways, give), given = Object.keys(c);
  if (given.length !== 1) no(`copies has ${quoted(given) || "nothing"}. ${give}`);
  const row = given[0] === "row", place = row ? "the row" : "the circle of copies";
  const o = fields(row ? c.row : c.circle, place, row ? ["n", "step"] : ["n", "origin", "axis", "angle"]);
  if (!(Number.isInteger(o.n) && (o.n as number) >= least && (o.n as number) <= most)) no(`${place}'s n is ${seen(o.n)}. Give how many copies: a whole number, ${least} to ${most}.`);
  if (row) { space(o.step, "the row's step is"); return way(o.step, "the row's step is"); }
  space(o.origin, `${place}'s origin is`);
  way(o.axis, `${place}'s axis is`);
  if (o.angle !== undefined) turn(o.angle, `${place}'s angle is`);
}
/** The copies and mirror of an extrude, a revolve or a hole. */
function pattern({ copies: c, mirror }: Fields) {
  if (c !== undefined) copies(c);
  if (mirror === undefined) return;
  const m = fields(mirror, "the mirror", ["origin", "normal"]);
  space(m.origin, "the mirror's origin is");
  way(m.normal, "the mirror's normal is");
}

function edges(v: unknown) {
  if (v === "all") return;
  const give = `Give "all", or "dir", or "plane" with "at", or "straightAxis".`;
  const e = fields(v, "edges", ["dir", "plane", "at", "straightAxis"], give);
  const ways = ["dir", "plane", "straightAxis"].filter((k) => e[k] !== undefined);
  if (ways.length !== 1 || (e.at !== undefined && e.plane === undefined)) no(`edges has ${quoted(Object.keys(e)) || "nothing"}. ${give}`);
  if (e.dir !== undefined) word(e.dir, "the edges' dir is", [...AXES, ...AXES.map((a) => `-${a}`)]);
  else if (e.straightAxis !== undefined) word(e.straightAxis, "the edges' straightAxis is", AXES);
  else { word(e.plane, "the edges' plane is", PLANES); number(e.at, "the edges' at is"); }
}

/** A shell's open face: a box's end (axis and side), or a flat face on a plane (plane and at). */
function opening(v: unknown) {
  const give = `Give "axis" with "side", or "plane" with "at".`;
  const o = fields(v, "the opening", ["axis", "side", "plane", "at"], give), end = o.axis !== undefined || o.side !== undefined;
  if (end === (o.plane !== undefined || o.at !== undefined)) no(`the opening has ${quoted(Object.keys(o)) || "nothing"}. ${give}`);
  if (end) { word(o.axis, "the opening's axis is", AXES); word(o.side, "the opening's side is", ["min", "max"]); }
  else { word(o.plane, "the opening's plane is", PLANES); number(o.at, "the opening's at is"); }
}

const FINEST = 1e-12; // CAD: inches; two paths this close are one path, moved
/** A point of a path as given. A third number dropped would leave a rising path flat. */
const pointOf = (p: unknown, what: string) => places(p, 2, what, "A sweep's path lies on its plane, so each point of it is two numbers, across that plane and up it. Give two for each, and tilt the plane if the path must climb.") as unknown as Pt; // CAD: a count, across and up
/** The path from its own start, so the same path anywhere on the plane reads the same. */
export const fromStart = (path: readonly PathStep[], from: Pt): PathStep[] => {
  const [x, y] = pointOf(from, "the path starts at");
  const by = (p: unknown, what: string) => { const [a, b] = pointOf(p, what); return [a - x, b - y].map((v) => Math.round(v / FINEST) * FINEST) as [number, number]; };
  if (Array.isArray(path) && !path.length) no("the path is empty. Give it at least one line or arc.");
  let at: Pt = [0, 0];
  return list(path, "the path is", 1, "Give a list of lines and arcs.").map((v, i) => {
    const piece = `piece ${i + 1} of the path`, given = isObject(v) ? ["line", "arc"].filter((k) => v[k] !== undefined) : [];
    if (given.length !== 1 || (v as Fields)[given[0]!] === null) no(`${piece} is not one line or one arc: ${seen(v)} was read. Give each piece of the path as one or the other.`);
    const s = fields(v, piece, ["line", "arc"]);
    const start = at;
    if (given[0] === "line") return { line: at = by(s.line, `${piece}, a line, ends at`) };
    const arc = fields(s.arc, `${piece}'s arc`, ["via", "to"]);
    const via = by(arc.via, `${piece}, an arc, passes through`), to = at = by(arc.to, `${piece}, an arc, ends at`);
    const [p, q] = [via, to].map(([u, w]) => [u - start[0], w - start[1]] as const) as [Pt, Pt];
    const twice = p[0] * q[1] - p[1] * q[0], pp = p[0] ** 2 + p[1] ** 2, qq = q[0] ** 2 + q[1] ** 2; // CAD: squares
    const long = Math.max(Math.sqrt(pp), Math.sqrt(qq), Math.hypot(q[0] - p[0], q[1] - p[1]));
    if (!(Math.abs(twice) > long * Math.max(FLAT_ARC * long, BOX_CLEARANCE))) no(`${piece}, an arc, does not bend: its points lie in one line, or two of them are the same, or as good as. Give a line, or points that bend.`);
    const a: Pt = [start[0] + x, start[1] + y];
    stays(a, [to[0] + x, to[1] + y], [a[0] + (q[1] * pp - p[1] * qq) / (2 * twice), a[1] + (p[0] * qq - q[0] * pp) / (2 * twice)], twice > 0, `${piece}, an arc,`);
    return { arc: { via, to } };
  });
};

/** How deep a countersink goes to narrow from its own width to the hole's. */
export const coneDepth = (wide: number, hole: number, angle: number) => (wide - hole) / 2 / Math.tan((angle * Math.PI) / 360); // CAD: half the angle, in radians

/** What each step is made of, beside "op". */
const STEPS: Record<Feature["op"], readonly string[]> = {
  combine: ["tool", "mode"],
  extrude: ["plane", "region", "depth", "mode", "copies", "mirror"],
  revolve: ["plane", "region", "axis", "angle", "mode", "copies", "mirror"],
  hole: ["plane", "x", "y", "d", "depth", "bore", "sink", "copies", "mirror"],
  drill: ["plane", "depth", "circles", "copies", "mirror"],
  loft: ["sections", "ruled", "mode"],
  sweep: ["plane", "from", "path", "profile", "mode"],
  fillet: ["r", "edges"],
  chamfer: ["d", "edges"],
  shell: ["thickness", "open"],
};

function readStep(step: unknown) {
  const op = isObject(step) ? step.op : undefined;
  if (typeof op !== "string" || !Object.hasOwn(STEPS, op)) no(`this is not a step this program knows: op is ${seen(op)}. Give ${either(Object.keys(STEPS))}.`);
  const { op: _, sourceName: __, ...f } = step as Fields; // sourceName: the drawn list's own name for the step (extrude.ts)
  known(f, "this step", STEPS[op as Feature["op"]]);
  const mode = () => word(f.mode, "the mode is", MODES);
  const depth = () => { if (f.depth !== "through") size(f.depth, "the depth is", `Give one number, in inches, or "through".`); };
  switch (op as Feature["op"]) {
    case "combine":
      if (typeof f.tool !== "string" || !f.tool) no(`the tool is ${seen(f.tool)}. Give the name of the part to use.`);
      return word(f.mode, "the mode is", MODES.slice(1));
    case "extrude":
      plane(f.plane, "the plane"); region(f.region, "region"); number(f.depth, "the depth is"); mode();
      if (!(Math.abs(f.depth as number) > BOX_CLEARANCE)) no(`the depth is ${seen(f.depth)}. Give one number, in inches: above 0 along the plane's normal, below 0 the other way. It must not be 0; ${NONE}.`);
      return pattern(f);
    case "revolve": {
      plane(f.plane, "the plane"); region(f.region, "region");
      const axis = fields(f.axis, "the axis", ["origin", "dir"]);
      places(axis.origin, 2, "the axis's origin is", UV);
      way(axis.dir, "the axis's direction is", 2, UV);
      if (f.angle !== undefined) turn(f.angle, "the angle is");
      mode();
      return pattern(f);
    }
    case "hole": {
      plane(f.plane, "the plane");
      number(f.x, "the hole's x is"); number(f.y, "the hole's y is"); size(f.d, "the hole's d is");
      depth();
      if (f.bore !== undefined) {
        const bore = fields(f.bore, "the counterbore", ["d", "depth"]);
        size(bore.d, "the counterbore's d is"); size(bore.depth, "the counterbore's depth is");
      }
      if (f.sink !== undefined) {
        const sink = fields(f.sink, "the countersink", ["d", "angle"]);
        size(sink.d, "the countersink's d is"); finite(sink.angle, "the countersink's angle is", DEGREES);
        const angle = sink.angle as number, said = `the countersink's angle is ${seen(angle)}. ${DEGREES} It must be`;
        if (!(angle > BOX_CLEARANCE && angle < FLAT)) no(`${said} above 0 and under ${FLAT}; ${NONE}.`);
        if (coneDepth(sink.d as number, f.d as number, angle) > FARTHEST) no(`${said} wide enough that the cone goes ${FAR}.`);
      }
      return pattern(f);
    }
    case "drill": {
      plane(f.plane, "the plane"); depth();
      list(f.circles, "circles is", 1, "Give at least one circle, with its id, x, y and d.").forEach((v, j) => {
        const c = fields(v, `circle ${j + 1}`, ["id", "x", "y", "d"]);
        if (typeof c.id !== "string" || !c.id) no(`circle ${j + 1}'s id is ${seen(c.id)}. Give it a name of its own, such as "c${j + 1}".`);
        number(c.x, `circle ${c.id}'s x is`); number(c.y, `circle ${c.id}'s y is`);
        size(c.d, `circle ${c.id}'s d is`, "Give its diameter: one number, in inches.");
      });
      // A row and a mirror of a drawn hole have rules of their own (core checkDrillRow and checkHoleMirror), which come after.
      if (f.copies !== undefined) copies(f.copies, ["row"], DRILL_ROW);
      if (f.mirror !== undefined) {
        const m = fields(f.mirror, "the mirror", ["axis", "at"]);
        word(m.axis, "the mirror's axis is", ["x", "y"]); number(m.at, "the mirror's at is");
      }
      return;
    }
    case "loft":
      list(f.sections, "sections is", 2, "Give at least two sections, each a plane and a region.").forEach((v, j) => {
        const s = fields(v, `section ${j + 1}`, ["plane", "region"]);
        plane(s.plane, `section ${j + 1}'s plane`); region(s.region, "region", `section ${j + 1}: `);
      });
      if (f.ruled !== undefined && typeof f.ruled !== "boolean") no(`ruled is ${seen(f.ruled)}. Give true or false.`);
      return mode();
    case "sweep":
      plane(f.plane, "the plane"); fromStart(f.path as PathStep[], f.from as Pt); region(f.profile, "profile");
      return mode();
    case "fillet": case "chamfer":
      size(f[op === "fillet" ? "r" : "d"], `the ${op}'s ${op === "fillet" ? "r" : "d"} is`);
      return edges(f.edges);
    case "shell":
      size(f.thickness, "the thickness is");
      return opening(f.open);
  }
}

/** Refuses a step that cannot be built as written, naming the step (the `i`th from 0), the place and what was read. */
export function checkFeature(step: unknown, i: number): void {
  try { readStep(step); } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    const op = isObject(step) && typeof step.op === "string" && step.op ? ` (${step.op})` : "";
    throw new Refusal(`Step ${i + 1}${op}: ${e.message}`);
  }
}
