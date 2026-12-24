// Step AI3: through the AI connector a rule can be read, checked and drafted, never put on. A long job on the connector's
// worker builds by the shop's rules, or refuses when they cannot be read.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GERARDEN, loadRuleSet, SCHEMA } from "@gerarden-cad/core";
import { loadShop, rulesOn } from "@gerarden-cad/core/rules/store";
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

test("a long job on the connector's worker holds the shop's rules, and refuses without them", async () => {
  const s = structuredClone(gerarden) as Record<string, any>, file = path.join(dir, "shop.json"), design = path.join(dir, "case.json"), out = path.join(dir, "out");
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.numbers.TOE.value = 3;
  fs.writeFileSync(file, JSON.stringify(s));
  loadShop(data, file, { by: "Pat", why: "a test" }, loadRuleSet(s).key);
  fs.writeFileSync(design, JSON.stringify({ schema: SCHEMA, customer: "TEST", job: "TEST", item: "Case", version: "v1", qty: 1, template: "case.console@1", overrides: [],
    params: { W: 48, D: 16, H: 34, back: "closed", bays: [{ w: 18 }, { w: 18 }], dividers: false, finish: "raw-permalac" } }));
  const shop = () => ask("ivaldi_shop", { pieces: [{ design }], drawn: "Pat", out });
  const made = await shop();
  assert.equal(made.bad, false, made.text);
  assert.match(fs.readFileSync(path.join(data, "journal", fs.readdirSync(path.join(data, "journal"))[0]!), "utf8"), /\(5 to 31-1\/2 off the floor\)/, "over the shop's 3 inch kick");
  fs.writeFileSync(path.join(data, "rules", "sets", "test-shop@1.json"), "{");
  const none = await shop();
  assert.equal(none.bad, true); assert.match(none.text, /The rules that are on, test-shop@1, cannot be used/);
});
