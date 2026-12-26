// Node only (core's index does not export this file): a shop's rule files, drafts and history in Ivaldi's data folder
// (step AI3). Plain JSON a person can read:
//   <data>/rules/rules.json            which set is on, and every change of it: from, to, who, when, why
//   <data>/rules/sets/<id>@<n>.json    each set that has been on, written once and never changed
//   <data>/rules/drafts/<n>.json       a change someone asks for; it does nothing until a person approves it
// What cannot be read stops the run in words. It never falls back to the built-in rules on its own.
//
// This keeps honest people and programs in step. It is no lock: whoever can write to the data folder can write these files.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadBendTable } from "../bend.ts";
import published from "../bends.json" with { type: "json" };
import { Refusal } from "../refusal.ts";
import { bendsAsPublished } from "./active.ts";
import { bendName, bendNamed, bendWords, isBendWords, placeOf, readBendWords, type BendWords } from "./bends.ts";
import builtIn from "./gerarden.json" with { type: "json" };
import { GERARDEN } from "./gerarden.ts";
import { HIDDEN, loadRuleSet, type RuleSet } from "./load.ts";
import { CHECK_IDS, NUMBER_SCHEMA } from "./schema.ts";

export interface Who { by: string; why: string }
/** A number, or that it is waiting; a bend row in words, or waiting when the shop has not given it; for a check, on, off, or not in the shop's file. */
export type Value = number | BendWords | "waiting" | "on" | "off" | "left out";
export interface Change { what: string; from: Value; to: Value }
export interface Draft extends Change, Who { n: number; at: string; set: string }
/** One time the rules changed. draft: the draft that was approved, and who drafted it. */
export interface Entry extends Who { at: string; from: string; to: string; changes: Change[]; draft?: { n: number; by: string } }
interface On { set: string; sha256: string }
interface State { on: On | null; history: Entry[] }
type Json = Record<string, unknown> & { id: string; version: number; date: string; name: string; numbers: Entries; machines: { laser: Entries; saw: Entries }; rules: { check: string; on: boolean }[]; tables?: { BENDS?: { rule: string; status?: string; rows: { material: string; t: number }[] } } };
type Entries = Record<string, { value?: number; status?: string }>;

const MAX_BYTES = 1_000_000; // CAD: a file size; the built-in set is under 20,000 bytes
const setName = (s: { id: string; version: number }) => `${s.id}@${s.version}`;
const SET_NAME = /^[a-z0-9-]+@\d+$/;
const sha = (text: string) => crypto.createHash("sha256").update(text).digest("hex");
const write = (x: unknown) => `${JSON.stringify(x, null, 1)}\n`;
const dir = (data: string, ...more: string[]) => path.join(data, "rules", ...more);
const HIDDEN_ALL = new RegExp(HIDDEN, "gu");
const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code;

/** The line a place in a text is on. */
const lineAt = (text: string, at: number) => text.slice(0, at).split("\n").length;
/** Where a person looks for what JSON.parse did not like: it gives the place, or the ten letters before it. */
function badLine(text: string, said: string): string {
  const place = /at position (\d+)/.exec(said), near = /', (\.\.\.)?"([^]*)"(?:\.\.\.)? is not valid JSON$/.exec(said);
  const at = place ? Number(place[1]) : near ? text.indexOf(near[2]!) + (near[1] ? 10 : 0) : -1; // CAD: V8's own ten letters
  return at < 0 ? "" : ` Look at line ${lineAt(text, at)}.`;
}
/** A JSON file's text and what it holds, or a refusal in words: missing, not a file, very large, not text, cut short, not JSON. */
export function readJson(file: string): { text: string; json: unknown } {
  let bytes: Buffer;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) throw new Refusal(`"${file}" is not a file.`);
    if (stat.size > MAX_BYTES) throw new Refusal(`"${file}" is ${Math.ceil(stat.size / MAX_BYTES)} MB. A rule file is under 1 MB, so this is something else.`);
    bytes = fs.readFileSync(file);
  } catch (e) {
    if (e instanceof Refusal) throw e;
    throw new Refusal(codeOf(e) === "ENOENT" ? `There is no file called "${file}".` : `"${file}" cannot be read (${codeOf(e)}).`);
  }
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { throw new Refusal(`"${file}" is not a text file, so it is not a rule file.`); }
  if (!text.trim()) throw new Refusal(`"${file}" is empty.`);
  try { return { text, json: JSON.parse(text) }; } catch (e) {
    const said = (e as Error).message, cut = text.trimStart().startsWith("{") && (!text.trimEnd().endsWith("}") || /end of JSON/.test(said));
    throw new Refusal(cut ? `"${file}" is cut short: it ends before the rules do. Get a whole copy.` : `"${file}" is not a rule file: it is not written as JSON.${badLine(text, said)}`);
  }
}

