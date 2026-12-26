// A shop's own bend rows by command (step AI3c): from the rule file to the flat, the cut list and the laser file, and by draft,
// approve and history as a number goes. Every shop, name and number here is made up. Error rows: E22, E33, E38, E40, E50, E58.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Refusal } from "@gerarden-cad/core";
import { readDraft, rulesOn } from "@gerarden-cad/core/rules/store";
import { run as runs } from "../src/index.ts";
import { TOOLS } from "../../mcp/src/tools.ts";
import { rulesCommand, type Person } from "../src/rules-commands.ts";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

type J = Record<string, any>;
const WHO = ["--by", "Pat", "--why", "our own press"], BUILT_IN = "inside radius 0.1196 in, K 0.4, given 2026-12-14 by Published bend defaults";
const ROW = { material: "steel", t: 0.1196, inside_r: 0.25, k: 0.45, by: "Pat, press brake", date: "2026-12-20" }, ROW_WORDS = "inside radius 0.25 in, K 0.45, given 2026-12-20 by Pat, press brake";
const NAME = "BENDS.steel.0.1196";
let dir = "", data = "", shown = "";
const was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-rule-bends-")); data = path.join(dir, "data"); process.env.IVALDI_DATA = data; process.env.IVALDI_BACKUP = "off"; });
afterEach(() => {
  for (const [k, x] of [["IVALDI_DATA", was.data], ["IVALDI_BACKUP", was.backup]] as const) if (x === undefined) delete process.env[k]; else process.env[k] = x;
  fs.rmSync(dir, { recursive: true, force: true });
});
const shop = (rows: unknown[] | undefined, change: (s: J) => void = () => {}): J => {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" }); if (rows) s.tables = { BENDS: { rule: "", rows } }; change(s);
  return s;
};
const file = (x: unknown) => { const f = path.join(dir, "shop.json"); fs.writeFileSync(f, typeof x === "string" ? x : JSON.stringify(x, null, 2)); return f; };
const run = (argv: string[]) => runs(argv, { oneAnswer: true });
const types = (text: string): Person => async (q) => { shown = q; return text; };
/** One rules command, with who types what at the terminal, or nobody. */
const rules = async (pos: string[], opt: Record<string, string> = {}, typed?: string): Promise<{ exit: number; text: string; json: J }> => {
  try { const r = await rulesCommand({ pos, opt }, { data, person: typed === undefined ? undefined : types(typed) }); return { ...r, exit: r.exit ?? 0 }; } catch (e) { if (!(e instanceof Refusal)) throw e; return { exit: 2, text: e.message, json: {} }; }
};
const opt = { "--by": "Pat", "--why": "our own press" };
const load = async (s: J) => { const r = await rules(["load", file(s)], opt, s.id); assert.equal(r.exit, 0, r.text); return r; };
const draft = async (what: string) => rules(["draft", what], opt);
const approve = async (n: number, typed = NAME) => rules(["approve", String(n)], { "--by": "Sam" }, typed);
const ok = async (argv: string[]) => { const r = await run(argv); assert.equal(r.json.ok, true, `${argv.join(" ")}\n${r.text}`); return r; };
/** A 12 x 6 plate with a 2 in flange bent square, by command. */
const plate = async (stock = "sheet 11ga", thick = 0.1196, item = "Bend") => {
  const start = await ok(["new", "blank@1", "--customer", "TEST", "--job", "Bends", "--item", item, ...WHO]);
  return (await ok(["plate", start.json.file as string, "add", "Base", `stock=${stock}`, "plane=top", `at=0,0,${thick}`, "w=12", "h=6", ...WHO])).json.file as string;
};
const flange = (f: string) => ["flange", f, "add", "Lip", "plate=Base", "edge=bottom", "height=2", "way=up", ...WHO];

