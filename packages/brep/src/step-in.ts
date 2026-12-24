// Step 2.4a: a supplier's STEP file read into solids, in inches. The file is from outside, so nothing in it is trusted: its
// text is looked through first (whole, its unit, how much it holds), and only then does the modeller read it, on a thread of
// its own that is stopped at the time limit. A file that breaks or holds the modeller takes that thread with it and nothing
// else. A name or a path in the file is never opened: the modeller has no disk here.
import { Worker } from "node:worker_threads";
import { deserializeShape, type Shape3D } from "replicad";
import { FILE_UNITS, Refusal, UNIT_WORDS, type FileUnit } from "@gerarden-cad/core";
import { boxOf } from "./solid.ts";

type Box = ReturnType<typeof boxOf>;

/** The most one file may hold. */
export const STEP_MOST = { megabytes: 10, faces: 3000, solids: 200, seconds: 10 }; // CAD: from timing the biggest file of each, docs/steps/2.4a.md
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
export interface StepIn extends StepRead { unit: FileUnit; /** What the file holds that did not come in, each kind named and counted. */ skipped: string[] }

const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const known = (mm: number) => (Object.keys(FILE_UNITS) as FileUnit[]).find((u) => Math.abs(mm / (FILE_UNITS[u] * 25.4) - 1) < 1e-6); // CAD: millimetres in an inch, and a hair for rounding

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
function lookThrough(text: string, refuse: (why: string) => Refusal, most: typeof STEP_MOST): { unit: FileUnit | undefined; count: (...types: string[]) => number; shells: number } {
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

  /** Millimetres in a unit the file names. */
  const size = (id: string, deep = 0): number => {
    const r = records.get(id) ?? "";
    const si = /\bSI_UNIT\s*\(\s*(?:\$|\.(\w+)\.)\s*,\s*\.METRE\.\s*\)/.exec(r);
    if (si) return ({ MILLI: 1, CENTI: 10, DECI: 100, KILO: 1e6, MICRO: 1e-3 } as Record<string, number>)[si[1] ?? ""] ?? (si[1] ? NaN : 1000); // CAD: millimetres in each
    const by = /\bCONVERSION_BASED_UNIT\s*\(\s*'([^']*)'\s*,\s*(#\d+)/.exec(r);
    const [, n, of] = /MEASURE_WITH_UNIT\s*\(\s*(?:LENGTH_MEASURE\s*\()?\s*([\d.E+-]+)\s*\)?\s*,\s*(#\d+)/.exec(records.get(by?.[2] ?? "") ?? "") ?? [];
    if (!by || !n || deep) return NaN;
    const mm = Number(n) * size(of!, 1), says = by[1]!.trim().toLowerCase();
    if ((/^inch/.test(says) && known(mm) !== "in") || (/^f(oo|ee)t/.test(says) && known(mm) !== "ft")) throw refuse(`calls its unit ${says.startsWith("i") ? "inches" : "feet"} and gives it ${mm} mm, so its size cannot be trusted`);
    return mm;
  };
  const units = new Set(contexts.map((c) => {
    const list = /\bGLOBAL_UNIT_ASSIGNED_CONTEXT\s*\(\s*\(([^)]*)\)/.exec(c)?.[1]?.match(/#\d+/g) ?? [];
    const lengths = list.filter((id) => /\bLENGTH_UNIT\b/.test(records.get(id) ?? ""));
    if (!lengths.length) return undefined;
    const mm = size(lengths[0]!), unit = lengths.length === 1 ? known(mm) : undefined;
    if (!unit) throw refuse(`is drawn in a unit Ivaldi does not read${Number.isFinite(mm) ? ` (${mm} mm)` : ""}. It reads ${Object.values(UNIT_WORDS).join(", ")}`);
    return unit;
  }));
  if (units.size > 1) throw refuse(`is drawn in two units (${[...units].map((u) => (u ? UNIT_WORDS[u] : "and one not named")).join(" and ")}), so its size cannot be trusted. Save it again in one`);

  const faces = count("ADVANCED_FACE", "FACE_SURFACE"), solids = count("MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS", "FACETED_BREP");
  if (faces > most.faces) throw refuse(`is too much for one part: it has ${faces} faces, and the most is ${most.faces}. Ask for a simpler one`);
  if (solids > most.solids) throw refuse(`is too much for one part: it has ${solids} solids, and the most is ${most.solids}. Ask for a simpler one`);
  return { unit: [...units][0], count, shells };
}

/**
 * A STEP file as the solids in it, in inches. The unit is the file's own; one that names none is asked for (unit), never
 * guessed. A file that is not whole, or holds no solid, is refused in words.
 */
export async function openStep(bytes: Uint8Array, name: string, typed?: FileUnit, most = STEP_MOST): Promise<StepIn> {
  const refuse = (why: string) => new Refusal(`"${name}" ${why}. Nothing was brought in.`);
  if (bytes.length > most.megabytes * 1e6) throw refuse(`is ${(bytes.length / 1e6).toFixed(1)} MB, and the most Ivaldi opens is ${most.megabytes} MB. Ask for a simpler one`); // CAD: bytes in a megabyte
  const { unit: said, count, shells } = lookThrough(Buffer.from(bytes).toString("latin1"), refuse, most);
  if (said && typed && said !== typed) throw refuse(`says it is drawn in ${UNIT_WORDS[said]}, not ${UNIT_WORDS[typed]}. Leave the unit out`);
  const unit = said ?? typed;
  if (!unit) throw refuse(`names no unit, so its size is not known. Say which it is drawn in, like unit=in or unit=mm`);
  const solids = count("MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS", "FACETED_BREP");
  const meshes = count("TESSELLATED_SOLID", "TESSELLATED_SHELL", "TRIANGULATED_FACE_SET", "TRIANGULATED_SURFACE_SET", "COMPLEX_TRIANGULATED_FACE_SET", "COMPLEX_TRIANGULATED_SURFACE_SET");
  if (!solids) throw refuse(`holds no solid, ${meshes ? "only a mesh" : "only loose surfaces or lines"}, so there is no part to bring in. Ask for it as a solid`);

  // With no unit in the file the modeller takes its numbers as millimetres, so what was typed is all that scales them.
  const read = await new Promise<StepRead | string>((done, fail) => {
    const worker = new Worker(new URL("./step-in-worker.ts", import.meta.url), { workerData: { bytes, scale: said ? 1 / 25.4 : FILE_UNITS[unit], solids, shells, most } }); // CAD: millimetres in an inch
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
