// What the Extrude, Revolve, Hole, edge, Shell and Combine boxes compute, take, refuse and say, for both screens (moved out of
// solids.tsx in step S4, piece A4). A box only shows these and calls them, so the two screens cannot make two different steps.
import { COUNTERSINK, shellBoxLengths, type DrawnShell } from "@gerarden-cad/core/drawn";
import type { DrawnCombine, DrawnChamfer, DrawnExtrude, DrawnFillet, DrawnHoleStep, DrawnRevolve, DrawnStep } from "@gerarden-cad/core/drawn";
import { FARTHEST } from "@gerarden-cad/core/drawn-common";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { fraction, PrecisionRefusal, typedSize } from "@gerarden-cad/core/units";
import { inches, type ResolveDrawing } from "../editing.ts";
import type { Shown } from "../viewer.ts";

export interface Modelled extends History { volume: number; box: number[]; material: string; weightLb: number | null; why?: string; made?: string; unbuilt?: string; notChecked?: string; mesh: Shown["mesh"]; consumed?: History[] }
interface History { name: string; steps: { sourceName: string; words: string; status: string; message?: string }[] }
// Folded meshes replace an existing drawn part; replayed solids own their own viewer ID.
export const isModelled = (part: Modelled) => part.mesh.id.startsWith("solid:");
export type SolidStep = DrawnExtrude | DrawnRevolve | DrawnHoleStep;
export type EdgeStep = DrawnFillet | DrawnChamfer;
export type Feature = SolidStep | EdgeStep | DrawnShell;
export type ReplayStep = Feature | DrawnCombine;
export const solidLabel = { combine: "Combine", extrude: "Extrude", revolve: "Revolve", hole: "Hole", fillet: "Fillet", chamfer: "Chamfer", shell: "Shell" } as const;
export const isSolid = (step: DrawnStep): step is SolidStep => step.kind === "extrude" || step.kind === "revolve" || step.kind === "hole";
export const isEdgeStep = (step: DrawnStep): step is EdgeStep => step.kind === "fillet" || step.kind === "chamfer";
export const isBoxStep = (step: DrawnStep): step is EdgeStep | DrawnShell => isEdgeStep(step) || step.kind === "shell";
export const isReplayStep = (step: DrawnStep): step is ReplayStep => isSolid(step) || isBoxStep(step) || step.kind === "combine";
export const isNewPart = (step: DrawnStep): step is DrawnExtrude | DrawnRevolve =>
  (step.kind === "extrude" || step.kind === "revolve") && !step.off && (step.op ?? "new") === "new";
export const hasCircles = (sketch: DrawnSketch) => Object.values(sketch.items).some((item) => "circle" in item && !item.construction);

export const targetOf = (s: ReplayStep) =>
  (s.kind === "extrude" || s.kind === "revolve") && (s.op ?? "new") === "new" ? s.name : s.into;

export function solidResult(steps: readonly DrawnStep[], parts: readonly Modelled[], step: ReplayStep) {
  if (step.off || !steps.includes(step)) return undefined;
  const target = targetOf(step);
  const matches = parts.filter(isModelled).flatMap((part) => [part, ...(part.consumed ?? [])]).filter((part) => part.name === target);
  const rows = matches[0]?.steps;
  if (matches.length !== 1 || !Array.isArray(rows)) return undefined;
  // Confirm the complete set for this target before using any of its statuses.
  const expected = new Set(steps.filter((s) => isReplayStep(s) && !s.off && targetOf(s) === target).map((s) => s.name));
  for (const row of rows) {
    if (!expected.delete(row?.sourceName)) return undefined;
  }
  if (expected.size) return undefined;
  return rows.find((row) => row.sourceName === step.name);
}

/** Where a new step goes: before the step called `name`, or at the end. */
export const placeBefore = (drawn: readonly DrawnStep[], name: string | undefined) => {
  const at = drawn.findIndex((d) => d.name === name);
  return at < 0 ? drawn.length : at;
};

/** Put an edited feature back in the same place so the steps that depend on it still follow it; a new one goes in before the step called `newBefore`. */
export function applyPreview(drawn: readonly DrawnStep[], step: ReplayStep, newBefore: string | undefined): DrawnStep[] {
  const at = drawn.findIndex((d) => d.kind === step.kind && d.name === step.name);
  return at < 0 ? drawn.toSpliced(placeBefore(drawn, newBefore), 0, step) : drawn.with(at, step);
}