/** The line each entry of a JSON text is on, by its path. One written twice is refused: reading it would take the last in silence. */
function linesOf(text: string): Map<string, number> {
  const at = new Map<string, number>(), open: { path: string; n: number }[] = []; // n: the place in a list; -1 in an object
  let line = 1, path = "";
  for (const [t, name, colon] of text.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[[\]{},\n]|[^\s"[\]{},:]+/g)) {
    const top = open.at(-1);
    if (colon) {
      path = top!.path + JSON.parse(name!) as string;
      if (at.has(path)) throw new Refusal(`Rule set: ${placeOf(path.replaceAll(HIDDEN_ALL, "?"))} is written twice, on lines ${at.get(path)} and ${line}; take out one of them.`);
      at.set(path, line);
    } else if (t === "{" || t === "[") {
      if (open.length > 9) return at; // CAD: deeper than any rule file, which the loader refuses
      if (top && top.n >= 0) at.set(path = `${top.path}${top.n}`, line);
      open.push({ path: open.length ? `${path}.` : "", n: t === "[" ? 0 : -1 });
    } else if (t === "}" || t === "]") open.pop();
    else if (t === ",") { if (top!.n >= 0) top!.n++; }
    else if (t !== "\n" && top && top.n >= 0) at.set(`${top.path}${top.n}`, line); // a plain word or number in a list
    line += t.split("\n").length - 1;
  }
  return at;
}
/** The path a refusal of the loader starts with, as linesOf has it. What is missing is on no line. */
function pathIn(said: string, rules: unknown): string {
  const words = said.replace(/^Rule set[^:]*: /, ""), [, check, code] = /^rules?:? "([^"]*)"( code | needs its code,)?/.exec(words) ?? [], n = /^rules:? entry (\d+)/.exec(words)?.[1], row = /^tables\.BENDS row (\d+)(?: \([^)]*\))? (\w+)/.exec(words);
  if (row) return `tables.BENDS.rows.${Number(row[1]) - 1}.${row[2]}`;
  if (check !== undefined && Array.isArray(rules)) return `rules.${rules.findLastIndex((r) => (r as { check?: unknown } | null)?.check === check)}${code ? ".code" : ""}`; // its code is on a line of its own
  return n ? `rules.${Number(n) - 1}` : /^(?:the section )?"?([^" ]*)/.exec(words)![1]!;
}

/** Reads and checks a shop's file. Nothing is put on. A refusal says the line that is wrong. */
export function readSet(file: string): { set: RuleSet; json: Json } {
  const { text, json } = readJson(file), onLine = (said: string, line?: number) => new Refusal(line ? `${said} That is line ${line} of "${file}".` : said);
  let set: RuleSet;
  try { set = loadRuleSet(json); } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    const at = linesOf(text), where = pathIn(e.message, (json as Partial<Json> | null)?.rules);
    throw onLine(e.message, at.get(where) ?? (/^(tables|rules)\./.test(where) ? at.get(where.slice(0, where.lastIndexOf("."))) : undefined)); // what a bend row or a check has not got is on no line, so its own
  }
  const lines = linesOf(text);
  if (set.id === GERARDEN.id) throw onLine(`"${GERARDEN.id}" is the id of the built-in rules. Give your file an id of its own, such as "test-shop".`, lines.get("id"));
  return { set, json: json as Json };
}

