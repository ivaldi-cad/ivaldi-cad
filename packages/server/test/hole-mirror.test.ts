import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { extrudeFeatures, initKernel, replay, volumeOf } from "@gerarden-cad/brep";
import { checkDrawn, SCHEMA, sketchTools as T } from "@gerarden-cad/core";

test("a mirrored Hole survives Save and reopen, rebuilds from locks and rolls back as one step", async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-mirror-"));
  process.env.IVALDI_DATA = data;
  process.env.IVALDI_BACKUP = "off";
  const { start } = await import("../src/server.ts");
  const server = await start(0);
  t.after(() => {
    server.close();
    fs.rmSync(data, { recursive: true, force: true });
  });
  const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const post = async (route: string, request: unknown, status = 200) => {
    const r = await fetch(`${api}/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) });
    const answer = await r.json();
    assert.equal(r.status, status, answer.refusal);
    return answer;
  };
  const from = { schema: SCHEMA, customer: "Synthetic", job: "Mirror", item: "Plate", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
  const profile = T.rectangle(T.newSketch("Profile", "front", [0, 0, 0]), [0, 0], [4, 4]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 4 } });
  const body = { kind: "extrude", name: "Plate", sketch: "Profile", distance: 1 };
  const sk = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  sk.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: sk.name, into: body.name, depth: "through", mirror: { axis: "y", at: 2 } };
  const save = { from, params: {}, first: true, by: "Test", why: "Mirrored pair" };
  const copies = { row: { n: 2, step: [2, 0, 0] } };
  const { mirror, ...plain } = hole;
  const before = fs.readdirSync(data, { recursive: true });
  for (const extra of [{ copies, mirror }, { copies, mirror: null }, { copies: null, mirror },
    { mirror: null }, { copies: null }, { mirror: { axis: "z", at: 2 } }, { copies: { row: {} } }]) {
    const bad = await post("save", { ...save, drawn: [profile, body, sk, { ...plain, ...extra }] }, 400);
    if ("copies" in extra && "mirror" in extra) assert.match(bad.refusal, /copies.*mirror/i);
    assert.deepEqual(fs.readdirSync(data, { recursive: true }), before);
  }
  const invalid = await post("save", { ...save, drawn: [profile, body, sk, { ...hole, row: { n: 2 } }] }, 400);
  assert.match(invalid.refusal, /row/i);
  const { saved } = await post("save", { ...save, drawn: [profile, body, sk, hole] });
  assert.ok(saved);
  const entries = await (await fetch(`${api}/designs`)).json();
  const { design } = entries.find((e: { saved?: string }) => e.saved === saved);
  assert.deepEqual(design.drawn[3], hole);
  const verify = async (marker: number, volume: number) => {
    const { solids } = await post("solids", { design, marker });
    assert.equal(solids.length, 1);
    assert.equal(solids[0].name, body.name);
    assert.deepEqual(solids[0].steps.map((s: { sourceName: string; status: string }) => [s.sourceName, s.status]),
      marker === 3 ? [["Plate", "ok"]] : [["Plate", "ok"], ["Drill", "ok"]]);
    assert.ok(Math.abs(solids[0].volume - volume) < 1e-6);
  };
  await verify(4, 16 - Math.PI / 2);
  await verify(3, 16);
  await verify(4, 16 - Math.PI / 2);
  design.drawn[0].locks.k6.value = 5;
  design.drawn[2].locks.k2.value = 0.5;
  await verify(4, 20 - Math.PI / 8);

  await t.test("Row spacing and Mirror offset rebuild independently across versions alongside an ordinary Hole", async () => {
    await initKernel(); // the server's modeller loads the kernel on its own thread (step 2.37), so this test loads its own
    const targets = ["Row block", "Mirror block", "Plain block"];
    const blocks = targets.map(name => ({ ...body, name }));
    let prior = { ...from, item: "Pairs" };
    const versions = new Map<string, Buffer>();
    for (const [spacing, at] of [[2, 2], [1.5, 2], [1.5, 1.75]] as const) {
      const holes = targets.map((into, i) => ({ ...plain, name: "Cut " + i, into,
        ...(i === 0 ? { copies: { row: { n: 2, step: [spacing, 0, 0] } } } : i === 1 ? { mirror: { axis: "y", at } } : {}) }));
      const drawn = [profile, ...blocks, sk, ...holes];
      const next = await post("save", { ...save, from: prior, first: !versions.size, drawn });
      const file = path.join(data, next.saved);
      assert.ok(!versions.has(file));
      versions.set(file, fs.readFileSync(file));
      for (const [name, bytes] of versions) assert.deepEqual(fs.readFileSync(name), bytes);
      const reopened = (await (await fetch(`${api}/designs`)).json()).find((e: { saved: string }) => e.saved === next.saved).design;
      assert.deepEqual(reopened.drawn.slice(-3), holes);
      prior = reopened;
      for (const marker of [8, 5, 8]) {
        const { solids } = await post("solids", { design: reopened, marker });
        const lists = extrudeFeatures(checkDrawn(reopened.drawn.slice(0, marker)));
        for (const [i, target] of targets.entries()) {
          const solid = solids.find((part: { name: string }) => part.name === target);
          const list = lists[target]!;
          const expected = marker === 5 ? [] : [[1, 1], ...(i === 0 ? [[1 + spacing, 1]] : i === 1 ? [[1, 2 * at - 1]] : [])];
          if (marker === 8) {
            const drill = list[1]!;
            assert.ok(drill.op === "drill");
            assert.equal(drill.sourceName, holes[i]!.name);
            const savedHole = holes[i]!;
            assert.deepEqual(drill.copies, "copies" in savedHole ? savedHole.copies : undefined);
            assert.deepEqual(drill.mirror, "mirror" in savedHole ? savedHole.mirror : undefined);
            assert.equal(solid.steps[1].sourceName, drill.sourceName);
            assert.match(solid.steps[1].words, [/row/i, /mirror at y/i, /^Drill 1 hole through$/][i]!);
          }
          const shape = replay(list).body!;
          const centres = shape.faces.filter(face => face.geomType === "CYLINDRE").map(face => {
            const [a, b] = face.boundingBox.bounds;
            return [0, 2].map(k => Number(((a[k]! + b[k]!) / 2).toFixed(6)));
          });
          assert.deepEqual(centres.sort(), expected);
          const volume = 16 - expected.length * Math.PI / 4;
          assert.ok(Math.abs(volumeOf(shape) - volume) < 1e-6);
          assert.ok(Math.abs(solid.volume - volume) < 1e-6);
        }
      }
    }
  });
});
