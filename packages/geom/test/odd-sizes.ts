// node packages/geom/test/odd-sizes.ts bar|cabinet start count
// One JSON line per fault on stdout. Replay with its seed and count 1.
import { bar, cabinet, intentOf, Refusal } from "@gerarden-cad/core";
import { failed, runChecks } from "../src/index.ts";
import { oddSize } from "./furniture-maker.ts";

const kind = process.argv[2], start = Number(process.argv[3]), count = Number(process.argv[4]);
if ((kind !== "bar" && kind !== "cabinet") || !Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count < 1 || start + count > 2 ** 31)
  throw new Error("Give bar or cabinet, a nonnegative starting seed and a positive count within the generator period.");
const template = kind === "bar" ? bar : cabinet;
let built = 0, refused = 0, faults = 0;
for (let seed = start; seed < start + count; seed++) {
  const params = oddSize(kind, seed);
  const fault = (why: unknown) => {
    console.log(JSON.stringify({ kind, seed, why, params }));
    faults++;
  };
  try {
    let parts;
    try { parts = template.build(params).parts; }
    catch (e) {
      if (!(e instanceof Refusal) || !e.message.trim()) throw e;
      refused++;
      continue;
    }
    built++;
    for (const c of failed(runChecks(parts, intentOf({ template: template.ID, params })))) fault([c.state, c.rule, c.name, c.measured, c.parts]);
    if (JSON.stringify(parts).includes("null")) fault("Non-finite or missing value");
  } catch (e) { fault(String(e)); }
}
console.error({ kind, start, count, built, refused, faults });
if (faults) process.exitCode = 1;