export const WAYS = [["away", "Away from you"], ["toward", "Toward you"], ["both", "Both ways"]] as const;
export const AXES = [["y", "Its up axis (y)"], ["x", "Its across axis (x)"]] as const;
export const OPS = [["new", "New part"], ["join", "Join to a part"], ["cut", "Cut from a part"]] as const;

export const COMBINES = [["join", "Join"], ["cut", "Cut"], ["intersect", "Intersect"]] as const;

export const DIST = "The distance is how far it is pushed, in inches, more than 0.";
const TURN = "The angle is how far it turns, in degrees, more than 0 and at most 360.";
export const DEPTH = `Enter a depth greater than 0 and at most ${FARTHEST} inches, or type through.`;
export const EDGE_AXES = ["X", "Y", "Z"] as const;
export const MAX_ROW = 32; // CAD: checkDrillRow bounds the total number of holes including the seed
export const BOX_INITIAL_SIZE = 0.125; // CAD: initial dialog value in inches, subject to replay for the chosen box
export const BOX_HELP = "Choose an earlier new solid. The selected group includes all straight edges parallel to the given world axis on a rectangular box.";
export const SHELL_HELP = "Choose an unmodified rectangular extrusion aligned with the world axes. Remove one face and thicken the remaining walls inward.";
export const COMBINE_HELP = "Join, cut or intersect two solids";
/** The box of each of these steps, as it is called there, and what is said of a number it does not take. */
export const boxSize = { shell: "Wall thickness", fillet: "Radius", chamfer: "Distance" } as const;
export const badBoxSize = (kind: keyof typeof boxSize, t: string) => tooFine(t) || `Enter a ${boxSize[kind].toLowerCase()} greater than 0 and at most ${FARTHEST} inches.`;
export const NO_SHELL_TARGET = "Choose an eligible rectangular extrusion.";
export const noResult = (kind: Feature["kind"]) => `The build result for this ${kind === "hole" ? "hole" : kind === "shell" ? "shell" : "edge finish"} is unavailable.`;
/** The step a tool starts with. */
export const newEdges = (kind: EdgeStep["kind"], name: string, into: string): EdgeStep => {
  const step = { name, into, edges: { straightAxis: "X" as const } };
  return kind === "fillet" ? { ...step, kind, r: BOX_INITIAL_SIZE } : { ...step, kind, d: BOX_INITIAL_SIZE };
};
export const newShell = (name: string, into: string): DrawnShell => ({ kind: "shell", name, into, open: { axis: "Z", side: "max" }, thickness: BOX_INITIAL_SIZE });
export const newCombine = (name: string, into: string, tool: string): DrawnCombine => ({ kind: "combine", name, into, tool, op: "join" });
/** What a Combine will do, in one line. */
export const combineWords = ({ op, into, tool }: DrawnCombine) => `${op === "cut" ? `${partName(into)} is kept, with the shape of ${partName(tool)} taken out of it.`
  : op === "intersect" ? `Only what the two share is kept, as ${partName(into)}.`
  : `The two become one part, ${partName(into)}.`} ${partName(tool)} is used up.`;
export function shellTargets(before: readonly DrawnStep[], replay: readonly DrawnStep[], parts: readonly Modelled[] | undefined) {
  return before.filter((s): s is DrawnExtrude => {
    if (!isNewPart(s) || s.kind !== "extrude" || before.some(d => !d.off && "into" in d && d.into === s.name)) return false;
    // Only a successful earlier Join consumes its tool. Check the complete replay
    // history, but never use a later Join to decide eligibility at an edited Shell.
    for (const step of before) {
      if (step.kind !== "combine" || step.off || step.tool !== s.name) continue;
      if (!parts || solidResult(replay, parts, s)?.status !== "ok") return false;
      const status = solidResult(replay, parts, step)?.status;
      if (status !== "broken" && status !== "skipped") return false;
    }
    try { shellBoxLengths(s.name, s, before); return true; } catch { return false; }
  });
}

/** The parts a Combine can use: made before it, and not used up by an earlier Combine. Without replay results every step is taken as built. */
export function combineTargets(before: readonly DrawnStep[], replay: readonly DrawnStep[], parts: readonly Modelled[] | undefined): string[] {
  const status = (step: ReplayStep) => parts ? solidResult(replay, parts, step)?.status : "ok";
  return before.filter(isNewPart).filter((part) => before.every((step) => {
    if (step.off || !isReplayStep(step)) return true;
    if (step.kind === "combine" && step.tool === part.name) return status(step) === "broken" || status(step) === "skipped";
    return targetOf(step) !== part.name || status(step) === "ok";
  })).map((part) => part.name);
}

