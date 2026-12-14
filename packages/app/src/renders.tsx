// UI step 4 (PLAN.md, "UI direction: Fusion-familiar"): the Render button's panel. A saved version's approval pictures
// are rendered in Blender on this computer by the code "ivaldi render" runs (one Blender at a time: a render waits its
// turn), into the data folder's renders folder, and shown here as they come back.
import { useState } from "preact/hooks";
import { ask } from "./words.ts";

interface Picture { view: string; file: string; width: number; height: number; seconds: number }
interface Rendered { ok: boolean; pictures?: Picture[]; refusal?: string }

export function RenderPanel({ saved, name, onClose }: { saved: string; name: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Rendered | null>(null);
  const go = async () => {
    setBusy(true);
    setDone(null);
    // A server that is off, or answers with a page of markup, is said in plain words (QA M19, final review).
    try { setDone(await ask<Rendered>("/api/render", { saved })); } finally { setBusy(false); }
  };
  return (
    <section class="changes renders" aria-label="Renders">
      <header><span>Approval renders of {name}</span><button onClick={onClose}>Close</button></header>
      <div class="ask">
        <span>Four views (iso left, front, iso right, back) in Blender, as the approval set. This takes a few minutes, and waits if another render is going.</span>
        <button class="on" disabled={busy} onClick={() => void go()}>{busy ? "Rendering in Blender..." : "Render them"}</button>
      </div>
      {done && (done.ok
        ? <div class="pictures">{(done.pictures ?? []).map((p) => (
            <figure><a href={`/api/picture?f=${encodeURIComponent(p.file)}`} target="_blank" rel="noopener">
              <img src={`/api/picture?f=${encodeURIComponent(p.file)}`} alt={`${name}, ${p.view} view`} /></a>
              <figcaption>{p.view}</figcaption></figure>))}</div>
        : <p class="refusal" role="alert">Not rendered: {done.refusal}</p>)}
    </section>
  );
}
