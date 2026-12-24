// Step AI3: a command holds the shop's rules from its start to its end. Another set put on while it waits (a person approves
// a rule, another request comes in) never reaches it, and what it starts gets the same set or refuses. Through the real run().
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GERARDEN, loadRuleSet, SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import { loadShop, rulesOn, RULES_KEY, useBuiltIn } from "@gerarden-cad/core/rules/store";
import { run } from "../src/index.ts";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

type J = Record<string, any>;
const ROOT = path.resolve(import.meta.dirname, "../../.."), WHO = { by: "Pat", why: "a test" };
let dir = "", data = "", design = "";
const was = process.env.IVALDI_DATA;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-held-")); data = path.join(dir, "data"); design = path.join(dir, "case.json");
  process.env.IVALDI_DATA = data;
  // A 48 x 16 x 34 console with a solid drawn against its leg, so the command waits for the solid modeller part way.
  const sketch = T.rectangle(T.newSketch("S1", "front", [47, 2.5, 0]), [0, 0], [2, 3]).sketch;
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  fs.writeFileSync(design, JSON.stringify({ schema: SCHEMA, customer: "TEST", job: "TEST", item: "Case", version: "v1", qty: 1, template: "case.console@1", overrides: [],
    params: { W: 48, D: 16, H: 34, back: "closed", bays: [{ w: 18 }, { w: 18 }], dividers: false, finish: "raw-permalac" }, drawn: [sketch, { kind: "extrude", name: "Foot", sketch: "S1", distance: 1.5 }] }));
});
afterEach(() => { useRules(GERARDEN); if (was === undefined) delete process.env.IVALDI_DATA; else process.env.IVALDI_DATA = was; fs.rmSync(dir, { recursive: true, force: true }); });

/** A made-up shop: a kick 3 high and tube walls a quarter thicker. */
function shopOn(): void {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.numbers.TOE.value = 3; s.numbers.WALL_16GA.value *= 1.25;
  const f = path.join(dir, "shop.json");
  fs.writeFileSync(f, JSON.stringify(s));
  loadShop(data, f, WHO, loadRuleSet(s).key);
}
const answer = (r: { exit: number; json: J; text: string }) => ({ exit: r.exit, result: r.json.result, weight: r.json.weightLb, failed: r.json.failed, text: r.text });

test("a set put on while a command waits does not reach it, either way round", async () => {
  const mine = answer(await run(["check", design]));
  shopOn();
  const theirs = answer(await run(["check", design]));
  assert.equal(mine.result, "pass", mine.text); assert.equal(theirs.result, "pass", theirs.text);
  assert.ok(Math.abs(mine.weight - theirs.weight) > 5, `${mine.weight} and ${theirs.weight} lb: the two shops make different pieces`);
  assert.match(theirs.text, /Made with Test Shop's rules \(test-shop@1\)\.$/); assert.doesNotMatch(mine.text, /Made with/);

  const waiting = run(["check", design]); // it comes back here at its first real wait
  const set = rulesOn(data);
  useBuiltIn(data, WHO); useRules(GERARDEN);
  assert.deepEqual(answer(await waiting), theirs, "begun under the shop's rules, it ends under them");

  const again = run(["check", design]);
  useRules(set); // the other way round: the program is told of another set as this one waits
  assert.deepEqual(answer(await again), mine);
});

test("two commands at once each keep their own set", async () => {
  const mine = answer(await run(["check", design]));
  const first = run(["check", design]);
  shopOn();
  const second = run(["check", design]);
  assert.deepEqual(answer(await first), mine);
  assert.match((await second).text, /test-shop@1/);
});

test("rules that cannot be read stop every command that builds, in words; the built-in ones never step in", async () => {
  shopOn();
  fs.writeFileSync(path.join(data, "rules", "sets", "test-shop@1.json"), "{");
  for (const words of [["check", design], ["cutlist", design], ["parts", design], ["templates"]]) {
    const r = await run(words);
    assert.equal(r.exit, 2, r.text); assert.match(r.text, /The rules that are on, test-shop@1, cannot be used, so nothing is checked/);
  }
  assert.equal((await run(["help"])).exit, 0);
});

test("a tool started by a command builds by the same rules, and refuses when they are not the ones that are on", () => {
  shopOn();
  const tool = (key: string) => spawnSync(process.execPath, [path.join(ROOT, "tools/shop-files.ts"), design, "--drawn", "Pat", "--out", path.join(dir, "out")], { encoding: "utf8", env: { ...process.env, IVALDI_BACKUP: "off", [RULES_KEY]: key } });
  const other = tool(GERARDEN.key);
  assert.equal(other.status, 2, other.stderr); assert.match(other.stderr, /rules were changed just as this started, so nothing was made/);
  assert.equal(fs.existsSync(path.join(dir, "out")), false);
  const same = tool(rulesOn(data).key);
  assert.equal(same.status, 0, same.stderr);
  const journal = path.join(data, "journal");
  assert.match(fs.readFileSync(path.join(journal, fs.readdirSync(journal)[0]!), "utf8"), /\(5 to 31-1\/2 off the floor\)/, "the floor is an inch higher, over the shop's 3 inch kick");
});