export const MIRROR_AXES = [["x", "x (across)"], ["y", "y (up)"]] as const;
export const HOLE_HELP = "The sketch sets the centres and diameters. A depth in inches starts at the sketch plane and drills away from you in the sketch view. Through cuts across the full part along the same axis.";
export const MIRROR_HELP = "Use one through hole on a rectangular extrusion. Reflect the selected sketch coordinate about the offset from the sketch origin.";
export const DIAGONAL = "This row uses a saved custom direction.";
export const ROW_HELP = "Use a rectangular box. Count includes the first hole. Spacing is centre to centre.";
export const rowDirections = {
  top: ["+X", "-X", "+Y", "-Y"],
  front: ["+X", "-X", "+Z", "-Z"],
  side: ["+Y", "-Y", "+Z", "-Z"],
};

export function rowFields(step: DrawnHoleStep | null) {
  const row = step?.copies?.row;
  const vector = row?.step;
  const axis = Array.isArray(vector) && vector.filter(Boolean).length === 1 ? vector.findIndex(v => v !== 0) : -1;
  // Keep a saved diagonal intact. Its length alone cannot recover the signed components.
  const diagonal = Array.isArray(vector) && axis < 0 ? step : null;
  return { enabled: !!row, count: String(row?.n ?? 2), spacing: Array.isArray(vector) ? String(Math.hypot(...vector)) : "2",
    direction: axis < 0 ? "" : (vector![axis]! < 0 ? "-" : "+") + EDGE_AXES[axis], diagonal };
}

const EVERY_TURN = 360; // CAD: degrees of a whole turn, which a revolve without an angle makes
/** What was typed for a distance, a depth or a spacing, or for an angle (turn). Null when it is not one. */
export const readAmount = (t: string, turn = false): number | null => {
  if (turn && t.includes('"')) return null;
  try { const d = inches(t); return Number.isFinite(d) && d > 0 && (!turn || d <= EVERY_TURN) ? d : null; } catch { return null; }
};
/** What is typed in the size box of a step (step 2.8h): a number, or a formula with named sizes, which stands as typed where its number will, as in the design file. */
export const readUnits = (t: string, turn = false): number | null => {
  try { if (typeof typedSize(t) === "string") return t.trim() as unknown as number; } catch { return null; }
  return readAmount(t, turn);
};
const workedOut = (size: number | string, resolve: ResolveDrawing): number => resolve([{ kind: "extrude", name: "", sketch: "", distance: size as unknown as number }])[0]!.distance;
/** What a size of a step comes to, a formula worked out with the design's named sizes; null for one that cannot be. */
export const comes = (size: number | string, resolve: ResolveDrawing): number | null => {
  if (typeof size === "number") return size;
  try { const n = workedOut(size, resolve); return Number.isFinite(n) ? n : null; } catch { return null; }
};
/** In the new screen: read, the number as its box reads one, else a formula whose names the design has and that comes to more than 0. Too many places are none, as by command. */
export const orNamed = <N,>(read: N | null, t: string, resolve: ResolveDrawing, turn = false): N | number | null => {
  if (tooFine(t)) return null;
  const f = read ?? readUnits(t, turn);
  return typeof f !== "string" || f === read || (comes(f, resolve) ?? 0) > 0 ? f : null;
};
/** Why a number with too many places was not taken; "" for anything else. */
export const tooFine = (t: string) => { try { inches(t); } catch (e) { if (e instanceof PrecisionRefusal) return e.message; } return ""; };
/** The same, or what is wrong with a formula: a name the design does not have, a division by zero. "" when it is only out of its range. */
export const whyNot = (t: string, resolve: ResolveDrawing, turn = false): string => {
  const f: unknown = readUnits(t, turn);
  if (typeof f !== "string") return tooFine(t);
  try { workedOut(f, resolve); return ""; } catch (e) { return (e as Error).message.replace(/^ *distance: /, ""); }
};
/** The name or formula that held a size of this step as it is saved, when the step in hand has a plain number there, pulled or typed. */
export const heldBy = (saved: object | undefined, now: object): string | undefined => ["distance", "angle", "depth", "r", "d", "thickness"].map((k) => [saved, now].map((s) => (s as Record<string, unknown> | undefined)?.[k])).find(([a, b]) => typeof a === "string" && a !== "through" && typeof b === "number")?.[0] as string | undefined;
export const badCount = (t: string) => !/^\d+$/.test(t.trim()) || Number(t) < 2 || Number(t) > MAX_ROW;
export const badAngle = (t: string) => tooFine(t) || TURN;
export const angleOf = (step: DrawnRevolve) => step.angle ?? EVERY_TURN;

