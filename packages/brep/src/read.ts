// The one reader of a solid step (roadmap step 2.46d). A design comes from commands, files and an AI as well as from the
// screen, and a step read carelessly builds a wrong shape without a word: a missing number read as 0, a spare one dropped,
// "4" counted as 4, a misspelt field skipped. So every field of a step is read here before the modeller sees it, and a value
// it cannot use is refused in words that name the step, the place and what was read, and say what to give.
import { Refusal } from "@gerarden-cad/core";
import { either, isObject, knownKeys, listed } from "@gerarden-cad/core/drawn-common";
import type { Feature, PathStep } from "./features.ts";

type Pt = readonly [number, number];
type Fields = Record<string, unknown>;

const one = (x: unknown) => (x === undefined || x === null ? "nothing" : typeof x === "number" ? String(x) : JSON.stringify(x));
/** What was read, cut short. */
const seen = (v: unknown) => `(${[v].flat().map(one).join(", ").slice(0, 60)})`; // CAD: a count of letters
const quoted = (words: readonly string[]) => listed(words.map((w) => `"${w}"`));
function no(why: string): never { throw new Refusal(why); }

/** Exactly `count` numbers, or refused: a spare one dropped, or a missing one read as 0, would change the shape. */
function numbers(v: unknown, count: number, what: string, give: string): number[] {
  return Array.isArray(v) && v.length === count && Array.from(v).every((x) => Number.isFinite(x)) ? v : no(`${what} ${seen(v)}. ${give}`);
}
/** One number, or refused. "4" is not 4, and a size left out is not 0. */
function number(v: unknown, what: string, give = "Give one number, in inches.") {
  if (!Number.isFinite(v)) no(`${what} ${seen(v)}. ${give}`);
}
function word(v: unknown, what: string, words: readonly string[]) {
  if (!words.includes(v as string)) no(`${what} ${seen(v)}. Give ${either(words)}.`);
}
function list(v: unknown, what: string, least: number, give: string): unknown[] {
  return Array.isArray(v) && v.length >= least ? v : no(`${what} ${seen(v)}. ${give}`);
}
/** A thing with named fields, none this does not read: a misspelt one skipped would change the shape. */
function fields(v: unknown, place: string, keys: readonly string[], give = `Give it with ${quoted(keys)}.`): Fields {
  if (!isObject(v)) no(`${place} is ${seen(v)}. ${give}`);
  knownKeys("unknown field", place, v, keys);
  return v;
}

const XYZ = "Give three numbers: X, Y and Z.";
const UV = "Give two numbers: across the plane and up it.";
const DEGREES = "Give one number of degrees.";
const MODES = ["new", "join", "cut", "intersect"];
const AXES = ["X", "Y", "Z"];
const PLANES = ["XY", "XZ", "YZ"];

/** A point, a direction or a step in space. */
const space = (v: unknown, what: string) => numbers(v, 3, what, XYZ); // CAD: X, Y and Z

function plane(v: unknown, place: string) {
  const p = fields(v, place, ["origin", "x", "normal"]);
  space(p.origin, `${place}'s origin is`);
  space(p.x, `${place}'s x direction is`);
  space(p.normal, `${place}'s normal is`);
}

const SHAPES = ["rect", "circle", "polygon", "loop", "slot"];
function outline(v: unknown, place: string) {
  const o = fields(v, place, SHAPES, `Give it as one of ${either(SHAPES)}.`), given = SHAPES.filter((k) => o[k] !== undefined);
  if (given.length !== 1) no(`${place} has ${given.length ? quoted(given) : "no shape"}. Give it one of ${either(SHAPES)}.`);
  const kind = given[0]!, at = `${place}'s ${kind}`;
  if (kind === "rect") numbers(o.rect, 4, `${place}'s rectangle is`, "Give four numbers: left, bottom, right and top (x0, y0, x1, y1)."); // CAD: two corners, two numbers each
  else if (kind === "polygon") list(o.polygon, `${at} is`, 3, "Give at least 3 corners.").forEach((c, j) => numbers(c, 2, `${place}'s corner ${j + 1} is`, UV)); // CAD: the fewest corners that close
  else if (kind === "loop") list(o.loop, `${at} is`, 1, "Give its lines and arcs.").forEach((g, j) => segment(g, `${place}'s piece ${j + 1}`));
  else {
    const keys = kind === "circle" ? ["x", "y", "r"] : ["x", "y", "w", "h", "r"], s = fields(o[kind], at, keys);
    for (const k of keys) number(s[k], `${at} ${k} is`);
  }
}
function segment(v: unknown, place: string) {
  if (!isObject(v)) no(`${place} is ${seen(v)}. Give a line (kind, a, b) or an arc (kind, a, b, c, ccw).`);
  word(v.kind, `${place}'s kind is`, ["line", "arc"]);
  const points = v.kind === "arc" ? ["a", "b", "c"] : ["a", "b"];
  fields(v, place, ["kind", ...points, ...(v.kind === "arc" ? ["ccw"] : [])]);
  for (const k of points) numbers(v[k], 2, `${place}'s ${k} is`, UV);
  if (v.kind === "arc" && typeof v.ccw !== "boolean") no(`${place}'s ccw is ${seen(v.ccw)}. Give true or false.`);
}
/** An outline with holes. `of` names the loft section it belongs to, and `what` it is called in the step. */
function region(v: unknown, what: string, of = "") {
  const r = fields(v, `${of}the ${what}`, ["outer", "holes"]);
  if (r.outer === undefined) no(`${of}the ${what} has no "outer". Give its outline.`);
  outline(r.outer, `${of}the outline`);
  if (r.holes !== undefined) list(r.holes, `${of}holes is`, 0, "Give a list of outlines, or leave it out.").forEach((h, k) => outline(h, `${of}hole ${k + 1}`));
}

