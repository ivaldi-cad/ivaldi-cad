// Puts the shop's own rules on for a tool that builds (step AI3), before it does anything: the ones in Ivaldi's data folder,
// and for a tool another program starts, only if they are the ones that program holds. They stay on until the tool ends.
import { Refusal } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import { rulesAsTold } from "@gerarden-cad/core/rules/store";
import { dataDir } from "../packages/server/src/journal.ts";

try { useRules(rulesAsTold(dataDir())); } catch (e) {
  if (!(e instanceof Refusal)) throw e;
  console.error(e.message);
  process.exit(2);
}