const PUT_BACK = "Put back a good copy. If there is none, move the whole rules folder somewhere safe and load the shop's file again.";
const isEntry = (e: Partial<Entry> | null) => !!e && [e.at, e.from, e.to, e.by, e.why].every((x) => typeof x === "string") && Array.isArray(e.changes) && e.changes.every((c) => isWhat(c?.what) && isValue(c.from) && isValue(c.to));
/** Is it there? One this program may not look at is not one that is missing: that would put the built-in rules on in silence. */
function there(file: string): boolean {
  try { return !!fs.statSync(file, { throwIfNoEntry: false }); } catch (e) { throw new Refusal(`"${file}", which says whose rules are on, cannot be read (${codeOf(e)}), so nothing is checked. Put that right and do it again.`); }
}
function readState(data: string): State {
  const file = dir(data, "rules.json");
  if (!there(file)) {
    if (there(dir(data, "sets")) && fs.readdirSync(dir(data, "sets")).length) throw new Refusal(`"${file}", which says whose rules are on, is missing, but a shop's rules have been on here, so nothing is checked. ${PUT_BACK}`);
    return { on: null, history: [] };
  }
  const s = readJson(file).json as Partial<State> | null;
  if (!s || typeof s !== "object" || !Array.isArray(s.history) || !s.history.every(isEntry) || (s.on !== null && (typeof s.on?.set !== "string" || typeof s.on.sha256 !== "string" || !SET_NAME.test(s.on.set)))) throw new Refusal(`"${file}", which says whose rules are on, is damaged, so nothing is checked. ${PUT_BACK}`);
  return s as State;
}

/** The set last read, so asking again gives the same one and what is worked out from it is kept. */
let last: { sha256: string; set: RuleSet; json: Json } | undefined;
function onNow(data: string): { set: RuleSet; json: Json } {
  const { on } = readState(data);
  if (!on) return { set: GERARDEN, json: builtIn as unknown as Json };
  const file = dir(data, "sets", `${on.set}.json`), stop = `The rules that are on, ${on.set}, cannot be used, so nothing is checked: `;
  let text: string;
  try { text = readJson(file).text; } catch (e) { throw new Refusal(stop + (e as Error).message); }
  if (sha(text) !== on.sha256) throw new Refusal(`${stop}"${file}" is not as it was when it was put on. Put back a good copy, or load the shop's file again with a higher version.`);
  if (last?.sha256 !== on.sha256) {
    const json = JSON.parse(text) as Json;
    try { last = { sha256: on.sha256, set: loadRuleSet(json), json }; } catch (e) { throw e instanceof Refusal ? new Refusal(stop + e.message) : e; } // a newer Ivaldi may read a number this file has not
  }
  return last!;
}
/** The rules that are on in this data folder: the built-in ones until a shop's are loaded. Refuses when it cannot say. */
export const rulesOn = (data: string): RuleSet => onNow(data).set;
/** The kept file of a set that has been on, and its key: a program this one starts reads the same set from them (told.ts). */
export const toTell = (data: string, set: RuleSet) => ({ IVALDI_RULES_FILE: dir(data, "sets", `${setName(set)}.json`), IVALDI_RULES_KEY: set.key });

/** The bend rows a set bends by, by name: its own, or the published ones for the built-in rules. */
function bendsOf(set: RuleSet): Map<string, BendWords> {
  if (!bendsAsPublished(set)) return new Map(set.bends.rows.map((r) => [bendName(r), bendWords(r)]));
  const { name, date, rows } = loadBendTable(published);
  return new Map(rows.map((r) => [bendName(r), bendWords({ ...r, by: name, date })]));
}
/** What a number, a bend row or a check is in a set now. */
export function valueOf(set: RuleSet, what: string): Value {
  if (bendNamed(what)) return bendsOf(set).get(what) ?? "waiting";
  if (Object.hasOwn(NUMBER_SCHEMA, what)) { const e = set.entry(what); return e.status === "waiting" ? "waiting" : e.value; }
  const r = set.rule(what);
  return r ? (r.on ? "on" : "off") : "left out";
}
/** Every number, bend row and check that differs between two sets. */
export const differences = (a: RuleSet, b: RuleSet): Change[] => [...Object.keys(NUMBER_SCHEMA), ...new Set([...bendsOf(a).keys(), ...bendsOf(b).keys()]), ...CHECK_IDS]
  .map((what) => ({ what, from: valueOf(a, what), to: valueOf(b, what) })).filter((c) => c.from !== c.to);

