// RS3's ratchet (docs/rule-sets.md section 12, item 3): the shop numbers and words left in the engine's code.
// Each count is pinned per file in rules-hardcoded.counts.json. A count that rises fails: read the number from
// the set, or mark a true CAD constant `// CAD: <reason>`. A count that falls fails too, until it is lowered
// in the same commit, so the pins only go down.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { scan, countSource } from "../tools/rules-hardcoded.mjs";

const PINNED = JSON.parse(fs.readFileSync(new URL("./rules-hardcoded.counts.json", import.meta.url), "utf8"));

test("the scanner counts code numbers, shop words and unit numbers, not comments or marked lines", () => {
  const src = [
    "// 0.625 in a comment",
    "const a = x - 0.625, b = 1, c = 2, d = 90; /* 16 */",
    "const t = `${w - 0.375} on a 24 ft stick, 1-1/2\" strap, 11 ga, 3/16 holes, Blum`;",
    "const k = 25.4; // CAD: millimetres to the inch",
    "if (/[\\\\/:*?\"<>|]/.test(name)) n = w / 4;",
  ].join("\n");
  assert.deepEqual(countSource(src), { numbers: 3, words: 1, units: 4 });
});

test("shop numbers left in the engine only go down (counts pinned per file)", () => {
  const now = scan();
  const diff = [...new Set([...Object.keys(now), ...Object.keys(PINNED)])].sort().flatMap((f) => {
    const a = PINNED[f] ?? { numbers: 0, words: 0, units: 0 }, b = now[f] ?? { numbers: 0, words: 0, units: 0 };
    return ["numbers", "words", "units"].filter((k) => a[k] !== b[k])
      .map((k) => `${f} ${k}: pinned ${a[k]}, now ${b[k]} (${b[k] > a[k] ? "read it from the rule set or mark it // CAD:" : "lower the pin in rules-hardcoded.counts.json"})`);
  });
  assert.deepEqual(diff, []);
});
