// Step 2.4a: a supplier's file brought into a design by typing it: a STEP as a bought part with its real shape, a DXF as a sketch
// that can be edited. The file is from outside, so it is read with limits (brep step-in.ts, dxf-in.ts) before anything is
// written. saveVersion is the save, the same as "ivaldi set", and the copy that is kept goes on the disk with it, never before.
import fs from "node:fs";
import path from "node:path";
import { dxfIn, STEP_MOST } from "@gerarden-cad/brep";
import { boughtWeight, checkDesign, decimal, FILE_UNITS, isFileUnit, parseInches, Refusal, UNIT_WORDS, type Design, type DrawnBought, type DrawnStep, type FileUnit, type FromFile, type SketchPlane, type Vec3 } from "@gerarden-cad/core";
import { readBought, whileInHand } from "@gerarden-cad/server/src/bought.ts";
import { backUpKept, fingerprint, keep, type FileKind } from "@gerarden-cad/server/src/kept.ts";
import type { DrawnArgs } from "./drawn-commands.ts";
import { COMMANDS } from "./guide.ts";
import { readDesign, saveVersion, solvedDrawing, type Answer } from "./index.ts";

type Who = { by: string; why: string };
const KINDS: Record<string, FileKind> = { ".step": "step", ".stp": "step", ".dxf": "dxf" };
const WHERE: Record<string, string> = { at: "at=0,0,30", turn: "turn=90,0,0" };

const nothing = (why: string) => new Refusal(`${why} Nothing was written.`);

/** The name=value words of a line, each one that is taken and given once. */
function settings(words: string[], takes: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const word of words) {
    const at = word.indexOf("="), key = word.slice(0, at);
    if (at < 1) throw nothing(`"${word}" is not a setting. Type name=value, such as ${WHERE.at}, and put quotes round a value with spaces.`);
    if (!takes.includes(key)) throw nothing(`There is no ${key}= here. It takes ${takes.map((k) => `${k}=`).join(", ")}.`);
    if (out.has(key)) throw nothing(`${key}= is given twice; give it once.`);
    out.set(key, word.slice(at + 1).trim());
  }
  return out;
}

const number = (key: string, text: string, read: (t: string) => number): number => {
  let n = NaN;
  try { n = text ? read(text) : NaN; } catch { /* said below */ }
  if (!Number.isFinite(n)) throw nothing(`${key}= has "${text}", which is not a number${key === "at" ? " of inches, such as 12, 12-1/2 or 12.5" : key === "weight" ? " of pounds, such as 2.5" : " of degrees, such as 90"}.`); // CAD: the ways a number is typed
  return n;
};
function three(key: string, text: string, read: (t: string) => number): Vec3 {
  const [x, y, z, ...more] = text.split(",");
  if (x === undefined || y === undefined || z === undefined || more.length) throw nothing(`${key}= is three numbers, X,Y,Z, such as ${WHERE[key]}.`);
  return [number(key, x.trim(), read), number(key, y.trim(), read), number(key, z.trim(), read)];
}

/** What was typed, put in a bought part: "none" takes one off, and a weight takes the place of a material, or the other way round. */
function put(part: DrawnBought, typed: Map<string, string>): DrawnBought {
  const next: DrawnBought = { ...part };
  if (typed.has("weight") && typed.has("material") && typed.get("weight") !== "none" && typed.get("material") !== "none") throw nothing(`Give weight= or material=, not both: a weight is typed, or worked out from the material.`);
  for (const [key, text] of typed) {
    if (key === "name") next.name = text;
    else if (text === "none") delete next[key as "at"];
    else if (key === "at") next.at = three(key, text, parseInches);
    else if (key === "turn") next.turn = three(key, text, Number);
    else if (key === "weight") { next.weight = number(key, text, Number); delete next.material; }
    else if (key === "material") { next.material = text; delete next.weight; }
  }
  if (next.turn?.every((n) => n === 0)) delete next.turn;
  return next;
}

