// UI step 3 (PLAN.md, "UI direction: Fusion-familiar"): the timeline asks the server what changed between two versions,
// and the answer is the very one "ivaldi compare" gives (compareDesigns, the same code). Only this app on this computer
// may ask, as for Save. The server reads nothing and writes nothing for it: both designs come in the request.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { start, designs } from "../src/server.ts";
import { compareDesigns } from "@gerarden-cad/cli";

let server: http.Server;
let base = "";
before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const coffee = designs().find((d) => /^Coffee table/.test(d.name))!.design as { params: Record<string, unknown> };
const bare = { ...coffee, version: "v2", params: { ...coffee.params, lower: "none" } };
const ask = (o: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/compare`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(o) });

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
