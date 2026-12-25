// What a saved version's shop files are asked for with, and what is said of them, in the words of both screens (step S4, B3).
// They are made on this computer by the code "ivaldi shop" runs, into the data folder's shop folder.
import { solidsNotInText } from "@gerarden-cad/core/solids";
import { heardBackup, notRecorded } from "./still-open.ts";
import { ask } from "./words.ts";

/** What cannot show a modelled solid yet: the same words as the run's own notes (packages/shop run.ts). */
const NOT_SHOWN = "the views of the whole piece, the saw list, the cover picture or the customer's approval set";
/** The solids the files leave out, by name. */
export const leftOut = (solids: readonly string[]) => `${solidsNotInText(solids, NOT_SHOWN)} The laser cuts a solid only when it is flat, of one thickness, square cut and from a sheet we have. The run says why for any other.`;

export interface Made { ok: boolean; dir?: string; files?: string[]; notes?: string[]; backup?: { ok: boolean; message: string }; refusal?: string; recordingFailedIn?: string }

/** Asks for a saved version's shop files, on either screen, and keeps what the answer leaves open about its job. */
export async function makeFiles(saved: string, job: Parameters<typeof heardBackup>[0], by: string, why: string): Promise<Made> {
  const made: Made = await ask<Made>("/api/shop", { saved, by, why });
  heardBackup(job, made.backup);
  if (made.recordingFailedIn) notRecorded(saved, made.recordingFailedIn);
  return made;
}
