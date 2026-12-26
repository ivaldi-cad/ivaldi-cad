// Step 2.4a: a supplier's STEP file read into solids, in inches. The file is from outside, so nothing in it is trusted: its
// text is looked through first (whole, its unit, how much it holds), and only then does the modeller read it, on a thread of
// its own that is stopped at the time limit. A file that breaks or holds the modeller takes that thread with it and nothing
// else. A name or a path in the file is never opened: the modeller has no disk here.
import { Worker } from "node:worker_threads";
import { deserializeShape, getOC, type Shape3D } from "replicad";
import { decimal, FILE_MOST_MB, FILE_UNITS, isFileUnit, Refusal, UNIT_WORDS, type FileUnit } from "@gerarden-cad/core";
import { boxOf } from "./solid.ts";

type Box = ReturnType<typeof boxOf>;

/** The most one file may hold. */
export const STEP_MOST = { megabytes: FILE_MOST_MB, faces: 3000, solids: 200, seconds: 10 }; // CAD: from timing the biggest file of each, docs/steps/2.4a.md
const LONGEST_NUMBER = 60, BIGGEST_COUNT = 1_000_000; // CAD: digits in a number and entries in a list; no CAD program writes near either

/** What the modeller's thread sends back. */
export interface StepRead {
  /** Each solid as the modeller keeps it, in inches, where the file has it. */
  bodies: string[];
  /** The corners of them all together, and the solid metal of them, in inches. */
  box: Box; volume: number;
  /** Why it is not wholly sound. Left out when it is: then the size and the volume can be trusted. */
  bad?: string;
  /** Surfaces and lines that are no part of a solid. */
  surfaces: number; lines: number }
export interface StepIn extends StepRead { /** The unit the file is drawn in: one we know, or what the file says it is long, as "914.4 mm". */ unit: string; /** What the file holds that did not come in, each kind named and counted. */ skipped: string[] }

const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "millimetres", or "units of 914.4 mm". */
export const unitWords = (unit: string): string => (isFileUnit(unit) ? UNIT_WORDS[unit] : `units of ${unit}`);
const same = (a: number, b: number) => Math.abs(a / b - 1) < 1e-6; // CAD: a hair for rounding
const known = (mm: number) => (Object.keys(FILE_UNITS) as FileUnit[]).find((u) => same(mm, FILE_UNITS[u] * 25.4)); // CAD: millimetres in an inch
/** The units we know by name: the usual spellings, what we call it, and the millimetres in one. */
const NAMES = [
  { spelt: /^(in|inch|inches)\b/, words: "inches", mm: 25.4 }, // CAD: millimetres in an inch
  { spelt: /^(ft|foot|feet)\b/, words: "feet", mm: 304.8 }, // CAD: millimetres in a foot
  { spelt: /^(mm|millimet(re|er)s?)\b/, words: "millimetres", mm: 1 },
  { spelt: /^(cm|centimet(re|er)s?)\b/, words: "centimetres", mm: 10 }, // CAD: millimetres in one
  { spelt: /^(m|met(re|er)s?)\b/, words: "metres", mm: 1000 }, // CAD: millimetres in one
  { spelt: /^(um|microns?|micromet(re|er)s?)\b/, words: "micrometres", mm: 0.001 }, // CAD: millimetres in one
];

