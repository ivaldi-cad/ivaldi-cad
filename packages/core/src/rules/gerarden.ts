// Gerarden's rule set (docs/rule-sets.md section 7): the default every build reads until RS3 threads
// a set through. The numbers and the rules are data in gerarden.json; this loads and checks them once.
// The sources (which name customers) are in gerarden.sources.json and reach only provenance.ts.
import json from "./gerarden.json" with { type: "json" };
import { loadRuleSet, type RuleSet } from "./load.ts";

export type GerardenKey = keyof typeof json.numbers | keyof typeof json.machines.laser | keyof typeof json.machines.saw;

/** Gerarden's set, the default. */
export const GERARDEN: RuleSet = loadRuleSet(json);
