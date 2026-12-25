// Step L1: ivaldi library, called as the command line will call it (the line in index.ts goes in after step 2.4a).
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, type Design } from "@gerarden-cad/core";
import { hashOf, history, journalFile, readJournal, record, designRecord, verify } from "@gerarden-cad/server/src/journal.ts";
import { openLibraryDesign, saveLibraryDesign, scan } from "@gerarden-cad/server/src/library.ts";
import { designFolder, readDesign, run, saveVersion } from "../src/index.ts";
import { libraryCommand } from "../src/library-commands.ts";
import { madeUp } from "../../../tools/library-designs.ts";

/** A data folder of its own, and ivaldi library as typed. */
function place(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-library-cli-"));
  const was = { IVALDI_DATA: process.env.IVALDI_DATA, IVALDI_BACKUP: process.env.IVALDI_BACKUP };
  Object.assign(process.env, { IVALDI_DATA: path.join(root, "data"), IVALDI_BACKUP: "off" });
  t.after(() => {
    for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const put = (file: string, d: unknown) => { const f = path.join(root, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d)); };
  return { root, put };
}
const type = (pos: string[] = [], opt: Record<string, string> = {}, flag: Record<string, boolean> = {}) => libraryCommand({ pos, opt, flag });
type Row = { name: string; path: string; cannotOpen?: string };
const names = async (opt: Record<string, string>, flag = {}) => ((await type([], opt, flag)).json.designs as Row[]).map((d) => d.name).join(" ");

test("folders are added, listed, marked, turned off and taken out by command", async (t) => {
  const { root, put } = place(t), one = path.join(root, "one");
  put("one/a.json", madeUp(1));
  assert.match((await type(["add", one])).text, /^Added .*one\./);
  assert.match((await type(["folders"])).text, /one: 1 file$/);
  const marked = await type(["new", one]);
  assert.match(marked.text, /one is now the folder for new designs\.[^]*one \(new designs go here\)$/);
  assert.match((await type(["off", one])).text, /Its files are as they were\.[^]*one \(off\)\nNo folder is marked for new designs now/);
  assert.match((await type([])).text, /^0 designs\./);
  assert.match((await type(["on", one])).text, /^Turned on/);
  assert.match((await type([])).text, /^1 design\./);
  assert.match((await type(["remove", one])).text, /out of the list\. The folder and its files are as they were\./);
  assert.ok(fs.existsSync(path.join(one, "a.json")));
});

test("the designs are listed, searched, sorted and filtered, and what cannot be opened says why", async (t) => {
  const { root, put } = place(t), one = path.join(root, "one"), two = path.join(root, "two");
  put("one/a.json", { ...madeUp(1), customer: "Heron House", item: "Bench" });
  put("one/b.json", { ...madeUp(2), customer: "Alder Cafe", item: "Desk" });
  put("two/c.json", { ...madeUp(3), customer: "Gull Bakery", item: "Rack" });
  put("two/d.json", {});
  await type(["add", one]);
  await type(["add", two]);
  const all = await type();
  assert.match(all.text, /^3 designs\.\n {2}Customer +Job +Item +Version +Changed +File\n {2}Heron House +/);
  assert.ok(all.text.includes(path.join(one, "a.json")), "the whole path, for the next command");
  assert.match(all.text, /1 file cannot be opened:\n.*d\.json: it is not an Ivaldi design/);
  assert.equal(all.exit ?? 0, 0);
  assert.equal(await names({ "--search": "her ben" }), "a");
  assert.equal(await names({ "--sort": "customer" }), "b c a d");
  assert.equal(await names({ "--sort": "customer" }, { "--reverse": true }), "a c b d");
  assert.equal(await names({ "--folder": two }), "c d");
  fs.renameSync(two, `${two} away`);
  assert.match((await type()).text, /^2 designs\.[^]*About the folders:\n.*two\n {4}This folder cannot be read: it is not there\./);
});

test("a folder that hangs is named as still being read, never as one with no designs", async (t) => {
  const { root, put } = place(t), slow = path.join(root, "slow"), real = fs.promises.readdir;
  put("slow/a.json", madeUp(1));
  await type(["add", slow]);
  t.mock.method(fs.promises, "readdir", (async (...a: [string]) => (String(a[0]).startsWith(slow) ? new Promise(() => {}) : real(...a))) as unknown as typeof real);
  const [list, all] = await Promise.all([type(["folders"]), type()]);
  assert.match(list.text, /slow: still being read\n {4}This folder is still being read/);
  assert.match(all.text, /^0 designs so far\.\nAbout the folders:\n.*slow: still being read\n/);
});

test("what is typed wrong is refused in words, and changes nothing", async (t) => {
  const { root } = place(t);
  for (const [pos, opt, words] of [
    [["ad", root], {}, /^Usage: ivaldi library/], [["add"], {}, /^Usage/], [["add", root, "more"], {}, /^Usage/], [["constructor", root], {}, /^Usage/], [["folders", root], {}, /^Usage/],
    [["add", root], { "--search": "a" }, /go with "ivaldi library" alone/], [[], { "--sort": "weight" }, /--sort is one of name, customer/], [[], { "--folder": root }, /not in the list/], [["remove", root], {}, /not in the list/],
  ] as [string[], Record<string, string>, RegExp][]) await assert.rejects(type(pos, opt), (e: Error) => e.name === "Refusal" && words.test(e.message), pos.join(" "));
  assert.equal(fs.existsSync(path.join(root, "data", "library", "folders.json")), false);
});

test("Part of E44 (the library; the screen's Save and saving for another item are server/test/errors.e44.test.ts): 20 times reopened, a part moved and put back and saved, the file does not grow and each version is listed once", async (t) => {
  place(t);
  const first = { schema: SCHEMA, customer: "Shop Stock", job: "Bloat", item: "Stool", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: madeUp(1).drawn } as unknown as Design;
  const folder = designFolder(first), w = { by: "Test", why: "Move and back" };
  const move = (d: Design, x: number) => d.drawn!.map((s) => (s.kind === "plate" && "at" in s ? { ...s, at: [x, s.at[1], s.at[2]] } : s));
  let saved = await saveVersion(first, {}, w, { folder, first: true }, move(first, 1));
  const { size } = fs.statSync(String(saved.json.file));
  for (let i = 0; i < 20; i++) for (const x of [2, 1]) {
    const d = readDesign(String(saved.json.file));
    saved = await saveVersion(d, {}, w, { folder }, move(d, x));
    assert.ok(Math.abs(fs.statSync(String(saved.json.file)).size - size) <= size / 100, `${d.version}: ${fs.statSync(String(saved.json.file)).size} bytes, ${size} first`);
  }
  const last = readDesign(String(saved.json.file)), parts = last.drawn!.map((s) => s.name);
  assert.equal(last.version, "v41");
  assert.equal(new Set(parts).size, parts.length, "no part twice");
  assert.equal(readJournal("Shop Stock Bloat").entries.filter((e) => e.kind === "design").length, 41);
  const listed = (await type()).json.designs as { version: string }[], cache = path.join(process.env.IVALDI_DATA!, "library", "cache.json");
  assert.deepEqual(new Set(listed.map((d) => d.version)).size, listed.length);
  assert.equal(listed.length, 41);
  const bytes = fs.statSync(cache).size;
  await type();
  assert.ok(fs.statSync(cache).size <= bytes, "listing again adds nothing to the cache");
});

test("L2b: with two designs of one version in the record, set, override and the library each take a change from either one, keep both and say which one it came from", async (t) => {
  const { root, put } = place(t), folder = path.join(root, "data", "shared"); // a command writes only in the data folder
  const v2 = (qty: number): Design => ({ schema: SCHEMA, customer: "QA", job: "Room", item: "Shelf", version: "v2", qty, template: "table.leg@1", params: { kind: "coffee", L: 48 }, overrides: [] });
  const red = v2(2), blue = v2(3), green = v2(4); // green is in a file only: its record is on another computer
  put("data/shared/red.json", red); put("data/shared/blue.json", blue); put("data/shared/green.json", green);
  await type(["add", folder]);
  record(designRecord(red, { by: "Red", why: "test" }, hashOf(red)));
  record(designRecord(blue, { by: "Blue", why: "test" }, hashOf(blue)));
  const files = () => Object.fromEntries(["red", "blue", "green"].map((n) => [n, fs.readFileSync(path.join(folder, `${n}.json`), "utf8")])), before = files();
  const w = { by: "QA", why: "Longer" };
  const ways: Record<string, (name: string, d: Design) => Promise<string>> = {
    set: async (name) => {
      const r = await run(["set", path.join(folder, `${name}.json`), "L=50", "--by", w.by, "--why", w.why]);
      assert.equal(r.exit, 0, r.text);
      assert.ok(r.text.includes(r.json.sameVersion as string), r.text);
      return r.json.sameVersion as string;
    },
    override: async (name) => {
      const r = await run(["override", path.join(folder, `${name}.json`), "add", "top.slab", "--move", "0,0,0.01", "--force", "--by", w.by, "--why", w.why]);
      assert.notEqual(r.exit, 2, r.text);
      assert.ok(r.text.includes(r.json.sameVersion as string), r.text);
      return r.json.sameVersion as string;
    },
    library: async (name, d) => {
      const row = (await scan()).designs.flatMap((x) => [x, ...x.copies ?? []]).find((x) => x.file === `${name}.json`)!;
      const { message } = await saveLibraryDesign(await openLibraryDesign(row), { ...d, params: { ...d.params, L: 52 } }, w);
      return message.slice(message.indexOf("The job record has"));
    },
  };
  let made = 2;
  for (const [name, d] of [["red", red], ["blue", blue], ["green", green]] as const) {
    const said: string[] = [];
    for (const [way, save] of Object.entries(ways)) {
      const words = await save(name, d), last = history("QA Room").filter((e) => e.kind === "design").at(-1)!;
      made++;
      assert.equal(last.version, `v${made}`, `${way} from ${name}`);
      assert.equal((last.data as { from: { sha256: string } }).from.sha256, hashOf(d), `${way}: from ${name} and no other`);
      assert.match(words, new RegExp(`^The job record has ${name === "green" ? 3 : 2} different designs called Shelf v2: the one Red recorded at .*, the one Blue recorded at .*\\. All are kept\\. v${made} comes from the one .* recorded at .* \\(${hashOf(d).slice(0, 16)}\\)\\.$`));
      said.push(words.replace(`v${made} comes`, "it comes"));
    }
    assert.equal(new Set(said).size, 1, `the same words each way: ${said.join("\n")}`);
  }
  const twos = history("QA Room").filter((e) => e.kind === "design" && e.version === "v2");
  assert.deepEqual(twos.map((e) => [(e.data as { sha256: string }).sha256, e.version]), [red, blue, green].map((d) => [hashOf(d), "v2"]), "each once, none renamed");
  assert.deepEqual(files(), before);
  assert.ok(verify("QA Room").ok);
});

const shelf = (version: string, H: number): Design => ({ schema: SCHEMA, customer: "QA", job: "Room", item: "Shelf", version, qty: 1, template: "table.leg@1", params: { kind: "coffee", L: 48, H }, overrides: [] });
const sha = (e: { data?: unknown }) => (e.data as { sha256?: string }).sha256;
const from = (e: { data?: unknown }) => (e.data as { from?: { sha256: string } }).from?.sha256;
const designs = () => history("QA Room").filter((e) => e.kind === "design");
/** Red v2 and blue v2 as files in one folder a command may write in. */
function two(t: TestContext) {
  const { root, put } = place(t), folder = path.join(root, "data", "shared"), red = shelf("v2", 18), blue = shelf("v2", 20);
  put("data/shared/red.json", red); put("data/shared/blue.json", blue);
  const cmd = (command: string, name: string, more: string[], by: string, why = `from ${name}`) => run([command, path.join(folder, `${name}.json`), ...more, "--by", by, "--why", why]);
  return { folder, put, red, blue, cmd, files: () => fs.readdirSync(folder).sort() };
}

test("L2b: red and blue changed to the same sizes are two saves, each with its own name, reason and source, and each pressed again is itself", async (t) => {
  for (const blueKept of [true, false]) await t.test(blueKept ? "both in the record" : "blue in a file only", async (t) => {
    const { red, blue, cmd, files } = two(t);
    for (const d of blueKept ? [red, blue] : [red]) record(designRecord(d, { by: "Start", why: "test" }, hashOf(d)));
    const one = await cmd("set", "red", ["H=22"], "Alice");
    assert.deepEqual([one.json.version, one.json.already], ["v3", undefined], one.text);
    const press = await cmd("set", "red", ["H=22"], "Alice");
    assert.deepEqual([press.json.version, press.json.already], ["v3", true], press.text);
    const other = await cmd("set", "blue", ["H=22"], "Bob");
    assert.deepEqual([other.json.version, other.json.already], ["v4", undefined], other.text);
    const again = await cmd("set", "blue", ["H=22"], "Bob");
    assert.deepEqual([again.json.version, again.json.already, again.json.sameVersion], ["v4", true, other.json.sameVersion], again.text);
    assert.ok((other.json.sameVersion as string).endsWith(`(${hashOf(blue).slice(0, 16)}).`), other.text);
    const [v3, v4] = designs().slice(-2);
    assert.deepEqual([v3, v4].map((e) => e!.version), blueKept ? ["v3", "v4"] : ["v2", "v4"]);
    assert.deepEqual([v4!.by, v4!.why, from(v4!)], ["Bob", "from blue", hashOf(blue)]);
    const kept3 = designs().find((e) => e.version === "v3")!;
    assert.deepEqual([kept3.by, kept3.why, from(kept3)], ["Alice", "from red", hashOf(red)]);
    assert.deepEqual(files(), ["Shelf v3.json", "Shelf v4.json", "blue.json", "red.json"]);
  });
});

test("L2b: a save from red that was stopped is not taken by blue, and red pressed again finishes it", async (t) => {
  const { red, blue, cmd, files } = two(t), real = fs.appendFileSync;
  let n = 0;
  const stop = t.mock.method(fs, "appendFileSync", ((...a: Parameters<typeof real>) => { if (++n > 1) throw new Error("put in by the test"); real(...a); }) as never);
  const cut = await cmd("set", "red", ["H=22"], "Alice"); // red is in the record, v3 is in its file only
  stop.mock.restore();
  assert.equal(cut.exit, 1, cut.text);
  assert.deepEqual(designs().map(sha), [hashOf(red)]);
  const other = await cmd("set", "blue", ["H=22"], "Bob");
  assert.equal(other.json.version, "v4", other.text);
  assert.equal(from(designs().at(-1)!), hashOf(blue));
  assert.equal(designs().find((e) => sha(e) === hashOf(blue))!.why, "The version before v4, recorded when it was changed");
  const again = await cmd("set", "red", ["H=22"], "Alice");
  assert.equal(again.json.version, "v3", again.text);
  assert.ok((again.json.sameVersion as string).endsWith(`(${hashOf(red).slice(0, 16)}).`), again.text);
  assert.deepEqual(files(), ["Shelf v3.json", "Shelf v4.json", "blue.json", "red.json"]);
});

test("L2b: a record of an older Ivaldi with no mark or no design is named in plain words, and every save from it is whole", async (t) => {
  const red = shelf("v2", 18), blue = shelf("v2", 20);
  const cases: [string, [string, unknown][], "red" | "blue", RegExp][] = [
    ["nothing kept, then red", [["v2", {}], ["v2", { sha256: hashOf(red), design: red }]], "red", /^An older Ivaldi recorded Shelf v2 without the design itself: the one Old recorded at \S+\. That may be the same design or another\. v3 comes from the one Old recorded at \S+ \([0-9a-f]{16}\)\.$/],
    ["no data at all", [["v2", undefined]], "red", /^An older Ivaldi recorded Shelf v2 without/],
    ["an older v1 too", [["v1", {}], ["v2", {}], ["v2", { sha256: hashOf(red), design: red }]], "red", /^An older Ivaldi recorded Shelf v2 without/],
    ["the design and no mark", [["v2", { design: red }]], "red", /^$/],
    ["the mark and no design", [["v2", { sha256: hashOf(red) }]], "blue", /^The job record has 2 different designs called Shelf v2: /],
    ["nothing kept, and blue is new", [["v2", {}]], "blue", /^An older Ivaldi recorded Shelf v2 without/],
  ];
  for (const [what, old, name, words] of cases) for (const way of ["set", "override", "library"]) await t.test(`${what}: ${way}`, async (t) => {
    const { folder, cmd, files } = two(t), file = journalFile("QA Room").replace(/~[^~]*$/, ".jsonl");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, old.map(([version, data]) => JSON.stringify({ at: "2026-01-02T03:04:05.000Z", kind: "design", job: "QA Room", item: "Shelf", version, by: "Old", why: "old", data, prev: "" }) + "\n").join(""));
    const before = designs().length;
    let said: string;
    if (way === "library") {
      await type(["add", folder]);
      const row = (await scan()).designs.flatMap((x) => [x, ...x.copies ?? []]).find((x) => x.file === `${name}.json`)!, opened = await openLibraryDesign(row);
      const { message } = await saveLibraryDesign(opened, { ...opened.design, qty: 5 }, { by: "QA", why: "more" });
      said = message.replace(/^QA saved Shelf v3 at \S+\. ?/, "").replace(/ ?No backup folder.*$/, "");
    } else {
      const r = await (way === "set" ? cmd("set", name, ["L=50"], "QA") : cmd("override", name, ["add", "top.slab", "--move", "0,0,0.01", "--force"], "QA"));
      assert.equal(r.json.version, "v3", r.text);
      said = (r.json.sameVersion as string | undefined) ?? "";
    }
    assert.match(said, words);
    assert.equal(files().length, 3);
    assert.equal(from(designs().at(-1)!), hashOf(name === "red" ? red : blue));
    const known = old.some(([, d]) => { const o = d as { sha256?: string; design?: Design } | undefined; return name === "red" && (o?.sha256 || o?.design); });
    assert.equal(designs().length, before + (known ? 1 : 2), "the source goes in once");
    assert.equal(history("QA Room").at(-1)!.kind, "check");
  });
});

