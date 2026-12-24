// The shop's numbers (HANDOFF 4.2), read from Gerarden's rule set, rules/gerarden.json (docs/rule-sets.md
// sections 7 and 8): C keeps the exports it had, so every v("KEY") returns the value it did. C reaches the
// browser, so each entry carries value, unit and rule only. Where each number came from and when is in
// rules/gerarden.sources.json, which Node code reads through rules/provenance.ts and the app never sees.
// Tests pin the numbers as literals in the test files, never by reading this file (HANDOFF 8.3).
import { activeRules, live } from "./rules/active.ts";
import { GERARDEN, type GerardenKey } from "./rules/gerarden.ts";

export interface Constant { readonly value: number; readonly unit: string; readonly rule: string }

/** Every number of Gerarden's set, in its order (the machine keys last); every entry and C frozen. */
export const C = Object.freeze(Object.fromEntries(GERARDEN.keys().map((k) => {
  const { value, unit, rule } = GERARDEN.entry(k);
  return [k, Object.freeze({ value, unit, rule })];
}))) as { readonly [K in GerardenKey]: Constant };

/** A shop number of the rules that are on (rules/active.ts). C above stays the built-in set's own table. */
export const v = (k: GerardenKey): number => activeRules().num(k);

/** The slides' own lengths (R15), short to long: what is made, not a rule of the shop. */
export const SLIDE_SIZES: readonly number[] = [12, 15, 18, 21]; // CAD: the lengths the slides are made in
/** The Blum slides the shop buys (R15), each with the length of the mount blank its slide plates are cut from (R16). */
export const SLIDE_BLANKS: Readonly<Record<number, number>> = live(() => ({ 12: v("SLIDE_BLANK_12"), 15: v("SLIDE_BLANK_15"), 18: v("SLIDE_BLANK_18"), 21: v("SLIDE_BLANK_21") }));
