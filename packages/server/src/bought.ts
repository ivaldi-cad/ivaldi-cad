// Step 2.4a: the real shape of each bought part a design names, from the kept copy of its supplier's STEP file (kept.ts). A file is
// read once for all the places it goes, on a thread of its own with a time limit (brep step-in.ts).
import { openStep, placeStep, type StepIn } from "@gerarden-cad/brep";
import type { DrawnBought, FileUnit } from "@gerarden-cad/core";
import { fingerprint, readKept } from "./kept.ts";

const KEEP = 16; // CAD: how many files' shapes are kept, so a server that runs for weeks does not grow
const had = new Map<string, StepIn>();
/** A STEP file read into solids, kept for the build that comes after it: the copy on the disk is only made when the design is saved. */
export async function readBought(bytes: Uint8Array, name: string, unit?: FileUnit): Promise<StepIn> {
  const key = `${fingerprint(bytes)} ${unit ?? ""}`, read = had.get(key) ?? await openStep(bytes, name, unit);
  had.delete(key); had.set(key, read); // most recent last
  if (had.size > KEEP) had.delete(had.keys().next().value!);
  return read;
}

/** A bought part where the design puts it. Its file is read from the kept copy, unless it was read before. initKernel first. */
export async function boughtShapes(step: DrawnBought): Promise<StepIn & ReturnType<typeof placeStep>> {
  const { name, sha256, unit } = step.file;
  const read = had.get(`${sha256} ${unit ?? ""}`) ?? await readBought(readKept(step.name, step.file, "step"), name, unit);
  return { ...read, ...placeStep(read, step) };
}
