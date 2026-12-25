// The job journal ("capture data now", Dave 2026-12-08): every design
// version, check, output, shop correction, customer change and approval is
// kept on this computer, append only, each with who and why, and never with
// money in it. Every test here writes to its own temp folder, never data/.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import type { Design } from "@gerarden-cad/core";
import {
  backupAll, backupDir, backupJob, changeText, DRIVE_BACKUP, dataDir, designChanges, hashOf, history, jobName, journalFile, record, recordChange, recordCheck, recordDesign, recordOutput, verify, versions, type Change,
} from "../src/journal.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const golden = (f: string): Design => JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds", f), "utf8")) as Design;
const king = () => golden("king.design.json");
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-journal-"));
const base = { job: "Test job", item: "Bed King", version: "v1", by: "Dave", why: "testing", data: {} };
const lines = (dir: string, job: string) => fs.readFileSync(journalFile(job, dir), "utf8").split("\n").filter(Boolean);

test("the data folder is IVALDI_DATA when set, else data/ in the repo", () => {
  const was = process.env.IVALDI_DATA;
  try {
    delete process.env.IVALDI_DATA;
    assert.equal(dataDir(), path.join(ROOT, "data"));
    process.env.IVALDI_DATA = path.join(os.tmpdir(), "somewhere");
    assert.equal(dataDir(), path.join(os.tmpdir(), "somewhere"));
  } finally {
    if (was === undefined) delete process.env.IVALDI_DATA; else process.env.IVALDI_DATA = was;
  }
});

test("a record with no why, no by, or an unknown kind is refused in plain words", () => {
  const dir = temp();
  assert.throws(() => record({ ...base, kind: "design", why: "" }, dir), { name: "Refusal", message: /why/ });
  assert.throws(() => record({ ...base, kind: "design", why: "   " }, dir), { name: "Refusal", message: /why/ });
  assert.throws(() => record({ ...base, kind: "design", by: "" }, dir), { name: "Refusal", message: /who/ });
  assert.throws(() => record({ ...base, kind: "gossip" as never }, dir), { name: "Refusal", message: /gossip/ });
  assert.equal(fs.existsSync(path.join(dir, "journal")), false, "nothing written");
});

test("money is never kept in the journal: a cost, rate, margin, price, markup or labour key anywhere is refused", () => {
  const dir = temp();
  for (const data of [
    { cost: 1 }, { unitCost: 4 }, { hourly_rate: 60 }, { Margin: 0.3 }, { notes: { priceUSD: 10 } }, { list: [{ a: 1 }, { markup: 2 }] },
    { labour: 3 }, { LaborHours: 2 }, { deep: { deeper: [{ x: { pricing: true } }] } },
  ]) {
    assert.throws(() => record({ ...base, kind: "correction", data }, dir), { name: "Refusal", message: /money/ }, JSON.stringify(data));
  }
  assert.equal(fs.existsSync(path.join(dir, "journal")), false, "nothing written");
  record({ ...base, kind: "correction", data: { generate: 1, separate: "x", size: "king" } }, dir);
});

test("an em dash is refused (house rule), anywhere in the entry", () => {
  const dir = temp();
  const em = String.fromCharCode(0x2014);
  assert.throws(() => record({ ...base, kind: "correction", why: `moved it ${em} Brandon` }, dir), { name: "Refusal", message: /dash/ });
  assert.throws(() => record({ ...base, kind: "correction", data: { note: em } }, dir), { name: "Refusal", message: /dash/ });
});