/** Does the writing. What the disk will not take is said in words: what was on is on still, since that is the last thing written. */
function saving<T>(work: () => T): T {
  try { return work(); } catch (e) {
    if (!codeOf(e)) throw e;
    throw new Refusal(`This could not be written in Ivaldi's data folder (${(e as Error).message}). Nothing changed: the rules that were on are still on. Put that right and do it again.`);
  }
}
/** One change at a time, all of it or none: a set is written first, then what is on, in one move. */
const changing = <T>(data: string, work: (s: State) => T): T => saving(() => {
  fs.mkdirSync(dir(data, "sets"), { recursive: true });
  const lock = dir(data, "rules.lock");
  // shortcut: a program stopped part way leaves the lock, and the words say to delete it; upgrade if that is ever met.
  try { fs.closeSync(fs.openSync(lock, "wx")); } catch (e) { if (codeOf(e) !== "EEXIST") throw e; throw new Refusal(`The rules are being changed by another program. Try again. If nothing else is running, delete "${lock}".`); }
  try { return work(readState(data)); } finally { fs.rmSync(lock); }
});
/** A whole file or none, never half of one under its name. */
function writeWhole(file: string, text: string): void {
  try { fs.writeFileSync(`${file}.new`, text, { flush: true }); fs.renameSync(`${file}.new`, file); } catch (e) { fs.rmSync(`${file}.new`, { force: true }); throw e; }
}
function putOn(data: string, s: State, json: Json | null, from: string, entry: Omit<Entry, "at" | "from" | "to">): Entry {
  let on: On | null = null;
  if (json) {
    // Said first, so a stop between the two files never looks like a lost shop.
    if (!fs.existsSync(dir(data, "rules.json"))) writeWhole(dir(data, "rules.json"), write({ on: null, history: [] }));
    const text = write(json), file = dir(data, "sets", `${setName(json)}.json`), been = s.history.some((e) => e.to === setName(json)) && fs.existsSync(file);
    if (been && fs.readFileSync(file, "utf8") !== text) throw new Refusal(`${setName(json)} has been on here before with other rules in it. Give the changed file a higher version, so the history stays true.`);
    if (!been) writeWhole(file, text);
    on = { set: setName(json), sha256: sha(text) };
  }
  const done: Entry = { at: new Date().toISOString(), from, to: on?.set ?? setName(GERARDEN), ...entry };
  writeWhole(dir(data, "rules.json"), write({ on, history: [...s.history, done] }));
  return done;
}

/** Who and why, as words that print as they are. */
function person(who: Who): Who {
  const by = who.by.trim(), why = who.why.trim();
  if (!by || !why) throw new Refusal("Say who and why. The history of the rules keeps both.");
  if (HIDDEN.test(by + why)) throw new Refusal("The name or the reason has a character that does not print. Type it again in plain words, on one line.");
  return { by, why };
}

/** Puts a shop's file on. shown: the key of the set the person was shown. Only a command with a person at it calls this. */
export function loadShop(data: string, file: string, who: Who, shown: string): Entry {
  const { set, json } = readSet(file);
  if (set.key !== shown) throw new Refusal(`"${file}" was changed while you were reading what it does. Nothing was put on. Look at it again.`);
  return changing(data, (s) => {
    const before = leaving(data);
    return putOn(data, s, json, before ? setName(before) : UNREAD, { ...person(who), changes: before ? differences(before, set) : [] });
  });
}
const UNREAD = "rules that could not be read";
/** The set another one is about to replace. This is also the way out when it cannot be read, so the history says that instead of stopping here. */
function leaving(data: string): RuleSet | undefined {
  try { return rulesOn(data); } catch (e) { if (!(e instanceof Refusal)) throw e; return undefined; }
}
/** Goes back to the built-in rules. Only a command with a person at it calls this. */
export const useBuiltIn = (data: string, who: Who): Entry => changing(data, (s) => {
  if (!s.on) throw new Refusal("The built-in rules are already on.");
  const before = leaving(data);
  return putOn(data, s, null, before ? setName(before) : UNREAD, { ...person(who), changes: before ? differences(before, GERARDEN) : [] });
});

