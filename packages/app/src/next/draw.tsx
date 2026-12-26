// What the drawing tools do to the design (step S3): start a sketch on a plane or a face, change it through the solver, pull
// it up, drill a hole, open a step again and let go. Every change goes into the design's own list of steps, by name, as it
// is at that moment, so an answer that comes late never brings an old list back (E48). The boxes on the screen are in
// sketch.tsx and tool.tsx. It is a .tsx, as tools.tsx is, because it takes from
// screen files, which only a browser or the build can load.
import type { Drawn, DrawnExtrude, DrawnHoleStep, DrawnPlate, DrawnRevolve, DrawnShell, DrawnStep } from "@gerarden-cad/core/drawn";
import { isFromSketch, planeFrame, type SketchPlane } from "@gerarden-cad/core/drawn";
import { Refusal } from "@gerarden-cad/core/design";
import { checkSketch, type DrawnSketch } from "@gerarden-cad/core/sketch";
import { sketchOnFace } from "@gerarden-cad/core/sketch-face";
import { addLock, newSketch } from "@gerarden-cad/core/sketch-tools";
import { decimal } from "@gerarden-cad/core/units";
import { needs } from "@gerarden-cad/core/words/tools";
import { differs, editor, sizedStep } from "../editing.ts";
import { newFrame } from "../member.ts";
import { changed, isWood, noRepeat, patternHeld, putOnFace, SAY, type Cut, type PickedOn } from "../plate.ts";
import { fightingOn, nextSketchName, oldArcs, solve, type Solved } from "../sketching.ts";
import { applyPreview, hasCircles, isBoxStep, EDGE_AXES, isNewPart, isSolid, newCombine, newEdges, newShell, NO_SHELL_TARGET, noResult, placeBefore, profilesOf, rowDirections, rowFields, shellTargets, solidLabel, solidResult, withRow, type ReplayStep, type SolidStep } from "../solids/rules.ts";
import type { Ctx } from "../state.tsx";
import type { FaceHit, View } from "../viewer.ts";
import { at3, onFlat, type Flat, type P2, type P3 } from "./page.ts";
import { EMPTY, type How, type Live, type Screen } from "./screen.ts";
import { hangsWith, looseLocks, outlines, withPoint, withShape, without, type Shape } from "./shapes.ts";
import { showSize, showThick } from "./size.ts";
import type { OldPlace } from "./switch.ts";

export type Pull = ReplayStep;
/** Where a sketch goes: its plane, its zero, and whether out is toward whoever looks at that plane. */
export interface On { plane: SketchPlane; at: P3; toward?: boolean | undefined }
export const PLANES: { name: string; on: On }[] = [
  { name: "Ground", on: { plane: "top", at: [0, 0, 0], toward: true } }, { name: "Front", on: { plane: "front", at: [0, 0, 0], toward: true } }, { name: "Right", on: { plane: "side", at: [0, 0, 0], toward: true } },
];
const PAGE = { least: 6, share: 0.8 }; // CAD: a plane is shown at least 6 inches wide, or most of the piece's longest side
/** How wide the planes to draw on are shown, in inches. */
export function planeSpan(c: Ctx): number { const b = c.viewer.current?.bounds(); return Math.max(PAGE.least, ...(b ? [0, 1, 2].map((i) => (b[2 * i + 1]! - b[2 * i]!) * PAGE.share) : [])); }

/** Which way the corner view stands from zero, along X and Y: the three planes reach that way, so they stand before the piece. */
export const nearer = (c: Ctx) => (c.model?.side === "front" ? -1 : 1);

export const steps = (c: Ctx) => c.drawn as DrawnStep[];
/** How far an extrude goes, in inches: its distance can be a named size or a sum with one. NaN: nothing says what that name is. */
export const distanceOf = (c: Ctx, d: DrawnExtrude): number => { const n: unknown = typeof d.distance === "number" ? d.distance : sizedStep(d, c.resolveDrawing)?.distance; return typeof n === "number" ? n : NaN; };
/** The same as it is read; a name that nothing explains stays as it was typed. */
export const thickOf = (c: Ctx, d: DrawnExtrude): string => { const n = distanceOf(c, d); return Number.isFinite(n) ? showThick(n) : String(d.distance); };
export const sketchOf = (c: Ctx, name: string) => c.sketches.find((k) => k.name === name);
/** A sketch's page in the model, and the way that points at whoever looks at its plane. */
export function flat(k: On): Flat & { n: P3 } {
  const { x: [a, b, c], y: [d, e, f] } = planeFrame(k.plane, k.at, 0);
  return { o: k.at, u: [a, b, c], v: [d, e, f], n: [b * f - c * e, c * d - a * f, a * e - b * d] };
}
/** The way out of what the sketch is drawn on, as an extrude says it, and the way in. */
export const outOf = (k: DrawnSketch) => (k.toward ? "toward" : "away") as "toward" | "away";
export const into = (k: DrawnSketch) => (k.toward ? "away" : "toward") as "toward" | "away";
export const usersOf = (c: Ctx, name: string) => steps(c).filter((d) => ("sketch" in d && d.sketch === name) || ("into" in d && d.into === name) || ("tool" in d && d.tool === name) || ("plate" in d && d.plate === name));

/** Puts a sketch in the place of the one of its name, or takes it out (null). */
function swap(c: Ctx, name: string, now: DrawnSketch | null, group?: object): void {
  c.setDrawnDraft((cur) => {
    const list = (cur ?? c.savedDrawn) as DrawnStep[], i = list.findIndex((d) => d.kind === "sketch" && d.name === name);
    // The same sketch again is no change: the modeller is asked once about a design, and would not know the copy as its own.
    if (i < 0 || JSON.stringify(list[i]) === JSON.stringify(now)) return cur;
    return (now ? list.with(i, now) : list.toSpliced(i, 1)) as Drawn[];
  }, c.preview?.kind === "hole" ? "editing " + c.preview.name : undefined, group);
}
/** A new step goes in at the timeline's marker, or at the end. */
const add = (c: Ctx, step: DrawnStep, group?: object) => c.setDrawnDraft(steps(c).toSpliced(c.rolled ?? c.drawn.length, 0, step) as Drawn[], undefined, group);
const stepName = (c: Ctx, word: string) => { let n = 1; while (steps(c).some((d) => d.name.toLowerCase() === `${word} ${n}`.toLowerCase())) n++; return `${word} ${n}`; };

