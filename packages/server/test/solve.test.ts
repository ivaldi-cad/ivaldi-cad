// V1 item 3 (docs/V1.md): the sketcher screen asks the server to solve a sketch, and to move a dragged point as far as its
// locks allow. The solver's WASM loads on the first solve and not before. Only this app on this computer may ask.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { sketchTools as T, type SketchLock } from "@gerarden-cad/core";
import { solverLoaded } from "@gerarden-cad/solver";
import { start } from "../src/server.ts";

let server: http.Server;
let base = "";
before(async () => {
  server = await start(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const ask = (o: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/solve`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(o) });
type Answer = { ok: boolean; status: string; dof: number | null; loose: string[]; message: string; sketch: { points: Record<string, [number, number]> }; refusal?: string };
const rect = () => T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
const sized = () => {
  const s = structuredClone(rect());
  let n = 4;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 }] as SketchLock[]) s.locks![`k${++n}`] = k;
  return s;
};

test("the WASM is not loaded until the first solve; a loose sketch says what can still move", async () => {
  assert.equal(solverLoaded(), false, "nothing solved yet");
  const o = (await (await ask({ sketch: rect() })).json()) as Answer;
  assert.equal(o.ok, true);
  assert.equal(o.status, "solved");
  assert.equal(o.dof, 4);
  assert.deepEqual(o.loose, ["p1", "p2", "p3", "p4"]);
  assert.match(o.message, /^4 sizes to go/);
  assert.equal(solverLoaded(), true);
});

test("a fully sized sketch says so; a dragged point moves as far as the locks let it", async () => {
  const done = (await (await ask({ sketch: sized() })).json()) as Answer;
  assert.equal(done.dof, 0);
  assert.equal(done.message, "Fully sized.");
  const free = (await (await ask({ sketch: rect(), drag: { point: "p3", to: [9, 7] } })).json()) as Answer;
  assert.equal(free.status, "solved");
  assert.ok(free.sketch.points.p3![0] > 6, "a loose corner follows the pointer");
  const held = (await (await ask({ sketch: sized(), drag: { point: "p3", to: [9, 7] } })).json()) as Answer;
  assert.deepEqual(held.sketch.points.p3, sized().points.p3, "a fully sized corner stays put");
});

test("solve is refused from a web page elsewhere, without JSON, for a bad sketch or a bad drag, in plain words", async () => {
  assert.equal((await ask({ sketch: rect() }, { origin: "https://example.com" })).status, 403);
  assert.equal((await fetch(`${base}/api/solve`, { method: "POST", headers: { "content-type": "text/plain" }, body: "a" })).status, 403);
  const none = await ask({});
  assert.equal(none.status, 400);
  assert.match(((await none.json()) as Answer).refusal!, /Give a sketch/);
  const bad = await ask({ sketch: { ...rect(), plane: "diagonal" } });
  assert.equal(bad.status, 400);
  assert.match(((await bad.json()) as Answer).refusal!, /front, top or side/);
  const drag = await ask({ sketch: rect(), drag: { point: "p99", to: [1, 1] } });
  assert.equal(drag.status, 400);
  assert.match(((await drag.json()) as Answer).refusal!, /no point p99/);
});

test("E15: a line mirrored about itself is refused by name and nothing moves (step 2.16e); one square to itself is not let in, as before", async () => {
  const s = { ...rect(), points: { p1: [0, 5], p2: [6, 2] }, items: { l1: { line: ["p1", "p2"] } } };
  const mirrored = (await (await ask({ sketch: { ...s, locks: { k1: { symmetric: ["p1", "p2", "l1"] } } } })).json()) as Answer;
  assert.deepEqual([mirrored.status, mirrored.message, mirrored.sketch.points], ["fight", "Lock k1 (p1 and p2 mirror each other about l1) cannot hold: nothing would be left of l1. Take it off.", s.points]);
  const square = await ask({ sketch: { ...s, locks: { k1: { square: ["l1", "l1"] } } } });
  assert.equal(square.status, 400);
  assert.match(((await square.json()) as Answer).refusal!, /lock k1 names l1 twice/);
});