function copies(v: unknown) {
  const c = fields(v, "copies", ["row", "circle"], "Give a row or a circle.");
  if ((c.row === undefined) === (c.circle === undefined)) no(`copies has ${c.row === undefined ? `neither "row" nor "circle"` : `both "row" and "circle"`}. Give one.`);
  const row = c.row !== undefined, place = row ? "the row" : "the circle of copies";
  const o = fields(row ? c.row : c.circle, place, row ? ["n", "step"] : ["n", "origin", "axis", "angle"]);
  if (!(Number.isInteger(o.n) && (o.n as number) >= 1)) no(`${place}'s n is ${seen(o.n)}. Give how many copies: a whole number, 1 or more.`);
  if (row) { space(o.step, "the row's step is"); return; }
  space(o.origin, `${place}'s origin is`);
  space(o.axis, `${place}'s axis is`);
  if (o.angle !== undefined) number(o.angle, `${place}'s angle is`, DEGREES);
}
/** The copies and mirror of an extrude, a revolve or a hole. */
function pattern({ copies: c, mirror }: Fields) {
  if (c !== undefined) copies(c);
  if (mirror === undefined) return;
  const m = fields(mirror, "the mirror", ["origin", "normal"]);
  space(m.origin, "the mirror's origin is");
  space(m.normal, "the mirror's normal is");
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
const pointOf = (p: unknown, what: string) => numbers(p, 2, what, "A sweep's path lies on its plane, so each point of it is two numbers, across that plane and up it. Give two for each, and tilt the plane if the path must climb.") as unknown as Pt; // CAD: a count, across and up
/** The path from its own start, so the same path anywhere on the plane reads the same. */
export const fromStart = (path: readonly PathStep[], from: Pt): PathStep[] => {
  const [x, y] = pointOf(from, "the path starts at");
  const by = (p: unknown, what: string) => { const [a, b] = pointOf(p, what); return [a - x, b - y].map((v) => Math.round(v / FINEST) * FINEST) as [number, number]; };
  if (!Array.isArray(path) || !path.length) no("the path is empty. Give it at least one line or arc.");
  return path.map((s: { line?: unknown; arc?: { via?: unknown; to?: unknown } } | null, i) => {
    const piece = `piece ${i + 1} of the path`;
    if (!s?.line === !s?.arc) no(`${piece} is not one line or one arc: ${seen(s)} was read. Give each piece of the path as one or the other.`);
    fields(s, piece, ["line", "arc"]);
    if (!s!.arc) return { line: by(s!.line, `${piece}, a line, ends at`) };
    const arc = { via: by(s!.arc.via, `${piece}, an arc, passes through`), to: by(s!.arc.to, `${piece}, an arc, ends at`) };
    fields(s!.arc, `${piece}'s arc`, ["via", "to"]);
    return { arc };
  });
};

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
  knownKeys("unknown field", "this step", f, STEPS[op as Feature["op"]]);
  const mode = () => word(f.mode, "the mode is", MODES);
  const depth = () => { if (f.depth !== "through") number(f.depth, "the depth is", `Give one number, in inches, or "through".`); };
  switch (op as Feature["op"]) {
    case "combine":
      if (typeof f.tool !== "string" || !f.tool) no(`the tool is ${seen(f.tool)}. Give the name of the part to use.`);
      return word(f.mode, "the mode is", MODES.slice(1));
    case "extrude":
      plane(f.plane, "the plane"); region(f.region, "region"); number(f.depth, "the depth is"); mode();
      return pattern(f);
    case "revolve": {
      plane(f.plane, "the plane"); region(f.region, "region");
      const axis = fields(f.axis, "the axis", ["origin", "dir"]);
      numbers(axis.origin, 2, "the axis's origin is", UV);
      numbers(axis.dir, 2, "the axis's direction is", UV);
      if (f.angle !== undefined) number(f.angle, "the angle is", DEGREES);
      mode();
      return pattern(f);
    }
    case "hole": {
      plane(f.plane, "the plane");
      for (const k of ["x", "y", "d"]) number(f[k], `the hole's ${k} is`);
      depth();
      if (f.bore !== undefined) {
        const bore = fields(f.bore, "the counterbore", ["d", "depth"]);
        number(bore.d, "the counterbore's d is"); number(bore.depth, "the counterbore's depth is");
      }
      if (f.sink !== undefined) {
        const sink = fields(f.sink, "the countersink", ["d", "angle"]);
        number(sink.d, "the countersink's d is"); number(sink.angle, "the countersink's angle is", DEGREES);
      }
      return pattern(f);
    }
    case "drill": {
      plane(f.plane, "the plane"); depth();
      list(f.circles, "circles is", 1, "Give at least one circle, with its id, x, y and d.").forEach((v, j) => {
        const c = fields(v, `circle ${j + 1}`, ["id", "x", "y", "d"]);
        for (const k of ["x", "y", "d"]) number(c[k], `circle ${typeof c.id === "string" ? c.id : j + 1}'s ${k} is`, k === "d" ? "Give its diameter: one number, in inches." : undefined);
      });
      // A row and a mirror of a drawn hole have rules of their own (core checkDrillRow and checkHoleMirror), which come after.
      if (f.copies !== undefined) copies(f.copies);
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
      number(f[op === "fillet" ? "r" : "d"], `the ${op}'s ${op === "fillet" ? "r" : "d"} is`);
      return edges(f.edges);
    case "shell":
      number(f.thickness, "the thickness is");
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