test("a made-up shop's own row for 11 gauge reaches the answer, the cut list and the DXF by command, at the size worked out by hand", { timeout: 300_000 }, async () => {
  // By hand: 2 x (0.25 + 0.1196) - pi/2 x (0.25 + 0.45 x 0.1196) = 0.7392 - 1.5707963 x 0.30382 = 0.7392 - 0.4772393 = 0.2619607 off
  // the two legs, so the flat is 12 x (6 + 2 - 0.2619607) = 12 x 7.7380393. By our own row it would be 7.7846141.
  await load(shop([ROW]));
  const made = await ok([...flange(await plate())]), f = made.json.file as string, h = 7.7380393;
  assert.ok(Math.abs((made.json.flats as J[])[0]!.h - h) < 1e-6, made.text);
  assert.ok(made.text.includes(`Bend row of Test Shop (test-shop@1), steel 0.1196 in thick: ${ROW_WORDS}.`), made.text);
  const laser = ((await ok(["cutlist", f])).json.cutList as { laser: J[] }).laser;
  assert.ok(laser.some((l) => l.w === 12 && Math.abs(l.h - h) < 1e-6), JSON.stringify(laser));
  const pack = await run(["shop", f, "--drawn", "Test", "--out", path.join(dir, "shop")]);
  assert.equal(pack.exit, 0, pack.text);
  const { dir: out, files } = pack.json as { dir: string; files: string[] }, dxfs = files.filter((x) => x.endsWith(".dxf"));
  assert.equal(dxfs.length, 1); assert.match(dxfs[0]!, /12 x 7\.738 - 11ga/);
  const dxf = fs.readFileSync(path.join(out, dxfs[0]!), "utf8"), at = (key: string) => new RegExp(`\\$${key}\\r?\\n10\\r?\\n([-\\d.]+)\\r?\\n20\\r?\\n([-\\d.]+)`).exec(dxf)!.slice(1).map(Number);
  const [x0, y0] = at("EXTMIN"), [x1, y1] = at("EXTMAX");
  assert.ok(Math.abs(x1! - x0! - 12) < 2e-6 && Math.abs(y1! - y0! - h) < 2e-6, `${x1! - x0!} x ${y1! - y0!}`);
  assert.ok(dxf.includes(`test-shop@1), steel 0.1196 in thick: ${ROW_WORDS}.`), dxf.slice(0, 400));
});

test("a sheet the shop has no row for is refused by its thickness, writes nothing, and an older bent design is never called a pass", async () => {
  const old = (await ok(flange(await plate("sheet 16ga", 0.0598)))).json.file as string; // made while our own rules were on
  assert.equal((await run(["check", old])).exit, 0);
  await load(shop([ROW]));
  const words = /Test Shop has not given BENDS\.steel\.0\.0598 yet \(its own bend row for steel 0\.0598 in thick\), and this needs it/;
  const f = await plate("sheet 16ga", 0.0598, "Another"), before = fs.readdirSync(data, { recursive: true }).length, no = await run(flange(f));
  assert.equal(no.exit, 2, no.text); assert.match(no.text, words);
  assert.equal(fs.readdirSync(data, { recursive: true }).length, before);
  for (const argv of [["check", old], ["cutlist", old], ["shop", old, "--drawn", "Test", "--out", path.join(dir, "shop")]]) {
    const r = await run(argv);
    assert.notEqual(r.exit, 0, r.text); assert.match(r.text, words); assert.doesNotMatch(r.text, /7\.89/);
  }
  assert.equal(fs.existsSync(path.join(dir, "shop")) && fs.readdirSync(path.join(dir, "shop"), { recursive: true }).some((x) => String(x).endsWith(".dxf")), false);
  // The refusal says what to type: with its places filled in it is a draft, and as it stands it is none.
  const say = /ivaldi rules draft "(BENDS[^"]*)"/.exec(no.text)![1]!;
  assert.match((await draft(say)).text, /is not a bend row for BENDS\.steel\.0\.0598/);
  for (const factor of ["K 0.42", "90 degree deduction 0.11"]) assert.equal((await draft(say.replace("<inches>", "0.0625").replace("K <factor>", factor).replace("<YYYY-MM-DD>", "2026-12-21").replace("<who gave it>", "Pat"))).exit, 0, factor);
  for (const n of ["1", "2"]) fs.rmSync(path.join(data, "rules/drafts", `${n}.json`));
  // The row given, with no restart, the same design is made: approved by a person, as any number.
  assert.equal((await draft("BENDS.steel.0.0598=inside radius 1/16, K 0.42, given 2026-12-21 by Pat")).exit, 0);
  assert.match((await run(["cutlist", old])).text, words);
  assert.equal((await approve(1, "BENDS.steel.0.0598")).exit, 0);
  assert.equal((await run(["cutlist", old])).exit, 0);
});

