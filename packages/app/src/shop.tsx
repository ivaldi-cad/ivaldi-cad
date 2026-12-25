// UI step 4 (PLAN.md, "UI direction: Fusion-familiar"): the Shop button's panel. A saved version's shop files are made on
// this computer by the code "ivaldi shop" runs (laser DXFs and their zip, the saw list, the steel and buy lists, each
// piece's cut list, STEP, GLB and drawings), into the data folder's shop folder, with who and why in the job record.
import { useState } from "preact/hooks";
import { leftOut, makeFiles, type Made } from "./shop-files.ts";
import { store } from "./store.ts";
import type { AsOpened } from "./words.ts";
export type { Made } from "./shop-files.ts";

/** The files are there and their job record is not certain, on both screens. */
export const NotRecorded = ({ dir }: { dir: string }) => <>Shop files were written to <b>{dir}</b>. The job history entry could not be confirmed. Retrying creates a new run.</>;

export function ShopPanel({ file, heard, job, name, solids, onClose }: { file: AsOpened; heard: (asked: Promise<Made>) => Promise<Made>; job: Parameters<typeof makeFiles>[1]; name: string; solids: string[]; onClose: () => void }) {
  const [by, setBy] = useState(() => store("ivaldi.by") ?? "");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  const make = async () => {
    setBusy(true);
    store("ivaldi.by", by.trim());
    // A server that is off, or answers with a page of markup, is said in plain words (QA M19, final review).
    try { setMade(await heard(makeFiles(file, job, by.trim(), why.trim()))); } finally { setBusy(false); }
  };
  return (
    <section class="changes shop" aria-label="Shop files">
      <header><span>Shop files for {name}</span><button onClick={onClose}>Close</button></header>
      {solids.length > 0 && <p>{leftOut(solids)}</p>}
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
          : <>{!made.unsure && "Not made: "}{made.refusal}</>}</p>)}
    </section>
  );
}
