// A size as it is typed and as it is shown (step S3): inches and fractions as everywhere in the app, and a thickness by its gauge.
import { evalFormula } from "@gerarden-cad/core/sizes";
import { GAUGE_T } from "@gerarden-cad/core/stock";
import { decimal, EPS, fraction, isSixteenth } from "@gerarden-cad/core/units";

/** What was typed, in inches; null when it is not a size. 4, 4.5, 4-1/2, 3/8, 5 in, 4-1/2 + 1/16, 11 ga. */
export function readSize(text: string): number | null {
  const ga = /^(\d+)\s*(?:ga|gauge)\.?$/i.exec(text.trim());
  if (ga) return (GAUGE_T as Record<string, number>)[`${ga[1]}ga`] ?? null;
  // 4-1/2 is four and a half here, as on every drawing; a formula would ask whether a half is taken off.
  try { const n = evalFormula(text.replace(/\s*(?:in\.?|inch|inches)$/i, "").replace(/(\d)-(\d+\/\d+)/g, "$1 $2"), {}); return Number.isFinite(n) ? n : null; } catch { return null; }
}
/** What is said of a size that cannot be read. */
export const notSize = (text: string | undefined, more = ""): string => `"${text ?? ""}" is not a size here. Write 4, 4.5, 4-1/2, 3/8 or 11 ga${more}.`; // CAD: examples of how a size is written
/** A size that reads back as itself: a fraction to the sixteenth, or its decimal when it is off them. A formula of a solid step stands as typed (step 2.8h). */
export const showSize = (n: number | string): string => (typeof n === "string" ? n : isSixteenth(n) ? fraction(n) : decimal(n));
/** The same, but a size with more places than are shown has them all: a box that takes a size back must not round it. */
export const exactSize = (n: number | string): string => (typeof n === "string" ? n : readSize(showSize(n)) === n ? showSize(n) : String(n));
/** A thickness: by its gauge when it is one. */
export const showThick = (n: number | string): string => typeof n === "string" ? n : Object.entries(GAUGE_T).find(([, t]) => Math.abs(t - n) < EPS)?.[0].replace("ga", " ga") ?? showSize(n);