test("a bend row is drafted, shown beside what is on, approved by a person and kept in the history, as a number is", async () => {
  await load(shop([ROW]));
  const to = "inside radius 0.1875 in, 90 degree deduction 0.24 in, shortest flange 0.75 in, tool V 1, given 2026-12-22 by Test Brake Co";
  const d = await draft(`${NAME}=inside radius 3/16, deduction 0.24, shortest flange 3/4", tool V 1, given 2026-12-22 by Test Brake Co`);
  assert.match(d.text, /^Draft 1 is written down\. Nothing has changed/);
  const beside = `Draft 1: ${NAME}\n  On now:  ${ROW_WORDS}  (Test Shop)\n  Draft:   ${to}\n  Why:     our own press`;
  assert.ok(d.text.includes(beside), d.text); assert.ok((await rules(["show", "1"])).text.includes(beside));
  assert.ok((await rules(["drafts"])).text.startsWith(`1  ${NAME}  ${ROW_WORDS} to ${to}  asked for by Pat`));
  assert.equal(rulesOn(data).bends.rows[0]!.k, 0.45);
  assert.match((await approve(1, "yes")).text, /That is not BENDS\.steel\.0\.1196\. Nothing was approved/);
  assert.match((await rules(["approve", "1"], { "--by": "Sam" })).text, /takes a person typing at a terminal/);
  const done = await approve(1);
  assert.ok(done.text.includes(`${NAME}  ${ROW_WORDS} to ${to}. The rules on are now test-shop@2.`), done.text); assert.ok(shown.includes(beside));
  assert.equal(rulesOn(data).bends.rows[0]!.inside_r, 0.1875);
  assert.equal((await rules(["show", NAME])).text, `${NAME} is ${to} in Test Shop's rules.`);
  // Taken out again it is waiting, as a number is, and a new sheet's row is added the same way.
  await draft(`${NAME}=waiting`); assert.equal((await approve(2)).exit, 0);
  assert.equal((await rules(["show", NAME])).text, `${NAME} is waiting in Test Shop's rules.`);
  assert.deepEqual(rulesOn(data).bends.rows, []);
  await draft("BENDS.stainless.0.0600=inside radius 0.06 in, K 0.4, given 2026-12-23 by Pat"); assert.equal((await approve(3, "BENDS.stainless.0.06")).exit, 0);
  assert.equal(rulesOn(data).bends.rows[0]!.t, 0.06);
  // The AI connector drafts one by the same command, and has no approve.
  const tool = TOOLS.find((t) => t.name === "ivaldi_rules")!, asked = await ok(tool.argv({ action: "draft", what: `${NAME}=${ROW_WORDS}`, by: "an AI", why: "a new die" }));
  assert.deepEqual([(asked.json.draft as J).to, rulesOn(data).bends.rows.length], [ROW_WORDS, 1]);
  const h = (await rules(["history", NAME])).json.entries as J[];
  assert.deepEqual(h.map((e) => [e.to, e.by, e.changes]), [["test-shop@1", "Pat", [{ what: NAME, from: BUILT_IN, to: ROW_WORDS }]], ["test-shop@2", "Sam", [{ what: NAME, from: ROW_WORDS, to }]], ["test-shop@3", "Sam", [{ what: NAME, from: to, to: "waiting" }]]]);
  assert.ok((await rules(["history"])).text.includes(`\n  ${NAME}  ${to} to waiting`));
});

test("a table that is waiting takes its first row by draft, and a table with a code is approved by that code", async () => {
  await load(shop(undefined, (s) => { s.tables = { BENDS: { rule: "B9", status: "waiting", rows: [] } }; }));
  assert.equal((await draft(`${NAME}=${ROW_WORDS}`)).exit, 0);
  assert.match((await approve(1)).text, /That is not B9\. Nothing was approved/);
  assert.equal((await approve(1, "B9")).exit, 0); assert.match(shown, /Type B9 to approve it/);
  assert.equal(rulesOn(data).bends.rows.length, 1);
});

test("a draft whose sheet was written another way by hand is damaged, not a second name for the same row", async () => {
  await load(shop([{ ...ROW, t: 0.12 }]));
  await draft("BENDS.steel.0.12=waiting");
  const f = path.join(data, "rules/drafts/1.json");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("BENDS.steel.0.12", "BENDS.steel.0.1200"));
  assert.throws(() => readDraft(data, 1), /Draft 1 is damaged/);
});

test("E40: a drafted row that is half typed, zero, minus or silly is refused by its name and nothing is written down", async () => {
  await load(shop([ROW]));
  const row = (r = "0.125", k = "K 0.42", rest = "given 2026-12-20 by Pat") => `inside radius ${r}, ${k}, ${rest}`;
  for (const to of ["", "0.42", "on", "off", "K 0.42", "inside radius 0.125, K 0.42", row("0"), row("-1/8"), row("abc"), row("1/0"), row("100000"), row("0.0000001"), row("0.125", "K 0"), row("0.125", "K -0.4"), row("0.125", "K 44"), row("0.125", "K 1/2"),
    row("0.125", "deduction 0"), row("0.125", "deduction 2"), row("0.125", "K 0.42", "given yesterday by Pat"), row("0.125", "K 0.42", "given 2026-12-20 by "), row("0.125", "K 0.42", "shortest flange 0, given 2026-12-20 by Pat"), row("3 mm")]) {
    const r = await draft(`${NAME}=${to}`);
    assert.equal(r.exit, 2, `${to}: ${r.text}`); assert.match(r.text, /BENDS.*steel.0\.1196/, to);
  }
  assert.match((await draft(`BENDS.steel.0.1201=${row()}`)).text, /same sheet as row 1 \(steel 0\.1196\)/);
  for (const name of ["BENDS.brass.0.1", "BENDS.steel.0", "BENDS.steel.9", "BENDS.steel", "BENDS.steel.1e-1"]) assert.match((await draft(`${name}=${row()}`)).text, /There is no number or rule called/, name);
  assert.match((await draft(`${NAME}=${ROW_WORDS}`)).text, /is already inside radius 0\.25/);
  assert.match((await draft(`TOE=${ROW_WORDS}`)).text, /not a value for TOE/);
  assert.match((await rules(["draft"])).text, /BENDS\.steel\.0\.1196=inside radius/);
  assert.equal((await rules(["drafts"])).text, "No change is waiting to be approved.");
});

