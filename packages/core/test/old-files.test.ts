// Pain points row 12 (14 Dec 2026), step 2.20: every design file ever written still opens. Each file in old-files/ is a design
// as an earlier version of the program wrote it (neutral names, no customer data); files 5 and 7 on went through that
// version's own Save. answers.json holds what the version that wrote each file (savedBy, its commit) made of it. When the
// file format grows, add a file and its answer, and never change an old one: a file that fails here is a fault in the program.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { runChecks } from "@gerarden-cad/geom";
import { buildAround, buildDesign, checkDesign, checkKept, cutList, intentOf, LOCK_KINDS, SCHEMA, TEMPLATES, type Design, type DrawnStep } from "../src/index.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-old-files-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../../server/src/server.ts");

const dir = path.join(import.meta.dirname, "old-files");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const files = fs.readdirSync(dir).filter((f) => /^\d+-.*\.json$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b));
const answers = read("answers.json") as Record<string, { savedBy: string; parts: number; failed: string[]; cutList: unknown }>;

/** The modelled parts of each file and their volumes in cubic inches, worked by hand: they have no line on the cut list. */
const { PI } = Math;
const SOLIDS: Record<string, Record<string, number>> = {
  "18-extrude-new-join-cut.json": { Block: 6 * 4 * 2 + 2 * 2 * (3 - 1) - 1 * 2 * 1 },
  "19-revolve-full-and-part-turn.json": { Ring: PI * (3 ** 2 - 2 ** 2) - PI * (3 ** 2 - 2.75 ** 2) / 2, Wedge: PI * (4 ** 2 - 1) * 2 / 4 },
  "21-hole-to-a-depth-and-through.json": { Block: 6 * 4 * 2 - PI * 0.5 ** 2 * 0.5 - PI * 0.25 ** 2 * 2 },
  "22-fillet-and-chamfer.json": { Rounded: 6 * 4 * 2 - (4 - PI) * 0.5 ** 2 * 2, Bevelled: 6 * 4 * 2 - 4 * (0.25 ** 2 / 2) * 4 },
  "23-combine-join.json": { Block: 6 * 4 * 2 + 5 * 2 * 2 - 2 * 2 * 2 },
  "24-shell.json": { Tray: 6 * 4 * 2 - 5.5 * 3.5 * 1.75 },
  "25-hole-row-and-mirror.json": { Block: 6 * 4 * 2 - 3 * PI * 0.25 ** 2 * 2, Pair: 6 * 4 * 2 - 2 * PI * 0.25 ** 2 * 2 },
  "26-combine-cut-and-intersect.json": { Block: 6 * 4 * 2 - 2 * 2 * 2, Slab: PI / 2 * 4 },
};
/** The one file with steps that do not build: a shop file refuses it, the screen opens it and says which. */
const KEPT = "17-steps-off-broken-and-waiting.json";

/**
 * Its plate is made from a sketch with no sizes. The first public version saved such a design; since 13 Dec 2026 Save asks
 * for the sizes first (a loose plate never reaches the laser), so this one opens and builds the same but is refused at Save.
 */
const UNSIZED = "2-sketch-and-plate.json";

let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });
const send = async (where: string, body: unknown) =>
  (await fetch(base + where, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
async function post(where: string, body: unknown) {
  const o = await send(where, body);
  assert.equal(o.ok, true, o.refusal);
  return o;
}

/** Numbers to a millionth, so another computer's last digit is not a change. */
const tidy = (x: unknown) => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v)));
/** Everything the program makes of a design: its parts, weight, cut list, house checks and modelled parts. */
async function made(d: Design) {
  const b = buildAround(d);
  const { solids } = await post("/api/solids", { design: d }) as { solids: { name: string; volume: number; weightLb: number; steps: { status: string; message?: string }[] }[] };
  for (const s of solids) for (const step of s.steps) assert.equal(step.status, "ok", step.message);
  return { parts: b.parts, steps: b.steps, cutList: cutList(b.parts), checks: runChecks(b.parts, intentOf(d)), solids: solids.map(({ name, volume, weightLb }) => ({ name, volume, weightLb })) };
}

test("there is an old file for every template, kind of drawn step and sketch lock, and an answer for every file", () => {
  // A new kind fails the type check here until it has a line, and this test until it has a file.
  const KINDS: Record<DrawnStep["kind"], true> = { plate: true, member: true, sketch: true, extrude: true, revolve: true, hole: true, flange: true, fillet: true, chamfer: true, combine: true, shell: true };
  const designs = files.map((f) => read(f) as Design), steps = designs.flatMap((d) => d.drawn ?? []);
  const locks = steps.flatMap((s) => (s.kind === "sketch" ? Object.values(s.locks ?? {}).flatMap((k) => Object.keys(k)) : []));
  const missing = (want: string[], have: string[]) => want.filter((x) => !have.includes(x));
  assert.deepEqual(missing(Object.keys(KINDS), steps.map((s) => s.kind)), []);
  assert.deepEqual(missing(Object.keys(TEMPLATES), designs.map((d) => d.template)), []);
  assert.deepEqual(missing([...LOCK_KINDS], locks), []);
  assert.deepEqual(files, Object.keys(answers));
});

for (const f of files) {
  test(`old design ${f} opens, checks, builds, and saves and opens again the same`, async () => {
    const raw = read(f);
    assert.equal(raw.schema, SCHEMA, "the file format changed: write a migration, keep this file");
    const d = checkKept(raw), was = await made(d);
    if (f === KEPT) {
      assert.deepEqual(was.steps.map((s) => s.state), ["built", "off", "waits", "broken", "built"]);
      assert.throws(() => checkDesign(raw));
    } else {
      assert.equal(buildDesign(checkDesign(raw)).parts.length, was.parts.length, "a shop file builds every part");
      assert.deepEqual(was.steps.filter((s) => s.state !== "built" && s.state !== "off"), []);
    }
    assert.deepEqual(was.checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.rule} ${c.name}`), answers[f]!.failed, "the same house checks fail as then (a few loose parts in space float)");
    assert.equal(was.parts.length, answers[f]!.parts);
    assert.deepEqual(tidy(was.cutList), tidy(answers[f]!.cutList), `the weight and cut list ${answers[f]!.savedBy} made`);
    for (const [name, want] of Object.entries(SOLIDS[f] ?? {})) {
      const got = was.solids.find((s) => s.name === name)?.volume;
      assert.ok(got !== undefined && Math.abs(got - want) < 1e-6, `${name}: ${got}, worked by hand ${want}`);
    }
    if (SOLIDS[f]) assert.deepEqual(was.solids.map((s) => s.name), Object.keys(SOLIDS[f]));

    const { params, drawn, sizes, ...from } = raw;
    const save = { from: { ...from, params: {} }, first: true, params, drawn, sizes, by: "Test", why: "Old file saved again" };
    if (f === UNSIZED) {
      assert.match((await send("/api/save", save)).refusal, /"Base" is made from "Sketch 1", which is not fully sized: 4 sizes to go/);
      return;
    }
    const saved = await post("/api/save", save);
    const again = JSON.parse(fs.readFileSync(path.join(data, saved.saved), "utf8"));
    assert.deepEqual(tidy(again), tidy(raw), "the saved file holds the same design");
    assert.deepEqual(tidy(await made(checkKept(again))), tidy(was));
  });
}
