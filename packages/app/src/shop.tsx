// UI step 4 (PLAN.md, "UI direction: Fusion-familiar"): the Shop button's panel. A saved version's shop files are made on
// this computer by the code "ivaldi shop" runs (laser DXFs and their zip, the saw list, the steel and buy lists, each
// piece's cut list, STEP, GLB and drawings), into the data folder's shop folder, with who and why in the job record.
import { useState } from "preact/hooks";
import { solidsNotInText } from "@gerarden-cad/core/solids";
import { heardBackup, notRecorded } from "./still-open.ts";
import { ask } from "./words.ts";

/** What cannot show a modelled solid yet: the same words as the run's own notes (packages/shop run.ts). */
const NOT_SHOWN = "the views of the whole piece, the saw list, the cover picture or the customer's approval set";

export interface Made { ok: boolean; dir?: string; files?: string[]; notes?: string[]; backup?: { ok: boolean; message: string }; refusal?: string; recordingFailedIn?: string }

/** The files are there and their job record is not certain, on both screens. */
export const NotRecorded = ({ dir }: { dir: string }) => <>Shop files were written to <b>{dir}</b>. The job history entry could not be confirmed. Retrying creates a new run.</>;

/** Asks for a saved version's shop files, on either screen, and keeps what the answer leaves open about its job. */
export async function makeFiles(saved: string, job: Parameters<typeof heardBackup>[0], by: string, why: string): Promise<Made> {
  const made: Made = await ask<Made>("/api/shop", { saved, by, why });
  heardBackup(job, made.backup);
  if (made.recordingFailedIn) notRecorded(saved, made.recordingFailedIn);
  return made;
}

export function ShopPanel({ saved, job, name, solids, onClose }: { saved: string; job: Parameters<typeof makeFiles>[1]; name: string; solids: string[]; onClose: () => void }) {
  const [by, setBy] = useState(() => { try { return localStorage.getItem("ivaldi.by") ?? ""; } catch { return ""; } });
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  const make = async () => {
    setBusy(true);
    try { localStorage.setItem("ivaldi.by", by.trim()); } catch { /* this computer keeps nothing */ }
    // A server that is off, or answers with a page of markup, is said in plain words (QA M19, final review).
    try { setMade(await makeFiles(saved, job, by.trim(), why.trim())); } finally { setBusy(false); }
  };
  return (
    <section class="changes shop" aria-label="Shop files">
      <header><span>Shop files for {name}</span><button onClick={onClose}>Close</button></header>
      {solids.length > 0 && <p>{solidsNotInText(solids, NOT_SHOWN)} The laser cuts a solid only when it is flat, of one thickness, square cut and from a sheet we have. The run says why for any other.</p>}
      <div class="ask">
        <label>Your name <input aria-label="Your name" value={by} placeholder="DRAWN on the drawings" onInput={(e) => setBy((e.target as HTMLInputElement).value)} /></label>
        <label class="why">Why <input aria-label="Why" value={why} placeholder="the reason, in a few words" onInput={(e) => setWhy((e.target as HTMLInputElement).value)} /></label>
        <button class="on" disabled={busy || !by.trim() || !why.trim()} onClick={() => void make()}>{busy ? "Making them..." : "Make them"}</button>
      </div>
      {made && (made.ok
        ? <div class="made" role="region" aria-label="Shop results" tabIndex={0}>
            <p>Made in the data folder, in <b>{made.dir}</b>{made.backup && !made.backup.ok ? <span class="warn"> (backup missed: {made.backup.message})</span> : null}:</p>
            {made.notes?.map((note) => <p key={note}>{note}</p>)}
            <pre>{(made.files ?? []).join("\n")}</pre>
          </div>
        : <p class="refusal" role="alert">{made.recordingFailedIn
          ? <NotRecorded dir={made.recordingFailedIn} />
          : <>Not made: {made.refusal}</>}</p>)}
    </section>
  );
}
