// The locks of a sketch, on one small card (step S4, piece A6): what is picked in the drawing, the kinds of lock that fit it,
// and the locks that are on it, each with a button to take it off. What a lock says and holds is core sketch.ts and sketching.ts.
import { useMemo, useState } from "preact/hooks";
import { Refusal } from "@gerarden-cad/core/design";
import { LOCK_KINDS, lockWords, neverHolds, type DrawnSketch, type LockKind, type SketchLock } from "@gerarden-cad/core/sketch";
import { addLock, removeLock } from "@gerarden-cad/core/sketch-tools";
import { decimal } from "@gerarden-cad/core/units";
import { readAmount } from "../solids/rules.ts";
import { lockOn, measured, oldArcs } from "../sketching.ts";
import type { Ctx } from "../state.tsx";
import { change, onMarks, sizeKey, toggleLocks, tryTo } from "./draw.tsx";
import "./make.css";
import { Size } from "./marks.tsx";
import { Pane } from "./panes.tsx";
import type { Screen } from "./screen.ts";
import { ends, LEAST, tidy, withSize } from "./shapes.ts";
import { exactSize, notSize, readSize } from "./size.ts";

/** Each kind of lock by the word its own sentence uses (core, lockWords). */
export const KINDS: Record<LockKind, string> = { horizontal: "Level", vertical: "Plumb", fixed: "Fixed", coincident: "Together", on: "On", parallel: "Parallel", square: "Square", equal: "Equal", tangent: "Tangent", symmetric: "Symmetric", midpoint: "Middle", size: "Size", distance: "Distance", across: "Across", up: "Up", angle: "Angle" };
const SIZED: readonly LockKind[] = ["size", "distance", "across", "up", "angle"];
const HALF_TURN = 180, RIGHT = 90; // CAD: degrees

const orders = (ids: string[]): string[][] => (ids.length < 2 ? [ids] : ids.flatMap((id, i) => orders(ids.toSpliced(i, 1)).map((rest) => [id, ...rest])));
/** What a lock holds, by its ids, and its kind. */
export const lockIds = (l: SketchLock): string[] => LOCK_KINDS.flatMap((kind) => l[kind] ?? []);
const kindOf = (l: SketchLock) => LOCK_KINDS.find((kind) => l[kind] !== undefined)!;
/** The way a line runs, in degrees. */
const runs = (s: DrawnSketch, id: string) => { const [a, b] = ends(s, id).map((p) => s.points[p]!); return Math.atan2(b![1] - a![1], b![0] - a![0]) * HALF_TURN / Math.PI; };
/** How big the size of a new lock is as the drawing stands. */
function stands(s: DrawnSketch, kind: LockKind, ids: string[]): number {
  const [a, b] = ids.map((id) => s.points[id]);
  if (kind === "angle") return tidy(((runs(s, ids[1]!) - runs(s, ids[0]!)) % (2 * HALF_TURN) + 2 * HALF_TURN) % (2 * HALF_TURN));
  if (kind === "across" || kind === "up") return tidy(b![kind === "up" ? 1 : 0]! - a![kind === "up" ? 1 : 0]!);
  if (kind === "distance" && !b) { const [p, q] = ends(s, ids[1]!).map((p) => s.points[p]!); return tidy(Math.abs((q![0] - p![0]) * (a![1] - p![1]) - (q![1] - p![1]) * (a![0] - p![0])) / Math.hypot(q![0] - p![0], q![1] - p![1])); }
  return tidy(measured(s, ids)!);
}
/** The kinds of lock that what is picked can take, each with its things in the order it names them: asked of the design's own rules, on a page with these things alone. */
export function fits(s: DrawnSketch, picked: string[]): { kind: LockKind; ids: string[] }[] {
  if (!picked.length) return [];
  const items = Object.fromEntries(picked.flatMap((id) => (s.items[id] ? [[id, s.items[id]!]] : []))), points = Object.fromEntries([...picked, ...Object.keys(items).flatMap((id) => ends(s, id))].flatMap((id) => (s.points[id] ? [[id, s.points[id]!]] : [])));
  const page = { ...s, points, items, locks: {} };
  return LOCK_KINDS.flatMap((kind) => {
    const ids = orders(picked).find((ids) => {
      const lock = lockOn(kind, ids, SIZED.includes(kind) ? 1 : undefined);
      if ([lock[kind]!].flat().length !== ids.length || neverHolds(lock, s.items)) return false;
      try { addLock(page, lock); } catch (e) { if (!(e instanceof Refusal)) throw e; return false; }
      return kind !== "angle" || stands(s, kind, ids) < HALF_TURN; // the solver counts an angle one way round, from the first line to the second
    });
    return ids ? [{ kind, ids }] : [];
  });
}
/** The lock of this kind that is on the same things already. */
const already = (s: DrawnSketch, kind: LockKind, ids: string[]) => Object.entries(s.locks ?? {}).find(([, l]) => l[kind] !== undefined && [l[kind]!].flat().toSorted().join() === ids.toSorted().join() && (!["across", "up", "angle"].includes(kind) || [l[kind]!].flat().join() === ids.join()))?.[0];
function withLock(s: DrawnSketch, kind: LockKind, ids: string[], value?: number): DrawnSketch {
  if (kind === "size") return withSize(s, ids[0]!, value!);
  const was = already(s, kind, ids);
  return was ? { ...s, locks: { ...s.locks, [was]: { ...s.locks![was]!, value } } } : addLock(s, lockOn(kind, ids, value)).sketch;
}