/** The first name that is free: "caster", then "caster 2" for the next one from the same file. */
function freeName(list: readonly DrawnStep[], name: string): string {
  const taken = new Set(list.map((s) => s.name.toLowerCase()));
  for (let n = 1; ; n++) { const next = n === 1 ? name : `${name} ${n}`; if (!taken.has(next.toLowerCase())) return next; }
}

/** One new version with this drawn list, checked in core's words and saved as "ivaldi set" saves. */
async function save(file: string, old: Design, next: DrawnStep[], w: Who, opt: Record<string, string>, onWrite?: () => void): Promise<Answer> {
  try { next = ((await solvedDrawing({ ...checkDesign({ ...old, drawn: next }) })) as DrawnStep[] | undefined) ?? next; }
  catch (e) { throw e instanceof Refusal ? nothing(e.message) : e; }
  const out = opt["--out"], version = opt["--version"]?.trim();
  return saveVersion(old, {}, w, { folder: path.dirname(path.resolve(out ?? file)), ...(out ? { out } : {}), ...(version ? { version } : {}), ...(onWrite ? { onWrite } : {}) }, next);
}

/** ivaldi open <design.json> <file.step or .dxf> [name=value]... and ivaldi bought <design.json> change <name> name=value... */
export async function openCommand(a: DrawnArgs, who: () => Who): Promise<Answer> {
  const [file, second, ...words] = a.pos, usage = `Usage: ${COMMANDS[a.command]!.usage}`;
  if (file === undefined || second === undefined) throw new Refusal(usage);
  return a.command === "bought" ? change(file, second, words, a.opt, who, usage) : open(file, second, words, a.opt, who);
}