/** The built-in rules once a draft of them is approved: the shop's own copy. */
const OWN = `${GERARDEN.id}-own`;
/** A time as the clock on this computer has it: 2026-12-24 13:05. */
export const localTime = (at: string): string => { const d = new Date(at); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, "2026-12-24T13:05".length).replace("T", " "); };
/** The set as it would be with one change: a new version, checked as any file is. The built-in set changed here becomes the shop's own. */
function changed(data: string, { set, json }: { set: RuleSet; json: Json }, what: string, to: Value): { set: RuleSet; json: Json } {
  const next = structuredClone(json);
  if (set === GERARDEN) { next.id = OWN; next.name = `${GERARDEN.name}, changed here`; }
  // The versions that have been on. A file left behind by a program that stopped before it said so was never on, and is written again.
  const used = readState(data).history.flatMap((e) => { const [id, n] = e.to.split("@"); return id === next.id ? [Number(n)] : []; });
  next.version = Math.max(next.id === set.id ? set.version : 0, ...used) + 1;
  next.date = localTime(new Date().toISOString()).slice(0, "2026-12-24".length);
  const sheet = bendNamed(what);
  if (sheet) {
    if (to !== "waiting" && !isBendWords(to)) throw new Refusal(`${what} is a bend row, so it takes a row in words or "waiting".`);
    const table = ((next.tables ??= {}).BENDS ??= { rule: "", rows: [] }), at = table.rows.findIndex((r) => r.material === sheet.material && r.t === sheet.t), row = to === "waiting" ? [] : [readBendWords(what, to)];
    delete table.status;
    if (at < 0) table.rows.push(...row); else table.rows.splice(at, 1, ...row);
  } else if (Object.hasOwn(NUMBER_SCHEMA, what)) {
    const { section } = NUMBER_SCHEMA[what]!, e = (section === "numbers" ? next.numbers : next.machines[section])[what]!;
    if (typeof to !== "number" && to !== "waiting") throw new Refusal(`${what} is a number, so it takes a value or "waiting".`);
    delete e.value; delete e.status;
    if (to === "waiting") e.status = to; else e.value = to;
  } else {
    if (to !== "on" && to !== "off") throw new Refusal(`${what} is a rule, so it is turned "on" or "off".`);
    let r = next.rules.find((x) => x.check === what);
    if (!r && set.rule(what)) next.rules.push(r = { ...set.rule(what)! }); // one the engine always runs, which the file leaves out
    if (!r) throw new Refusal(`${what} is not in ${set.name}'s file. Add it there with its code and name, and load the file with a higher version.`);
    r.on = to === "on";
  }
  return { set: loadRuleSet(next), json: next };
}

/** Writes down a change someone asks for. Nothing it says is on until a person approves it. */
export function addDraft(data: string, what: string, asked: Value, who: Who): Draft {
  const now = onNow(data), from = valueOf(now.set, what), to = bendNamed(what) && typeof asked === "string" && asked !== "waiting" ? bendWords(readBendWords(what, asked)) : asked; // a row is kept as it is always written
  if (from === to) throw new Refusal(`${what} is already ${to} in ${now.set.name}'s rules.`);
  changed(data, now, what, to); // refuses now what could not be approved later
  const words = person(who), folder = dir(data, "drafts");
  return saving(() => {
    fs.mkdirSync(folder, { recursive: true });
    for (let n = Math.max(0, ...draftNumbers(data)) + 1; ; n++) {
      const d: Draft = { n, at: new Date().toISOString(), set: setName(now.set), what, from, to, ...words };
      try { fs.writeFileSync(path.join(folder, `${n}.json`), write(d), { flag: "wx" }); return d; } catch (e) { if (codeOf(e) !== "EEXIST") { fs.rmSync(path.join(folder, `${n}.json`), { force: true }); throw e; } }
    }
  });
}
const draftNumbers = (data: string): number[] => fs.existsSync(dir(data, "drafts")) ? fs.readdirSync(dir(data, "drafts")).filter((f) => /^\d+\.json$/.test(f)).map((f) => Number.parseInt(f)).sort((a, b) => a - b) : [];
const isWhat = (x: unknown): x is string => typeof x === "string" && (Object.hasOwn(NUMBER_SCHEMA, x) || CHECK_IDS.includes(x) || (!!bendNamed(x) && bendName(bendNamed(x)!) === x));
const isValue = (x: unknown): x is Value => (typeof x === "number" && Number.isFinite(x)) || ["waiting", "on", "off", "left out"].includes(x as string) || isBendWords(x);

