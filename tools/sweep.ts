// The test furniture sweep (Dave, 10 Dec 2026): make many designs on purpose, build each in memory, run every house check
// (collisions, 4.3, and door and drawer travel, R68, among them) and a few checks of its own, and print only what is wrong,
// grouped, with the simplest design that shows each problem. No browser, no Blender, no files written: one process, seconds.
//
//   node tools/sweep.ts [cases per template, default 300] [seed]
//
// Three outcomes per design. Passes: built, every check passing. Refused: the template said no, in plain words (fine: it
// guards a house rule). Problem: the template took it and then a check failed or skipped, the build crashed, a number came
// out not-a-number, or two builds of the same design differ. Only problems are bugs.
import { bedPicket, bedPlatform, consoleCase, intentOf, Refusal, tableConference, tableLeg, type Build } from "@gerarden-cad/core";
import { runChecks, type Check } from "../packages/geom/src/index.ts";
import { makers } from "../packages/geom/test/furniture-maker.ts";

const N = Number(process.argv[2] ?? 300);
const { aCase, aPicket, aPlatform, allTables, aLegTable } = makers(Number(process.argv[3] ?? 20261210));

// ---- the sweep

/** Checks the template cannot pass yet, by decision: none since the shelf ledgers came (Dave, 2026-12-10). */
const KNOWN: RegExp[] = [];
interface Problem { template: string; key: string; what: string; params: Record<string, unknown>; parts: number }
const problems = new Map<string, Problem>();
const counts: Record<string, { pass: number; refused: number; problem: number; known: number; ms: number }> = {};
const refusals = new Map<string, number>();

function note(template: string, key: string, what: string, params: Record<string, unknown>, parts: number) {
  const k = `${template} | ${key}`, had = problems.get(k);
  // Keep the simplest design that shows it: the fewest parts.
  if (!had || parts < had.parts) problems.set(k, { template, key, what, params, parts });
  counts[template]!.problem++;
}

function sweep(template: string, build: (p: Record<string, unknown>) => Build, make: () => Record<string, unknown>[]) {
  counts[template] = { pass: 0, refused: 0, problem: 0, known: 0, ms: 0 };
  for (const params of make()) {
    const t0 = performance.now();
    let b: Build;
    try { b = build(params); } catch (e) {
      if (e instanceof Refusal) { counts[template]!.refused++; const w = e.message.replace(/[\d\-\/."]+/g, "#").slice(0, 90); refusals.set(`${template} | ${w}`, (refusals.get(`${template} | ${w}`) ?? 0) + 1); }
      else note(template, `CRASH ${(e as Error).message.slice(0, 80)}`, (e as Error).stack?.split("\n").slice(0, 3).join(" / ") ?? "", params, 0);
      continue;
    }
    let checks: Check[];
    try { checks = runChecks(b.parts, intentOf({ template, params })); } catch (e) { note(template, `CHECKS CRASH ${(e as Error).message.slice(0, 80)}`, "", params, b.parts.length); continue; }
    counts[template]!.ms += performance.now() - t0;
    const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => ({ c, line: `${c.state} ${c.rule} ${c.name}` }));
    const real = bad.filter((x) => !KNOWN.some((k) => k.test(x.line)));
    const json = JSON.stringify(b.parts);
    if (json.includes("null")) note(template, "NOT-A-NUMBER in a part", "a part's numbers came out NaN or missing", params, b.parts.length);
    if (JSON.stringify(build(params).parts) !== json) note(template, "TWO BUILDS DIFFER", "the same design built twice gave different parts", params, b.parts.length);
    for (const x of real) note(template, x.line, `${x.c.measured}${x.c.parts?.length ? ` [${x.c.parts.slice(0, 3).join("; ")}]` : ""}`, params, b.parts.length);
    if (!real.length && bad.length) counts[template]!.known++;
    else if (!real.length) counts[template]!.pass++;
  }
}

const many = (f: () => Record<string, unknown>) => () => Array.from({ length: N }, f);
const t0 = performance.now();
sweep(consoleCase.ID, consoleCase.build, many(aCase));
sweep(bedPicket.ID, bedPicket.build, many(aPicket));
sweep(bedPlatform.ID, bedPlatform.build, many(aPlatform));
sweep(tableConference.ID, tableConference.build, allTables);
sweep(tableLeg.ID, tableLeg.build, many(aLegTable));

console.log(`SWEEP seed ${process.argv[3] ?? 20261210}, ${N} per template, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
for (const [t, c] of Object.entries(counts)) {
  const built = c.pass + c.known + c.problem;
  console.log(`  ${t}: ${c.pass} pass, ${c.refused} refused, ${c.problem} problem lines; ${built ? (c.ms / Math.max(1, c.pass + c.known)).toFixed(0) : "-"} ms a design`);
}
console.log(`PROBLEMS ${problems.size} kinds`);
for (const p of [...problems.values()].sort((a, b) => a.key.localeCompare(b.key))) {
  console.log(`\n## ${p.template} | ${p.key}\n   ${p.what.slice(0, 400)}\n   simplest (${p.parts} parts): ${JSON.stringify(p.params)}`);
}
if (process.argv.includes("--refusals")) {
  console.log("\nREFUSALS (most common first)");
  for (const [k, n] of [...refusals].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${n}  ${k}`);
}
process.exitCode = problems.size ? 1 : 0;
