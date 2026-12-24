import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";
import type { SolidOut } from "../src/solids.ts";

test("a saved Revolve Cut revision replays its own sweep after catalogue reopen and rollback", async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-revolve-"));
  process.env.IVALDI_DATA = data;
  process.env.IVALDI_BACKUP = "off";
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  const { start } = await import("../src/server.ts");
  const { jobName, journalFile, readJournal } = await import("../src/journal.ts");
  const listen = async () => {
    const server = await start(0);
    return {
      api: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`,
      close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
    };
  };
  let session = await listen();
  t.after(() => session.close());
  const post = async <T>(route: string, body: unknown): Promise<T> => {
    const response = await fetch(`${session.api}/${route}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const answer = await response.json();
    assert.equal(response.status, 200, answer.refusal);
    assert.equal(answer.ok, true);
    return answer;
  };
  const reopen = async (saved: string, version: string) => {
    const response = await fetch(`${session.api}/designs`);
    assert.equal(response.status, 200);
    const entries: { design: Design; saved?: string }[] = await response.json();
    const entry = entries.find(row => row.saved === saved);
    assert.ok(entry, `catalogue entry for ${version}`);
    assert.equal(entry.design.version, version);
    assert.deepEqual(entry.design, JSON.parse(fs.readFileSync(path.join(data, saved), "utf8")));
    return entry.design;
  };
  const snapshot = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.relative(data, path.join(entry.parentPath, entry.name)))
    .sort()
    .map(file => [file, fs.readFileSync(path.join(data, file))] as const);

  const from: Design = {
    schema: SCHEMA, customer: "Synthetic", job: "Revolve replay", item: "Collar",
    version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
  };
  const rect = (name: string, x: number, y: number, w: number, h: number) => {
    const sketch = T.rectangle(T.newSketch(name, "front", [0, 0, 0]), [x, y], [x + w, y + h]).sketch;
    Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
    return sketch;
  };
  const ring = { kind: "revolve", name: "Collar", sketch: "Collar profile", axis: "y" };
  const prefix = [rect(ring.sketch, 1, 0, 2, 3), ring, rect("Relief profile", 0.5, 1, 1.5, 1)];
  const cut = { kind: "revolve", name: "Bore relief", sketch: "Relief profile", axis: "y", op: "cut", into: ring.name };
  const save = { params: {}, by: "Test", why: "Set bore relief sweep" };
  type SaveReply = { saved: string; version: string; from?: string };
  const first = await post<SaveReply>("save", { ...save, from, first: true, drawn: [...prefix, { ...cut, angle: 180 }] });
  assert.equal(first.version, "v1");
  const original = snapshot();
  const originalDesign = await reopen(first.saved, "v1");
  const second = await post<SaveReply>("save", { ...save, from: originalDesign, drawn: [...prefix, { ...cut, angle: 90 }] });
  assert.equal(second.version, "v2");
  assert.equal(second.from, "v1");
  const saved = snapshot();
  const originalFiles = new Map(original);
  assert.deepEqual(saved.filter(([file]) => !originalFiles.has(file)).map(([file]) => file.split(path.sep).join("/")), [second.saved]);
  const job = jobName(from);
  const journal = journalFile(job, data);
  const oldJournal = originalFiles.get(path.relative(data, journal));
  assert.ok(oldJournal);
  assert.deepEqual(fs.readFileSync(journal).subarray(0, oldJournal.length), oldJournal);
  const { entries, bad } = readJournal(job, data);
  assert.deepEqual(bad, []);
  assert.deepEqual(entries.map(({ kind, version }) => [kind, version]), [
    ["design", "v1"], ["check", "v1"], ["design", "v2"], ["check", "v2"],
  ]);
  assert.deepEqual(saved.filter(([file]) => originalFiles.has(file) && path.join(data, file) !== journal),
    original.filter(([file]) => path.join(data, file) !== journal));

  await session.close();
  session = await listen();
  const revised = await reopen(second.saved, "v2");
  assert.deepEqual(revised.drawn?.[3], { ...cut, angle: 90 });

  const replay = async (design: Design, marker: number) => {
    const started = performance.now();
    const { solids } = await post<{ solids: SolidOut[] }>("solids", { design, marker });
    t.diagnostic(`POST /api/solids through JSON decode, ${design.version} marker ${marker}: ${(performance.now() - started).toFixed(1)} ms`);
    assert.deepEqual(solids.map(s => s.name), [ring.name]);
    assert.ok(solids[0]!.mesh.indices.length > 0);
    return solids[0]!;
  };
  const verify = (solid: SolidOut, names: string[], expectedVolume: number) => {
    assert.deepEqual(solid.steps.map(({ sourceName, status }) => [sourceName, status]), names.map(name => [name, "ok"]));
    assert.ok(Math.abs(solid.volume - expectedVolume) < 1e-6, `volume: expected ${expectedVolume}, got ${solid.volume}`);
  };
  // The collar is a 3-inch tall annulus between radii 1 and 3. Only radii 1 to 2
  // of the cutter overlap the collar, for a 1-inch band and the saved fraction of a turn.
  const collarVolume = 3 * Math.PI * (3 ** 2 - 1 ** 2);
  const reliefVolume = Math.PI * (2 ** 2 - 1 ** 2);
  const fullHistory = [ring.name, cut.name];
  const quarter = collarVolume - reliefVolume / 4;
  verify(await replay(revised, 4), fullHistory, quarter);
  verify(await replay(revised, 3), [ring.name], collarVolume);
  verify(await replay(revised, 4), fullHistory, quarter);
  const half = await replay(await reopen(first.saved, "v1"), 4);
  verify(half, fullHistory, collarVolume - reliefVolume / 2);
  assert.throws(() => verify(half, fullHistory, quarter), /volume: expected/);
  assert.deepEqual(snapshot(), saved);
});
