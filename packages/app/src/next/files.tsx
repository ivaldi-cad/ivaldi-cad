// Open and save (step S3): start a design, save the one that is open, and open any other, here or from a file. Work from
// before that was never saved is offered back where it is seen at once, not only in this panel.
import { useEffect, useRef, useState } from "preact/hooks";
import { DamagedWork, SaveUnconfirmed } from "../panels/side.tsx";
import { SaveBar } from "../params.tsx";
import { draftKept } from "../rescue.ts";
import { NotRecorded } from "../shop.tsx";
import type { Ctx } from "../state.tsx";
import { saveWaits } from "../settings.ts";
import { onStillOpen, settle, stillOpen } from "../still-open.ts";
import type { Screen } from "./screen.ts";
import { pressTool, tool } from "./tools.tsx";

/** Who it is for and what it is, the same three words the old screen asks. */
function Start({ c, s }: { c: Ctx; s: Screen }) {
  const f = c.starting!;
  return <form aria-label="New design" onSubmit={(e) => { e.preventDefault(); s.began.current = true; void c.startScratch(f); }}>
    <h3>New design</h3><p>Who is it for, and what is it?</p>
    {(["customer", "job", "item"] as const).map((k, i) => <label class="fld">{k[0]!.toUpperCase() + k.slice(1)}<input ref={(el) => { if (el && !i && !el.dataset.met) { el.dataset.met = "yes"; el.focus({ preventScroll: true }); } }} value={f[k]} aria-invalid={(!!f.refusal && (f.bad === k || !f[k].trim())) || undefined} onInput={(e) => c.setStarting({ ...f, [k]: e.currentTarget.value, refusal: "", bad: undefined })} /></label>)}
    {f.refusal && <p class="warn" role="alert">{f.refusal}</p>}
    <div class="btns"><button class="go" type="submit">Start drawing</button><button type="button" onClick={() => c.setStarting(null)}>Not now</button></div>
  </form>;
}

/**
 * What is still open about the version on the screen and its job, here and on the Whole job page. A missed backup goes when a
 * later copy is made: a later record copies the whole of it again. A record nobody could confirm goes when somebody has looked.
 */
export function StillOpen({ c }: { c: Ctx }) {
  const [, looked] = useState(0);
  useEffect(() => onStillOpen(() => looked((n) => n + 1)), []);
  const saved = c.designs[c.pick]?.saved, open = stillOpen(c.base, saved), last = useRef<HTMLParagraphElement>(null);
  // Seen without looking for it: it can be long, and what Save says comes in above it and pushes it down.
  useEffect(() => last.current?.scrollIntoView({ block: "nearest" }), [JSON.stringify(open), saved, c.saving]);
  return <>{open.map((o) => <p key={o.key} ref={last} class="warn" role="alert">
    {o.kind === "backup" ? <>Backup missed: {o.why} The job record is kept on this computer, and the next save or shop run of this job copies all of it again. If that is missed too, tell Dave.</>
      : <><NotRecorded dir={o.dir} /> <button onClick={() => settle(o.key)}>I have looked</button></>}
    {!o.kept && " This browser cannot keep this notice: it goes when you close the page."}</p>)}</>;
}

export function Files({ c, s }: { c: Ctx; s: Screen }) {
  const [find, setFind] = useState("");
  const list = c.designs.map((d, i) => ({ name: d.name, i, broken: "cannotOpen" in d })).filter((d) => d.name.toLowerCase().includes(find.trim().toLowerCase()));
  if (c.starting) return <Start c={c} s={s} />;
  return <>
    <p>{c.unconfirmedSave ? "The last save is not certain." : c.changes ? `${c.changes} change${c.changes === 1 ? "" : "s"} not saved. This browser keeps ${c.changes === 1 ? "it" : "them"} until you save.` : c.designs[c.pick]?.saved ? "Saved." : "This one is not saved as a job yet."}</p>
    {/* Not only once the piece is built: the version just saved is built anew, and what Save said would go. */}
    {saveWaits(c) && <p class="warn" role="status">{saveWaits(c)}</p>}
    {c.base && <SaveBar count={c.changes} held={!!c.refused || !!saveWaits(c)} onUndo={c.undoAll} onSave={c.saveVersion} saving={c.saving} saveFor={c.saveFor} first={c.firstSave} form={c.form} setForm={c.setForm} />}
    <StillOpen c={c} />
    <div class="btns">
      <button onClick={() => pressTool(tool("new"), c, s)}>New design</button>
      <label class="btn">Open a file<input type="file" accept=".json,application/json" onChange={(e) => { const i = e.currentTarget; void c.openFile(i.files?.[0]); i.value = ""; }} /></label>
    </div>
    <label class="fld">Find a design<input value={find} onInput={(e) => setFind(e.currentTarget.value)} /></label>
    <ul class="rules">{list.map((d) => (
      <li class={d.i === c.pick ? "line on" : "line"}><button class="show" disabled={d.broken || c.saving} aria-current={d.i === c.pick ? "true" : undefined} onClick={() => { if ((d.i !== c.pick || c.outdated) && c.mayLeave()) c.setPick(d.i); }}><b>{d.name}</b></button>{d.broken && <span class="st fail">Cannot open</span>}</li>))}</ul>
    {!list.length && <p class="fine">{c.listed ? "No design by that name." : "Reading the designs."}</p>}
  </>;
}

/** Work that was never saved, from before the app closed; damaged work; and a save that was never answered. With none of them there is no card. */
export function Rescue({ c }: { c: Ctx; s: Screen }) {
  const r = c.changes === 0 ? c.rescue : null, lost = c.draftCleanupError || (c.draftUnavailable && !draftKept ? "This browser cannot keep unsaved work right now. Save is the way to keep it." : "");
  return <section class="ui rescue" role="status" aria-label="Work that was not saved">
    {c.unconfirmedSave && <SaveUnconfirmed attempt={c.unconfirmedSave} />}
    <DamagedWork c={c} />
    {r?.kind === "verified" && <><p>There are changes from before the app closed that were not saved.</p><div class="btns"><button class="go" onClick={c.restoreRescue}>Bring them back</button><button onClick={c.discardRescue}>Throw them away</button></div></>}
    {r?.kind === "unbound" && <><p>An older draft is here. Which version it belongs to cannot be told.</p><div class="btns"><button onClick={c.restoreRescue}>Look at the older draft</button></div></>}
    {lost && <p>{lost}</p>}
  </section>;
}
