// The part being drawn and what was typed for it (QA 12 Dec 2026, BUG-04 and CODE-02). The plate, member or frame being
// drawn lives in the app's own state, not in its panel, so a tab change, a pick in the 3D view, a menu jump or a timeline
// step never drops it; each size box keeps its own text until it is read, and its own refusal until it is fixed.
import type { Design } from "@gerarden-cad/core/design";
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import { resolveSizes } from "@gerarden-cad/core/sizes";
import { fraction, fractionWithDecimal, parseInches } from "@gerarden-cad/core/units";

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

export const drawnInches = (value: number | string): string => typeof value === "string" ? value : fraction(value);

/** Inches from what was typed: 4, 4.5, 4-1/2, 3/8; also a sum or difference such as 4-1/2 + 1/16. */
export function inches(text: string): number {
  const t = text.trim();
  if (t === "") throw new Error("empty");
  // A sum or difference of sizes, each read as a size ("12 - 1/2" is twelve less a half; "12-1/2" is twelve and a half).
  const parts = t.split(/\s+([+-])\s+/);
  let total = 0, sign = 1;
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) { sign = parts[i] === "-" ? -1 : 1; continue; }
    const p = parts[i]!.replace(/"$/, "");
    const n = /^-?\d*\.\d+$|^-?\d+\.?$/.test(p) ? Number(p) : parseInches(p);
    if (!Number.isFinite(n)) throw new Error("not a size");
    total += sign * n;
  }
  return total;
}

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

const without = (t: Texts, keys: (k: string) => boolean): Texts => Object.fromEntries(Object.entries(t).filter(([k]) => !keys(k)));
/** The boxes' text and refusals with some keys taken away (a row taken out takes its boxes with it). */
export const drop = <T extends Boxes>(b: T, keys: (k: string) => boolean): T => ({ ...b, typed: without(b.typed, keys), bad: without(b.bad, keys) });

/**
 * One size box. It shows the size to the sixteenth, with the exact decimal when it is off the sixteenths ("12-1/16
 * [12.0313]"), so retyping what is shown keeps the size (QA BUG-08). Text that is not inches is refused in plain words and
 * stays in the box, red, until it is fixed; while it does, the part cannot be made (QA CODE-02). Typing in a red box takes
 * its refusal away until the box is read again (on Enter, or when it is left), so the button it held is free for the
 * click that reads it (QA review R10: the first click on a held button was lost).
 */
export function sizeBox<T extends Boxes>(b: T, update: Update<T>, key: string, now: number | string, set: (x: number) => void, label: string) {
  const bad = b.bad[key];
  const shown = typeof now === "string" ? now : fractionWithDecimal(now);
  return (
    <input aria-label={label} class={bad ? "num bad" : "num"} aria-invalid={bad ? "true" : undefined} value={b.typed[key] ?? shown}
      onInput={(e) => { const t = (e.target as HTMLInputElement).value; update((x) => ({ ...x, typed: { ...x.typed, [key]: t }, bad: without(x.bad, (k) => k === key) })); }}
      onChange={(e) => {
        const t = (e.target as HTMLInputElement).value;
        if (typeof now === "string" && t === now) {
          update((x) => drop(x, (k) => k === key));
          return;
        }
        let v: number;
        try { v = inches(t); } catch {
          update((x) => ({ ...x, typed: { ...x.typed, [key]: t }, bad: { ...x.bad, [key]: `${label}: "${t}" is not inches. Write 4, 4.5, 4-1/2 or 3/8; a sum such as 4-1/2 + 1/16 works too.` } }));
          return;
        }
        set(v);
        update((x) => drop(x, (k) => k === key));
      }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).dispatchEvent(new Event("change", { bubbles: true })); }} />
  );
}

/** Every refusal the boxes hold, in the order they were made. */
export const refusals = (b: Boxes): string[] => Object.values(b.bad);

/**
 * On the button that makes a part: the box still being typed in is read before the click lands (QA review R10), also
 * where a click does not take the focus off it (Safari on a Mac), so a part is never made from the size before.
 */
export const readTyped = (): void => { const a = document.activeElement; if (a instanceof HTMLInputElement) a.blur(); };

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