/** One draft as it is written. */
export function readDraft(data: string, n: number): Draft {
  const file = dir(data, "drafts", `${n}.json`);
  if (!fs.existsSync(file)) throw new Refusal(`There is no draft ${n}. "ivaldi rules drafts" lists them.`);
  const d = readJson(file).json as Partial<Draft> | null;
  if (!d || d.n !== n || !isWhat(d.what) || !isValue(d.from) || !isValue(d.to)
    || typeof d.by !== "string" || typeof d.why !== "string" || typeof d.at !== "string" || !/^[\d:.TZ-]+$/.test(d.at) || typeof d.set !== "string" || !SET_NAME.test(d.set)) throw new Refusal(`Draft ${n} is damaged ("${file}"). Draft the change again.`);
  return { ...(d as Draft), ...person({ by: d.by, why: d.why }) };
}
/** The drafts nobody has approved, oldest first; one that cannot be read says so and hides no other. */
export function openDrafts(data: string): (Draft | { n: number; bad: string })[] {
  const done = new Set(readState(data).history.flatMap((e) => (e.draft ? [e.draft.n] : [])));
  return draftNumbers(data).filter((n) => !done.has(n)).map((n) => { try { return readDraft(data, n); } catch (e) { if (!(e instanceof Refusal)) throw e; return { n, bad: e.message }; } });
}

const idOf = (name: string) => name.split("@")[0]!;
/** This set and the ones it was made from here, one approved draft after another. A file loaded from elsewhere was made from none, whatever it calls itself. */
const madeFrom = (s: State, set: string): string[] => s.history.reduceRight((from, e) => (e.draft && e.to === from.at(-1) ? [...from, e.from] : from), [set]);

/** What a person types to approve a change: the rule's code, or the number's own name where the shop gives it no code. */
export const codeToType = (set: RuleSet, what: string): string => (bendNamed(what) ? set.bends.rule : Object.hasOwn(NUMBER_SCHEMA, what) ? set.entry(what).rule : set.rule(what)?.code) || what;

/** Approves the draft the person was shown. typed: what they typed. Only a command with a person at it calls this. */
export function approveDraft(data: string, shown: Draft, by: string, typed: string): Entry {
  return changing(data, (s) => {
    if (s.history.some((e) => e.draft?.n === shown.n)) throw new Refusal(`Draft ${shown.n} is already approved.`);
    const now = onNow(data), d = readDraft(data, shown.n);
    if (JSON.stringify(d) !== JSON.stringify(shown)) throw new Refusal(`Draft ${d.n} was changed while you were reading it. Nothing was approved. Look at it again.`);
    if (!madeFrom(s, setName(now.set)).some((set) => set === d.set || (idOf(set) === idOf(d.set) && idOf(set) !== OWN))) throw new Refusal(`Draft ${d.n} is a change of ${d.set}, and ${setName(now.set)} is on now. Nothing was approved. Draft it again.`);
    const from = valueOf(now.set, d.what);
    if (from !== d.from) throw new Refusal(`Draft ${d.n} changes ${d.what} from ${d.from}, but it is ${from} now. Nothing was approved. Draft it again.`);
    const code = codeToType(now.set, d.what);
    if (typed.trim() !== code) throw new Refusal(`That is not ${code}. Nothing was approved.`);
    const next = changed(data, now, d.what, d.to), also = differences(now.set, next.set).filter((c) => c.what !== d.what); // the published bend rows, when the built-in rules become the shop's own
    return putOn(data, s, next.json, setName(now.set), { ...person({ by, why: d.why }), changes: [{ what: d.what, from, to: d.to }, ...also], draft: { n: d.n, by: d.by } });
  });
}

/** Every change of the rules, oldest first; for one number or check, those that touched it. */
export const historyOf = (data: string, what?: string): Entry[] => readState(data).history
  .flatMap((e) => (what === undefined ? [e] : e.changes.some((c) => c.what === what) ? [{ ...e, changes: e.changes.filter((c) => c.what === what) }] : []));
