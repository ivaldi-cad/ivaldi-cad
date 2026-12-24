// The cabinet (case.cabinet@1): china cabinets and their hutches, towers and display cases, on the case builder of
// case-goods.ts behind a design file (docs/phase5/client-a-survey.md, step 12). Its parameters are the case builder's own
// (CASE_PARAMS): a hutch that stands on its base ("standing", Client A 5), a drawer row over the doors (Client A 7), a stacked
// case with open shelves above a door bay (Client A 8), a door pair with a flange (Client A 9), cord holes and slots by position
// (Client A 15), lights (R63, Client A 11), hung ("hang") or on the floor. The customer's notes are the console's (console.ts),
// which say each of those in the approval sets' words.
//
// Sources: gfd-design-agent/furniture-types/cabinets-and-storage.md and case-goods-common.md, through case-goods.ts;
// goldens: Client A's china cabinet base and hutch, fireplace tower and wall display case (goldens/cabinets/).
import type { Build, Override } from "../design.ts";
import { build as buildCase, CASE_PARAMS } from "./case-goods.ts";
import { customer } from "./console.ts";

export const ID = "case.cabinet@1";
/** Every setting a cabinet takes, in the order the case builder reads them. */
export const PARAMS = CASE_PARAMS;

export function build(params: Record<string, unknown>, saved: readonly Override[] = []): Build {
  const c = buildCase(params, saved);
  return { parts: c.parts, notes: c.notes, customer: customer(params) };
}

export { customer };
