// Step 2.37: the thread the modeller works on beside the server (modeller.ts): one question at a time, answered as the server
// would have answered it itself. The solid bodies stay here; only the answer goes back.
import { parentPort } from "node:worker_threads";
import { Refusal } from "@gerarden-cad/core";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { loadRuleSet, type RuleSet } from "@gerarden-cad/core/rules/load";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { listenerFolders } from "./journal.ts";
import { Dropped, type Reply, type Sent } from "./modeller.ts";
import { modelled, type Ask } from "./solids.ts";

const reply = (r: Reply) => parentPort!.postMessage(r);
let last: RuleSet | undefined; // the set of the question before, kept so that what is worked out from it is kept too
// With no parent this file was only loaded, as tests/rules-at-load.test.ts loads every file, and there is nothing to answer.
parentPort?.on("message", async ({ ask, data, rules, drop }: Sent) => {
  const work = () => modelled(ask as Ask, () => { if (Atomics.load(drop, 0)) throw new Dropped(); });
  try {
    last = [activeRules(), last].find((s) => s?.key === rules.key) ?? loadRuleSet(JSON.parse(rules.text));
    const set = last;
    reply({ answer: await listenerFolders.run({ data, backup: undefined }, () => withRules(set, work)) }); // it reads kept files only, and writes nothing
  }
  catch (e) { reply(e instanceof Refusal ? { refusal: e.message } : { failed: (e as Error)?.message ?? String(e) }); }
});
