// Three pages of the window on the right (step S4, piece B3): the shop files of a saved version, its approval pictures, and what
// changed between two versions. The words and the asking are both screens' own (shop-files.ts, pictures.ts, what-changed.ts).
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { makePictures, pictureAt, PICTURES, pictureWhy } from "../pictures.ts";
import { saveWaits } from "../settings.ts";
import { byKind, leftOut, makeFiles } from "../shop-files.ts";
import type { Ctx } from "../state.tsx";
import { store } from "../store.ts";
import { compareVersions, parts, unsavedName, type Version } from "../what-changed.ts";
import { about, asked, askFor, giveReason, news, others, reason, useAsked, useSeen, type Kind } from "./asked.ts";
import { StillOpen } from "./files.tsx";

const SETTLE_MS = 300; // CAD: how long the design rests before it is compared again, in milliseconds

/** Why nothing was made comes into sight by itself: on the Whole job page it is under the foot of a small tile. */
export const inSight = (e: HTMLElement | null) => e?.scrollIntoView({ block: "nearest" });
/** Asks for the shop files of the version that is open, for whom and why, here and on the Whole job page. */
export function ShopForm({ c }: { c: Ctx }) {
  const [need, setNeed] = useState(""), form = useRef<HTMLFormElement>(null), file = c.designs[c.pick]!, saved = file.saved!, at = about(file)!, why = reason(saved), now = asked("shop", at);
  const busy = !!now && !now.answer, held = !c.shopFrom || oneAtATime("shop", at);
  useEffect(() => setNeed(""), [at]);
  const go = (e: Event) => {
    e.preventDefault();
    if (busy || held) return;
    const by = c.form.by.trim(), job = c.base, lacks = [!by && "your name", !why.trim() && "why"].filter(Boolean);
    setNeed(lacks.length ? `Type ${lacks.join(" and ")} first: it goes in the job record.` : "");
    if (lacks.length) { form.current!.querySelectorAll("input")[by ? 1 : 0]!.focus(); return; }
    store("ivaldi.by", by);
    void askFor("shop", at, file.name, () => c.heard(makeFiles(file, job, by, why.trim())));
  };
  return <form ref={form} aria-label="Make shop files" onSubmit={go}>
    <label class="fld">Your name<input value={c.form.by} placeholder="DRAWN on the drawings" onInput={(e) => { const by = e.currentTarget.value; setNeed(""); c.setForm((f) => ({ ...f, by })); }} /></label>
    <label class="fld">Why<input value={why} placeholder="the reason, in a few words" onInput={(e) => { giveReason(saved, e.currentTarget.value); setNeed(""); }} /></label>
    <Make busy={busy} held={held}>{busy ? "Making them" : "Make the shop files"}</Make>
    {need && <p ref={inSight} class="warn" role="alert">{need}</p>}
  </form>;
}
/** Why there are no files: that they were not made, or that nobody knows. */
export const notMade = (made: { unsure?: true; refusal?: string }) => `${made.unsure ? "" : "Not made: "}${made.refusal}`;

/** Which saved version this is about, and what is still to be said about others. */
function About({ c, kind, saved }: { c: Ctx; kind: Kind; saved: string | undefined }) {
  return <>
    {saved && <p>For <b>{c.designs[c.pick]!.name}</b>{c.changes > 0 && ", as it was saved"}.</p>}
    {others(kind, saved).map((a) => <p class={a.answer && !a.answer.ok ? "warn" : "fine"} role="status">{news(a, saved)}</p>)}
  </>;
}
/** A button that keeps the keyboard while it waits: a disabled one would let go of it. */
const Make = ({ busy, held, children }: { busy: boolean; held: boolean; children: ComponentChildren }) => <button class="go" type="submit" aria-disabled={busy || held}>{children}</button>;
const oneAtATime = (kind: Kind, saved: string | undefined) => others(kind, saved).some((a) => !a.answer);

export function ShopFiles({ c }: { c: Ctx }) {
  useAsked();
  const saved = about(c.designs[c.pick]), now = asked("shop", saved), made = now?.answer, busy = !!now && !made;
  useSeen(now);
  // Rolled back, the names of the solids are asked of the whole piece only while somebody reads them (state.tsx: shopSolids).
  const rolled = c.rolled !== undefined;
  useEffect(() => { if (rolled && !c.shopping) c.setShopping(true); }, [rolled, c.shopping]);
  useEffect(() => () => c.setShopping(false), []);
  return <div class="ask">
    <About c={c} kind="shop" saved={saved} />
    {saved && <ShopForm c={c} />}
    {!c.shopFrom && <p class="fine">{c.shopWhy}.</p>}
    <p role="status">{busy ? "Being made. You can go on with the design." : made?.ok ? `Made: ${made.files?.length ?? 0} files, in the list below.` : ""}</p>
    {made && !made.ok && !made.recordingFailedIn && <p class="warn" role="alert">{notMade(made)}</p>}
    <StillOpen c={c} />
    {c.shopSolids.length > 0 && <p class="fine">{leftOut(c.shopSolids)}</p>}
    {made?.ok && <div class="made" role="region" aria-label="Shop results" tabIndex={0}>
      <p>Made in the data folder, in <b>{made.dir}</b>.</p>
      {!!made.notes?.length && <><h3>What to know</h3>{made.notes.map((n) => <p>{n}</p>)}</>}
      {byKind(made.files ?? []).map((k) => <section aria-label={k.name}><h3>{k.name}</h3>{k.line && <p class="fine">{k.line}</p>}
        <ul class="names">{k.files.map((f) => <li><b>{f.name}</b><span class="mono">{f.file}</span></li>)}</ul></section>)}
    </div>}
  </div>;
}

