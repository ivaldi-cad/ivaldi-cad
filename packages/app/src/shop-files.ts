// What a saved version's shop files are asked for with, and what is said of them, in the words of both screens (step S4, B3).
// They are made on this computer by the code "ivaldi shop" runs, into the data folder's shop folder.
import { solidsNotInText } from "@gerarden-cad/core/solids";
import { heardBackup, notRecorded } from "./still-open.ts";
import { answerOf, ask, type AsOpened } from "./words.ts";

/** What cannot show a modelled solid yet: the same words as the run's own notes (packages/shop run.ts). */
const NOT_SHOWN = "the views of the whole piece, the saw list, the cover picture or the customer's approval set";
export const LASER_SOLIDS = "The laser cuts a solid only when it is flat, of one thickness, square cut and from a sheet we have. The run says why for any other.";
/** The solids the files leave out, by name. */
export const leftOut = (solids: readonly string[]) => `${solidsNotInText(solids, NOT_SHOWN)} ${LASER_SOLIDS}`;

export interface Made { ok: boolean; dir?: string; files?: string[]; notes?: string[]; backup?: { ok: boolean; message: string }; refusal?: string; recordingFailedIn?: string; lost?: true; changed?: true; unsure?: true }
const UNSURE = "Ivaldi does not know whether the files were made. Look in the folder and the job record before you make them again.";
const AGAIN_MS = 1000, TRIES = 5; // CAD: how often the server is asked again, in milliseconds, and how many times in a row it may be silent

/** What became of a run whose answer got lost: the server is asked until it has done, or it cannot say. */
async function whatBecame(id: string, since: number, was: Made): Promise<Made> {
  for (let silent = 0; silent < TRIES; await new Promise((go) => setTimeout(go, AGAIN_MS))) {
    const run = await fetch(`/api/shop-run?ask=${id}`).then((r) => answerOf<{ ok: true; up: number; state: "none" | "going" | "done"; answer?: Made }>(r)).catch(() => null);
    if (!run?.ok) { silent++; continue; }
    silent = 0;
    if (run.answer) return run.answer;
    // The question never came, and the server was there all the time: nothing was made. Started since, it cannot know.
    if (run.state === "none") return run.up * 1000 > performance.now() - since ? was : { ok: false, unsure: true, refusal: UNSURE }; // CAD: milliseconds
  }
  return { ok: false, unsure: true, refusal: UNSURE };
}

/** Asks for a saved version's shop files, on either screen, and keeps what the answer leaves open about its job. */
export async function makeFiles({ saved, print }: AsOpened, job: Parameters<typeof heardBackup>[0], by: string, why: string): Promise<Made> {
  const id = crypto.randomUUID(), since = performance.now();
  let made: Made = await ask<Made>("/api/shop", { saved, print, by, why, ask: id });
  if (made.lost) made = await whatBecame(id, since, made);
  heardBackup(job, made.backup);
  if (made.recordingFailedIn) notRecorded(saved!, made.recordingFailedIn);
  return made;
}

/** The files of a run by kind (tools/shop-files.ts names them): what each kind is for, and each file by a plain name. */
const KINDS: { name: string; line: string; files: [RegExp, string | null][] }[] = [
  { name: "Laser files", line: "Each DXF is one part to cut, with how many in its name.", files: [[/^Laser\/.*\.zip$/i, "All of the laser files in one"], [/^Laser\/ProNest_Part_List\.csv$/i, "The part list for ProNest"], [/^Laser\//i, null]] }, // CAD: a file's own name, not a rule
  { name: "Saw list and cut lists", line: "What to cut on the saw, and every part of the piece.", files: [[/Saw Cut List\.pdf$/i, "Saw list, to print"], [/Saw Cut List\.html$/i, "Saw list, to read on a screen"], [/Saw Cut List\.csv$/i, "Saw list, for a spreadsheet"], [/ - Cut List( \(QTY \d+\))?\.csv$/i, "Cut list of the piece, for a spreadsheet"]] },
  { name: "Steel and buy lists", line: "What to order, for a spreadsheet.", files: [[/ - Steel list \(.*\)\.csv$/i, "Steel to order"], [/ - Buy list \(.*\)\.csv$/i, "Hardware and the rest to buy"]] },
  { name: "Drawings", line: "To print. Nothing is sent to anybody from here.", files: [[/ - Customer Approval\.pdf$/i, "Approval set, for the customer to sign"], [/^Drawings\/.*\.pdf$/i, "Shop drawings"]] },
  { name: "Forming files", line: "Each STEP is one bent plate, folded and flat, for the forming shop.", files: [[/^Forming\//i, null]] },
  { name: "3D files", line: "The piece itself, for other programs.", files: [[/\.step$/i, "STEP, for another CAD program"], [/\.glb$/i, "GLB, to look at in 3D"], [/\.stl$/i, "STL, for a program that takes meshes"], [/\.design\.json$/i, "The design, to open in Ivaldi"]] },
  { name: "Other files", line: "", files: [[/^Solids left out\.txt$/i, "The solids the files leave out"], [/^/, null]] },
];
export interface Shown { name: string; file: string }
/** Every file once, in the kind it belongs to; one nobody named here is under "Other files" by its own name. */
export function byKind(files: readonly string[]): { name: string; line: string; files: Shown[] }[] {
  const out = KINDS.map((k) => ({ name: k.name, line: k.line, files: [] as Shown[] }));
  for (const file of files) {
    const at = file.replaceAll("\\", "/");
    for (const [i, k] of KINDS.entries()) {
      const hit = k.files.find(([is]) => is.test(at));
      if (hit) { out[i]!.files.push({ name: hit[1] ?? at.slice(at.lastIndexOf("/") + 1).replace(/\.dxf$/i, ""), file }); break; }
    }
  }
  return out.filter((k) => k.files.length > 0);
}
