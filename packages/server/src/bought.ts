// Step 2.4a: the real shape of each bought part a design names, from the kept copy of its supplier's STEP file (kept.ts). A file is
// read once for all the places it goes, on a thread of its own with a time limit (brep step-in.ts).
import { openStep, placeStep, type StepIn } from "@gerarden-cad/brep";
import { Refusal, type DrawnBought, type FileUnit } from "@gerarden-cad/core";
import { fingerprint, readKept } from "./kept.ts";

const KEEP = 16; // CAD: how many files' shapes are kept, so a server that runs for weeks does not grow
const had = new Map<string, StepIn>();
/** A STEP file read into solids. What was read is kept, as reading a big one takes seconds. */
export async function readBought(bytes: Uint8Array, name: string, unit?: FileUnit): Promise<StepIn> {
  const key = `${fingerprint(bytes)} ${unit ?? ""}`, read = had.get(key) ?? await openStep(bytes, name, unit);
  had.delete(key); had.set(key, read); // most recent last
  if (had.size > KEEP) had.delete(had.keys().next().value!);
  return read;
}

/** Files a command is bringing in: the copy goes on the disk with the design, after the checks that look at it, so until then these are what there is. */
const inHand = new Set<{ sha256: string; bytes: Uint8Array }>();
/** Does a save that puts a file in a design: its checks see the file before its copy is on the disk. Each save has its own, so one that is done takes nothing from another. */
export async function whileInHand<T>(bytes: Uint8Array, save: () => Promise<T>): Promise<T> {
  const mine = { sha256: fingerprint(bytes), bytes };
  inHand.add(mine);
  try { return await save(); } finally { inHand.delete(mine); }
}

const bytesOf = ({ file }: DrawnBought) => [...inHand].find((f) => f.sha256 === file.sha256)?.bytes ?? readKept(file, "step");
/** The file of each bought part, by the part's name, read; or why it cannot be. */
export async function readAll(steps: readonly DrawnBought[]): Promise<Map<string, StepIn | Refusal>> {
  const all = new Map<string, StepIn | Refusal>();
  for (const step of steps) {
    try { all.set(step.name, await readBought(bytesOf(step), step.file.name, step.file.unit)); }
    catch (e) { if (!(e instanceof Refusal)) throw e; all.set(step.name, e); }
  }
  return all;
}
/** A bought part where the design puts it. Its kept copy is looked at again, so one that went while others were read is known. initKernel first. */
export function boughtShapes(step: DrawnBought, read: StepIn | Refusal): StepIn & ReturnType<typeof placeStep> {
  if (read instanceof Refusal) throw read;
  bytesOf(step);
  return { ...read, ...placeStep(read, step) };
}
