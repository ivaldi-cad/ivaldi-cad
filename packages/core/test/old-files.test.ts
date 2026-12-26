// Pain points row 12 (14 Dec 2026), step 2.20: every design file ever written still opens. Each file in old-files/ is a design
// as an earlier version of the program wrote it (neutral names, no customer data); files 5 and 7 on went through that
// version's own Save. answers.json says for each file who wrote it (wroteBy: the first commit whose own Save gives these bytes)
// and what an old version made of it (answersFrom, its commit): its parts, cut list, failing house checks and modelled parts.
// When the file format grows, add a file and its answer, and never change an old one: a file that fails here is a fault in the
// program.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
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
interface Round { x: number; z: number; d: number; y0: number; y1: number }
interface Body { name: string; volume: number; weightLb: number; box: number[]; rounds?: Round[] }
interface Answer { wroteBy: string; answersFrom: string; note?: string; failed: string[]; cutList: unknown; parts: unknown[]; solids: Body[] }
const answers = read("answers.json") as Record<string, Answer>;

/** The modelled parts of each file and their volumes in cubic inches, worked by hand. The old cut lists have no line for them. */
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
  "28-bought-parts-and-a-sketch-from-a-file.json": { Caster: 4 * 2 * 1 - PI / 4, "Caster 2": 4 * 2 * 1 - PI / 4 },
  "29-block-and-plate-from-a-dxf.json": { Block: 6 * 4 * 1 },
};
/**
 * Since step 2.8c the checks cover the modelled parts too. Worked by hand from where they stand: these files hold two parts with
 * air between them, 18, 14, 14 and 15 in, so one floats. In file 26 the block stands on the floor, so its rail, which alone
 * was 9.5 in up, no longer leaves the design's base off the floor.
 */
const FAILED_NOW: Record<string, string[]> = {
  "19-revolve-full-and-part-turn.json": ["4.3 Nothing floats"], "22-fillet-and-chamfer.json": ["4.3 Nothing floats"],
  "25-hole-row-and-mirror.json": ["4.3 Nothing floats"], "26-combine-cut-and-intersect.json": ["4.3 Nothing floats"],
};
/**
 * Since step 3.1i a bent plate whose lip stops short is folded too. Worked by hand, 16 ga, T = 0.0598, bent round a radius of T: a
 * bend starts 2 T x tan(half its angle) in from the edge, and its arc is 1.5 T round at half the thickness. The 1.5 in lip stops 2
 * and 3 in short, so it is 7 long with a slot T x 3 T beside each end. The 2 in lip goes down at 45 degrees along the whole 6.
 */
const T = 0.0598, IN = 2 * T * Math.tan(PI / 8), ALONG = Math.SQRT1_2;
const FOLD = (12 * 6 - 7 * 2 * T - 6 * IN - 2 * T * 3 * T + 7 * (1.5 - 2 * T + PI / 2 * 1.5 * T) + 6 * (2 - IN + PI / 4 * 1.5 * T)) * T;
const FOLDED_NOW: Record<string, Body[]> = {
  // Stood on the front plane, up is toward you: the 1.5 in lip ends at Y T - 1.5, and the 2 in one, 2 out along its top face, T thick behind it. The
  // picture's corners are kept to seven figures.
  "20-flange-part-way-along-an-edge.json": [{ name: "Base", volume: FOLD, weightLb: FOLD * 0.2836, box: [0, Math.fround(12 + 2 * ALONG), T - 1.5, (2 + T) * ALONG, 0, 6] }],
};
/** The one file with steps that do not build: a shop file refuses it, the screen opens it and says which. */
const KEPT = "17-steps-off-broken-and-waiting.json";

/**
 * Its plate is made from a sketch with no sizes. The first public version saved such a design; since 13 Dec 2026 Save asks
 * for the sizes first (a loose plate never reaches the laser), so this one opens and builds the same but is refused at Save.
 */
const UNSIZED = "2-sketch-and-plate.json";

/** The files as a person has them: in the data folder's designs, last changed long ago. */
const LONG_AGO = new Date("2026-12-14T12:00:00Z");
const kept = (f: string) => path.join(data, "designs", "Kept", "Old files", f);
fs.mkdirSync(kept(""), { recursive: true });
for (const f of files) {
  fs.copyFileSync(path.join(dir, f), kept(f));
  fs.utimesSync(kept(f), LONG_AGO, LONG_AGO);
}

