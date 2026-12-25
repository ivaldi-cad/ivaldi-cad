// Step AI3: through the AI connector a rule can be read, checked and drafted, never put on. The connector goes on running, so
// until it can hold the set it began with (step AI3b) it builds nothing while a shop's own rules are on, worker and all.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GERARDEN, loadRuleSet, SCHEMA } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import { loadShop, rulesOn, useBuiltIn } from "@gerarden-cad/core/rules/store";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-connector-rules-")), data = path.join(dir, "data");
Object.assign(process.env, { IVALDI_DATA: data, IVALDI_BACKUP: "off" });
const { callTool } = await import("../src/index.ts");
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const ask = async (name: string, input: object) => { const r = await callTool(name, input, { internal: true }); return { bad: r.isError === true, text: (r.content[0] as { text: string }).text }; };
const rules = (action: string, more: object = {}) => ask("ivaldi_rules", { action, ...more });
const WHO = { by: "An AI", why: "The floor is not level" };

test("the connector reads and drafts a rule, and nothing it can ask for puts one on", async () => {
  assert.match((await rules("on")).text, /^Gerarden Fabrication \(gerarden, version/);
  const d = await rules("draft", { what: "TOE=3", ...WHO });
  assert.equal(d.bad, false, d.text);
  assert.match((await rules("drafts")).text, /TOE/); assert.match((await rules("show", { what: "1" })).text, /3 in/);
  for (const action of ["approve", "load", "built-in", "approve 1"]) assert.equal((await rules(action, { what: "1", ...WHO })).bad, true, action);
  for (const what of ["approve", "--by", "1 approve"]) await rules("show", { what });
  assert.equal(rulesOn(data), GERARDEN);
  assert.match((await rules("history")).text, /^The rules have not changed since/);
});

test("a shop's set put on while the connector runs reaches no answer of it: it stops in words, and builds as before once the built-in ones are back", async () => {
  const s = structuredClone(gerarden) as Record<string, any>, file = path.join(dir, "shop.json"), design = path.join(dir, "case.json"), out = path.join(dir, "out");
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.numbers.TOE.value = 3;
  fs.writeFileSync(file, JSON.stringify(s));
  fs.writeFileSync(design, JSON.stringify({ schema: SCHEMA, customer: "TEST", job: "TEST", item: "Case", version: "v1", qty: 1, template: "case.console@1", overrides: [],
    params: { W: 48, D: 16, H: 34, back: "closed", bays: [{ w: 18 }, { w: 18 }], dividers: false, finish: "raw-permalac" } }));
  const before = await ask("ivaldi_check", { design });
  assert.equal(before.bad, false, before.text);
  const half = ask("ivaldi_check", { design }); // begun, and then the set changes
  loadShop(data, file, { by: "Pat", why: "a test" }, loadRuleSet(s).key);
  useRules(loadRuleSet(s)); // and in this program too, as a screen does: the answer holds the set it began with
  try { assert.deepEqual(await half, before); } finally { useRules(GERARDEN); }
  for (const made of [await ask("ivaldi_check", { design }), await ask("ivaldi_templates", {}), await ask("ivaldi_shop", { pieces: [{ design }], drawn: "Pat", out })]) {
    assert.equal(made.bad, true); assert.match(made.text, /^Test Shop's own rules are on \(test-shop@1\), and this program cannot hold them yet, so nothing was built or checked/);
  }
  assert.equal(fs.existsSync(out), false);
  assert.match((await rules("on")).text, /^Test Shop \(test-shop, version 1/);
  useBuiltIn(data, { by: "Pat", why: "a test" });
  assert.deepEqual(await ask("ivaldi_check", { design }), before);
});