test("the journal is append only: two records give two lines and the first line is unchanged", () => {
  const dir = temp();
  const a = record({ ...base, kind: "correction", why: "first" }, dir);
  const first = lines(dir, base.job)[0];
  record({ ...base, kind: "customer-change", why: "second" }, dir);
  const both = lines(dir, base.job);
  assert.equal(both.length, 2);
  assert.equal(both[0], first);
  assert.deepEqual(JSON.parse(both[0]!), a);
  assert.deepEqual(Object.keys(a), ["at", "kind", "job", "item", "version", "by", "why", "data", "prev"]);
  assert.match(a.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
});

test("the journal file name is safe for any job name, and stays inside the journal folder", () => {
  const dir = temp();
  const f = journalFile("../..\\evil: job?*", dir);
  assert.equal(path.dirname(f), path.join(dir, "journal"));
  assert.match(path.basename(f), /^[A-Za-z0-9 ._-]+~[0-9a-f]{16}\.jsonl$/);
  assert.ok(!path.basename(f).startsWith("."));
  assert.match(path.basename(journalFile("Codey Gerarden Airbnb beds", dir)), /^Codey Gerarden Airbnb beds~[0-9a-f]{16}\.jsonl$/);
});

test("a design is stored whole with its sha256, and the same design is not written twice", () => {
  const dir = temp();
  const d = king();
  const r1 = recordDesign(d, { by: "Dave", why: "first draw" }, dir);
  assert.equal(r1.recorded, true);
  assert.equal(r1.entry.kind, "design");
  assert.equal(r1.entry.job, jobName(d));
  assert.equal(r1.entry.job, "Client A Fixture beds");
  assert.equal(r1.entry.item, d.item);
  assert.equal(r1.entry.version, d.version);
  const data = r1.entry.data as { sha256: string; design: Design; changes?: unknown };
  assert.deepEqual(data.design, d);
  assert.match(data.sha256, /^[0-9a-f]{64}$/);
  assert.equal(data.sha256, hashOf(d));
  assert.equal(data.changes, undefined, "no earlier version, so no changes");
  // The same design with its keys in another order is the same design.
  const shuffled = Object.fromEntries(Object.entries(d).reverse()) as unknown as Design;
  assert.equal(hashOf(shuffled), hashOf(d));
  const r2 = recordDesign(shuffled, { by: "Kyle", why: "again" }, dir);
  assert.equal(r2.recorded, false);
  assert.deepEqual(r2.entry, r1.entry);
  assert.equal(lines(dir, jobName(d)).length, 1);
});

test("a malformed design is refused, not recorded", () => {
  const dir = temp();
  assert.throws(() => recordDesign({ schema: "nope" }, { by: "Dave", why: "x" }, dir), { name: "Refusal" });
  assert.equal(fs.existsSync(path.join(dir, "journal")), false);
});

test("version 2 of a golden lists what changed from version 1", () => {
  const dir = temp();
  const v1 = king();
  const v2: Design = { ...v1, version: "v1 r3", qty: 2, params: { ...v1.params, foot_h: 20, side_gap: 1 }, overrides: [{ part: "x", move: [0, 0, 1], why: "lift" }] };
  delete (v2.params as Record<string, unknown>).finish;
  recordDesign(v1, { by: "Dave", why: "first" }, dir);
  const r = recordDesign(v2, { by: "Codey", why: "lower footboard" }, dir);
  assert.equal(r.recorded, true);
  const changes = (r.entry.data as { changes: { path: string; from?: unknown; to?: unknown }[] }).changes;
  assert.deepEqual(changes, [
    { path: "params.finish", from: "gold-satin" },
    { path: "params.foot_h", from: 24, to: 20 },
    { path: "params.side_gap", to: 1 },
    { path: "overrides", from: [], to: [{ part: "x", move: [0, 0, 1], why: "lift" }] },
    { path: "qty", from: 1, to: 2 },
    { path: "version", from: "v1 r2", to: "v1 r3" },
  ]);
  assert.deepEqual(designChanges(v1, v1), []);
  assert.deepEqual(versions(jobName(v1), v1.item, dir).map((e) => e.version), ["v1 r2", "v1 r3"]);
  // Back to v1 is a new version entry again (it differs from the latest).
  assert.equal(recordDesign(v1, { by: "Dave", why: "back" }, dir).recorded, true);
  assert.equal(versions(jobName(v1), v1.item, dir).length, 3);
});

test("designChanges goes inside lists of the same length and the drawing block", () => {
  const a = king();
  const b: Design = { ...a, overrides: [{ part: "p", move: [0, 0, 0], why: "a" }], drawing: { notes: ["one", "two"] } };
  const c: Design = { ...a, overrides: [{ part: "p", move: [0, 1, 0], why: "a" }], drawing: { notes: ["one", "three"] } };
  assert.deepEqual(designChanges(b, c), [
    { path: "overrides[0].move[1]", from: 0, to: 1 },
    { path: "drawing.notes[1]", from: "two", to: "three" },
  ]);
});

test("a check that builds and passes records PASS with the part count, notes and every house-rule check", () => {
  const dir = temp();
  const d = king();
  const e = recordCheck(d, "Dave", dir);
  assert.equal(e.kind, "check");
  const data = e.data as { result: string; parts: number; notes: string[]; sha256: string; checks: { rule: string; state: string }[]; failed: unknown[] };
  assert.equal(data.result, "pass");
  assert.equal(data.parts, 68);
  assert.ok(Array.isArray(data.notes));
  assert.equal(data.sha256, hashOf(d));
  assert.ok(data.checks.length > 5);
  assert.ok(data.checks.some((c) => c.rule === "R83" && c.state === "PASS"));
  assert.deepEqual(data.failed, []);
});

test("a check that the design refuses records FAIL with the refusal in plain words", () => {
  const dir = temp();
  const d: Design = { ...king(), overrides: [{ part: "no such part", move: [0, 0, 1], why: "test" }] };
  const e = recordCheck(d, "Dave", dir);
  const data = e.data as { result: string; refusal: string; parts?: number };
  assert.equal(data.result, "fail");
  assert.match(data.refusal, /no part has that name/);
  assert.equal(data.parts, undefined);
  assert.equal(lines(dir, jobName(d)).length, 1);
});

test("a check whose house rules fail records FAIL with the failing rules", () => {
  const dir = temp();
  const d: Design = { ...king(), overrides: [{ part: "footboard.post.L", move: [0, 0, 3], why: "off the floor" }] };
  const e = recordCheck(d, "Dave", dir);
  const data = e.data as { result: string; parts: number; failed: { rule: string; state: string }[]; refusal?: string };
  assert.equal(data.result, "fail");
  assert.equal(data.parts, 68);
  assert.equal(data.refusal, undefined);
  assert.ok(data.failed.some((c) => c.rule === "R32" && c.state === "FAIL"), JSON.stringify(data.failed));
});

test("an output entry lists each file with its sha256 and size", () => {
  const dir = temp();
  const files = temp();
  fs.writeFileSync(path.join(files, "a.csv"), "x,y\n1,2\n");
  fs.mkdirSync(path.join(files, "Drawings"));
  fs.writeFileSync(path.join(files, "Drawings", "b.pdf"), Buffer.from([1, 2, 3]));
  const d = king();
  const e = recordOutput(d, files, [{ name: "a.csv" }, { name: path.join("Drawings", "b.pdf"), shared: true }], { by: "Dave", why: "Shop files made" }, dir);
  const sha = (b: Buffer | string) => crypto.createHash("sha256").update(b).digest("hex");
  assert.equal(e.kind, "output");
  assert.deepEqual(e.data, {
    sha256: hashOf(d),
    files: [
      { name: "a.csv", sha256: sha("x,y\n1,2\n"), bytes: 8 },
      { name: "Drawings/b.pdf", sha256: sha(Buffer.from([1, 2, 3])), bytes: 3, shared: true },
    ],
  });
});

test("a shop correction and a customer change record the design and what changed since the version before", () => {
  const dir = temp();
  const v1 = king();
  const v2: Design = { ...v1, version: "v1 r3", params: { ...v1.params, foot_h: 22 } };
  recordDesign(v1, { by: "Dave", why: "first" }, dir);
  const c = recordChange("correction", v2, { by: "Brandon", why: "footboard fouls the mattress" }, dir);
  assert.equal(c.kind, "correction");
  assert.equal(c.by, "Brandon");
  assert.deepEqual((c.data as { changes: unknown }).changes, [
    { path: "params.foot_h", from: 24, to: 22 },
    { path: "version", from: "v1 r2", to: "v1 r3" },
  ]);
  assert.equal((c.data as { sha256: string }).sha256, hashOf(v2));
  assert.equal((c.data as { since?: string }).since, "v1 r2", "names the version the changes are measured from");
  // The design was written first, once.
  assert.deepEqual(history(jobName(v1), dir).map((e) => e.kind), ["design", "design", "correction"]);
  // The same changes are found when the design was already recorded (shop files made first).
  const k = recordChange("customer-change", v2, { by: "Codey", why: "wants it lower" }, dir);
  assert.deepEqual((k.data as { changes: unknown }).changes, (c.data as { changes: unknown }).changes);
  assert.deepEqual(history(jobName(v1), dir).map((e) => e.kind), ["design", "design", "correction", "customer-change"]);
  assert.throws(() => recordChange("design" as never, v2, { by: "x", why: "y" }, dir), { name: "Refusal" });
});

test("an approval records the version, the approval set and the design hash", () => {
  const dir = temp();
  const d = king();
  const e = recordChange("approval", d, { by: "Codey", why: "signed by email", set: "Codey Gerarden - Bed King 80x85 v1 r2 - Approval.pdf" }, dir);
  assert.equal(e.kind, "approval");
  assert.equal(e.version, "v1 r2");
  assert.deepEqual(e.data, { sha256: hashOf(d), changes: [], set: "Codey Gerarden - Bed King 80x85 v1 r2 - Approval.pdf" });
});

test("history gives every entry of the job in the order written, and versions only the design entries", () => {
  const dir = temp();
  const d = king();
  const q = golden("queen.design.json");
  recordDesign(d, { by: "Dave", why: "one" }, dir);
  recordCheck(d, "Dave", dir);
  recordDesign(q, { by: "Dave", why: "two" }, dir);
  record({ ...base, job: "Another job", kind: "correction" }, dir);
  recordChange("correction", d, { by: "Kyle", why: "three" }, dir);
  const h = history(jobName(d), dir);
  assert.deepEqual(h.map((e) => `${e.kind} ${e.item}`), [`design ${d.item}`, `check ${d.item}`, `design ${q.item}`, `correction ${d.item}`]);
  assert.ok(h.every((e, i) => i === 0 || e.at >= h[i - 1]!.at));
  assert.deepEqual(versions(jobName(d), d.item, dir).map((e) => e.why), ["one"]);
  assert.deepEqual(history("No such job", dir), []);
});

// Drive backup (Dave 2026-12-08, "PC, backed up to Drive"): every entry is
// copied to the company Google Drive. Tests never reach the real Drive.
const entry = { ...base, kind: "correction" as const };
const withEnv = (vars: Record<string, string | undefined>, fn: () => void) => {
  const was = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  try { for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } fn(); }
  finally { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
};

test("the backup goes to the company Drive only for the real data folder; IVALDI_BACKUP overrides it, and off turns it off", () => {
  assert.equal(DRIVE_BACKUP, "G:\\My Drive\\Gerarden Fabrication\\Metadata\\Ivaldi CAD\\Job record");
  withEnv({ IVALDI_DATA: undefined, IVALDI_BACKUP: undefined }, () => {
    assert.equal(backupDir(path.join(ROOT, "data"), "win32"), DRIVE_BACKUP);
    // Audit 2026-12-14 finding 1: elsewhere "G:" is no drive, and the path would be made as a folder in the working folder.
    assert.equal(backupDir(path.join(ROOT, "data"), "linux"), undefined, "no Drive path off Windows");
    assert.equal(backupDir(path.join(ROOT, "data"), "darwin"), undefined);
    assert.equal(backupDir(temp()), undefined, "a temp or test folder is never backed up to the Drive");
  });
  withEnv({ IVALDI_DATA: temp(), IVALDI_BACKUP: undefined }, () => assert.equal(backupDir(dataDir()), undefined));
  withEnv({ IVALDI_DATA: undefined, IVALDI_BACKUP: "off" }, () => assert.equal(backupDir(path.join(ROOT, "data")), undefined));
  const b = temp();
  withEnv({ IVALDI_DATA: undefined, IVALDI_BACKUP: b }, () => assert.equal(backupDir(temp()), path.resolve(b)));
});

test("every record is copied to the backup folder, byte for byte", () => {
  const dir = temp(), b = temp();
  record({ ...entry }, dir, b);
  record({ ...entry, why: "second" }, dir, b);
  const copy = path.join(b, path.basename(journalFile(base.job, dir)));
  assert.equal(fs.readFileSync(copy, "utf8"), fs.readFileSync(journalFile(base.job, dir), "utf8"));
  assert.equal(fs.readFileSync(copy, "utf8").split("\n").filter(Boolean).length, 2);
});

test("when the Drive cannot be reached the entry is still kept on this PC, and the miss is reported in plain words", () => {
  const dir = temp(), blocker = path.join(temp(), "a file, not a folder");
  fs.writeFileSync(blocker, "x");
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (m: unknown) => { warned.push(String(m)); };
  try { record({ ...entry }, dir, path.join(blocker, "Job record")); } finally { console.warn = warn; }
  assert.equal(lines(dir, base.job).length, 1);
  assert.equal(warned.length, 1);
  assert.match(warned[0]!, /kept on this PC/i);
  assert.match(warned[0]!, /record\.ts backup/);
  const r = backupJob(base.job, dir, path.join(blocker, "Job record"));
  assert.equal(r.ok, false);
});

test("a backup longer than the PC's copy is never overwritten (it may hold entries this PC lost)", () => {
  const dir = temp(), b = temp();
  record({ ...entry }, dir, b);
  record({ ...entry, why: "second" }, dir, b);
  const copy = path.join(b, path.basename(journalFile(base.job, dir)));
  const before = fs.readFileSync(copy, "utf8");
  fs.writeFileSync(journalFile(base.job, dir), before.split("\n")[0] + "\n");
  const r = backupJob(base.job, dir, b);
  assert.equal(r.ok, false);
  assert.match(r.message, /longer|more/i);
  assert.equal(fs.readFileSync(copy, "utf8"), before);
});

test("backupAll copies every job's record and says how many", () => {
  const dir = temp(), b = temp();
  record({ ...entry }, dir, false);
  record({ ...entry, job: "Other job" }, dir, false);
  assert.deepEqual(fs.readdirSync(b), [], "false means no backup for that record");
  const r = backupAll(dir, b);
  assert.equal(r.copied, 2);
  assert.equal(r.failed.length, 0);
  assert.equal(fs.readdirSync(b).length, 2);
});

// QA NEW-03: a change to a drawn part is a change. It is recorded with the version, by the part's name, so the job
// record, "ivaldi history" and the app's What changed all say it.
const PAD = { kind: "plate", name: "Foot Pad", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.25], w: 4, h: 4, r: 0.5, holes: [{ x: 2, y: 2, d: 0.375 }] };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 0.5], to: [24, 0.5, 0.5] };
const scratch = (drawn: unknown[], version = "v1") =>
  ({ schema: king().schema, customer: "Shop Stock", job: "Pads", item: "Foot Pad", version, qty: 4, template: "blank@1", params: {}, overrides: [], drawn }) as Design;

