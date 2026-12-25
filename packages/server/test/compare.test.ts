// UI step 3 (PLAN.md, "UI direction: Fusion-familiar"): the timeline asks the server what changed between two versions,
// and the answer is the very one "ivaldi compare" gives (compareDesigns, the same code). Only this app on this computer
// may ask, as for Save. Both designs come in the request, with the saved version each is of; nothing is written.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { compareDesigns } from "@gerarden-cad/cli";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-compare-"));
process.env.IVALDI_DATA = data;
const { start, designs } = await import("../src/server.ts");

let server: http.Server;
let base = "";
before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const coffee = designs().find((d) => /^Coffee table/.test(d.name))!.design as { params: Record<string, unknown> };
const bare = { ...coffee, version: "v2", params: { ...coffee.params, lower: "none" } };
/** files: neither is a saved version, unless the test says so. */
const ask = (o: object, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/compare`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ files: [null, null], ...o }) });

test("compare answers what changed between two versions and what it did, word for word as ivaldi compare", async () => {
  const r = await ask({ a: coffee, b: bare });
  assert.equal(r.status, 200);
  const o = (await r.json()) as { ok: boolean; text: string; changes: { path: string }[] };
  assert.equal(o.ok, true);
  assert.deepEqual(o.changes.map((c) => c.path), ["params.lower", "version"]);
  assert.match(o.text, /What changed in the design file:/);
  assert.match(o.text, /Parts: 35 -> 25/);
  assert.equal(o.text, (await compareDesigns(coffee as never, bare as never)).text);
});

test("the same version twice says there is no difference", async () => {
  const o = (await (await ask({ a: coffee, b: coffee })).json()) as { ok: boolean; text: string };
  assert.equal(o.ok, true);
  assert.match(o.text, /^No difference/);
});

test("compare is refused when a saved version is not as the page has it, and when the page does not say which it is", async () => {
  const file = path.join(data, "designs", "Client X", "Job", "Coffee v1.json"), saved = "designs/Client X/Job/Coffee v1.json", put = (d: object) => fs.writeFileSync(file, JSON.stringify({ ...d, customer: "Client X", job: "Job", version: "v1" }));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  put(coffee);
  const mine = { saved, print: designs().find((d) => d.saved === saved)!.print };
  assert.equal((await ask({ a: coffee, b: bare, files: [mine, null] })).status, 200);
  put(bare);
  const CHANGED = "This file has changed since you opened it. Open it again, then compare them.";
  for (const files of [[mine, null], [null, mine], [{ saved }, null]]) {
    const r = await ask({ a: coffee, b: bare, files });
    assert.deepEqual([r.status, await r.json()], [400, { ok: false, refusal: CHANGED, changed: true }]);
  }
  for (const files of [undefined, [null]]) assert.match(((await (await ask({ a: coffee, b: bare, files })).json()) as { refusal: string }).refusal, /^Say which saved version/);
});

test("compare is refused from a web page elsewhere, without JSON, and without two designs, in plain words", async () => {
  const away = await ask({ a: coffee, b: bare }, { origin: "https://example.com" });
  assert.equal(away.status, 403);
  const notJson = await fetch(`${base}/api/compare`, { method: "POST", headers: { "content-type": "text/plain" }, body: "a" });
  assert.equal(notJson.status, 403);
  const one = await ask({ a: coffee });
  assert.equal(one.status, 400);
  assert.match(((await one.json()) as { refusal: string }).refusal, /two versions/);
  const broken = await ask({ a: coffee, b: { ...coffee, params: { ...coffee.params, H: 2 } } });
  assert.equal(broken.status, 400);
  assert.match(((await broken.json()) as { refusal: string }).refusal, /cannot be built/);
});
