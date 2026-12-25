// What a part being drawn holds while it is typed, for both screens (moved out of boxes.tsx in step S4, piece A1): the editor
// itself, the text of each box until it is read, its refusal until it is fixed, and how a size is read. No screen in it.
import type { Design } from "@gerarden-cad/core/design";
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import { Refusal } from "@gerarden-cad/core/refusal";
import { resolveSizes } from "@gerarden-cad/core/sizes";
import { fractionWithDecimal, PrecisionRefusal, typedInches, typedSize } from "@gerarden-cad/core/units";

export type ResolveDrawing = <T extends DrawnStep>(steps: T[]) => T[];

/** Resolve display and geometry copies with the current design's named sizes and settings. */
export function drawingSizes(design: Design | undefined): ResolveDrawing {
  return <T extends DrawnStep,>(drawn: T[]) =>
    design ? resolveSizes({ ...design, drawn }).design.drawn as T[] : drawn;
}

/** A broken step can still be opened to correct its source values. */
export function sizedStep<T extends DrawnStep>(step: T, resolve: ResolveDrawing): T | undefined {
  try { return resolve([step])[0]; } catch { return undefined; }
}

export const drawnInches = (value: number | string): string => typeof value === "string" ? value : fractionWithDecimal(value);

export const inches = typedInches;

export type Texts = Record<string, string>;
/** Text typed in a box and not read yet, by the box's key; and each box's refusal, by the same key (QA CODE-02). */
export interface Boxes { typed: Texts; bad: Texts }
export type Update<T extends Boxes> = (f: (b: T) => T) => void;

/**
 * The part being drawn: the one it started from in the design's list (null for a new part), the part as drawn so far,
 * how it started (to tell whether anything would be lost), and the boxes' text.
 */
export interface Ed<T> extends Boxes { orig: T | null; item: T; start: T }

/** A new editor on a part: the part itself, or a new one when orig is null. */
export const editor = <T,>(orig: T | null, fresh: () => T): Ed<T> => {
  const item = structuredClone(orig ?? fresh());
  return { orig, item, start: structuredClone(item), typed: {}, bad: {} };
};

/** Something in the editor would be lost if it closed now: the part changed, or a box holds text not read yet. */
export const differs = (e: Ed<unknown> | null): boolean =>
  !!e && (JSON.stringify(e.item) !== JSON.stringify(e.start) || Object.keys(e.typed).length > 0);

/** The texts with some keys taken away. */
export const without = (t: Texts, keys: (k: string) => boolean): Texts => Object.fromEntries(Object.entries(t).filter(([k]) => !keys(k)));
/** The boxes' text and refusals with some keys taken away (a row taken out takes its boxes with it). */
export const drop = <T extends Boxes>(b: T, keys: (k: string) => boolean): T => ({ ...b, typed: without(b.typed, keys), bad: without(b.bad, keys) });

/** What is typed in a size box, in inches; or, where the box takes one, a formula of named sizes. Throws when it is neither. */
export const readBox = (key: string, t: string, formula: boolean): number | string => (formula ? typedSize : inches)(t, key === "w" || key === "h" ? key + "=" : "");
/** A size that is one, but that its box cannot take: it brings its own words. */
export class BoxRefusal extends Refusal {}
/** What is said of text that a size box could not take, by the box's name. */
export const boxWords = (label: string, t: string, error: unknown): string =>
  error instanceof PrecisionRefusal || error instanceof BoxRefusal ? error.message : `${label}: "${t}" is not inches. Write 4, 4.5, 4-1/2 or 3/8; a sum such as 4-1/2 + 1/16 works too.`; // CAD: examples of how a size is written

/** Every refusal the boxes hold, in the order they were made. */
export const refusals = (b: Boxes): string[] => Object.values(b.bad);

/** Why a button that changes the design's parts waits: a save under way (QA review R3), a design still being built (R11). */
export const SAVING = "Saving the version; a moment";
export const HELD = "Wait a moment: the design just picked is being built, and a new part starts past it";

/**
 * A refusal from the design's checks with what to do about it added (QA UX-04): a hole or slot that runs off the plate
 * (or off a shaped plate's edge) says to move it or make the plate bigger. Its position is written with a decimal point
 * ("at 4.5, 2"), so the pattern takes any text up to "runs off" (final review). Any other refusal is returned as it is.
 */
export function howToFix(refusal: string): string {
  const m = refusal.match(/\b(hole|slot) (\d+) at .*? runs off the plate/);
  return m ? `${refusal} Move ${m[1]} ${m[2]} or make the plate bigger.` : refusal;
}