test("the journal summarizes a saved named-size value edit against its source revision", (t) => {
  const dir = temp();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const who = { by: "Test", why: "Testing a named size edit" };
  const span = { name: "span", value: 4 };
  const halfSpan = { name: "halfSpan", value: "span / 2" };
  const source = { ...scratch([]), sizes: [span, halfSpan] };
  recordDesign(source, who, dir);
  recordDesign({ ...source, version: "v2", sizes: [{ ...span, value: 8 }, halfSpan] }, who, dir, source);
  const file = journalFile(jobName(source), dir);
  const prior = fs.readFileSync(file);
  const saved = { ...source, version: "v3", sizes: [halfSpan, { ...span, value: 6 }] };
  const { entry, recorded } = recordDesign(saved, who, dir, source);
  assert.equal(recorded, true);
  assert.deepEqual(fs.readFileSync(file).subarray(0, prior.length), prior);
  const persisted = JSON.parse(lines(dir, jobName(source)).at(-1)!);
  assert.deepEqual(persisted, entry);
  const { design, from, changes } = persisted.data as { design: Design; from: unknown; changes: Change[] };
  assert.deepEqual(design, saved);
  assert.deepEqual(from, { version: "v1", sha256: hashOf(source) });
  assert.deepEqual(changes, [
    { path: 'sizes["span"].value', from: 4, to: 6 },
    { path: "version", from: "v1", to: "v3" },
  ]);
  assert.equal(changeText(changes[0]!), "sizes: span 4 -> 6");
});