const VIEWS: Record<string, string> = { "iso-left": "From the left", front: "Front", "iso-right": "From the right", back: "Back" };
export function Pictures({ c }: { c: Ctx }) {
  useAsked();
  const file = c.designs[c.pick], saved = about(file), now = asked("pictures", saved), made = now?.answer, busy = !!now && !made, held = !c.shopFrom || oneAtATime("pictures", saved);
  useSeen(now);
  const go = (e: Event) => { e.preventDefault(); if (!busy && !held) void askFor("pictures", saved!, file!.name, () => c.heard(makePictures(file!))); };
  return <div class="ask">
    <About c={c} kind="pictures" saved={saved} />
    <p>{PICTURES}</p>
    {saved && <form aria-label="Make pictures" onSubmit={go}><Make busy={busy} held={held}>{busy ? "Making them" : "Make the pictures"}</Make></form>}
    {!c.shopFrom && <p class="fine">{pictureWhy(c.shopWhy)}.</p>}
    <p role="status">{busy ? "Being made. You can go on with the design. Closing Ivaldi stops them." : made?.ok ? "Made. Press a picture to open it in a tab of its own. Nothing is sent to anybody from here." : ""}</p>
    {made && !made.ok && <p class="warn" role="alert">Not made: {made.refusal}</p>}
    {made?.ok && <div class="shots">{made.pictures?.map((p) => <a href={pictureAt(p.file)} target="_blank" rel="noopener">
      <img src={pictureAt(p.file)} alt={`${now!.name}, ${p.view} view`} /><span>{VIEWS[p.view] ?? p.view}</span></a>)}</div>}
  </div>;
}

const NOW = "now";
/** The two versions picked, by the design that was open: another one starts with its own. */
let picked: { of: string; from: string; to: string } | null = null;

export function WhatChanged({ c }: { c: Ctx }) {
  const [, again] = useState(0), [said, setSaid] = useState<(Awaited<ReturnType<typeof compareVersions>> & { a: unknown; b: unknown }) | null>(null);
  const open = c.designs[c.pick], me = c.versions.findIndex((v) => v.i === c.pick), id = (i: number) => c.designs[i]!.saved ?? c.designs[i]!.name;
  const all = c.versions.map((v) => ({ id: id(v.i), label: v.i === c.pick ? `${v.version}, open` : v.version, name: c.designs[v.i]!.name, design: c.designs[v.i]!.design as unknown, file: c.designs[v.i] }));
  if (c.changes) all.push({ id: NOW, label: "Not saved yet", name: unsavedName(open!.name, c.changes), design: c.shownDesign, file: open });
  const of = open ? id(c.pick) : "", mine = picked?.of === of ? picked : null;
  // At first the open version and what was changed on it, or else the version before it and itself.
  const at = (want: string | undefined, i: number) => all.find((v) => v.id === want) ?? all[i];
  const from = at(mine?.from, c.changes ? me : Math.max(0, me - 1)), to = at(mine?.to, c.changes ? all.length - 1 : Math.max(1, me)), a = from?.design, b = to?.design;
  useEffect(() => {
    if (!from || !to || from === to) return;
    let live = true;
    const ask = async () => { const got = await c.heard(compareVersions(from as Version, to as Version)); if (live) setSaid({ ...got, a, b }); };
    const timer = setTimeout(() => void ask(), SETTLE_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [a, b]);
  if (all.length < 2 || !from || !to) return <p>There is no version before this one, and nothing has changed yet.</p>;
  const choose = (part: { from?: string; to?: string }) => { picked = { of, from: from.id, to: to.id, ...part }; again((n) => n + 1); };
  const list = (label: string, now: string, put: (id: string) => void) => <label class="fld">{label}<select aria-label={label} value={now} onChange={(e) => put(e.currentTarget.value)}>{all.map((v) => <option value={v.id}>{v.label}</option>)}</select></label>;
  const shown = said && said.a === a && said.b === b ? said : null, waits = to.id === NOW || from.id === NOW ? saveWaits(c) : "";
  return <div class="ask">
    <div class="two">{list("From", from.id, (from) => choose({ from }))}{list("To", to.id, (to) => choose({ to }))}</div>
    {waits && <p class="warn">{waits}</p>}
    {from === to ? <p>Pick two different versions.</p> : <div role="region" aria-label="The changes" aria-busy={!shown} tabIndex={0}>
      <p class="sr" role="status">{shown?.ok ? `From ${shown.from} to ${shown.to}` : ""}</p>
      {!shown ? <p class="fine">Comparing them.</p> : !shown.ok ? <p class="warn" role="alert">{shown.text}</p> : parts(shown.text).map((x) => (x.lines.length
        ? <section><h3>{x.head.replace(/:$/, "")}</h3><ul class="names">{x.lines.map((l) => <li>{l}</li>)}</ul></section> : <p>{x.head}</p>))}
    </div>}
  </div>;
}