test("E50, E38: a bad row in the file is refused by its row and its line and changes nothing; a file cut short in the rows is refused", async () => {
  await load(shop([ROW]));
  const text = (rows: unknown[]) => fs.readFileSync(file(shop(rows, (s) => { s.version = 2; })), "utf8"), second = { ...ROW, t: 0.0598 };
  for (const [field, x] of [["k", 0], ["inside_r", -0.25], ["t", 1196], ["date", "12/20/2026"]] as const) {
    const t = text([ROW, { ...second, [field]: x }]), line = t.slice(0, t.lastIndexOf(`"${field}"`)).split("\n").length;
    const r = await rules(["check", path.join(dir, "shop.json")]);
    assert.equal(r.exit, 2); assert.match(r.text, new RegExp(`tables\\.BENDS row 2 .*${field} must be`)); assert.ok(r.text.includes(`That is line ${line} of `), `${field}, line ${line}: ${r.text}`);
  }
  // What a row has not got is on no line of its own, so the line is the row's.
  for (const [change, words] of [[{ by: undefined }, /by must say/], [{ date: undefined }, /date must be/], [{ k: undefined }, /needs k/], [{ deduction: 0.1 }, /has both/]] as const) {
    const t = text([ROW, { ...second, ...change }]), line = t.slice(0, t.lastIndexOf('"material"')).split("\n").length - 1, r = await rules(["check", path.join(dir, "shop.json")]);
    assert.match(r.text, words); assert.ok(r.text.includes(`That is line ${line} of `), `line ${line}: ${r.text}`);
  }
  text([ROW, { ...second, by: "Bob Price" }]); assert.match((await rules(["check", path.join(dir, "shop.json")])).text, /tables\.BENDS row 2 by .*reads as money.* That is line \d+ of /);
  const good = text([ROW, second]), at = good.indexOf('"BENDS"');
  for (let i = 1; i < 40; i++) assert.match((await rules(["check", file(good.slice(0, at + i * 9))])).text, /cut short|not a rule file/);
  assert.match((await rules(["check", file(good.replace('"inside_r"', '"inside_r": 0.5,\n "inside_r"'))])).text, /tables\.BENDS row 1 inside_r is written twice/);
  assert.equal(rulesOn(data).version, 1);
});

test("the person is told before a set goes on that our published rows do not come with it, and the history keeps it", async () => {
  const none = await rules(["check", file(shop(undefined))]);
  assert.ok(none.text.includes(`${NAME}  ${BUILT_IN} to waiting`), none.text); assert.match(none.text, /No bend row of its own, so a bent part is refused/);
  assert.equal((await rules(["show", NAME])).text, `${NAME} is ${BUILT_IN} in Gerarden Fabrication's rules.`);
  // One change of the built-in rules makes the shop's own copy: it has every number, and no bend row.
  const said = await draft("TOE=3"), warns = /the shop's own copy.*published bend rows do not go with it.*a bent part is refused/;
  assert.match(said.text, warns);
  assert.equal((await approve(1, "R32")).exit, 0); assert.match(shown, warns);
  assert.deepEqual(rulesOn(data).bends.rows, []);
  const [e] = (await rules(["history"])).json.entries as J[];
  assert.deepEqual(e!.changes[0], { what: "TOE", from: 2, to: 3 }); assert.deepEqual(e!.changes.find((c: J) => c.what === NAME), { what: NAME, from: BUILT_IN, to: "waiting" });
  assert.match((await run(flange(await plate()))).text, /has not given BENDS\.steel\.0\.1196 yet/);
  assert.doesNotMatch((await draft("TOE=4")).text, warns);
  assert.match((await load(shop([ROW]))).text, /are on/); assert.match((await rules([])).text, /Bend rows for steel 0\.1196\./);
});