test("a named size added, renamed, changed or taken out is told as that, and a rename only when it is certain (step 2.34a)", () => {
  const S = (name: string, value: number | string, note?: string) => ({ name, value, ...(note === undefined ? {} : { note }) });
  const plate = (w: number | string, h: number | string = 4) => ({ ...PAD, w, h });
  const say = (a: object[], b: object[], was: object[] = [], now: object[] = was) =>
    designChanges({ ...scratch(was), sizes: a } as Design, { ...scratch(now), sizes: b } as Design).map(changeText);
  // Added, changed, its note, and taken out: from what to what.
  assert.deepEqual(say([], [S("leg", 2.5)]), ["sizes: leg added at 2-1/2"]);
  assert.deepEqual(say([S("leg", 2)], [S("leg", 2), S("deck", "leg * 2")]), ["sizes: deck added at leg * 2"]);
  assert.deepEqual(say([S("leg", 2), S("deck", "leg * 2")], [S("leg", 2)]), ["sizes: deck taken out (was leg * 2)"]);
  assert.deepEqual(say([S("leg", 2)], [S("leg", "1 + 1", "Post")]), ["sizes: leg 2 -> 1 + 1", 'sizes: leg note added: "Post"']);
  assert.deepEqual(say([S("leg", 2)], [S("leg", 2)]), []);
  // Renamed, and everything that names it with it: one change, not one for each box. The size after it proves its place.
  const leg = S("leg", 2), on = (w: string | number) => plate(w, "leg * 2");
  assert.deepEqual(say([S("W", 24), S("deck", "w / 2"), leg], [S("span", 24), S("deck", "span / 2"), leg], [on("W - 4")], [on("span - 4")]), ["sizes: W renamed to span"]);
  assert.deepEqual(say([S("W", 24)], [S("w", 24)], [plate("W")], [plate("w")]), ["sizes: W renamed to w"], "other letters, the same size");
  assert.deepEqual(say([S("W", 24), S("D", 12), leg], [S("span", 24), S("depth", 12), leg], [on("W - D")], [on("span - depth")]), ["sizes: W renamed to span", "sizes: D renamed to depth"]);
  assert.deepEqual(say([S("gap", 1), S("rail", 3), S("W", 24), leg], [S("rail", 3), S("span", 24), leg, S("new", 5)], [on("W")], [on("span")]),
    ["sizes: W renamed to span", "sizes: new added at 5", "sizes: gap taken out (was 1)"]);
  // A deleted size beside a renamed one whose old name is used again: no size is told as another (the Tester's case).
  assert.deepEqual(say([S("gap", 4), S("rail", 4)], [S("span", 4), S("rail", 8)], [plate("rail")], [plate("span")]),
    ["drawn: Foot Pad width rail -> span", "sizes: span added at 4", "sizes: rail 4 -> 8", "sizes: gap taken out (was 4)"]);
  // Not certain, so gone and new: nothing uses it, nothing sure comes after it, another value, or used where the old one was not.
  assert.deepEqual(say([S("gap", 1), leg], [S("space", 1), leg], [on(9)]), ["sizes: space added at 1", "sizes: gap taken out (was 1)"]);
  assert.deepEqual(say([S("W", 24)], [S("deck", 24)], [plate("W")], [plate("deck")]), ["drawn: Foot Pad width W -> deck", "sizes: deck added at 24", "sizes: W taken out (was 24)"]);
  assert.deepEqual(say([S("W", 24), leg], [S("span", 30), leg], [on("W")], [on("span")]), ["drawn: Foot Pad width W -> span", "sizes: span added at 30", "sizes: W taken out (was 24)"]);
  assert.deepEqual(say([S("gap", 4), S("rail", 6), leg], [S("span", 4), S("rail", 6), leg], [on("rail")], [on("span")]).at(-1), "sizes: gap taken out (was 4)");
});

