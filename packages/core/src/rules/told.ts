// Node only: loaded first (node --import) in a program a command starts while a shop's own rules are on (step AI3). That
// program then builds by the set the command holds, from its first line to its end, or stops in words.
import { Refusal } from "../refusal.ts";
import { useRules } from "./active.ts";
import { readSet } from "./store.ts";

const { set } = readSet(process.env.IVALDI_RULES_FILE ?? "");
if (set.key !== process.env.IVALDI_RULES_KEY) throw new Refusal("The shop's rules were changed just as this started, so nothing was made. Run it again.");
useRules(set);