/** The statements of a STEP file, one at a time, with its quoted words left in and its comments left out. */
function* statements(text: string, refuse: (why: string) => Refusal): Generator<string> {
  let start = 0, said = "";
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 39) { // CAD: a quote; a doubled one inside it ends and starts again, which comes to the same
      i = text.indexOf("'", i + 1);
      if (i < 0) throw refuse("is broken: a quoted word in it never ends");
    } else if (c === 47 && text[i + 1] === "*") { // CAD: a slash
      said += text.slice(start, i);
      i = text.indexOf("*/", i + 2) + 1;
      if (i <= 0) throw refuse("is broken: a comment in it never ends");
      start = i + 1;
    } else if (c >= 48 && c <= 57) { // CAD: a digit
      let end = i + 1;
      while ((text.charCodeAt(end) ^ 48) < 10) end++; // CAD: the digits after it
      if (end - i > LONGEST_NUMBER) throw refuse(`is broken: it has a number ${end - i} digits long`);
      if (/[(,\s]/.test(text[i - 1] ?? "") && /[),\s]/.test(text[end] ?? "") && Number(text.slice(i, end)) > BIGGEST_COUNT) throw refuse(`is broken: it has a list that says it holds ${text.slice(i, end)} entries`);
      i = end - 1;
    } else if (c === 59) { // CAD: a semicolon
      yield (said + text.slice(start, i)).trim();
      said = ""; start = i + 1;
    }
  }
}