/** The sketches a step at this place in the list can be made from. */
export const profilesOf = (sketches: readonly DrawnSketch[], before: readonly DrawnStep[], hole: boolean) => sketches.filter((s) => !s.off && before.includes(s) && (!hole || hasCircles(s)));
/** A row and a mirror start from one circle alone. */
export const oneCircle = (sketch: DrawnSketch) => Object.values(sketch.items).filter(item => "circle" in item && !item.construction).length === 1;

/** A hole's mirror as its boxes show it. at: the offset that was read last, undefined while there is none. */
export function mirrorFields(step: DrawnHoleStep | null) {
  const saved = step?.mirror;
  return { enabled: !!saved, axis: saved?.axis ?? "x" as const, offset: String(saved?.at ?? ""), at: saved?.at };
}
/** The hole with its mirror changed. bad: why it could not be, and the step is then the hole without one. */
export function withMirror(preview: DrawnHoleStep, reflection: ReturnType<typeof mirrorFields>, patch: Partial<ReturnType<typeof mirrorFields>>): { draft: ReturnType<typeof mirrorFields>; step: DrawnHoleStep; bad: string } {
  const draft = { ...reflection, ...patch };
  if (patch.offset !== undefined) {
    try { draft.at = inches(patch.offset); } catch { draft.at = undefined; }
  }
  const { mirror: _, ...base } = preview;
  if (!draft.enabled) return { draft, step: base, bad: "" };
  if (draft.at === undefined || !Number.isFinite(draft.at)) {
    return { draft, step: base, bad: tooFine(draft.offset) || "Enter a signed offset in inches from the sketch origin. Zero is allowed." };
  }
  return { draft, step: { ...base, mirror: { axis: draft.axis, at: draft.at } }, bad: "" };
}
/** The hole with its row changed, as withMirror. axes: the ways its sketch lets a row go. savedStep: the hole as the design has it. */
export function withRow(preview: DrawnHoleStep, fields: ReturnType<typeof rowFields>, patch: Partial<ReturnType<typeof rowFields>>, axes: readonly string[], savedStep: DrawnHoleStep | null): { draft: ReturnType<typeof rowFields>; step: DrawnHoleStep; bad: string } {
  const draft = { ...fields, ...patch };
  if (draft.diagonal && (draft.diagonal.sketch !== preview.sketch || draft.diagonal.into !== preview.into)) draft.diagonal = null;
  if (!axes.includes(draft.direction)) draft.direction = axes[0] ?? "";
  const { copies: _, ...base } = preview;
  if (!draft.enabled) return { draft, step: base, bad: "" };
  if (draft.diagonal) return { draft, step: { ...base, copies: draft.diagonal.copies! }, bad: "" };
  // A saved spacing left alone is not typed again, however many places it has.
  const saved = rowFields(savedStep).spacing;
  const n = Number(draft.count), spacing = draft.spacing === saved ? Number(draft.spacing) : readAmount(draft.spacing);
  const direction = draft.direction;
  if (badCount(draft.count) || !spacing || spacing > FARTHEST) {
    return { draft, step: base, bad: badCount(draft.count)
      ? `Enter a whole count from 2 to ${MAX_ROW}, including the seed.`
      : tooFine(draft.spacing) || `Enter spacing greater than 0 and at most ${FARTHEST} inches.` };
  }
  const step: [number, number, number] = [0, 0, 0];
  step["XYZ".indexOf(direction[1]!)] = direction.startsWith("-") ? -spacing : spacing;
  return { draft, step: { ...base, copies: { row: { n, step } } }, bad: "" };
}

