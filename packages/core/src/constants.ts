// The shop's numbers (HANDOFF 4.2), read from Gerarden's rule set, rules/gerarden.json (docs/rule-sets.md
// sections 7 and 8): C keeps the exports it had, so every v("KEY") returns the value it did. C reaches the
// browser, so each entry carries value, unit and rule only. Where each number came from and when is in
// rules/gerarden.sources.json, which Node code reads through rules/provenance.ts and the app never sees.
// Tests pin the numbers as literals in the test files, never by reading this file (HANDOFF 8.3).
import { GERARDEN, type GerardenKey } from "./rules/gerarden.ts";

export interface Constant { readonly value: number; readonly unit: string; readonly rule: string }

/** Every number of Gerarden's set, in its order (the machine keys last); every entry and C frozen. */
export const C = Object.freeze(Object.fromEntries(GERARDEN.keys().map((k) => {
  const { value, unit, rule } = GERARDEN.entry(k);
  return [k, Object.freeze({ value, unit, rule })];
}))) as { readonly [K in GerardenKey]: Constant };

/** Shorthand for a constant's value. */
export const v = (k: GerardenKey): number => C[k].value;

/** The Blum slides the shop buys (R15), each with the length of the mount blank its slide plates are cut from (R16). */
export const SLIDE_BLANKS: Readonly<Record<number, number>> = { 12: v("SLIDE_BLANK_12"), 15: v("SLIDE_BLANK_15"), 18: v("SLIDE_BLANK_18"), 21: v("SLIDE_BLANK_21") };
