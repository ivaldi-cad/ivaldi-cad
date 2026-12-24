// Step AI3: no file may work a value out from the rules while it loads. It would keep that number when a shop's own rules
// go on, and the program would build by one set and speak by another. This loads every file with a rule set that notes who
// reads it. A value is worked out when it is asked for: a function, or live() or perRules() in core's rules/active.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { holdRulesWith } from "../packages/core/src/rules/active.ts";
import "../packages/core/src/rules/scope.ts"; // it sets how the set is found, so it goes before the test does
import { GERARDEN } from "../packages/core/src/rules/gerarden.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const files = fs.globSync("packages/*/src/**/*.{ts,tsx}", { cwd: ROOT }).map((f) => f.split(path.sep).join("/")).sort();
/** Programs that start work as soon as they load: they hold no table, only the start. */
const STARTS = new Set(["packages/cli/src/ivaldi.ts", "packages/cli/src/write-guide.ts", "packages/mcp/src/server.ts", "packages/mcp/src/worker.ts", "packages/app/src/worker.ts", "packages/brep/src/step-in-worker.ts", "packages/render/src/watchdog.ts"]);
/** Allowed for now, with why. Take each out as it is put right: the test says when. */
const KNOWN = new Map([
  ["packages/server/src/beds.ts", "the names of the woods for the bed page: a set changes a wood's size and weight, never its name"],
]);

Error.stackTraceLimit = 50;
const readers = new Set<string>();
/** The file being loaded is the last of the repo's own in the stack. */
const note = <T>(read: (key: string) => T) => (key: string): T => {
  const at = new Error().stack!.split("\n").map((l) => /(packages\/[^:]+\.tsx?):(\d+)/.exec(l.replaceAll("\\", "/"))).filter((m) => m !== null).at(-1);
  readers.add(at ? `${at[1]}:${at[2]} reads ${key}` : `somewhere reads ${key}`);
  return read(key);
};
test("no file reads a rule while it loads", async () => {
  // A new set at every ask, so nothing is remembered from one file's read and hidden from the next.
  holdRulesWith(() => ({ ...GERARDEN, entry: note(GERARDEN.entry), num: note(GERARDEN.num), rule: note(GERARDEN.rule), on: note(GERARDEN.on) }));
  const loaded = files.filter((f) => f.endsWith(".ts") && !STARTS.has(f));
  assert.ok(loaded.length > 60, `only ${loaded.length} files found`);
  for (const f of loaded) await import(pathToFileURL(path.join(ROOT, f)).href);
  const bad = [...readers].filter((r) => ![...KNOWN.keys()].some((f) => r.startsWith(`${f}:`)));
  assert.deepEqual(bad, []);
  for (const f of KNOWN.keys()) assert.ok([...readers].some((r) => r.startsWith(`${f}:`)), `${f} is put right: take it out of KNOWN`);
});

// The screen's own files need a browser to load, and a start does its work as it loads, so these are read as text: each value
// set at the top of a file, over as many lines as it takes. A list of names from the stock is allowed: which stock there is
// does not change with a set, only its numbers do.
// Not seen by this test: a rule read through another name (import { v as size }) or through a function of the file's own; a
// number typed as plain words (tests/rules-hardcoded.test.mjs counts those, packages/core/test/rules-words.test.ts asks the
// templates); and a value kept when it is first used (the last test of rules-words.test.ts builds by one set, then another).
const readsARule = (text: string): string[] => text.replaceAll("\r\n", "\n").split(/\n(?=\S)/).filter((st) => {
  const value = /^(?:export )?(?:const|let) [^=]+?=\s*([^]*)$/.exec(st)?.[1];
  if (value === undefined || /^(?:async\b|function\b|live\(|perRules\(|(?:<[^>]*>)?\([^()]*\)[^=]*=>|\w+ =>)/.test(value)) return false;
  const plain = value.replace(/\/\/.*/g, "").replace(/STOCK\b[^]*?\{ id: s\.id, label: s\.label \}/g, "");
  return /\bv\("|\bGERARDEN\b|\bC\.[A-Z]|\bSTOCK\b|\bSLIDE_BLANKS\b|\bGAUGE_T\b|\.LIMITS\b|\bstock\(/.test(plain);
}).map((st) => st.split("\n")[0]!);
test("no screen file and no start reads a rule, or a stock's size, while it loads", () => {
  assert.deepEqual(readsARule('const A = [\n  1,\n  v("TOE"),\n];\nconst f = (x: number) => v("TOE");\nconst g = async () => {\n  v("TOE");\n};\nexport const B: number =\n  v("LEG");'), ["const A = [", "export const B: number ="]);
  assert.deepEqual(files.filter((f) => f.endsWith(".tsx") || STARTS.has(f)).flatMap((f) => readsARule(fs.readFileSync(path.join(ROOT, f), "utf8")).map((l) => `${f}: ${l}`)), []);
});

test("only the built-in set's own file, the shop table and the default name it: everything else asks which rules are on", () => {
  const may = new Set(["packages/core/src/rules/gerarden.ts", "packages/core/src/rules/active.ts", "packages/core/src/constants.ts", "packages/cli/src/index.ts", "packages/app/src/rules.ts", // the first asks whether a shop's rules are on; the second gives back the one built-in set there is
    "packages/core/src/rules/store.ts", "packages/geom/src/checks.ts"]); // what is on when nothing is loaded; the names the rows are written with
  const bad = files.filter((f) => !may.has(f) && /\bGERARDEN\b(?! <)/.test(fs.readFileSync(path.join(ROOT, f), "utf8").replace(/"[^"\n]*"/g, "")));
  assert.deepEqual(bad.filter((f) => !/packages\/shop\/src\/saw(html|pdf)\.ts/.test(f)), []); // the brand on the saw list
});