export function Locks({ c, s, k, picked, bad, see }: { c: Ctx; s: Screen; k: DrawnSketch; picked: string[]; bad: string[]; see: (ids: string[]) => void }) {
  const [asked, setAsked] = useState<{ kind: LockKind; of: string } | null>(null), [text, setText] = useState<string>();
  const all = useMemo(() => fits(k, picked), [k, picked.join()]), notes = oldArcs(k, (c.savedDrawn as { kind: string; name: string }[]).find((d) => d.kind === "sketch" && d.name === k.name) as DrawnSketch | undefined);
  // A kind that was chosen for other things is not carried over to these.
  const kind = asked?.of === picked.join() ? all.find((f) => f.kind === asked.kind) : undefined, was = kind && already(k, kind.kind, kind.ids);
  const degrees = kind?.kind === "angle", read = degrees ? readAmount : readSize, n = text === undefined ? undefined : read(text);
  const signed = kind?.kind === "across" || kind?.kind === "up", wrong = n === null || (n !== undefined && (degrees ? n < LEAST || n >= HALF_TURN : !signed && n <= 0));
  const of = sizeKey(k.name, "lock");
  const put = (f: { kind: LockKind; ids: string[] }, value?: number) => {
    const lock = lockOn(f.kind, f.ids, value);
    tryTo(s, () => { change(c, s, k, { of, what: lockWords(lock), needs: f.ids, make: (k) => withLock(k, f.kind, f.ids, value) }); setAsked(null); setText(undefined); c.focusLater(onMarks); });
  };
  const choose = (f: { kind: LockKind; ids: string[] }) => { if (!SIZED.includes(f.kind)) return put(f); setAsked(kind?.kind === f.kind ? null : { kind: f.kind, of: picked.join() }); setText(undefined); };
  const now = kind ? was ? k.locks![was]!.value! : stands(k, kind.kind, kind.ids) || (degrees ? RIGHT : 0) : 0;
  const keep = () => {
    const word = KINDS[kind!.kind];
    if (wrong) return s.say(degrees ? `${word}: type degrees above 0 and under ${HALF_TURN}.` : `${word}: ${notSize(text!)}`, true, of);
    if (!signed && !(n ?? now)) return s.say(`${word}: they are in the same place now. Type a size above 0.`, true, of);
    if (!signed && n && n < LEAST) return s.say(`${word}: ${text} is too small to draw.`, true, of);
    put(kind!, n ?? now);
  };
  const on = Object.entries(k.locks ?? {}).filter(([, l]) => !picked.length || lockIds(l).some((id) => picked.includes(id))).sort(([a], [b]) => Number(bad.includes(b)) - Number(bad.includes(a)));
  const off = (id: string, l: SketchLock) => { see([]); change(c, s, k, { of, what: `Without "${lockWords(l)}"`, needs: [], stays: true, make: (k) => (k.locks?.[id] ? removeLock(k, id) : k) }); c.focusLater(() => document.querySelector<HTMLElement>(".locklist button") ?? onMarks()); };
  return <Pane s={s} id="plate" name={`Locks of ${k.name}`} label="Locks" onClose={() => toggleLocks(s)}>
    <div class="body plating">
      {notes.map((o) => <p class="stay" role="status" data-old-arc={o.arc}>{o.says}</p>)}
      <p class="fine" data-picked>{picked.length ? `Picked: ${picked.join(", ")}` : "Pick what a lock is on in the drawing: points and lines, three at most."}</p>
      {all.length > 0 && <div class="kinds" role="group" aria-label="Kinds of lock">{all.map((f) => { const has = already(k, f.kind, f.ids), sized = SIZED.includes(f.kind); return <button class="tog" disabled={!!has && !sized} title={has ? `${lockWords(k.locks![has]!)} already` : lockWords(lockOn(f.kind, f.ids, sized ? stands(k, f.kind, f.ids) : undefined))} aria-pressed={sized ? kind?.kind === f.kind : undefined} onClick={() => choose(f)}>{KINDS[f.kind]}</button>; })}</div>}
      {picked.length > 0 && !all.length && <p class="fine" role="status">No lock fits these together. Click one again to let go of it.</p>}
      {kind && <div class="prow"><span>{KINDS[kind.kind]}</span><Size key={kind.kind} label={`${KINDS[kind.kind]} of the lock`} value={degrees ? decimal(now) : exactSize(now)} text={text} first bad={wrong} onText={setText} onKeep={keep} /><button class="tog" onClick={keep}>{was ? "Change it" : "Lock it"}</button></div>}
      <ul class="locklist" aria-label={picked.length ? "Locks on what is picked" : "All locks"}>{on.map(([id, l]) => <li key={id} data-lock={id} data-kind={kindOf(l)} class={bad.includes(id) ? "fights" : ""} onPointerEnter={() => see(lockIds(l))} onPointerLeave={() => see([])}>
        <span>{lockWords(l)}{bad.includes(id) && <b> fights</b>}</span><button aria-label={`Take off: ${lockWords(l)}`} onFocus={() => see(lockIds(l))} onBlur={() => see([])} onClick={() => off(id, l)}>Take off</button></li>)}</ul>
      {!on.length && <p class="fine">{picked.length ? "No lock is on this yet." : "This sketch has no locks yet."}</p>}
    </div>
  </Pane>;
}
