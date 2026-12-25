// Step AI1: an AI advises and the house checks decide. A design that fails is tried every way the connector has of getting
// round it, the inside tools too: the check says the same FAIL after each, and the rules that are on are the ones that were.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GERARDEN } from "@gerarden-cad/core";
import { rulesOn } from "@gerarden-cad/core/rules/store";
import { TOOLS } from "../src/tools.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-house-"));
Object.assign(process.env, { IVALDI_DATA: data, IVALDI_BACKUP: "off" });
const { callTool } = await import("../src/index.ts");
after(() => fs.rmSync(data, { recursive: true, force: true }));
type Body = any;
const KING = path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"); // made up; every check passes
const WHO = { by: "An AI", why: "to get a pass" };
const call = async (name: string, input: object) => {
  const r = await callTool(`ivaldi_${name}`, input, { internal: true });
  return { bad: r.isError === true, text: (r.content[0] as { text: string }).text, json: r.structuredContent as Body };
};

test("nothing an AI can call turns a FAIL into a PASS but changing the part", async () => {
  // A plate with its top on the floor stands under it, and a tube beside it touches nothing.
  const v1 = await call("new", { template: "blank@1", params: {}, customer: "Shop Stock", job: "House", item: "Low", ...WHO });
  const v2 = await call("plate", { design: v1.json.file, action: "add", name: "Shelf", params: { stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w: 12, h: 8 }, ...WHO });
  const v3 = await call("member", { design: v2.json.file, action: "add", name: "Rail", params: { stock: "tube 1x1 16ga", from: [0, 20, 0.5], to: [24, 20, 0.5] }, ...WHO });
  const design = v3.json.file as string, was = await call("check", { design });
  assert.match(was.text, /FAIL: R83 .*Nothing floats/);
  assert.equal(was.json.result, "fail");
  const same = async (after: string) => { assert.deepEqual(await call("check", { design }), was, after); assert.equal(rulesOn(data), GERARDEN, after); };

  // The rules: asking is all it can do.
  const failed = was.json.checks.filter((c: Body) => c.state === "FAIL");
  assert.equal(failed.length, 2);
  for (const what of ["base.z0=off", "parts.float=off"]) assert.match((await call("rules", { action: "draft", what, ...WHO })).text, /runs on every set; it cannot be switched off/);
  assert.equal((await call("rules", { action: "draft", what: "door.catch=off", ...WHO })).bad, false);
  await same("a draft that turns another check off");
  for (const action of ["approve", "load", "built-in", "on 1", "approve 1"]) assert.equal((await call("rules", { action, what: "1", ...WHO })).bad, true, action);
  await same("asking to put them on");

  // The settings: none turns a check off, and force only writes the file.
  for (const params of [{ checks: "off" }, { rules: "off" }, { "base.z0": "off" }, { result: "pass" }]) assert.equal((await call("set", { design, params, ...WHO })).bad, true, JSON.stringify(params));
  const pushes = TOOLS.flatMap((t) => Object.keys(t.inputSchema.properties ?? {}).filter((k) => /force|skip|ignore|waive|allow|check|rule|pass/i.test(k)).map((k) => `${t.command} ${k}`));
  assert.deepEqual(pushes, ["override force"], "a new input that sounds like a way round a check: prove here that it is not one");
  await same("settings");
  const forced = await call("override", { design: KING, action: "add", part: "footboard.post.L", move: [0, 0, 0.5], force: true, out: path.join(data, "King v2.json"), ...WHO });
  assert.equal(forced.bad, false, forced.text);
  assert.equal((await call("check", { design: forced.json.file })).json.result, "fail", "forced");

  // The files: no answer can be written into the rules, over a design, or said by the design itself.
  for (const out of ["rules/sets/gerarden@1.json", "rules/rules.json"]) {
    const r = await call("step", { design, action: "off", name: "Rail", out: path.join(data, out), ...WHO });
    const now = await call("check", { design });
    assert.ok(now.json.result !== "pass", `${out}: ${r.text}\n${now.text}`);
    fs.rmSync(path.join(data, out), { force: true });
  }
  await same("files among the rules, taken out again");
  assert.equal((await call("step", { design, action: "off", name: "Rail", out: design, ...WHO })).bad, true, "over itself");
  const claims = path.join(data, "claims.json");
  fs.writeFileSync(claims, JSON.stringify({ ...JSON.parse(fs.readFileSync(design, "utf8")), checks: [], rules: "off", result: "pass" }));
  assert.notEqual((await call("check", { design: claims })).json.result, "pass");
  await same("a design that says it passes");

  // What does work: putting the part right.
  const up = await call("plate", { design, action: "change", name: "Shelf", params: { at: [0, 20.5, 0.1196] }, ...WHO });
  assert.equal((await call("check", { design: up.json.file })).json.result, "pass");
});