test("two values that read the same are told with every digit, for a size, a part and a setting (step 2.34a)", () => {
  const say = (path: string, from: unknown, to: unknown) => changeText({ path, from, to });
  assert.equal(say('sizes["W"].value', 10.00001, 10.00004), "sizes: W 10.00001 -> 10.00004");
  assert.equal(say('sizes["W"].value', 10.00004, 10), "sizes: W 10.00004 -> 10");
  assert.equal(say('sizes["W"].value', "10", 10), 'sizes: W "10" -> 10');
  assert.equal(say('sizes["W"].value', "5 + 5", 10), "sizes: W 5 + 5 -> 10");
  assert.equal(say('sizes["W"].value', 10.1, 10.125), "sizes: W 10-1/8 [10.1] -> 10-1/8");
  assert.equal(say('drawn["Pad"].w', 10.00001, 10.00004), "drawn: Pad width 10.00001 -> 10.00004");
  assert.equal(say('drawn["Pad"].holes[0].d', 0.500001, 0.5), "drawn: Pad hole 1 size 0.500001 -> 0.5");
  assert.equal(say('drawn["Pad"].at', [0, 0, 10.00001], [0, 0, 10.00004]), "drawn: Pad moved from 0, 0, 10.00001 to 0, 0, 10.00004");
  assert.equal(say("params.w", "10", 10), 'params.w: "10" -> 10');
  assert.equal(say("params.w", 10.00001, 10.00004), "params.w: 10.00001 -> 10.00004");
});

