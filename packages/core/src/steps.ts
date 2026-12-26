// WORKLIST D5/D6 plan 2 (docs/superpowers/specs/2026-12-13-sizes-timeline-design.md, section 5): what each step of the
// drawn list came to, so the timeline is drawn from the build's own words, and where a step may be moved to.
import { checkDrawn, checkSides, type DrawnStep } from "./drawn.ts";
import { checkDesign, Refusal, type Design } from "./design.ts";
import { KeptRefusal } from "./refusal.ts";
import { activeRules } from "./rules/active.ts";
import { resolveSizes } from "./sizes.ts";
import { isHeld, standsOn } from "./sketch-face.ts";
import { waitsWords } from "./words/steps.ts";
export { waitsWords };

export type StepState = "built" | "broken" | "off" | "waits";
/** One line of the timeline: why is set for a broken step (its refusal) and a waiting one; waitsOn names the step it needs. */
export interface StepInfo { name: string; kind: DrawnStep["kind"]; state: StepState; why?: string; waitsOn?: string }

/** The step a step is made from, if it names one (a plate made from a sketch); a later kind adds its own here. */
const needs = (s: DrawnStep): string | undefined => s.kind === "flange" ? s.plate : (s as { sketch?: string }).sketch;
const isOff = (s: DrawnStep) => (s as { off?: boolean }).off === true;

const resolved = (design: Design, raw: DrawnStep): DrawnStep => resolveSizes({ ...design, drawn: [raw] }).design.drawn![0]!;
/** Every lip of the design that is on, its sizes worked out; one whose sizes cannot be has no size to count. */
const lipsOf = (design: Design): DrawnStep[] => (design.drawn ?? []).filter((s) => s.kind === "flange" && !isOff(s)).flatMap((s) => {
  try { return [resolved(design, s)]; } catch (e) { if (e instanceof Refusal) return []; throw e; }
});

/**
 * One line per step of the design's drawn list, in order. Each step builds on its own: a refusal breaks that step only, a
 * step that needs a broken or turned-off step waits on it, and every other step builds. Throws a Refusal only for the
 * design's own named sizes (no step to blame). Each step is checked with the steps built before it (shortcut: checking
 * the built steps again for each one is quadratic, fine for a hundred steps; keep a running check if lists grow).
 */
export const stepList = (design: Design): StepInfo[] => walk(design).infos;

/** Every step's line, and the drawn list as a build can take it: sizes worked out, each step that stands on a face in its place, each step that did not build turned off (so it keeps its place and role). */
export function walk(design: Design): { infos: StepInfo[]; drawn: DrawnStep[] } {
  const drawn = design.drawn ?? [];
  resolveSizes({ ...design, drawn: [] });
  const done = new Map<string, StepInfo>();
  const built: DrawnStep[] = [];
  const out: DrawnStep[] = [];
  // What a broken lip says counts every lip of its plate, as the whole design's check does. Whether it is broken does not:
  // a lip too many for the sheet breaks itself, not the good ones before it.
  const withLips = (raw: DrawnStep, was: Refusal): Refusal => {
    if (raw.kind !== "flange") return was;
    try { checkDrawn([...built, resolved(design, raw)], activeRules(), lipsOf(design)); } catch (e) { if (e instanceof Refusal) return e; throw e; }
    return was;
  };
  const infos = drawn.map((raw) => {
    const info = (state: StepState, extra: Partial<StepInfo> = {}): StepInfo => {
      const i: StepInfo = { name: raw.name, kind: raw.kind, state, ...extra };
      if (!done.has(raw.name)) done.set(raw.name, i); // a repeated name is its own refusal; it must not hide the first step
      return i;
    };
    out.push({ ...raw, off: true } as DrawnStep); // replaced below when the step builds
    if (isOff(raw)) return info("off");
    // The sketch it is made from, then the extrude a join or cut changes, then the solid it stands on: the first that did not build is what it waits on.
    const into = (raw as { into?: unknown }).into;
    const need = [needs(raw), typeof into === "string" ? into : undefined, raw.kind === "combine" ? raw.tool : undefined, ...standsOn(raw, drawn)].find((n) => n !== undefined && done.get(n) && done.get(n)!.state !== "built"), was = need === undefined ? undefined : done.get(need);
    if (was) return info("waits", { waitsOn: need!, why: waitsWords(need!, was.state) });
    try {
      const step = checkDrawn([...built, resolved(design, raw)], activeRules()).at(-1)!;
      built.push(step);
      out[out.length - 1] = step;
      return info("built");
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      return info("broken", { why: withLips(raw, e).message });
    }
  });
  return { infos, drawn: out };
}

/**
 * checkDesign for the screen and for a saved version (D6, "Broken steps"): a step may stay in the list while its place, or
 * a turned-off step, keeps it from building. It must still be right with only the steps it needs before it, turned on, so
 * a step wrong in itself, or made from one that is not in the list, is refused as before. Shop files use checkDesign.
 */
