// A shop run's answer (architecture review 13 Dec 2026, weak spot 1). tools/shop-files.ts makes a job's shop files in a
// process of its own (so the app's server goes on answering meanwhile), then hands back this one record of what it made.
// "ivaldi shop" and the app's Shop button read the record; the words a person reads are laid out from it here, and only
// here. They used to be guessed from the tool's printed lines: an indented line was a file, the line before the first
// one the folder, so a note with an indent in it, or any change of wording, gave the shop a wrong list.

import { storedName } from "@gerarden-cad/core";

/**
 * What may leave out a modelled solid or a bought part: the one list (step 2.8f). A run names each one from it with why, and the
 * screen says rule before a run (app shop.tsx has the same words).
 */
export const NO_SOLID = {
  laser: "the laser files",
  saw: "the saw list",
  /** A bought part whose file cannot be read has no shape to show. */
  shape: "the STEP, GLB, STL, drawings and pictures",
  bent: "the drawings and pictures, as a bent plate stops those,",
  rule: "The laser cuts a solid only when it is flat, of one thickness, square cut and from a sheet we have. The saw list has one only when it is a square cornered block with cuts in it or is turned all the way round. The run names any other and says why.",
} as const;

/** What a run says of a design with a bent plate. */
export const bentNote = (item: string) => `No drawings or pictures of ${item}: they cannot show a bent plate yet. Its STEP, GLB and STL have it folded, and the Forming folder has a STEP of each bent plate for the forming shop.`;

/** Internal tool exit for a finalized run whose output record could not be confirmed. */
export const SHOP_RECORDING_FAILED = 3; // CAD: process exit status

export function shopRecordingFailureText(folder: string): string {
  return `Shop files were written to ${folder}. The job history entry could not be confirmed. Retrying creates a new run.`;
}

/** Read only the small failure record and a single safe run-folder name. */
export function readShopRecordingFailure(text: string): string | undefined {
  if (text.length > 2048) return; // CAD: failure record size limit
  try {
    const folder: unknown = JSON.parse(text)?.recordingFailedIn;
    // storedName, not safeName: a run folder an earlier version named is one too.
    if (typeof folder === "string" && storedName(folder, "", true) === folder && /^.+ - Run [1-9]\d*$/.test(folder)) return folder;
  } catch { /* malformed failure record */ }
}

/** Whether one job record reached its backup folder (the job record's backupJob). */
export interface ShopRunBackup { ok: boolean; message: string }

/** What one run of the shop files tool made. */
export interface ShopRun {
  /** The run's folder, "<job> - Run <n>". */
  dir: string;
  /** Every file written, relative to dir, in the order written. */
  files: string[];
  /** The job record file of each job in the run. */
  journals: string[];
  /** What was not made, and why, in plain words ("No approval set for ..."). */
  notes: string[];
  /** Whether each job record was backed up. */
  backups: ShopRunBackup[];
}

/** The run in words, laid out as the shop files tool has always printed it. */
export function shopRunText(r: ShopRun): string {
  return [
    ...r.notes,
    r.dir,
    ...r.files.map((f) => `  ${f}`),
    `Journal: ${r.journals.join(", ")}`,
    ...r.backups.map((b) => `${b.ok ? "Backup" : "BACKUP MISSED"}: ${b.message}`),
  ].join("\n");
}

/** The tool's record read back; anything else is an error, never half read. */
export function readShopRun(text: string): ShopRun {
  const no = (why: string): never => { throw new Error(`The shop files tool did not hand back a record of its run (${why}).`); };
  let v: unknown;
  try { v = JSON.parse(text); } catch { return no("it is not JSON"); }
  if (!v || typeof v !== "object" || Array.isArray(v)) return no("it is not a record");
  const o = v as Record<string, unknown>;
  const strings = (k: string): string[] => {
    const a = o[k];
    if (!Array.isArray(a) || !a.every((x) => typeof x === "string")) return no(`${k} is not a list of words`);
    return a as string[];
  };
  if (typeof o.dir !== "string" || !o.dir) return no("it names no folder");
  const backups = o.backups;
  if (!Array.isArray(backups) || !backups.every((b) => b && typeof b === "object" && typeof b.ok === "boolean" && typeof b.message === "string")) return no("backups is not a list of backups");
  return {
    dir: o.dir, files: strings("files"), journals: strings("journals"), notes: strings("notes"),
    backups: (backups as ShopRunBackup[]).map((b) => ({ ok: b.ok, message: b.message })),
  };
}