test("a note is told as added, changed or removed, with its text in quotes (step 2.34a)", () => {
  const say = (from?: string, to?: string) => {
    const at = (note?: string) => ({ ...scratch([]), sizes: [{ name: "span", value: 4, ...(note === undefined ? {} : { note }) }] }) as Design;
    return designChanges(at(from), at(to)).map(changeText);
  };
  assert.deepEqual(say("not given"), ['sizes: span note removed (was "not given")']);
  assert.deepEqual(say(undefined, "not given"), ['sizes: span note added: "not given"']);
  assert.deepEqual(say("Post", "Leg"), ['sizes: span note changed from "Post" to "Leg"']);
  assert.deepEqual(say("Post", ""), ['sizes: span note removed (was "Post")'], "a box made empty");
  assert.deepEqual(say(undefined, ""), []);
});

test("a version that only renames a named size says so in the record, and a record from before still reads, byte for byte (step 2.34a)", () => {
  const dir = temp(), who = { by: "Test", why: "names" };
  const v1 = { ...scratch([{ ...PAD, w: "W" }]), sizes: [{ name: "W", value: 4 }] } as unknown as Design;
  recordDesign(v1, who, dir);
  // As a version that added a size was written before this step: nothing but the version, and a value in the path of its name.
  const v2 = { ...v1, version: "v2", drawn: [{ ...PAD, w: "W", h: "gap * 4" }], sizes: [{ name: "W", value: 5 }, { name: "gap", value: 1 }] } as unknown as Design;
  record({ kind: "design", job: jobName(v1), item: v1.item, version: "v2", ...who, data: { sha256: hashOf(v2), design: v2, changes: [{ path: 'sizes["W"].value', from: 4, to: 5 }, { path: "version", from: "v1", to: "v2" }] } }, dir);
  const file = journalFile(jobName(v1), dir), was = fs.readFileSync(file);
  const v3 = { ...v2, version: "v3", drawn: [{ ...PAD, w: "span", h: "gap * 4" }], sizes: [{ name: "span", value: 5 }, { name: "gap", value: 1 }] } as unknown as Design;
  recordDesign(v3, who, dir);
  assert.deepEqual(fs.readFileSync(file).subarray(0, was.length), was);
  assert.deepEqual(history(jobName(v1), dir).slice(1).map((e) => ((e.data as { changes: Change[] }).changes).map(changeText)),
    [["sizes: W 4 -> 5", "version: v1 -> v2"], ["sizes: W renamed to span", "version: v2 -> v3"]]);
  assert.equal(verify(jobName(v1), dir).ok, true);
});