/** One question to the solver. An answer that the design could not hold, such as a point a mile off, is a refusal in the same words as anywhere (E40). */
async function solved(...q: Parameters<typeof solve>): Promise<Solved | string> {
  const a = await solve(...q);
  try { if (typeof a !== "string" && a.status === "solved") checkSketch(`"${a.sketch.name}"`, a.sketch as unknown as Record<string, unknown>); return a; } catch (e) { if (!(e instanceof Refusal)) throw e; return e.message; }
}
/** What a refusal is about: a box of a sketch by its key. Of the sketch as a whole it is the name alone. */
export const sizeKey = (sketch: string, box = "") => `${sketch}\n${box}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The changes of a sketch that the solver has not answered for, oldest first: each was made on the one before. */
function waits({ c, owed }: Live, name: string): DrawnSketch[] {
  const line: DrawnSketch[] = [];
  for (let k = sketchOf(c, name), o; k && k !== line[0] && (o = owed.get(k)) && !o.done; k = o.was) line.unshift(k);
  return line;
}
/** The sketch a change was made on, as the solver left it. */
const base = ({ owed }: Live, { was }: { was: DrawnSketch }) => owed.get(was)?.done ?? was;
/**
 * The change to ask about next, and the sketch it is asked on: the oldest one that has no answer yet, or the newest. A size typed
 * again in the same box since is passed over: nobody asks about it until Undo comes back to it, so it holds nothing up.
 */
function due(live: Live, name: string) {
  const line = waits(live, name), all = line.map((k) => live.owed.get(k)!);
  let on = all[0] && base(live, all[0]);
  for (const [i, o] of all.entries()) {
    if (o.typed && all.some((x, j) => j > i && x.typed === o.typed)) continue;
    if (i === all.length - 1 || o.part?.on !== on) return { k: line[i]!, on: on!, i, all };
    on = o.part!.made;
  }
}
/**
 * A sketch changed by hand or by a typed size. It shows at once and waits for the solver (settle). What was said of that size
 * goes now, not when the answer comes: that may be after a refusal nobody has read yet (step S12).
 */
export function change(c: Ctx, s: Screen, was: DrawnSketch, how: How): DrawnSketch {
  if (s.live.pull?.name === was.name) was = land(s, s.live.pull) ?? was; // what was done first is done first
  const now = how.make(was);
  s.hush((of) => !!of && of !== how.of && of !== was.name);
  if (same(now, was)) return was;
  // The empty sketch and its first shape are one change. A solver correction belongs to the same gesture.
  const group = Object.keys(was.items).length ? {} : was;
  s.live.owed.set(now, { ...how, was, group });
  swap(c, now.name, now, group);
  return now;
}
/**
 * Asks the solver for every sketch that waits, the oldest change of each first, each time the design, the tool in hand or a save
 * has changed (frame.tsx). A question about anything else by now is dropped: it was undone, its sketch is gone, or another design
 * or version is open (E48). When its size was only typed again, the request is left to end by itself. shortcut: that keeps one of the
 * browser's six lines to the server until then, drop it too when the solver gets slow. A save under way has its own answer. shown: false on the old screen, which asks about the sketch that is open there by itself.
 */
export function settle(s: Screen, shown = true): void {
  const { live } = s, { c, doing, owed, out } = live;
  live.s = s;
  if (c.saving) return;
  for (const [name, { k, on, stop }] of out) {
    const now = due(live, name);
    if (now?.k === k && now.on === on) continue;
    out.delete(name);
    if (!waits(live, name).includes(k)) stop.abort();
  }
  for (const k of c.sketches) {
    const { name } = k;
    // Just opened, or another one now, by "Undo changes": what is loose in it has not been asked yet.
    if (shown && doing?.kind === "sketch" && doing.name === name && s.good.current !== k && !waits(live, name).length) owed.set(k, { of: name, what: name, needs: [], make: () => k, was: k, group: {} });
    const now = due(live, name), stop = new AbortController();
    if (now && !out.has(name)) { out.set(name, { ...now, stop }); void answer(live, now, stop); }
  }
}
/**
 * The solver moves what has to move. An answer about a change with newer ones on top is only kept, for the question about the next
 * (part): the history stays as it was typed, one Undo for each, and the newest change alone takes its answer over. A size that
 * fights the others falls out alone, with those it took the place of, and what was changed since is done again without it.
 */
async function answer(live: Live, { k, on, i }: NonNullable<ReturnType<typeof due>>, stop: AbortController): Promise<void> {
  const { name } = k, { owed, out } = live, o = owed.get(k)!;
  let asked = k;
  if (o.pull) asked = on; else if (i) try { asked = o.make(on); } catch (e) { if (!(e instanceof Refusal)) throw e; } // as it stands, then
  const a = (o.pull?.on === on && await o.pull.rest) || await solved(asked, o.pull && { point: o.pull.point, to: o.pull.to }, stop);
  if (out.get(name)?.stop !== stop) return; // dropped
  out.delete(name);
  const now = due(live, name), { c } = live, s = live.s!;
  if (now?.k === k && now.on === on && !c.saving) {
    const { all } = now, wrong = typeof a !== "string" && a.status !== "solved" ? a : null, fits = typeof a !== "string" && (!wrong || o.stays || o.was === k) ? a : null;
    const red = (of: DrawnSketch, back: boolean) => (wrong ? { ids: wrong.fights, on: fightingOn(asked, wrong.fights), of, back } : undefined);
    if (fits) o.pull?.said(fits.sketch);
    if (fits && i < all.length - 1) o.part = { on, made: fits.sketch };
    else if (fits) {
      // A sketch that was only opened stays as its file has it: an old arc goes to its size with the first change, not before (sketching.ts, oldArcs).
      swap(c, name, o.done = o.was === k || same(fits.sketch, k) ? k : fits.sketch, o.group);
      if (live.doing?.kind === "sketch" && live.doing.name === name) s.good.current = o.done;
      const fights = red(o.done, false);
      s.setDoing((d) => (d?.kind === "sketch" && d.name === name ? { ...d, dof: fits.dof, loose: fits.loose, fights, locks: d.locks || (!!fights?.ids.length && !d.shape) } : d));
      if (wrong) s.say(`${o.what}: ${wrong.message}`, true, o.of);
    } else {
      const gone = all.filter((x, j) => x === o || (j < i && o.typed && x.typed === o.typed)), later = all.slice(all.indexOf(gone[0]!));
      let at = on;
      for (const n of later.toReversed()) swap(c, name, at = base(live, n), n.group); // off the history, newest first
      o.done = at;
      for (const n of later) if (!gone.includes(n)) tryTo(s, () => {
        const now = n.needs.every((id) => at.items[id] ?? at.points[id]) ? n.make(at) : at;
        if (same(now, at)) return;
        owed.set(now, { ...n, was: at });
        swap(c, name, at = now, n.group);
      });
      if (live.doing?.kind === "sketch" && live.doing.name === name) s.good.current = on;
      const fights = red(at, true);
      s.setDoing((d) => (d?.kind === "sketch" && d.name === name ? { ...d, fights } : d));
      s.say(`${o.what}${o.was === k ? ":" : typeof a === "string" ? " was taken back." : " does not fit the others, so it was taken back."} ${typeof a === "string" ? a : a.message}`, true, o.of);
    }
  }
  await null; // the page is drawn again by then, so live.c is the design as it is now
  settle(live.s!);
}
/**
 * A point in the hand: of which sketch, the sketch it was taken in (was), as the solver left it since (now), where it goes next
 * (to), and the solver's work on it. The drawing alone shows it on its way (show); the design takes it once, when it is let go
 * of (land), so a move costs no more than the drawing. design: the one it was begun in, as another can hold the very same sketch. over: nothing more comes of it here.
 */
export interface Grab { name: string; point: string; design?: object; typed?: boolean; show?: (now: Solved | null) => void; to?: P2 | undefined; asked?: P2 | undefined; was?: DrawnSketch; now?: Solved; busy?: boolean; rest?: Promise<Solved | string | null>; over?: boolean }
/** Pulls a point, and the sketch follows as far as its locks let it. One question at a time: the last place the hand reached is asked for when the one before is back. */
export function pull(s: Screen, g: Grab, to: P2): void {
  g.to = to;
  g.design ??= s.live.design;
  s.live.pull = g;
  if (!g.busy) g.rest = follow(s, g);
}
/** Gives back the last answer; null when it was let go of before the sizes that were typed first had theirs. */
async function follow(s: Screen, g: Grab): Promise<Solved | string | null> {
  const { live } = s;
  let a: Solved | string | null = null;
  g.busy = true;
  while (!g.was && waits(live, g.name).length) { if (g.over) return null; await new Promise((r) => setTimeout(r, 20)); } // CAD: milliseconds; a size that was just typed comes first
  if (g.design !== live.design) return null;
  g.was ??= sketchOf(live.c, g.name);
  while (g.was && g.to) {
    const from = g.now?.sketch ?? g.was;
    g.asked = g.to; g.to = undefined;
    a = await solved(from, { point: g.point, to: g.asked });
    if (typeof a === "string" || a.status !== "solved") { if (!g.over) s.say(`${g.name}: ${typeof a === "string" ? a : a.message}`, true, g.name); g.to = undefined; break; }
    g.now = a;
    if (!g.over) g.show?.(a);
  }
  g.asked = undefined;
  g.busy = false;
  return a;
}
/** Lets go of the pull, and the sketch is as it was before it. */
export function drop(s: Screen, g: Grab): void {
  g.over = true; g.to = undefined; s.live.pull = null;
  g.show?.(null);
}
/**
 * The pull is let go of: the design takes it, in one step of Undo, and gives back the sketch as it is then. When its last answer
 * is still on its way, it waits in the line of changes like a typed size (settle), so what is done next comes after it.
 */
export function land(s: Screen, g: Grab): DrawnSketch | undefined {
  const { live } = s, { name, point } = g, cur = sketchOf(live.c, name), to = g.to ?? g.asked, last = g.now;
  if (g.over) return cur;
  g.over = true; live.pull = null;
  g.show?.(null);
  if (g.design !== live.design || !cur || (g.was && !same(cur, g.was))) { // another design, or undone since (E48)
    if (to || last) s.say(`The pull of ${point} in ${name} was not kept: that sketch is not open as it was any more.`, true);
    return cur;
  }
  const said = (made: DrawnSketch) => {
    const [a, b] = [cur.points[point]!, made.points[point]!];
    if (same(a, b)) s.say(`${point} is held by its locks, so it stays where it is.`);
    else if (g.typed && Math.hypot(b[0] - to![0], b[1] - to![1]) > NEAR) s.say(`${point} is held by its locks, so it went as far as they let it: ${showSize(b[0])}, ${showSize(b[1])}.`);
  };
  if (to) {
    const at = (k: DrawnSketch) => withPoint(k, point, to), now = at(last?.sketch ?? cur);
    if (same(now, cur)) return cur;
    live.owed.set(now, { of: name, what: `Pulling ${point}`, needs: [point], make: at, was: cur, group: {}, pull: { point, to, on: cur, rest: g.rest!, said } });
    swap(live.c, name, now, live.owed.get(now)!.group);
    return now;
  }
  if (!last) return cur;
  said(last.sketch);
  if (same(last.sketch, cur)) return cur;
  s.good.current = last.sketch;
  swap(live.c, name, last.sketch, {});
  s.setDoing((d) => (d?.kind === "sketch" && d.name === name ? { ...d, dof: last.dof, loose: last.loose } : d));
  return last.sketch;
}
/** A change that a rule of the sketch itself refuses says so, and changes nothing. */
export function tryTo(s: Screen, make: () => void): void {
  try { make(); } catch (e) { if (!(e instanceof Refusal)) throw e; s.say(e.message, true); }
}

/** Every size that is still loose is fixed as it stands. shortcut: one question to the solver for each, ask once for all when a sketch has hundreds. */
export async function fixSizes(c: Ctx, s: Screen): Promise<void> {
  if (s.doing?.kind !== "sketch") return;
  const { name } = s.doing, turn = ++s.asked.current;
  if (s.live.pull) { land(s, s.live.pull); await null; }
  s.hush((of) => !!of && of !== name);
  while (s.live.out.has(name)) await new Promise((r) => setTimeout(r, 50)); // CAD: milliseconds; the sizes just typed come first
  const k = sketchOf(s.live.c, name);
  // Null when the answer came too late: this was asked again, or k is not what the design holds any more (E48).
  const ask = async (q: DrawnSketch) => { const a = await solved(q); return turn === s.asked.current && sketchOf(s.live.c, name) === k ? a : null; };
  const first = k && await ask(k);
  if (!first) return;
  if (typeof first === "string" || first.status !== "solved") return s.say(`${name}: ${typeof first === "string" ? first : first.message}`, true, name);
  let now = first.sketch, dof = first.dof ?? 0, n = 0;
  for (const lock of looseLocks(now)) {
    if (!dof) break;
    const a = await ask(addLock(now, lock).sketch);
    if (!a) return;
    if (typeof a !== "string" && a.status === "solved" && (a.dof ?? dof) < dof) { now = a.sketch; dof = a.dof!; n++; }
  }
  if (!same(now, k)) { s.good.current = now; swap(c, name, now); }
  s.setDoing((d) => (d?.kind === "sketch" && d.name === name ? { ...d, dof, loose: [] } : d));
  s.say(!n ? "Every size is set already." : dof ? `${n} fixed. ${dof} can still move.` : "Every size is set, as it stands.", false, name);
}

const BLANK: [P2, P2] = [[-3, -2], [9, 6]]; // CAD: the part of an empty page that is looked at, in inches
/** Looks straight at a sketch, from outside what it is drawn on. */
export function lookAt(c: Ctx, k: On & Partial<DrawnSketch>): void {
  const v = c.viewer.current, piece = v?.bounds(), page = flat(k), drawn = k.items ? outlines(k as DrawnSketch).flatMap((o) => o.pts) : [];
  const places = [...(piece ? [[piece[0], piece[2], piece[4]], [piece[1], piece[3], piece[5]]] : []), ...(piece && drawn.length ? drawn : drawn.length ? [...drawn] : piece ? [] : BLANK).map((p) => at3(page, p))]; // CAD: a box is x0 x1 y0 y1 z0 z1
  const box = [0, 1, 2].flatMap((i) => [Math.min(...places.map((p) => p[i]!)), Math.max(...places.map((p) => p[i]!))]);
  // Drawn on the far side of a part, it is seen from there: from its own plane's side the part would stand before it.
  const i = page.n.findIndex(Boolean), hidden = !k.toward && c.solids.some((p) => { const b = v?.bounds(p.id); return b && Math.abs(b[2 * i + (page.n[i]! > 0 ? 0 : 1)]! - k.at[i]!) < NEAR; });
  const [front, back] = ({ top: ["top", "bottom"], front: ["front", "back"], side: ["right", "left"] } as const)[k.plane];
  v?.view((hidden ? back : front) as View, box as never);
}
const NEAR = 1e-3; // CAD: inches a face may stand off a plane and still be on it

export function startSketch(c: Ctx, s: Screen, on: On, shape: Shape | null): void {
  const k = newSketch(nextSketchName(c.drawn.map((d) => d.name)), on.plane, on.at, on.toward);
  s.asked.current++; s.good.current = k;
  c.setTab("part"); // the old screen's own sketch panel asks the solver too, and two of them would answer each other
  add(c, k, k);
  open(c, s, k, shape, true);
}
function open(c: Ctx, s: Screen, k: DrawnSketch, shape: Shape | null, fresh: boolean): void {
  c.setSelected(null); s.pick({});
  s.live.hand = EMPTY;
  s.set({ row: "Sketch" });
  // What an older version drew at half its size is said before anything of it can move.
  const saved = (c.savedDrawn as DrawnStep[]).find((d): d is DrawnSketch => d.kind === "sketch" && d.name === k.name);
  s.setDoing({ kind: "sketch", name: k.name, shape, dof: fresh ? 0 : null, loose: [], fresh, locks: oldArcs(k, saved).length > 0 });
  s.hush((of) => !!of?.startsWith(sizeKey(k.name)));
  lookAt(c, k);
}
/** The drawing, for a hand on the keys: the button that steps through its points and lines (sketch.tsx, Marks). */
export const onMarks = () => document.querySelector<HTMLElement>(".floats .mark button");
/** Opens the card of the locks of the sketch that is open, with the hand on the drawing, or closes it. */
export function toggleLocks(s: Screen): void {
  if (s.doing?.kind !== "sketch") return;
  s.setDoing({ ...s.doing, shape: null, locks: !s.doing.locks });
  if (!s.doing.locks) s.live.c.focusLater(onMarks);
}
/** Draw with a tool: in the sketch that is open, else in a new one, where the hand says. */
export function drawWith(c: Ctx, s: Screen, shape: Shape | null): void {
  if (shape && s.doing?.kind === "sketch") { s.setDoing({ ...s.doing, shape: s.doing.shape === shape ? null : shape, locks: false }); return; }
  leave(c, s, (c, s) => {
    const face = s.face;
    stop(c, s);
    if (face) return onFace(c, s, face, shape);
    if (!c.solids.length && shape) return startSketch(c, s, PLANES[0]!.on, shape);
    askPlane(c, s, shape);
  });
}
/** The three planes and every flat face are offered; the next click takes one. */
function askPlane(c: Ctx, s: Screen, shape: Shape | null): void {
  s.setDoing({ kind: "plane", shape });
  const w = planeSpan(c), n = nearer(c) * w, b = c.viewer.current?.bounds() ?? [0, 0, 0, 0, 0, 0];
  c.viewer.current?.view("iso", [Math.min(0, n, b[0]!), Math.max(0, n, b[1]!), Math.min(0, n, b[2]!), Math.max(0, n, b[3]!), Math.min(0, b[4]!), Math.max(w, b[5]!)]); // CAD: a box is x0 x1 y0 y1 z0 z1
  askFace(c, (f) => onFace(s.live.c, s, f, shape));
}
export function onFace(c: Ctx, s: Screen, f: FaceHit, shape: Shape | null): void {
  tryTo(s, () => { const { plane, at, toward } = sketchOnFace(f, nameOf(c, f.id)); startSketch(c, s, { plane, at, toward }, shape); });
}
export const nameOf = (c: Ctx, id: string) => { const p = c.solids.find((x) => x.id === id); return p ? ("where" in p && p.role.startsWith("drawn.") ? p.where : p.name) : id; };
/** A part that is not seen, by its eye in the list or by "show only": nothing of it is offered to a click, or named. */
export const unseen = (c: Ctx, id: string) => c.hidden.has(id) || !!c.only && !c.xray && c.solids.find((x) => x.id === id)?.assembly !== c.only;
export const unseenPart = (c: Ctx, name: string) => { const id = c.solids.find((p) => nameOf(c, p.id) === name)?.id; return !!id && unseen(c, id); };
/** The next click on a face goes to this tool. */
export function askFace(c: Ctx, then: (f: FaceHit) => void): void {
  c.setMeasuring(false);
  c.faceThen.current = then as never;
  c.setFacing(true);
}

/** A new plate, or the one that is half drawn (step S4, its panel is in plate.tsx). A face that was just picked is where it goes. */
export const startPlate = (c: Ctx, s: Screen) => leave(c, s, plate);
function plate(c: Ctx, s: Screen): void {
  if (!c.base) return s.set({ page: "files" });
  const face = s.face, half = !!c.plateEd;
  finish(c, s); stop(c, s);
  s.pick({}); s.say(null); c.setSelected(null);
  c.openPlate(null);
  if (face && !half) putPlate(c, face);
}
/** A new member, or the one that is half drawn (its panel is in member.tsx): the next click in the view is where it starts. */
export const startMember = (c: Ctx, s: Screen) => leave(c, s, member);
function member(c: Ctx, s: Screen): void {
  if (!c.base) return s.set({ page: "files" });
  finish(c, s); stop(c, s);
  s.pick({}); s.say(null); c.setSelected(null);
  c.openMember(null);
  c.upMember((e) => (e.orig || differs(e) || e.past ? e : { ...e, aim: "from", fresh: true }));
}
/** A new frame, or the one that is half drawn: the next click is its lower left corner. */
export const startFrame = (c: Ctx, s: Screen) => leave(c, s, frame);
function frame(c: Ctx, s: Screen): void {
  if (!c.base) return s.set({ page: "files" });
  finish(c, s); stop(c, s);
  s.pick({}); s.say(null); c.setSelected(null); c.setStarting(null); c.setTab("members");
  if (!c.frameEd) c.setFrameEd({ ...editor(null, () => newFrame(c.members.length + 1, c.startFor("frame"))), aim: "corner" });
}
const ROOM = 0.12; // CAD: the share of a plate left clear on each side of it, for its sizes and the card of what is open
/** Looks straight at the plate being drawn, and at nothing else. */
export function lookPlate(c: Ctx, sized: DrawnPlate): void {
  const page = flat(sized), [x, y] = [sized.w * ROOM, sized.h * ROOM], a = at3(page, [-x, -y]), b = at3(page, [sized.w + x, sized.h + y]);
  c.viewer.current?.view(({ top: "top", front: "front", side: "right" } as const)[sized.plane], [0, 1, 2].flatMap((i) => [Math.min(a[i]!, b[i]!), Math.max(a[i]!, b[i]!)]) as never); // CAD: X, Y and Z
}
/** The next click on the plate being drawn is where this goes. */
export function aimCut(c: Ctx, s: Screen, kind: Cut): void {
  const { item, looked } = c.plateEd!, sized = sizedStep(item, c.resolveDrawing), held = patternHeld(c.plateEd!);
  if (isWood(item.stock)) return s.say(SAY.wood, true);
  if (held) return s.say(held, true);
  c.setFacing(false); s.say(null);
  if (sized && !looked) lookPlate(c, sized);
  c.upPlate((e) => ({ ...noRepeat(e), aim: kind, on: undefined, group: undefined, looked: true }));
}
/** The plate being drawn goes on a face, or says why it cannot and stays where it was. */
export function putPlate(c: Ctx, f: FaceHit): void {
  const part = c.model?.parts.find((p) => p.id === f.id), on: PickedOn = { ...f, name: part?.name ?? nameOf(c, f.id), part: part && part.shape !== "item" ? part : undefined };
  c.setFacing(false);
  c.upPlate((e) => { const sized = sizedStep(e.item, c.resolveDrawing), next = sized ? putOnFace(e, on, sized) : e; return next.item === e.item ? next : changed(next, e); });
}

/** Leaves the sketch. One with nothing in it goes; the view turns back to the corner. */
export function finish(c: Ctx, s: Screen): string | null {
  if (s.doing?.kind !== "sketch") return null;
  const k = sketchOf(c, s.doing.name), kept = k && Object.keys(k.items).length > 0;
  if (k && !kept) swap(c, k.name, null, k);
  s.setDoing(null); s.set({ row: "Solid" }); s.hush((of) => !!of && of !== k?.name); // a size that was refused is still to be read
  c.viewer.current?.view("iso", c.viewer.current.bounds() || !kept ? undefined : boundsOf(k));
  if (kept) s.pick({ step: k.name });
  return kept ? k.name : null;
}
function boundsOf(k: DrawnSketch) {
  const p = outlines(k).flatMap((o) => o.pts).map((q) => at3(flat(k), q));
  return [0, 1, 2].flatMap((i) => [Math.min(...p.map((q) => q[i]!)), Math.max(...p.map((q) => q[i]!))]) as never;
}

/** The sketch a new solid starts from: the one picked or just drawn, else the last closed one that nothing uses yet. */
export function sketchFor(c: Ctx, s: Screen): DrawnSketch | undefined {
  const shut = c.sketches.filter((k) => !k.off && outlines(k).some((o) => o.closed) && steps(c).indexOf(k as never) < (c.rolled ?? c.drawn.length));
  return shut.find((k) => k.name === s.step) ?? shut.filter((k) => !usersOf(c, k.name).length).at(-1);
}
/** Opens the box of a new step made from that sketch. */
function startFrom(c: Ctx, s: Screen, make: (k: DrawnSketch) => SolidStep): void {
  const drawn = finish(c, s), k = sketchFor(c, { ...s, step: drawn ?? s.step });
  stop(c, s);
  if (!k) return s.say(c.sketches.length ? "Every closed sketch is used already. Draw another, or pick one in the timeline to use it again." : "This needs a closed sketch first. Start one with New sketch.");
  reopen(c, s, make(k));
}
export const startExtrude = (c: Ctx, s: Screen) => leave(c, s, (c, s) => startFrom(c, s, (k) => ({ name: stepName(c, "Extrude"), sketch: k.name, kind: "extrude", distance: 1, way: outOf(k) })), "extrude");
export const startRevolve = (c: Ctx, s: Screen) => leave(c, s, (c, s) => startFrom(c, s, (k) => ({ name: stepName(c, "Revolve"), sketch: k.name, kind: "revolve", axis: "y" })), "revolve");
/** The steps a solid step stands on: those before it, or before where it will go. */
const before = (c: Ctx, step: Pull) => { const all = steps(c), at = all.findIndex((d) => d.name === step.name); return all.slice(0, at < 0 ? placeBefore(all, c.solidBefore) : at); };
/** The sketches a step can be made from: the closed ones, or those with circles for a hole. */
export const profiles = (c: Ctx, step: SolidStep) => profilesOf(c.sketches, before(c, step), step.kind === "hole").filter((k) => step.kind === "hole" || k.name === step.sketch || outlines(k).some((o) => o.closed));
/** The step made from another sketch. An extrude that went out of its page, or into it, still does. */
export function onSketch<T extends DrawnExtrude | DrawnRevolve>(c: Ctx, step: T, k: DrawnSketch): T {
  const was = sketchOf(c, step.sketch), turned = step.kind === "extrude" && step.way !== "both" && was && outOf(was) !== outOf(k);
  return { ...step, sketch: k.name, ...(turned && { way: (step.way ?? "away") === "away" ? "toward" : "away" }) };
}
/** A step's own box beside the part. was: the sketch to go back to when it is let go of, null when the step brought it. */
function reopen(c: Ctx, s: Screen, step: Pull, was?: DrawnSketch | null): void {
  s.pick({}); s.hush((of) => !!of);
  s.setDoing({ kind: "solid" });
  c.openSolid(step);
  c.modelled.typed.current = {};
  hold(c, s, step, was);
}
function hold(c: Ctx, s: Screen, step: Pull, was: DrawnSketch | null | undefined): void {
  const group = c.solidAction.current;
  c.modelled.before.current = step.kind === "hole" && was !== undefined ? { step: step.name, fresh: was === null, back: () => swap(s.live.c, step.sketch, was, group) } : null;
}

export const FROM_BELOW = "From this side a hole can only go all the way. Drill it from the other side to stop it part way.";
export const NOT_PLAIN = needs.box;
/** The boxes a Fillet, a Chamfer or a Shell can work on: no other step works on them yet. */
export function plainBoxes(c: Ctx, step: Pull): string[] {
  const { committed, verifiedPreview, previewParts } = c.modelled, all = steps(c), known = !!committed && c.rolled === undefined;
  return shellTargets(before(c, step), known ? all : applyPreview(all, step, c.solidBefore), known ? committed.parts : verifiedPreview ? previewParts : undefined).map((d) => d.name);
}
/** A box as its steps make it, before anything is rounded or joined to it: from where to where along X, Y and Z. */
export function boxOf(c: Ctx, name: string): number[] | null {
  const d = steps(c).find((x) => x.name === name), k = d?.kind === "extrude" ? sketchOf(c, d.sketch) : undefined;
  if (d?.kind !== "extrude" || !k) return null;
  const page = flat(k), deep = distanceOf(c, d), ways = d.way === "both" ? [-deep / 2, deep / 2] : [0, d.way === "toward" ? deep : -deep]; // CAD: half of it goes each way
  if (!Number.isFinite(deep)) return null;
  const all = outlines(k).flatMap((o) => o.pts).flatMap((q) => ways.map((far) => at3(page, q).map((x, i) => x + page.n[i]! * far)));
  return all.length ? [0, 1, 2].flatMap((i) => [Math.min(...all.map((p) => p[i]!)), Math.max(...all.map((p) => p[i]!))]) : null; // CAD: X, Y and Z
}
/** The side of a box a clicked face belongs to, an inner face of a hollow one too; null when it leans. */
export function openSide(c: Ctx, name: string, f: FaceHit): DrawnShell["open"] | null {
  const i = f.normal.findIndex((x) => Math.abs(x) > SQUARE), box = boxOf(c, name);
  return i < 0 || !box ? null : { axis: EDGE_AXES[i]!, side: Math.abs(f.point[i]! - box[2 * i]!) < Math.abs(f.point[i]! - box[2 * i + 1]!) ? "min" : "max" };
}
const SQUARE = 0.99; // CAD: how nearly a face must look along an axis to be a side of a box
/** The part that is picked, by its face, in the view or by its step. */
const pickedPart = (c: Ctx, s: Screen) => (s.face ? nameOf(c, s.face.id) : c.selected ? nameOf(c, c.selected) : undefined);
/** Round, cut off or hollow a box: the one that is picked, else the last one made. */
function startBox(c: Ctx, s: Screen, kind: "fillet" | "chamfer" | "shell"): void {
  const face = s.face, picked = pickedPart(c, s);
  finish(c, s); stop(c, s);
  const all = steps(c), parts = c.rolled === undefined ? c.modelled.committed?.parts : undefined;
  const boxes = shellTargets(all.slice(0, c.rolled ?? all.length), all, parts).map((d) => d.name).filter((name) => !unseenPart(c, name));
  if (picked && !boxes.includes(picked)) return s.say(`${picked} is not a plain box. ${NOT_PLAIN}`);
  const into = picked ?? boxes.at(-1);
  if (!into) return s.say(NOT_PLAIN);
  if (kind !== "shell") return reopen(c, s, newEdges(kind, stepName(c, solidLabel[kind]), into));
  const step = newShell(stepName(c, solidLabel.shell), into), open = face ? openSide(c, into, face) : step.open;
  if (!open) return s.say(`Which side of ${into} that is cannot be told. Click a flat side of the box.`, true);
  reopen(c, s, { ...step, open });
}
export const startFillet = (c: Ctx, s: Screen) => leave(c, s, (c, s) => startBox(c, s, "fillet"), "fillet");
export const startChamfer = (c: Ctx, s: Screen) => leave(c, s, (c, s) => startBox(c, s, "chamfer"), "chamfer");
export const startShell = (c: Ctx, s: Screen) => leave(c, s, (c, s) => startBox(c, s, "shell"), "shell");
/** One solid of two: the next clicks say which is kept and which is used up. A part that is picked is the one that is kept. */
export const startCombine = (c: Ctx, s: Screen) => leave(c, s, combine, "combine");
function combine(c: Ctx, s: Screen): void {
  const picked = pickedPart(c, s), all = c.modelled.combineChoices.filter((name) => !unseenPart(c, name));
  finish(c, s); stop(c, s);
  if (all.length < 2) return s.say(needs.two);
  reopen(c, s, newCombine(stepName(c, solidLabel.combine), picked && all.includes(picked) ? picked : "", ""));
}

export const HOLE = 0.375; // CAD: the size a new hole starts at, in inches, as on the approved page
/** Points at a face for a new hole, or drills where a face was just picked. */
export const startHole = (c: Ctx, s: Screen) => leave(c, s, hole, "hole");
function hole(c: Ctx, s: Screen): void {
  if (c.plateEd && c.base && !s.doing && !c.preview) return aimCut(c, s, "hole");
  const drawn = finish(c, s), face = s.face && c.viewer.current!.sees(s.face.id, s.face.point) ? s.face : undefined, k = profilesOf(c.sketches, steps(c).slice(0, c.rolled), true).find((x) => x.name === (drawn ?? s.step));
  stop(c, s);
  if (!c.solidRows.length) return s.say(needs.solid);
  // A sketch with circles that was just drawn or picked says where: all of them are drilled.
  const part = k && touching(c, k, c.solidRows.map((p) => p.name));
  if (k && part) return reopen(c, s, { name: stepName(c, "Hole"), sketch: k.name, kind: "hole", into: part, depth: "through" }, k);
  if (face && drill(c, s, face, HOLE, "through")) return;
  askSpot(c, s);
}
/** The next click on a flat face is where the hole goes. */
export function askSpot(c: Ctx, s: Screen): void {
  s.setDoing((now) => (now?.kind === "spot" ? { ...now, face: undefined } : { kind: "spot" }));
  askFace(c, (f) => s.setDoing((now) => (now?.kind === "spot" ? { ...now, face: f } : now)));
}
/** A real sketch with one circle on the face, held where the click was to the nearest sixteenth, and the hole through it. */
export function drill(c: Ctx, s: Screen, f: FaceHit, d: number, depth: number | "through"): boolean {
  let made = false;
  const solid = c.solidRows.find((p) => p.id === f.id);
  if (!solid) { s.say(`${nameOf(c, f.id)} is not a solid, so this tool cannot drill it. A plate takes its holes where it is drawn: open the plate, then press Hole.`, true); return false; }
  tryTo(s, () => {
    const on = sketchOnFace(f, solid.name), page = flat(on), off = f.point.map((n, i) => n - on.at[i]!) as P3, dot = (a: P3) => off[0] * a[0] + off[1] * a[1] + off[2] * a[2];
    const exact: P2 = [dot(page.u), dot(page.v)], near: P2 = [snap(exact[0]), snap(exact[1])];
    // Beside a slice the nearest sixteenth can be in what is cut away: the place that was clicked is taken then.
    const c0: P2 = c.viewer.current!.sees(f.id, at3(page, near)) ? near : [Number(decimal(exact[0])), Number(decimal(exact[1]))], k = withShape(newSketch(nextSketchName(c.drawn.map((x) => x.name)), on.plane, on.at, on.toward), "circle", c0, [c0[0] + d / 2, c0[1]], { w: true });
    if (depth !== "through" && !on.toward) return s.say(FROM_BELOW, true);
    add(c, k);
    reopen(c, s, { kind: "hole", name: stepName(c, "Hole"), sketch: k.name, into: solid.name, depth }, null);
    made = true;
  });
  return made;
}
const SIXTEENTHS = 16; // CAD: the pointer lands on a sixteenth of an inch
export const snap = (n: number) => Math.round(n * SIXTEENTHS) / SIXTEENTHS + 0;
export const under = (lens: Parameters<typeof onFlat>[0], k: On, at: P2): P2 => onFlat(lens, flat(k), at);

/** The circles a hole drills, each by its middle and how far across it is. */
export const circlesOf = (k: DrawnSketch) => Object.values(k.items).flatMap((i) => ("circle" in i && !i.construction ? [{ at: k.points[i.circle]!, d: i.d }] : []));
/** The part a step works on, as its sketch sees it: from where to where, across and up. */
export function spanOn(c: Ctx, k: DrawnSketch, name: string): [P2, P2] | null {
  const id = c.solidRows.find((r) => r.name === name)?.id, b = id && c.viewer.current?.bounds(id), { u, v } = flat(k);
  if (!b) return null;
  const on = (dir: P3): P2 => { const ends = [0, 1].map((e) => dir.reduce((n, x, i) => n + x * (b[2 * i + (x > 0 ? e : 1 - e)]! - k.at[i]!), 0)); return [Number(decimal(ends[0]!)), Number(decimal(ends[1]!))]; };
  return [on(u), on(v)];
}
/** A hole once, in a row or with its mirror. What the design has of it already comes back as it was; else a first one, about the middle of the part, that its boxes then change. */
export function repeat(c: Ctx, step: DrawnHoleStep, how: "once" | "row" | "mirror"): void {
  const { copies: _, mirror: __, ...one } = step, k = sketchOf(c, step.sketch), saved = steps(c).find((d) => d.name === step.name && d.kind === "hole") as DrawnHoleStep | undefined;
  if (!k || how === "once") return c.setPreview(one);
  if (how === "row" ? step.copies : step.mirror) return;
  if (saved && (how === "row" ? saved.copies : saved.mirror)) return c.setPreview({ ...saved, ...one });
  if (how === "row") return c.setPreview(withRow(one, rowFields(null), { enabled: true }, rowDirections[k.plane], null).step);
  const hole = circlesOf(k)[0], span = spanOn(c, k, step.into), [x, y] = (span ?? [[0, 0], [0, 0]]).map(([a, b]) => (a + b) / 2) as P2;
  c.setPreview({ ...one, mirror: hole && Math.abs(x - hole.at[0]) <= hole.d / 2 ? { axis: "y", at: y } : { axis: "x", at: x } });
}
/** The Pattern and Mirror tools: they work on the hole that is open, or that is picked. */
export function repeatPicked(c: Ctx, s: Screen, how: "row" | "mirror"): void {
  const open = c.preview, step = open ?? steps(c).find((d) => d.name === s.step);
  if (step?.kind !== "hole") return s.say(needs.repeat);
  if (!open) edit(c, s, step.name);
  if (open || (!step.off && hasBox(c, step))) repeat(c, step, how);
}

/** A hole whose place and size are typed beside it: one circle, held by its middle and with its size set, once. */
export function oneHole(c: Ctx, d: DrawnStep): { k: DrawnSketch; item: string; at: string } | null {
  const k = d.kind === "hole" ? sketchOf(c, d.sketch) : undefined, ids = Object.keys(k?.items ?? {}), i = ids.length === 1 ? k!.items[ids[0]!]! : null;
  const locks = Object.values(k?.locks ?? {});
  return i && "circle" in i && locks.length === 2 && locks.some((l) => l.fixed === i.circle) && locks.some((l) => l.size === ids[0]) ? { k: k!, item: ids[0]!, at: i.circle } : null;
}
/** The same hole at another place or size. It is held by its middle, so there is nothing for the solver to work out. */
export function moveHole(c: Ctx, h: NonNullable<ReturnType<typeof oneHole>>, at: P2, d: number): void {
  swap(c, h.k.name, { ...h.k, points: { ...h.k.points, [h.at]: at }, items: { [h.item]: { circle: h.at, d } }, locks: Object.fromEntries(Object.entries(h.k.locks!).map(([id, l]) => [id, l.size ? { ...l, value: d } : l])) }, c.solidAction.current);
}

/** Opens a step again: here when this screen knows it, else in the old screen at that step. */
export const edit = (c: Ctx, s: Screen, name: string) => leave(c, s, (c, s) => openStep(c, s, name));
function openStep(c: Ctx, s: Screen, name: string): void {
  const d = steps(c).find((x) => x.name === name);
  if (!d) return;
  finish(c, s); stop(c, s);
  if (d.off) return s.say(`${d.name} is turned off. Turn it on first.`);
  if (c.rolled !== undefined) c.setMarker(null);
  if (d.kind === "sketch") { s.asked.current++; s.good.current = null; c.setTab("part"); open(c, s, d, null, false); return; }
  if (d.kind === "plate") { if (isFromSketch(d)) return openStep(c, s, d.sketch); s.pick({}); c.setSelected(null); return c.openPlate(d); }
  if (d.kind === "member") { s.pick({}); c.setSelected(null); return c.openMember(d); }
  if (hasBox(c, d)) return reopen(c, s, d as Pull, d.kind === "hole" ? sketchOf(c, d.sketch) : undefined);
  if (d.kind === "flange" || d.kind === "bought") { s.pick({ step: d.name }); return s.setPop("step"); } // a small card (flat.tsx)
  s.go("old", oldStep(d.name));
}
export const oldStep = (name: string): OldPlace => ({ press: `.timeline button[data-step=${JSON.stringify(name)}]` });
/** In a sketch: takes out the picked shape, all that hangs together with it. */
export function removeShape(c: Ctx, s: Screen): void {
  const d = s.doing?.kind === "sketch" ? s.doing : null, k = d && sketchOf(c, d.name), item = d?.picked?.find((id) => k?.items[id]);
  if (!d || !k) return;
  if (!item) return s.say("Click a line of the shape first, then press Delete.");
  s.setDoing({ ...d, picked: [] });
  change(c, s, k, { of: sizeKey(k.name, "delete"), what: "Delete", needs: [item], make: (k) => without(k, hangsWith(k, item)) });
}
/** Shows the design as it stood after this many steps, or whole again. */
export function rollTo(c: Ctx, s: Screen, n: number): void {
  if (c.saving) return;
  leave(c, s, (c, s) => { finish(c, s); stop(c, s); c.setMarker(n >= c.drawn.length ? null : Math.max(1, n)); });
}
/** Takes a step out, unless another one stands on it: keep the remaining steps buildable, even with Undo. */
export const remove = (c: Ctx, s: Screen, name: string) => leave(c, s, (c, s) => takeAway(c, s, name));
function takeAway(c: Ctx, s: Screen, name: string): void {
  const d = c.drawn.find((x) => x.name === name), by = usersOf(c, name);
  if (!d || c.saving) return;
  if (by.length) return s.say(`${by.map((x) => x.name).join(" and ")} ${by.length > 1 ? "are" : "is"} made from ${name}. Delete ${by.length > 1 ? "those" : "that"} first, or turn ${name} off.`, true);
  finish(c, s); stop(c, s);
  c.takeOut(d);
  s.pick({});
}

/** What a solid step comes to with everything else as it is: the design's steps with it in, and whether the server built it. */
export function madeOf(c: Ctx, step: Pull): { next: DrawnStep[]; ok: boolean; wrong: string } {
  const m = c.modelled, next = applyPreview(steps(c), step, c.solidBefore);
  if (step.kind === "combine") return { next, ok: m.combineOK, wrong: m.pending ? "" : m.combineError };
  const got = solidResult(next, m.previewParts, step), box = isBoxStep(step);
  const wrong = m.pending ? "" : m.error || (got && got.status !== "ok" ? got.message || got.words : "") || (step.kind === "shell" && !plainBoxes(c, step).includes(step.into) ? NO_SHELL_TARGET : "") || (box && (!got || !m.verifiedPreview) ? noResult(step.kind) : "") || (!got || !m.verifiedPreview ? "The solid modeller has not answered for this one." : "");
  return { next, ok: !wrong && !m.pending && got?.status === "ok", wrong };
}
/** The solids a step could go into: the ones made before it. */
export const others = (c: Ctx, step: Pull) => { const made = before(c, step).filter(isNewPart).map((d) => d.name); return c.solidRows.map((p) => p.name).filter((n) => made.includes(n)); };
/** The one its sketch lies on, else the last one made. */
export function touching(c: Ctx, k: DrawnSketch, names: string[]): string | undefined {
  const p = outlines(k).flatMap((o) => o.pts).map((q) => at3(flat(k), q));
  return names.find((n) => { const b = c.viewer.current?.bounds(c.solidRows.find((r) => r.name === n)!.id); return b && [0, 1, 2].every((i) => Math.min(...p.map((q) => q[i]!)) <= b[2 * i + 1]! + NEAR && Math.max(...p.map((q) => q[i]!)) >= b[2 * i]! - NEAR); }) ?? names.at(-1);
}

/** Whether this screen has the box for a step: one that is made from a sketch needs that sketch. */
const hasBox = (c: Ctx, step: DrawnStep) => isBoxStep(step) || step.kind === "combine" || isSolid(step) && !!sketchOf(c, step.sketch) && (step.kind !== "hole" || hasCircles(sketchOf(c, step.sketch)!));
/** This screen opens: what waited goes on, and what only the old one can draw waits there. */
export function comeBack(c: Ctx, s: Screen): void {
  const d = s.doing, k = d?.kind === "sketch" && sketchOf(c, d.name);
  if (k) { c.setSelected(null); lookAt(c, k); }
  if (d?.kind === "plane") askPlane(c, s, d.shape);
  if (d?.kind === "spot") askSpot(c, s);
  if (d?.kind === "solid" && !c.preview) s.setDoing(null);
  if (c.modelled.blocked) {
    c.modelled.setInvalidHole(null);
    s.say(`A number of the row or the mirror of ${c.preview!.name} could not be read in the old screen, so it was left out. Set it again here.`, true);
  }
  if (!c.preview) return;
  if (hasBox(c, c.preview as DrawnStep)) {
    // Opened in the old screen: what is changed here is let go of with it.
    if (c.preview.kind === "hole" && !c.modelled.before.current) hold(c, s, c.preview, sketchOf(c, c.preview.sketch));
    return;
  }
  s.live.aside = c.preview;
  c.setPreview(null);
  s.say(`${c.preview.name} is half made in the old screen. It waits there.`);
}
/** The marker that stepped aside for the whole job goes back, unless the steps have changed since: an edit ends a roll back. */
export function markerBack(c: Ctx, s: Screen): void {
  const back = s.live.back;
  s.live.back = null;
  if (back && back.drawn === c.drawn) c.setMarker(back.at);
}
/** The old screen opens: a click in its view is its own, and its box that waited is there again. */
export function goAway(c: Ctx, s: Screen): void {
  markerBack(c, s);
  if (s.doing?.kind === "plane" || s.doing?.kind === "spot") c.setFacing(false);
  if (s.live.aside && !c.preview) c.openSolid(s.live.aside);
  const red = c.preview && document.querySelector<HTMLInputElement>(".floats .sz.err");
  if (red) c.modelled.setLeft(`${red.getAttribute("aria-label")} "${red.value}" could not be read in the new screen, so ${c.preview!.name} still has the size before it.`);
  c.modelled.typed.current = {};
  s.live.aside = s.live.keep = null;
}

/** Whether something was typed, picked or pulled in the step in hand that is not kept yet. */
const touched = (c: Ctx) => c.modelled.unkept() || Object.keys(c.modelled.typed.current).length > 0;
/**
 * Everything that takes the place of the step in hand goes through here (review of piece A5). One that was asked to be kept is
 * kept first, and what comes next waits for that (tool.tsx, useKeep); one that something was done to goes only when the
 * person says so, and the same tool again leaves it in the hand. Esc and its own cross let go of it at once.
 */
export function leave(c: Ctx, s: Screen, next: (c: Ctx, s: Screen) => void, kind?: Pull["kind"]): void {
  const { preview: step } = c;
  if (step && s.live.keep) { s.live.keep.next = next; return s.say(`${step.name} is kept first.`); }
  if (step && touched(c)) {
    if (step.kind === kind) return document.querySelector<HTMLElement>(".floats :is(.sz, select)")?.focus();
    if (!window.confirm(`Leave without keeping it? ${steps(c).some((d) => d.name === step.name) ? `The changes to ${step.name}` : `${step.name} is not in the design yet; it`} will be lost.`)) return;
  }
  next(c, s);
}
/** Lets go of the tool in hand, and puts back what it had changed. undone: "Undo changes" took all of that away already. */
export function stop(c: Ctx, s: Screen, undone = false): void {
  s.live.keep = null;
  if (c.facing) c.setFacing(false);
  if (c.preview) {
    if (!undone) c.modelled.before.current?.back();
    c.modelled.before.current = null;
    c.setPreview(null); c.setSelected(null);
  }
  if (s.doing && s.doing.kind !== "sketch") s.setDoing(null);
}