/** The wider top of a hole (step 2.8g). Both screens call the first box Across, and the second by this name. */
export const TOPS = [["plain", "Plain"], ["counterbore", "Counterbore"], ["countersink", "Countersink"]] as const;
export const topBox = { counterbore: "Top depth", countersink: "Top angle" } as const;
export type Top = keyof typeof topBox;
export const topOf = (step: DrawnHoleStep): Top | undefined => (step.counterbore ? "counterbore" : step.countersink ? "countersink" : undefined);
/** Its two sizes: how far across, and how deep a counterbore or what angle a countersink. */
export const topSizes = ({ counterbore, countersink }: DrawnHoleStep): [number, number] => (counterbore ? [counterbore.d, counterbore.depth] : [countersink?.d ?? 0, countersink?.angle ?? COUNTERSINK.angle]);
/** The hole with a top of this kind at the sizes it starts with: twice as far across as its widest circle, and half as deep. */
export const newTop = ({ counterbore: _, countersink: __, ...plain }: DrawnHoleStep, kind: Top | "plain", sketch: DrawnSketch): DrawnHoleStep => {
  const wide = Math.max(...Object.values(sketch.items).map((i) => ("circle" in i && !i.construction ? i.d : 0)));
  return kind === "plain" ? plain : { ...plain, ...(kind === "counterbore" ? { counterbore: { d: 2 * wide, depth: wide / 2 } } : { countersink: { d: 2 * wide, angle: COUNTERSINK.angle } }) };
};
/** One of the two sizes as it is typed, 0 the first: as readUnits, and null for a number that is out of its range. */
export const readTop = (kind: Top, which: number, t: string): number | null => {
  const angle = kind === "countersink" && which === 1, n = readUnits(t, angle);
  return typeof n === "number" && (angle ? n < COUNTERSINK.least || n > COUNTERSINK.most : n > FARTHEST) ? null : n;
};
export const badTop = (kind: Top, which: number, t: string): string => tooFine(t) || (which === 0 ? `Enter how far across the ${kind} is, greater than 0 and at most ${FARTHEST} inches.`
  : kind === "counterbore" ? `Enter how deep the counterbore is, greater than 0 and at most ${FARTHEST} inches.`
  : `Enter an angle for the countersink from ${COUNTERSINK.least} to ${COUNTERSINK.most} degrees. An inch flat head screw takes ${COUNTERSINK.angle}.`);
export const withTop = (step: DrawnHoleStep, kind: Top, which: number, n: number): DrawnHoleStep => ({ ...step, [kind]: { ...step[kind], [which === 0 ? "d" : kind === "counterbore" ? "depth" : "angle"]: n } });
/** What is said of it after the hole's own words, "" for a plain one. */
export const topWords = (step: DrawnHoleStep, show: (n: number) => string): string => {
  const kind = topOf(step), [d, more] = topSizes(step);
  return kind ? `, with a ${kind} ${show(d)} across ${kind === "counterbore" ? `and ${show(more)} deep` : `at ${more} degrees`}` : "";
};

export const partName = (value: unknown) => typeof value === "string" && value.trim() ? value : "(missing part)";
/** A size on the timeline: a formula as typed. */
const inWords = (size: number | string) => typeof size === "string" ? size : `${size} in`;
/** One line for the timeline: what a solid step comes to. */
export const solidTitle = (d: ReplayStep): string => {
  if (d.kind === "combine") {
    const into = partName(d.into), tool = partName(d.tool);
    return d.op === "cut" ? `Cut ${tool} out of ${into}` : d.op === "intersect" ? `Keep what ${into} and ${tool} share` : `Join ${tool} into ${into}`;
  }
  if (d.kind === "fillet" || d.kind === "chamfer") {
    // Tolerant file opening can leave a malformed step on the Timeline.
    const axis = d.edges?.straightAxis, size = d.kind === "fillet" ? d.r : d.d;
    const edges = axis === "X" || axis === "Y" || axis === "Z" ? `straight edges parallel to ${axis}` : "edges";
    const target = typeof d.into === "string" && d.into ? ` on ${d.into}` : "";
    const amount = typeof size === "string" || Number.isFinite(size) && size > 0 ? `, ${inWords(size)} ${d.kind === "fillet" ? "radius" : "distance"}` : "";
    return `${d.kind === "fillet" ? "Rounds" : "Chamfers"} ${edges}${target}${amount}`;
  }
  if (d.kind === "shell") return `Hollows ${d.into} inward by ${inWords(d.thickness)}, opening the ${d.open?.side} ${d.open?.axis} face`;
  if (d.kind === "hole") return `Drills circles from ${d.sketch} into ${d.into}, ${d.depth === "through" ? "through" : `${inWords(d.depth)} deep`}${topWords(d, inWords)}`;
  if (d.kind === "revolve") return `Turns ${d.sketch} ${d.angle ?? 360} degrees about its ${d.axis} axis${d.op === "join" ? ", joined" : d.op === "cut" ? ", cut" : ""}${d.into ? ` into ${d.into}` : ""}`;
  return `${d.op === "join" ? "Joins" : d.op === "cut" ? "Cuts" : "Pushes out"} ${d.sketch} ${typeof d.distance === "number" ? fraction(d.distance) : d.distance} ${d.way === "toward" ? "toward you" : d.way === "both" ? "both ways" : "away from you"}${d.into ? ` into ${d.into}` : ""}`;
};