test("BUG-10: what the job record refuses is refused by set and by override before any file is written", async (t) => {
  const { put, cmd, files, red } = two(t), dash = `up ${String.fromCharCode(0x2014)} down`;
  put("data/shared/money.json", { ...red, cost: 5 });
  record(designRecord(red, { by: "Start", why: "test" }, hashOf(red)));
  const before = files(), lines = history("QA Room").length;
  for (const [command, more] of [["set", ["L=50"]], ["override", ["add", "top.slab", "--move", "0,0,0.01", "--force"]]] as const) for (const [name, by, why, words] of [
    ["red", dash, "why", /em dash/], ["red", "QA", dash, /em dash/], ["money", "QA", "why", /never keeps money/],
  ] as const) {
    const r = await cmd(command, name, [...more], by, why);
    assert.equal(r.exit, 2, `${command}: ${r.text}`);
    assert.match(r.text, words);
    assert.deepEqual(files(), before, `${command}: nothing was written`);
    assert.equal(history("QA Room").length, lines);
  }
});

test("L2b: a command does not give a version that a library save in the folder has", async (t) => {
  const { put, cmd, red } = two(t), v3 = shelf("v3", 30);
  put(`data/shared/Shelf v3 ${hashOf(v3).slice(0, 16)}.json`, v3); // its record is on another computer
  record(designRecord(red, { by: "Start", why: "test" }, hashOf(red)));
  assert.equal((await cmd("set", "red", ["L=50"], "QA")).json.version, "v4");
  assert.equal((await cmd("override", "red", ["add", "top.slab", "--move", "0,0,0.01", "--force"], "QA")).json.version, "v5");
});