// The supplier's file one of them names, its copy where the program keeps it: beside old-files/, which holds only designs. Written with plain line ends, however git gives it here.
const step = fs.readFileSync(path.join(import.meta.dirname, "28-caster.step"), "latin1").replace(/\r\n/g, "\n");
fs.mkdirSync(path.join(data, "files"));
fs.writeFileSync(path.join(data, "files", `${crypto.createHash("sha256").update(step).digest("hex")}.step`), step, "latin1");

let server: http.Server, base = "";
before(async () => {
  server = await start(0);
  // The checks block both ends of this loopback connection. Do not reuse a socket as its idle timer fires.
  server.maxRequestsPerSocket = 1;
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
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
/** The round faces along Y in a solid's picture (every hole and round here runs that way): centre, diameter and ends. */
function rounds(mesh: { positions: number[]; indices: number[] }): Round[] {
  // The picture gives each face its own corners, so corners joined by triangles are one face.
  const face = mesh.positions.flatMap((_, i) => (i % 3 ? [] : [i / 3]));
  const top = (i: number): number => (face[i] === i ? i : (face[i] = top(face[i]!)));
  mesh.indices.forEach((p, i) => { if (i % 3) face[top(p)] = top(mesh.indices[i - 1]!); });
  const faces = new Map<number, number[][]>();
  face.forEach((_, i) => faces.set(top(i), [...(faces.get(top(i)) ?? []), mesh.positions.slice(3 * i, 3 * i + 3)]));
  const found = new Map<string, number[]>();
  for (const pts of faces.values()) {
    // The circle through three of its corners, seen along Y; the face is round if every corner is on it.
    const [a, b, c] = [0, 1, 2].map((k) => pts[Math.floor((k * pts.length) / 3)]!) as [number[], number[], number[]];
    const bx = b[0]! - a[0]!, bz = b[2]! - a[2]!, cx = c[0]! - a[0]!, cz = c[2]! - a[2]!, det = 2 * (bx * cz - bz * cx);
    if (Math.abs(det) < 1e-9) continue;
    const x = a[0]! + (cz * (bx * bx + bz * bz) - bz * (cx * cx + cz * cz)) / det, z = a[2]! + (bx * (cx * cx + cz * cz) - cx * (bx * bx + bz * bz)) / det;
    const r = Math.hypot(a[0]! - x, a[2]! - z), y = pts.map((p) => p[1]!), y0 = Math.min(...y), y1 = Math.max(...y);
    const corners = new Set(pts.map((p) => `${p[0]!.toFixed(4)} ${p[2]!.toFixed(4)}`)).size;
    if (y1 - y0 < 1e-6 || corners < 8 || pts.some((p) => Math.abs(Math.hypot(p[0]! - x, p[2]! - z) - r) > 1e-5)) continue;
    const row = [x, z, 2 * r, y0, y1].map((n) => Math.round(n * 1e4) / 1e4 + 0);
    found.set(row.join(), row);
  }
  return [...found.values()].sort((p, q) => p[0]! - q[0]! || p[1]! - q[1]!).map(([x, z, d, y0, y1]) => ({ x: x!, z: z!, d: d!, y0: y0!, y1: y1! }));
}
/** What the program makes of a design must be what the old version made: every part, the weight, the cut list, the checks and each modelled part. */
async function sameAsThen(f: string, d: Design) {
  const then = answers[f]!, b = buildAround(d);
  assert.deepEqual(tidy(b.parts), tidy(then.parts), `the parts ${then.answersFrom} made`);
  const { solids } = await post("/api/solids", { design: d }) as { solids: (Body & { mesh: { positions: number[]; indices: number[] }; steps: { status: string; message?: string }[]; notChecked?: string })[] };
  const checks = runChecks(b.parts, intentOf(d)); // after the modeller has looked
  assert.deepEqual(checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.rule} ${c.name}`), FAILED_NOW[f] ?? then.failed, "the same house checks fail as then (a few loose parts in space float)");
  assert.deepEqual(solids.map((s) => s.notChecked).filter(Boolean), [], "every modelled part is checked");
  for (const s of solids) {
    for (const step of s.steps) assert.equal(step.status, "ok", step.message);
    assert.ok(s.mesh.positions.length > 0 && s.mesh.indices.length > 0, `${s.name} has a picture`);
  }
  const bodies = solids.map(({ name, volume, weightLb, box, mesh }) => { const r = rounds(mesh); return { name, volume, weightLb, box, ...(r.length ? { rounds: r } : {}) }; });
  assert.deepEqual(tidy(bodies), tidy(FOLDED_NOW[f] ?? then.solids), `the modelled parts ${then.answersFrom} made`);
  // The old lists left the modelled parts out. Since step 2.8b they are on the list and in its weight: the old answer plus its own modelled parts,
  // nothing else. A bent plate is measured with them, but was always on the laser list.
  const { solids: modelled = [], ...list } = cutList(b.parts), old = then.cutList as { weightLb: number };
  const added = then.solids.filter((s) => s.name in (SOLIDS[f] ?? {})).map(({ name, weightLb }) => ({ name, weightLb }));
  assert.deepEqual(tidy({ ...list, weightLb: 0 }), tidy({ ...old, weightLb: 0 }), `the cut list ${then.answersFrom} made`);
  assert.deepEqual(tidy(modelled.map(({ name, weightLb }) => ({ name, weightLb }))), tidy(added), "a line for each modelled part");
  assert.ok(Math.abs(list.weightLb - added.reduce((n, x) => n + x.weightLb, old.weightLb)) < 1e-5, `the weight ${then.answersFrom} made, and its modelled parts: ${list.weightLb}`);
  return { steps: b.steps, parts: b.parts, solids };
}

test("there is an old file for every template, kind of drawn step and sketch lock, and an answer for every file", () => {
  // A new kind fails the type check here until it has a line, and this test until it has a file.
  const KINDS: Record<DrawnStep["kind"], true> = { plate: true, member: true, sketch: true, extrude: true, revolve: true, hole: true, flange: true, fillet: true, chamfer: true, combine: true, shell: true, bought: true };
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
    // Opened as the app opens it: from the design list, where the file is kept.
    const list = await (await fetch(`${base}/api/designs`)).json() as { design: Design; saved?: string }[];
    const listed = list.filter((x) => x.saved === `designs/Kept/Old files/${f}`);
    assert.equal(listed.length, 1, "it is in the design list");
    assert.deepEqual(listed[0]!.design, raw);
    const was = await sameAsThen(f, checkKept(listed[0]!.design));
    if (f === KEPT) {
      assert.deepEqual(was.steps.map((s) => s.state), ["built", "off", "waits", "broken", "built"]);
      assert.throws(() => checkDesign(raw));
    } else {
      assert.equal(buildDesign(checkDesign(raw)).parts.length, was.parts.length, "a shop file builds every part");
      assert.deepEqual(was.steps.filter((s) => s.state !== "built" && s.state !== "off"), []);
    }
    for (const [name, want] of Object.entries(SOLIDS[f] ?? {})) {
      const got = was.solids.find((s) => s.name === name)?.volume;
      assert.ok(got !== undefined && Math.abs(got - want) < 1e-6, `${name}: ${got}, worked by hand ${want}`);
    }
    if (SOLIDS[f]) assert.deepEqual(was.solids.map((s) => s.name), Object.keys(SOLIDS[f]));

    // Saved again as a new job, so the file it came from stays beside it.
    const { params, drawn, sizes, ...from } = raw;
    const save = { from: { ...from, job: "Saved again", params: {} }, first: true, params, drawn, sizes, by: "Test", why: "Old file saved again" };
    if (f === UNSIZED) {
      assert.match((await send("/api/save", save)).refusal, /"Base" is made from "Sketch 1", which is not fully sized: 4 sizes to go/);
    } else {
      // On a busy machine the solids and checks for design 15 outlast the idle HTTP connection
      // used to list designs. Reproduce its expiry just before Save, without waiting on a clock.
      if (f === "15-conference-table.json") server.closeIdleConnections();
      const saved = await post("/api/save", save);
      const again = JSON.parse(fs.readFileSync(path.join(data, saved.saved), "utf8"));
      assert.deepEqual(tidy(again), tidy({ ...raw, job: "Saved again" }), "the saved file holds the same design");
      await sameAsThen(f, checkKept(again));
    }
    assert.ok(fs.readFileSync(kept(f)).equals(fs.readFileSync(path.join(dir, f))), "the old file itself is not changed");
    assert.equal(fs.statSync(kept(f)).mtimeMs, LONG_AGO.getTime(), "nor written again");
  });
}
