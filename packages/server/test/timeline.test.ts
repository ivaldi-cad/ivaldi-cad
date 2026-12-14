// V1 item 5 (docs/V1.md): the timeline screen asks the server for a part's feature list ("open up") and for a replay of a
// list, because the exact-solid kernel (OpenCascade) runs on this computer, not in the page. Only this app may ask.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { buildDesign, checkDesign } from "@gerarden-cad/core";
import { isSolid } from "@gerarden-cad/geom";
import { start, designs } from "../src/server.ts";

let server: http.Server;
let base = "";
before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const ask = (o: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/timeline`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(o) });
type Step = { words: string; status: string; message?: string; volume?: number };
type Answer = { ok: boolean; part?: string; features: { op: string }[]; steps: Step[]; refusal?: string };
const coffee = designs().find((d) => /^Coffee table/.test(d.name))!.design as { params: Record<string, unknown> };
const first = buildDesign(checkDesign(coffee)).parts.filter(isSolid)[0]!.name;

test("the kernel works off the main thread: the server keeps answering while the kernel starts and a part is opened up (first, so the kernel is cold)", async () => {
  let last = performance.now(), worst = 0;
  const tick = setInterval(() => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; }, 5);
  try {
    const opened = (await (await ask({ design: coffee, part: first })).json()) as Answer;
    assert.equal(opened.ok, true);
    // The part's own steps said again, so the replay is long enough to be felt (a few hundred ms) if it runs on the main thread.
    const o = (await (await ask({ features: Array.from({ length: 40 }, () => opened.features).flat().slice(0, 200) })).json()) as Answer;
    assert.equal(o.ok, true);
  } finally { clearInterval(tick); }
  assert.ok(worst < 100, `the main thread was stuck for ${Math.round(worst)} ms`);
});

test("open up: a part of a design comes back as its feature list, built, each step in words", async () => {
  const r = await ask({ design: coffee, part: first });
  assert.equal(r.status, 200);
  const o = (await r.json()) as Answer;
  assert.equal(o.ok, true);
  assert.equal(o.part, first);
  assert.ok(o.features.length >= 1 && o.features[0]!.op === "extrude");
  assert.equal(o.steps.length, o.features.length);
  assert.ok(o.steps.every((s) => s.status === "ok" && s.words.length > 0 && s.volume! > 0));
});

test("replay: an edited list is built again; a step that cannot be built says why and the ones after it say they were not built", async () => {
  const opened = (await (await ask({ design: coffee, part: first })).json()) as Answer;
  const list = [...opened.features, { op: "fillet", r: 500, edges: "all" }, { op: "chamfer", d: 0.01, edges: "all" }];
  const o = (await (await ask({ features: list })).json()) as Answer;
  const bad = o.steps.at(-2)!;
  assert.equal(bad.status, "broken");
  assert.ok(bad.message && bad.message.length > 0);
  assert.equal(o.steps.at(-1)!.status, "skipped");
  const rolled = (await (await ask({ features: opened.features, upTo: 0 })).json()) as Answer;
  assert.equal(rolled.steps[0]!.status, "ok");
});

test("timeline is refused from a web page elsewhere, without JSON, and with nothing to build, in plain words", async () => {
  assert.equal((await ask({ features: [] }, { origin: "https://example.com" })).status, 403);
  assert.equal((await fetch(`${base}/api/timeline`, { method: "POST", headers: { "content-type": "text/plain" }, body: "a" })).status, 403);
  const none = await ask({});
  assert.equal(none.status, 400);
  assert.match(((await none.json()) as Answer).refusal!, /design and a part|list of steps/);
  const junk = await ask({ features: [{ op: "explode" }] });
  assert.equal(junk.status, 400);
  assert.match(((await junk.json()) as Answer).refusal!, /not a step/);
  const huge = await ask({ features: Array.from({ length: 500 }, () => ({ op: "fillet", r: 1, edges: "all" })) });
  assert.equal(huge.status, 400);
});
