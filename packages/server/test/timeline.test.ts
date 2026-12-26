// V1 item 5 (docs/V1.md): the timeline screen asks the server for a part's feature list ("open up") and for a replay of a
// list, because the exact-solid kernel (OpenCascade) runs on this computer, not in the page. Only this app may ask.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { buildDesign, checkDesign, SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { isSolid } from "@gerarden-cad/geom";
import { start, designs } from "../src/server.ts";
import { solidsOf } from "../src/solids.ts";
import { stepWords, timeline } from "../src/timeline.ts";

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

test("measure and section: the built part comes back with its volume, area, box and centre, and a cut face on request", async () => {
  const opened = (await (await ask({ design: coffee, part: first })).json()) as Answer & { measure: { volume: number; area: number; box: number[]; centre: number[] }; section?: { area: number } | null };
  const m = opened.measure;
  assert.ok(m.volume > 0 && m.area > 0 && m.box.length === 6 && m.centre.length === 3);
  assert.equal(Math.abs(m.volume - opened.steps.at(-1)!.volume!) < 1e-6, true);
  assert.equal(opened.section, undefined);
  const mid = (m.box[4]! + m.box[5]!) / 2;
  const cut = (await (await ask({ features: opened.features, section: { plane: "XY", at: mid } })).json()) as typeof opened;
  assert.ok(cut.section!.area > 0 && cut.section!.area < m.area);
  const miss = (await (await ask({ features: opened.features, section: { plane: "XY", at: m.box[5]! + 100 } })).json()) as typeof opened;
  assert.equal(miss.section, null);
  const bad = await ask({ features: opened.features, section: { plane: "Q", at: 1 } });
  assert.equal(bad.status, 400);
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

test("a step or a marker that cannot be used is refused before anything is built, in the engine's own words", async () => {
  const refusal = async (o: unknown) => {
    const r = await ask(o);
    assert.equal(r.status, 400, JSON.stringify(o));
    return ((await r.json()) as Answer).refusal!;
  };
  assert.equal(await refusal({ features: [{ op: "fillet", r: "1", edges: "all" }] }), 'Step 1 (fillet): the fillet\'s r is ("1"). Give one number, in inches.');
  for (const [step, read] of [[{ op: "extrud" }, '"extrud"'], [null, "nothing"]] as const) {
    assert.match(await refusal({ features: [step] }), new RegExp(`^Step 1.*: this is not a step this program knows: op is \\(${read}\\)\\. Give "combine", "extrude", .* or "shell"\\.$`));
  }
  assert.match(await refusal({ features: [{ op: "extrude", plane: { origin: [0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, region: { outer: { rect: [0, 0, 1, 1] } }, depth: 1, mode: "new" }] }), /^Step 1 \(extrude\): the plane's origin is \(0, 0\)\. /);
  // "1", null, [] and true were all read as a number.
  const opened = (await (await ask({ design: coffee, part: first })).json()) as Answer;
  for (const upTo of ["0", null, [], true]) assert.match(await refusal({ features: opened.features, upTo }), /^The roll-back marker, upTo, is .*\. Give the number of the step to stop at, from 0 for the first\.$/);
});

test("an empty place in the list of steps is refused, not stepped over", async () => {
  const step = { op: "extrude", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, region: { outer: { rect: [0, 0, 1, 1] } }, depth: 1, mode: "new" };
  await assert.rejects(timeline({ features: [step, , step] }), /^.*Step 2: this is not a step this program knows: op is \(nothing\)/);
});

test("a drilled step says its counterbore or countersink in the parts list, a row's and a mirror's too, and a plain one says what it said (step 2.8k)", async () => {
  const block = T.rectangle(T.newSketch("Outline", "top", [0, 0, 1]), [0, 0], [6, 4]).sketch, bolt = T.circle(T.newSketch("Bolt", "top", [0, 0, 1]), [1, 1], [1.25, 1]).sketch;
  const words = async (more: object) => {
    const drawn = [block, { kind: "extrude", name: "Block", sketch: "Outline", distance: 1 }, bolt, { kind: "hole", name: "Drill", sketch: "Bolt", into: "Block", depth: "through", ...more }];
    const { solids } = await solidsOf({ design: { schema: SCHEMA, customer: "Shop Stock", job: "Words", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } });
    assert.equal(solids[0]!.steps[1]!.status, "ok", solids[0]!.steps[1]!.message);
    return solids[0]!.steps[1]!.words;
  };
  const sink = { countersink: { d: 1 } }, bore = { counterbore: { d: 0.875, depth: 0.375 } };
  assert.equal(await words({}), "Drill 1 hole through");
  assert.equal(await words({ depth: 0.4375 }), "Drill 1 hole 0.4375 in deep");
  assert.equal(await words(sink), "Drill 1 hole through, countersink 1 in at 82 degrees");
  assert.equal(await words({ countersink: { d: 1, angle: 90 } }), "Drill 1 hole through, countersink 1 in at 90 degrees");
  assert.equal(await words({ ...bore, depth: 0.75 }), "Drill 1 hole 0.75 in deep, counterbore 0.875 in x 0.375 in deep");
  assert.equal(await words({ ...sink, copies: { row: { n: 3, step: [1.5, 0, 0] } } }), "Drill 3 holes through (row), countersink 1 in at 82 degrees");
  assert.equal(await words({ ...bore, mirror: { axis: "x", at: 3 } }), "Drill 2 holes through (mirror at x = 3 in), counterbore 0.875 in x 0.375 in deep");
  const plane = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] } as const, hole = { op: "hole", plane, x: 1, y: 1, d: 0.5, depth: "through" } as const;
  assert.deepEqual([stepWords(hole as never), stepWords({ ...hole, sink: { d: 1, angle: 90 } } as never), stepWords({ ...hole, depth: 0.75, bore: { d: 1, depth: 0.25 } } as never)],
    ["Hole 0.5 in, through", "Hole 0.5 in, through, countersink 1 in at 90 degrees", "Hole 0.5 in, 0.75 in deep, counterbore 1 in x 0.25 in deep"]);
});
