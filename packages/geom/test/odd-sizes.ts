// node packages/geom/test/odd-sizes.ts bar|cabinet start count
// One JSON line per fault on stdout. Replay with its seed and count 1.
import { bar, cabinet, intentOf, Refusal, type Part } from "@gerarden-cad/core";
import { failed, runChecks } from "../src/index.ts";
import { oddSize, offers, requestedParts, type OddDesign } from "./furniture-maker.ts";

const kind = process.argv[2], start = Number(process.argv[3]), count = Number(process.argv[4]);
if ((kind !== "bar" && kind !== "cabinet") || !Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count < 1 || start + count > 2 ** 31)
  throw new Error("Give bar or cabinet, a nonnegative starting seed and a positive count within the generator period.");
const template = kind === "bar" ? bar : cabinet;
const reasons = new Map<string, number>();
const causes = [
  [/^Every bay/, "no front rails"], [/^The enclosure divider/, "shared depth rail"], [/^The backer/, "covered vents"],
  [/^The LED strip .*would cross/, "light across steel"], [/^The back top gusset/, "back gusset"],
  [/^The top gusset on/, "appliance gusset"], [/^The front gusset/, "front gusset"], [/^The sink/, "sink on gusset"], [/^The LED strip/, "light across sink"],
  [/^The shel.*?would leave too little/, "shelf above floor"], [/^The shel.*?would put a ledger/, "shelf spacing"],
  [/^The shel.*?would run into the sink/, "shelf under sink"], [/^The shel.*?door catch/, "door catch"],
  [/^The LED .*back ledger/, "light across ledger"], [/^The end ledger/, "no ledger length"],
  [/^The LED .*back gusset/, "light across back gusset"],
] as const;
let built = 0, refused = 0, retries = 0, faults = 0;
for (let seed = start; seed < start + count; seed++) {
  if (seed > start && (seed - start) % 500 === 0) console.error({ kind, through: seed - 1, built, refused, retries, faults });
  const params = oddSize(kind, seed);
  let refusal: string | undefined, offer: OddDesign | undefined;
  const fault = (why: unknown) => {
    console.log(JSON.stringify({ kind, seed, why, refusal, params, offer }));
    faults++;
  };
  const check = (parts: Part[], p: OddDesign) => {
    for (const issue of requestedParts(p, parts)) fault(issue);
    for (const c of failed(runChecks(parts, intentOf({ template: template.ID, params: p })))) fault([c.state, c.rule, c.name, c.measured, c.parts]);
    if (JSON.stringify(parts).includes("null")) fault("Non-finite or missing value");
  };
  try {
    let parts;
    try { parts = template.build(params).parts; }
    catch (e) {
      if (!(e instanceof Refusal) || !e.message.trim()) throw e;
      refused++;
      refusal = e.message;
      // One row per design, by the first obstruction even when the edit has several steps.
      const first = refusal.split(":")[0]!;
      const reason = causes.find(([re]) => re.test(first))?.[1] ?? "unknown";
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      if (reason === "unknown") throw new Error("Unclassified refusal");
      for (offer of offers(params, refusal)) {
        retries++;
        try { check(template.build(offer).parts, offer); }
        catch (err) { fault(String(err)); }
      }
      continue;
    }
    built++;
    check(parts, params);
  } catch (e) { fault(String(e)); }
}
console.error({ kind, start, count, built, refused, reasons: Object.fromEntries(reasons), retries, faults });
if (faults) process.exitCode = 1;
