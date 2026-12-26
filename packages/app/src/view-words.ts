// What the view says of itself and the rules of its tools, for both screens (step S4, piece B5).
import type { Part } from "@gerarden-cad/core/part";
import type { SolidPart } from "@gerarden-cad/core/solids";
import { fraction } from "@gerarden-cad/core/units";
import type { Plan } from "./explode.ts";
import { properties } from "./properties.ts";
import type { Axis, Measured } from "./viewer.ts";

/** Why Explode is switched off: nothing in the piece comes off. */
export const NOT_APART = "This piece does not come apart yet";
export const whole = (plan: Plan | null) => plan?.moves.size === 0;
/** How far apart the piece is, in words. */
export const percent = (apart: number) => `${Math.round(apart * 100)}%`;

export const SHOW_ALL = "Show everything";
export const onlyWords = (assembly: string) => `Only ${assembly}`;
export const ACROSS: readonly (readonly [Axis, string])[] = [["x", "across X"], ["y", "across Y"], ["z", "across Z"]];

/** What the new screen says beside what is on in the view. */
export const SAY = {
  pickSlice: "Click a face to slice along it, or pick X, Y or Z.",
  uncut: "Only the view changes. The weight, the cut list, the checks and the shop files are of the whole piece.",
  glass: "Keeps the rest as glass, instead of hiding it",
  gone: "The place you picked is out of sight now, so it is let go of. Pick one that shows.",
  leans: (across: string) => `That face leans. A slice goes straight across X, Y or Z, so the nearest was taken: ${across}.`,
  grab: "Pull it to move the slice, or use the arrow keys",
  outside: (lo: string, hi: string) => `The piece runs from ${lo} to ${hi} here.`,
};
/** Each thing that is on in the view, in words. */
export const viewSaid = ({ axis, only, xray, apart, quick }: { axis: Axis | ""; only: string; xray: boolean; apart: number; quick: boolean }): string[] => [
  ...(axis ? [`Sliced ${ACROSS.find(([a]) => a === axis)![1]}`] : []), ...(only ? [`Only ${only} shows${xray ? ", the rest as glass" : ""}`] : []), ...(apart > 0 ? [`${percent(apart)} apart`] : []), ...(quick ? ["Finished look"] : [])];

/** The line under a part's name at the mouse. */
export const tipWords = (p: Part | SolidPart) => ("sizeText" in p ? [p.assembly, ...(p.sizeText ? [`size ${p.sizeText}`] : [])].join("; ") : `${p.assembly}; ${properties(p).filter(([k]) => /Size|Length|Stock/.test(k)).map(([k, v]) => `${k.toLowerCase()} ${v}`).join("; ")}`);
export const builtIn = (ms: number) => `built in ${ms.toFixed(0)} ms`;

/** The readout over the view: the measure while measuring, else what stays together while the piece is apart. */
export function readout({ measuring, measured, apart, plan }: { measuring: boolean; measured: Measured | "first" | null; apart: number; plan: Plan | null }): string {
  if (!measuring) return apart > 0 && plan?.held.length ? `Stays together: ${plan.held.join(", ")}` : "";
  return measured === null ? "Click a first point" : measured === "first" ? "Click a second point"
    : `${fraction(measured.d)} (X ${fraction(measured.dx)}, Y ${fraction(measured.dy)}, Z ${fraction(measured.dz)}); ${measured.d.toFixed(4)}`;
}