export function checkKept(input: unknown): Design {
  let strict: unknown;
  try { return checkDesign(input); } catch (e) { if (!(e instanceof Refusal)) throw e; strict = e; }
  const design = checkDesign(input, true), list = design.drawn ?? [];
  const { infos } = walk(design);
  const stuck = (i: number) => infos[i]!.state === "broken" || infos[i]!.state === "waits";
  if (!list.some((_, i) => stuck(i))) throw strict;
  list.forEach((step, i) => {
    if (!stuck(i)) return;
    const alone: DrawnStep[] = [], seen = new Set<DrawnStep>();
    const add = (s: DrawnStep) => {
      if (seen.has(s)) { if (!alone.some((x) => x.name === s.name)) throw strict; return; } // a ring: none of them can be the first
      seen.add(s);
      const { into, tool } = s as { into?: unknown; tool?: unknown };
      for (const need of [needs(s), into, tool, ...standsOn(s, list)]) { const found = list.find((x) => x.name === need); if (found) add(found); }
      alone.push(s === step ? s : { ...s, off: false } as DrawnStep);
    };
    add(step);
    try { checkDesign({ ...design, drawn: alone }); } catch (e) {
      if (e instanceof KeptRefusal) return;
      if (e instanceof Refusal && infos[i]!.state === "waits") throw strict;
      if (step.kind === "flange") checkDesign({ ...design, drawn: alone }, false, lipsOf(design)); // the same step, last in the list, its plate's other lips counted
      throw e;
    }
  });
  checkDesign({ ...design, drawn: list.map((s, i) => (stuck(i) ? { ...s, off: true } : s)) }); // the names, the kinds and every other step
  return design;
}

/** What a save asks beside checkKept (step 2.46g): the sides of the plates, on or off, against the design it was opened from. And (step 2.9g) that nobody typed a place that does nothing. */
export function checkRange(old: Design, next: Design): void {
  // One whose sizes cannot be worked out stays as typed: its name still counts, and nothing is measured against it.
  const sized = (design: Design) => (design.drawn ?? []).map((s) => { try { return resolved(design, s); } catch (e) { if (e instanceof Refusal) return s; throw e; } });
  const was = sized(old), now = sized(next);
  checkSides(was, now);
  // The face decides where a step that stands on one is, so a new "at" typed beside the same "on" would be lost without a word.
  now.forEach((s, i) => {
    const o = was.findIndex((x) => x.name === s.name), same = (k: "on" | "at", a: object = old.drawn![o]!, b: object = next.drawn![i]!) => JSON.stringify((a as Record<string, unknown>)[k]) === JSON.stringify((b as Record<string, unknown>)[k]);
    if (o < 0 || (s.kind !== "plate" && s.kind !== "sketch") || !("on" in s) || !s.on || !same("on") || same("at") || same("at", was[o], s)) return;
    const { face, ...sides } = s.on;
    throw new Refusal(`"${s.name}" stands on ${face}, which decides its place, so a new "at" does nothing. Change how far in it is from ${Object.values(sides).map((v) => v.from).join(" and ")}, or take "on" out to place it by hand.`);
  });
}

/** Each step that stands on a face and is somewhere else now, though nobody changed what it stands on: from where, and to where. The file's own "at" says nothing of it. */
export function carried(before: Design, after: Design): { path: string; from: number[]; to: number[] }[] {
  if (!after.drawn?.some(isHeld)) return [];
  const was = new Map(walk(before).drawn.map((s, i) => [s.name, { s, on: JSON.stringify((before.drawn![i] as { on?: unknown }).on) }]));
  return walk(after).drawn.flatMap((s, i) => {
    const o = was.get(s.name);
    if (!isHeld(s) || !o || !isHeld(o.s) || o.on !== JSON.stringify((after.drawn![i] as { on?: unknown }).on) || JSON.stringify(o.s.at) === JSON.stringify(s.at)) return [];
    return [{ path: `drawn[${JSON.stringify(s.name)}].carried`, from: o.s.at, to: s.at }];
  });
}

/**
 * May the step at `from` go to place `to` (0 is first; length is after the last)? A free move is allowed. A step does not
 * go above one it needs (the sketch it is made from, the part it changes), and that one does not go below it. Two that
 * are already the wrong way round hold nothing back. Throws a Refusal naming both steps.
 */
export function canMove(list: readonly DrawnStep[], from: number, to: number): void {
  if (!Number.isInteger(from) || from < 0 || from >= list.length) throw new Refusal(`There is no step at place ${from}.`);
  if (!Number.isInteger(to) || to < 0 || to > list.length) throw new Refusal(`There is no place ${to} to move it to.`);
  const moved = list[from]!, rest = list.filter((_, i) => i !== from);
  const at = to > from ? to - 1 : to; // its place among the others
  const inputs = (s: DrawnStep): [name: unknown, how: string][] => s.kind === "combine" ? [[s.into, "is made from"], [s.tool, "is made from"]]
    : [[needs(s), "is made from"], [(s as { into?: unknown }).into, "changes"], ...standsOn(s, list).map((n): [string, string] => [n, "stands on"])];
  for (const [need, how] of inputs(moved)) {
    const place = need === undefined ? -1 : rest.findIndex((s) => s.name === need);
    if (place >= at && place < from) throw new Refusal(`${moved.name} ${how} ${need}, so it stays after ${need}.`);
  }
  for (const s of rest.slice(from, at)) for (const [need, how] of inputs(s)) {
    if (need === moved.name) throw new Refusal(`${s.name} ${how} ${moved.name}, so ${moved.name} stays before ${s.name}.`);
  }
}

/**
 * The design as it was after its first `marker` steps (the timeline's end marker): later steps are off in the copy, so the
 * build, the parts tree, the cut list and the checks all see the earlier piece. Screen only; the marker is never saved,
 * and a save or a shop file is made from the design itself.
 */
export function rollBack(design: Design, marker: number): Design {
  const n = design.drawn?.length ?? 0;
  if (!Number.isInteger(marker) || marker < 0 || marker > n) throw new Refusal(`The marker goes from 0 to ${n}, not ${marker}.`);
  return marker === n ? design : { ...design, drawn: design.drawn!.map((s, i) => (i < marker ? s : ({ ...s, off: true } as DrawnStep))) };
}