/** What a STEP file says of itself before the modeller sees it: that it is whole, its unit, and what it holds. */
function lookThrough(text: string, refuse: (why: string) => Refusal, most: typeof STEP_MOST, typed?: FileUnit): { unit?: string; mm: number; count: (...types: string[]) => number; shells: number } {
  if (!/^\uFEFF?\s*ISO-10303-21\s*;/.test(text)) throw refuse("is not a STEP file, whatever its name says: it does not start as one"); // CAD: the first line of the standard's number
  if (!/END-ISO-10303-21\s*;\s*$/.test(text.slice(-200))) throw refuse("is cut off: its last line is missing. Get the file again"); // CAD: letters at the end that hold the last line
  const types = new Map<string, number>(), records = new Map<string, string>(), contexts: string[] = [];
  let shells = 0;
  for (const s of statements(text, refuse)) {
    const [, id, type, many] = /^(#\d+)\s*=\s*(?:([A-Z0-9_]+)|(\())/.exec(s) ?? [];
    if (!id) continue;
    if (type) types.set(type, (types.get(type) ?? 0) + 1);
    if (type === "SHELL_BASED_SURFACE_MODEL") shells += s.match(/#\d+/g)!.length - 1;
    // The few that say a unit are kept, to look up what they name.
    if (many && /\bGEOMETRIC_REPRESENTATION_CONTEXT\s*\(\s*3\s*\)/.test(s)) contexts.push(s); // CAD: the ones in space, not on a face
    if (type?.endsWith("MEASURE_WITH_UNIT") || (many && /LENGTH_UNIT|MEASURE_WITH_UNIT/.test(s))) records.set(id, s);
  }
  const count = (...of: string[]) => of.reduce((n, t) => n + (types.get(t) ?? 0), 0);

  /** Millimetres in a unit the file names, and its name where the file gives it one. */
  const size = (id: string, deep = 0): { mm: number; name?: string } => {
    const r = records.get(id) ?? "";
    const si = /\bSI_UNIT\s*\(\s*(?:\$|\.(\w+)\.)\s*,\s*\.METRE\.\s*\)/.exec(r);
    if (si) return { mm: ({ MILLI: 1, CENTI: 10, DECI: 100, KILO: 1e6, MICRO: 1e-3 } as Record<string, number>)[si[1] ?? ""] ?? (si[1] ? NaN : 1000) }; // CAD: millimetres in each
    const by = /\bCONVERSION_BASED_UNIT\s*\(\s*'([^']*)'\s*,\s*(#\d+)/.exec(r);
    const [, n, of] = /MEASURE_WITH_UNIT\s*\(\s*(?:LENGTH_MEASURE\s*\()?\s*([\d.E+-]+)\s*\)?\s*,\s*(#\d+)/.exec(records.get(by?.[2] ?? "") ?? "") ?? [];
    return by && n && !deep ? { mm: Number(n) * size(of!, 1).mm, name: by[1]!.toLowerCase().replace(/[^a-z]+/g, " ").trim() } : { mm: NaN };
  };
  /** The unit of each drawing in the file, and the millimetres the modeller will take it as. No unit: none is named, or its name and its length disagree and one was typed. */
  const units = contexts.map((c): { unit?: string; mm: number } => {
    const list = /\bGLOBAL_UNIT_ASSIGNED_CONTEXT\s*\(\s*\(([^)]*)\)/.exec(c)?.[1]?.match(/#\d+/g) ?? [];
    const lengths = list.filter((id) => /\bLENGTH_UNIT\b/.test(records.get(id) ?? ""));
    if (!lengths.length) return { mm: 1 };
    const { mm, name } = size(lengths[0]!), called = NAMES.find((u) => u.spelt.test(name ?? ""));
    if (lengths.length > 1 || !(mm >= 1e-3 && mm <= 1e6)) throw refuse(`is drawn in a unit Ivaldi does not read${Number.isFinite(mm) ? ` (${mm} mm)` : ""}. Save it again in inches or millimetres`); // CAD: a micrometre to a kilometre
    if (called && !same(mm, called.mm)) {
      if (!typed) throw refuse(`calls its unit ${called.words} and gives it ${decimal(mm)} mm, so its size is not known. Say which it is drawn in, like unit=in or unit=mm`);
      return { mm };
    }
    return { mm, unit: (name === undefined || called ? known(mm) : undefined) ?? `${decimal(mm)} mm` };
  });
  const [first = { mm: 1 }] = units, other = units.find((u) => u.unit !== first.unit || !same(u.mm, first.mm));
  if (other) throw refuse(`is drawn in two units (${[first, other].map((u) => (u.unit ? unitWords(u.unit) : "one that is not known")).join(" and ")}), so its size cannot be trusted. Save it again in one`);

  const faces = count("ADVANCED_FACE", "FACE_SURFACE"), solids = count("MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS", "FACETED_BREP");
  if (faces > most.faces) throw refuse(`is too much for one part: it has ${faces} faces, and the most is ${most.faces}. Ask for a simpler one`);
  if (solids > most.solids) throw refuse(`is too much for one part: it has ${solids} solids, and the most is ${most.solids}. Ask for a simpler one`);
  return { ...first, count, shells };
}

/**
 * A STEP file as the solids in it, in inches. The unit is the file's own; one that names none, or whose name and length do not
 * agree, is asked for (unit), never guessed. A file that is not whole, or holds no solid, is refused in words.
 */
export async function openStep(bytes: Uint8Array, name: string, typed?: FileUnit, most = STEP_MOST): Promise<StepIn> {
  const refuse = (why: string) => new Refusal(`"${name}" ${why}. Nothing was brought in.`);
  if (bytes.length > most.megabytes * 1e6) throw refuse(`is ${(bytes.length / 1e6).toFixed(1)} MB, and the most Ivaldi opens is ${most.megabytes} MB. Ask for a simpler one`); // CAD: bytes in a megabyte
  const { unit: said, mm, count, shells } = lookThrough(Buffer.from(bytes).toString("latin1"), refuse, most, typed);
  if (said && typed && known(mm) !== typed) throw refuse(`says it is drawn in ${unitWords(said)}, not ${UNIT_WORDS[typed]}. Leave the unit out`);
  const unit = typed ?? said;
  if (!unit) throw refuse(`names no unit, so its size is not known. Say which it is drawn in, like unit=in or unit=mm`);
  const solids = count("MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS", "FACETED_BREP");
  const meshes = count("TESSELLATED_SOLID", "TESSELLATED_SHELL", "TRIANGULATED_FACE_SET", "TRIANGULATED_SURFACE_SET", "COMPLEX_TRIANGULATED_FACE_SET", "COMPLEX_TRIANGULATED_SURFACE_SET");
  if (!solids) throw refuse(`holds no solid, ${meshes ? "only a mesh" : "only loose surfaces or lines"}, so there is no part to bring in. Ask for it as a solid`);

  // The modeller answers in millimetres, by the length the file gives its unit, or taking its numbers as millimetres where it names none. What was typed counts instead of either.
  const read = await new Promise<StepRead | string>((done, fail) => {
    const worker = new Worker(new URL("./step-in-worker.ts", import.meta.url), { workerData: { bytes, scale: typed ? FILE_UNITS[typed] / mm : 1 / 25.4, solids, shells, most } }); // CAD: millimetres in an inch
    const stop = setTimeout(() => { done(`took more than ${most.seconds} seconds to read, so it was stopped`); void worker.terminate(); }, most.seconds * 1000); // CAD: milliseconds
    worker.on("message", done).on("error", (e) => (e instanceof Error && e.name !== "RuntimeError" ? fail(e) : done("is broken: the modeller could not read it"))).on("exit", () => { clearTimeout(stop); done("is broken: the modeller stopped while reading it"); });
  });
  if (typeof read === "string") throw refuse(read);
  const notes = count("DRAUGHTING_CALLOUT", "ANNOTATION_OCCURRENCE", "ANNOTATION_TEXT_OCCURRENCE", "ANNOTATION_CURVE_OCCURRENCE", "TESSELLATED_ANNOTATION_OCCURRENCE", "TEXT_LITERAL"), others = count("DOCUMENT_FILE");
  return { ...read, unit, skipped: [
    ...(read.surfaces ? [counted(read.surfaces, "loose surface")] : []), ...(read.lines ? [counted(read.lines, "loose line")] : []),
    ...(meshes ? [counted(meshes, "mesh", "meshes")] : []), ...(notes ? [counted(notes, "note")] : []), ...(others ? [`${counted(others, "other file")} it points to`] : []),
  ] };
}

/** How far the corners and edges of a body may be off its faces. Sound files are under 0.00001; two corners a few thousandths off, one each way, are 0.006 apart. */
const LOOSEST = 0.01; // CAD: inches

/** Whether the corners and edges of a body in inches lie on its faces. The modeller takes a file where they do not, makes them as loose as they are wrong, and calls it sound. */
export function cornersMeet({ wrapped }: Shape3D): boolean {
  const { TopExp_Explorer, TopAbs_ShapeEnum: kind, TopoDS, BRep_Tool } = getOC();
  let meet = true;
  for (const [what, read] of [[kind.TopAbs_VERTEX, (s: Shape3D["wrapped"]) => BRep_Tool.Tolerance(TopoDS.Vertex(s))], [kind.TopAbs_EDGE, (s: Shape3D["wrapped"]) => BRep_Tool.Tolerance(TopoDS.Edge(s))]] as const) {
    const at = new TopExp_Explorer(wrapped, what, kind.TopAbs_SHAPE);
    for (; meet && at.More(); at.Next()) { const off = read(at.Current()); meet = Number.isFinite(off) && off <= LOOSEST; }
    at.delete();
  }
  return meet;
}

/**
 * A part that was read, where a design puts it: turned about the file's own origin, about X, then Y, then Z, and then moved
 * so the front left bottom corner of its outside box is at `at`. Left out, it stays where the file has it.
 */
export function placeStep(read: Pick<StepRead, "bodies">, to: { turn?: readonly number[] | undefined; at?: readonly number[] | undefined }): { shapes: Shape3D[]; box: Box } {
  const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
  const shapes = read.bodies.map((b) => axes.reduce((s, axis, i) => (to.turn?.[i] ? s.rotate(to.turn[i]!, [0, 0, 0], [...axis]) as Shape3D : s), deserializeShape(b) as Shape3D));
  const boxes = shapes.map(boxOf), box = boxes[0]!.map((_, i) => (i % 2 ? Math.max : Math.min)(...boxes.map((b) => b[i]!))) as Box; // CAD: a box is low, high, low, high
  if (!to.at) return { shapes, box };
  const by = to.at.map((n, i) => n - box[2 * i]!) as [number, number, number]; // CAD: a box is x0 x1 y0 y1 z0 z1
  return { shapes: shapes.map((s) => s.translate(...by) as Shape3D), box: box.map((n, i) => n + by[i >> 1]!) as Box };
}
