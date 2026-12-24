// Step AI3: a request holds the shop's rules from its start to its end, and a page that builds by other rules is refused in
// words. Real requests to the real servers, with the rules changed while the first one waits.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { GERARDEN, loadRuleSet, SCHEMA, sketchTools as T, type RuleSet } from "@gerarden-cad/core";
import { loadShop, useBuiltIn } from "@gerarden-cad/core/rules/store";
import * as beds from "../src/beds.ts";
import { start } from "../src/server.ts";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

type J = Record<string, any>;
const WHO = { by: "Pat", why: "a test" }, was = process.env.IVALDI_DATA;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-request-rules-"));
let data = "", n = 0, app: http.Server, bedServer: http.Server, base = "", bedBase = "";
const at = (s: http.Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
beforeEach(() => { process.env.IVALDI_DATA = data = path.join(dir, `data${++n}`); });
before(async () => {
  process.env.IVALDI_DATA = path.join(dir, "data0");
  app = await start(0); bedServer = await beds.start(0, { key: "k" }); base = at(app); bedBase = at(bedServer);
});
after(() => { app.close(); bedServer.close(); if (was === undefined) delete process.env.IVALDI_DATA; else process.env.IVALDI_DATA = was; fs.rmSync(dir, { recursive: true, force: true }); });

/** A made-up shop whose steel weighs twice as much and whose tube walls are thicker. */
function shopOn(): RuleSet {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.numbers.STEEL_DENSITY.value *= 2; s.numbers.WALL_16GA.value *= 1.25;
  const f = path.join(dir, "shop.json"), set = loadRuleSet(s);
  fs.writeFileSync(f, JSON.stringify(s));
  loadShop(data, f, WHO, set.key);
  return set;
}
const sketch = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch;
const design = { schema: SCHEMA, customer: "TEST", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sketch, { kind: "extrude", name: "Foot", sketch: "S1", distance: 1.5 }] };
const post = async (url: string, body: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, key: r.headers.get("x-ivaldi-rules"), json: await r.json() as J };
};
const solids = (headers?: Record<string, string>) => post(`${base}/api/solids`, { design }, headers);
const lb = (r: { json: J }) => Math.round(r.json.solids[0].weightLb * 1000) / 1000;

/** Sends a request in two halves. Once the server has begun on the first, it does something, and another request comes and goes. */
const inTwo = (url: string, body: string, headers: Record<string, string>, between: () => void) => new Promise<J>((ok, no) => {
  const req = http.request(url, { method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body), ...headers }, agent: false }, (r) => {
    let text = "";
    r.setEncoding("utf8").on("data", (c: string) => { text += c; }).on("end", () => ok(JSON.parse(text) as J));
  }).on("error", no);
  req.write(body.slice(0, 20));
  setTimeout(() => { between(); fetch(`${base}/api/templates`).then((r) => r.text()).then(() => req.end(body.slice(20)), no); }, 200);
});

test("rules put on while a request waits do not reach it, either way round", async () => {
  const mine = lb(await solids());
  const kept = await inTwo(`${base}/api/solids`, JSON.stringify({ design }), {}, shopOn);
  assert.equal(lb({ json: kept }), mine, "begun under the built-in rules, it ends under them");
  const theirs = lb(await solids());
  assert.ok(Math.abs(theirs - 2 * mine) < 0.01, `${theirs} lb for the shop, ${mine} lb built in`);
  const other = await inTwo(`${base}/api/solids`, JSON.stringify({ design }), {}, () => useBuiltIn(data, WHO));
  assert.equal(lb({ json: other }), theirs);
  assert.equal(lb(await solids()), mine);
});

test("the page is sent the rules that are on, and one with other rules is refused in words before anything is done", async () => {
  const sent = async () => (await fetch(`${base}/api/rules`)).json() as Promise<J>;
  const first = await sent();
  assert.equal(first.key, GERARDEN.key); assert.equal(loadRuleSet(first.rules).key, GERARDEN.key);
  assert.equal((await solids({ "x-ivaldi-rules": first.key })).status, 200);
  const set = shopOn(), then = await sent();
  assert.equal(then.key, set.key); assert.equal(loadRuleSet(then.rules).key, set.key);
  const r = await solids({ "x-ivaldi-rules": first.key });
  assert.equal(r.status, 400); assert.equal(r.key, set.key);
  assert.match(r.json.refusal, /rules were changed while this page was open. They are now Test Shop's \(test-shop@1\).*Nothing was done/);
  const save = await post(`${base}/api/save`, { from: design, params: {}, drawn: design.drawn, first: true, ...WHO }, { "x-ivaldi-rules": first.key });
  assert.equal(save.status, 400);
  assert.deepEqual(fs.readdirSync(data), ["rules"], "nothing was saved");
  assert.equal((await solids({ "x-ivaldi-rules": set.key })).status, 200);
});

test("rules that cannot be read stop every answer that builds, in words, and the page itself still opens", async () => {
  shopOn();
  fs.writeFileSync(path.join(data, "rules", "sets", "test-shop@1.json"), "{");
  for (const r of [await solids(), { status: 400, json: await (await fetch(`${base}/api/rules`)).json() as J }]) {
    assert.equal(r.status, 400); assert.match(r.json.refusal, /The rules that are on, test-shop@1, cannot be used, so nothing is checked/);
  }
  assert.notEqual((await fetch(`${base}/`)).status, 500);
  const bed = await post(`${bedBase}/api/bed`, { bed: "picket", settings: { size: "queen", finish: "black" } });
  assert.equal(bed.status, 500); assert.doesNotMatch(JSON.stringify(bed.json), /rules|test-shop/, "a customer reads nothing of the shop's");
});

test("the bed server builds by the rules that are on for each request", async () => {
  const list = await (await fetch(`${bedBase}/api/beds`)).json() as J;
  const settings = Object.fromEntries((list.beds[0].settings as J[]).filter((s) => s.must_choose).map((s) => [s.setting, s.choices[0].value]));
  const ask = { bed: list.beds[0].bed, settings }, headers = { authorization: "Bearer k" };
  const weight = async () => (await post(`${bedBase}/api/bed`, ask)).json.weight_lb as number;
  const mine = await weight();
  const kept = await inTwo(`${bedBase}/api/bed`, JSON.stringify(ask), headers, shopOn);
  assert.equal(kept.weight_lb, mine);
  assert.ok(await weight() > mine * 1.5, "the shop's steel is twice as heavy");
});
