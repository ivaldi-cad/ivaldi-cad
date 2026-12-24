// Node only (core's index does not export this file): one command or request, one rule set, from its start to its end.
// Commands and requests wait on the solid modeller and on files, and another can start, or a person can approve a rule,
// while they wait. Each still reads the set it started with, so an answer is never made of two.
import { AsyncLocalStorage } from "node:async_hooks";
import { holdRulesWith } from "./active.ts";
import type { RuleSet } from "./load.ts";

const holding = new AsyncLocalStorage<RuleSet>();
holdRulesWith(() => holding.getStore());

/** Runs the work, and everything it waits for, under this set. */
export const withRules = <T>(set: RuleSet, work: () => T): T => holding.run(set, work);
