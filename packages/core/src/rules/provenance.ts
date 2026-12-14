// Where each of Gerarden's numbers came from, and when. Node only: core's index does not export this
// file, and the bundle test in server.test.ts proves no source reaches the app (the sources name
// customers). Loading the set with its sources here means a sources file that does not match the
// set stops every Node caller at once.
import json from "./gerarden.json" with { type: "json" };
import sources from "./gerarden.sources.json" with { type: "json" };
import type { GerardenKey } from "./gerarden.ts";
import { loadRuleSet, type SourceEntry } from "./load.ts";

const set = loadRuleSet(json, sources);
const flat = Object.fromEntries(set.keys().map((k) => [k, Object.freeze({ ...sources.numbers[k as keyof typeof sources.numbers] ?? (sources.machines.laser as Record<string, SourceEntry>)[k] ?? (sources.machines.saw as Record<string, SourceEntry>)[k] })]));

export const PROVENANCE = Object.freeze(flat) as { readonly [K in GerardenKey]: SourceEntry };