test("a drawn part moved is recorded in the job record with the version, by its name", () => {
  const dir = temp();
  recordDesign(scratch([PAD]), { by: "Dave", why: "first" }, dir);
  const r = recordDesign(scratch([{ ...PAD, at: [6, 0, 0.25] }], "v2"), { by: "Dave", why: "move it" }, dir);
  assert.equal(r.recorded, true);
  assert.deepEqual((r.entry.data as { changes: unknown }).changes, [
    { path: 'drawn["Foot Pad"].at', from: [0, 0, 0.25], to: [6, 0, 0.25] },
    { path: "version", from: "v1", to: "v2" },
  ]);
});

test("designChanges names a drawn part added, taken out or changed, and a new order of the same parts", () => {
  const a = scratch([PAD]);
  assert.deepEqual(designChanges(a, scratch([PAD, RAIL])), [{ path: 'drawn["Rail"]', to: RAIL }]);
  assert.deepEqual(designChanges(scratch([PAD, RAIL]), a), [{ path: 'drawn["Rail"]', from: RAIL }]);
  assert.deepEqual(designChanges(a, scratch([{ ...PAD, w: 6, holes: [{ x: 2, y: 2, d: 0.5 }] }])), [
    { path: 'drawn["Foot Pad"].holes[0].d', from: 0.375, to: 0.5 },
    { path: 'drawn["Foot Pad"].w', from: 4, to: 6 },
  ]);
  assert.deepEqual(designChanges(scratch([PAD, RAIL]), scratch([RAIL, PAD])), [{ path: "drawn", from: ["Foot Pad", "Rail"], to: ["Rail", "Foot Pad"] }]);
  // Nothing drawn and an empty list say the same thing.
  assert.deepEqual(designChanges(scratch([]), { ...scratch([]), drawn: undefined } as unknown as Design), []);
});