async function open(file: string, from: string, words: string[], opt: Record<string, string>, who: () => Who): Promise<Answer> {
  const kind = KINDS[path.extname(from).toLowerCase()];
  if (!kind) throw nothing(`"${path.basename(from)}" is not a file Ivaldi opens here: it opens STEP (.step or .stp) and DXF (.dxf).`);
  const typed = settings(words, kind === "step" ? ["name", "unit", "at", "turn", "weight", "material"] : ["name", "unit", "plane", "at"]);
  const unit = typed.get("unit");
  if (unit !== undefined && !isFileUnit(unit)) throw nothing(`unit= is one of ${Object.keys(FILE_UNITS).map((u) => `"${u}"`).join(", ")}, not "${unit}".`);
  typed.delete("unit");
  const w = who(), old = readDesign(file), list = old.drawn ?? [];

  const found = fs.statSync(from, { throwIfNoEntry: false });
  if (!found?.isFile()) throw nothing(`There is no file called "${from}".`);
  const file_ = path.basename(from);
  if (found.size > STEP_MOST.megabytes * 1e6) throw nothing(`"${file_}" is ${(found.size / 1e6).toFixed(1)} MB, and the most Ivaldi opens is ${STEP_MOST.megabytes} MB. Ask for a simpler one.`); // CAD: bytes in a megabyte
  const bytes = new Uint8Array(fs.readFileSync(from));
  const name = typed.get("name") ?? freeName(list, path.basename(from, path.extname(from)));
  const source = (read: FileUnit): FromFile => ({ name: file_, sha256: fingerprint(bytes), ...(unit ? { unit: read } : {}) });
  typed.set("name", name);

  let step: DrawnStep, lines: string[], opened: Record<string, unknown>;
  if (kind === "step") {
    const read = await readBought(bytes, file_, unit as FileUnit | undefined), part = put({ kind: "bought", name, file: source(read.unit) }, typed);
    const size = [1, 3, 5].map((i) => read.box[i]! - read.box[i - 1]!), { weightLb, why } = boughtWeight(part, read); // CAD: a box is x0 x1 y0 y1 z0 z1
    step = part;
    lines = [`Opened "${file_}" as the bought part "${name}": ${size.map(decimal).join(" x ")} in across, deep and high${part.turn ? " before it is turned" : ""}, ${read.bodies.length === 1 ? "one solid" : `${read.bodies.length} solids`}, drawn in ${UNIT_WORDS[read.unit]}${unit ? " as you said" : ""}.`,
      ...(read.bad ? [`  Not checked: ${read.bad}. Ask the supplier for a sound one.`] : []),
      `  ${weightLb === null ? `${why![0]!.toUpperCase()}${why!.slice(1)}. ${part.material ? "" : 'Give weight= (pounds each) or material=, now or later with "ivaldi bought".'}`.trimEnd() : `${decimal(weightLb)} lb each, ${part.weight === undefined ? `worked out as ${part.material}` : "as typed"}.`}`];
    opened = { as: "bought", size, solids: read.bodies.length, volume: read.volume, weightLb, ...(why ? { why } : {}), ...(read.bad ? { notChecked: read.bad } : {}), unit: read.unit, skipped: read.skipped };
  } else {
    const plane = typed.get("plane"), at = typed.get("at");
    if (plane !== undefined && plane !== "front" && plane !== "top" && plane !== "side") throw nothing(`plane= is front, top or side, not "${plane}".`);
    const { sketch, unit: read, size, skipped } = dxfIn(bytes, file_, { name, ...(plane ? { plane: plane as SketchPlane } : {}), ...(at ? { at: three("at", at, parseInches) } : {}) }, unit as FileUnit | undefined);
    step = { ...sketch, file: source(read) };
    const n = Object.keys(sketch.items).length;
    lines = [`Opened "${file_}" as the sketch "${name}": ${size.map(decimal).join(" x ")} in, ${n} line${n === 1 ? "" : "s"}, arcs and circles, drawn in ${UNIT_WORDS[read]}${unit ? " as you said" : ""}. On screen a plate can be made from it, or it can be pushed into a solid.`];
    opened = { as: "sketch", size, items: n, unit: read, skipped };
  }
  const skipped = opened.skipped as string[];
  lines.push(skipped.length ? `  Left out: ${skipped.join(", ")}.` : "  Nothing was left out.");

  // The copy goes on the disk with the design, after everything that can refuse it, and comes off again if the save fails.
  let copy: ReturnType<typeof keep> | undefined, saved: Answer;
  try { saved = await whileInHand(bytes, () => save(file, old, [...list, step], w, opt, () => { copy = keep(bytes, kind); })); }
  catch (e) { if (!(e as { notRecorded?: string }).notRecorded) copy?.undo(); throw e; } // notRecorded: the design is on the disk
  copy ??= keep(bytes, kind); // the same version was there already
  const backup = backUpKept(copy.file);
  lines.push(`  A copy is kept at ${copy.file}, so the first file is not needed any more. ${backup.message}`);
  return { exit: backup.ok ? saved.exit : 1, json: { ...saved.json, opened: { name, file: file_, ...opened, kept: copy.file, backup } }, text: [...lines, saved.text].join("\n") };
}

async function change(file: string, action: string, [name, ...words]: string[], opt: Record<string, string>, who: () => Who, usage: string): Promise<Answer> {
  if (action !== "change" || !name || !words.length) throw nothing(`Say which bought part to change, and what, as name=value.\n${usage}\n`);
  const typed = settings(words, ["name", "at", "turn", "weight", "material"]);
  const w = who(), old = readDesign(file), list = old.drawn ?? [], i = list.findIndex((s) => s.kind === "bought" && s.name.toLowerCase() === name.toLowerCase());
  if (i < 0) throw nothing(`There is no bought part called "${name}". ${list.some((s) => s.kind === "bought") ? `They are: ${list.filter((s) => s.kind === "bought").map((s) => s.name).join(", ")}.` : "There are none in this design yet."}`);
  return save(file, old, list.with(i, put(list[i] as DrawnBought, typed)), w, opt);
}
