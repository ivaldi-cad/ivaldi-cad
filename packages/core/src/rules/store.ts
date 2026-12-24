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
import { Refusal } from "../refusal.ts";
import builtIn from "./gerarden.json" with { type: "json" };
import { GERARDEN } from "./gerarden.ts";
import { loadRuleSet, type RuleSet } from "./load.ts";
import { CHECK_IDS, NUMBER_SCHEMA } from "./schema.ts";

export interface Who { by: string; why: string }
/** A number, or that it is waiting; for a check, on, off, or not in the shop's file. */
export type Value = number | "waiting" | "on" | "off" | "left out";
export interface Change { what: string; from: Value; to: Value }
export interface Draft extends Change, Who { n: number; at: string; set: string }
/** One time the rules changed. draft: the draft that was approved, and who drafted it. */
export interface Entry extends Who { at: string; from: string; to: string; changes: Change[]; draft?: { n: number; by: string } }
interface On { set: string; sha256: string }
interface State { on: On | null; history: Entry[] }
type Json = Record<string, unknown> & { id: string; version: number; date: string; name: string; numbers: Entries; machines: { laser: Entries; saw: Entries }; rules: { check: string; on: boolean }[] };
type Entries = Record<string, { value?: number; status?: string }>;

const MAX_BYTES = 1_000_000; // CAD: a file size; the built-in set is under 20,000 bytes
const setName = (s: { id: string; version: number }) => `${s.id}@${s.version}`;
const SET_NAME = /^[a-z0-9-]+@\d+$/;
const sha = (text: string) => crypto.createHash("sha256").update(text).digest("hex");
const write = (x: unknown) => `${JSON.stringify(x, null, 1)}\n`;
const dir = (data: string, ...more: string[]) => path.join(data, "rules", ...more);
const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code;

/** A JSON file's text and what it holds, or a refusal in words: missing, not a file, very large, not text, cut short, not JSON. */
export function readJson(file: string): { text: string; json: unknown } {
  let stat: fs.Stats;
  try { stat = fs.statSync(file); } catch { throw new Refusal(`There is no file called "${file}".`); }
  if (!stat.isFile()) throw new Refusal(`"${file}" is not a file.`);
  if (stat.size > MAX_BYTES) throw new Refusal(`"${file}" is ${Math.ceil(stat.size / MAX_BYTES)} MB. A rule file is under 1 MB, so this is something else.`);
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(file)); } catch { throw new Refusal(`"${file}" is not a text file, so it is not a rule file.`); }
  if (!text.trim()) throw new Refusal(`"${file}" is empty.`);
  try { return { text, json: JSON.parse(text) }; } catch (e) {
    const cut = text.trimStart().startsWith("{") && (!text.trimEnd().endsWith("}") || /end of JSON/.test((e as Error).message));
    throw new Refusal(cut ? `"${file}" is cut short: it ends before the rules do. Get a whole copy.` : `"${file}" is not a rule file: it is not JSON.`);
  }
}

/** Reads and checks a shop's file. Nothing is put on. */
export function readSet(file: string): { set: RuleSet; json: Json } {
  const { json } = readJson(file);
  const set = loadRuleSet(json);
  if (set.id === GERARDEN.id) throw new Refusal(`"${GERARDEN.id}" is the id of the built-in rules. Give your file an id of its own, such as "test-shop".`);
  return { set, json: json as Json };
}

const PUT_BACK = "Put back a good copy. If there is none, move the whole rules folder somewhere safe and load the shop's file again.";
function readState(data: string): State {
  const file = dir(data, "rules.json");
  if (!fs.existsSync(file)) {
    if (fs.existsSync(dir(data, "sets")) && fs.readdirSync(dir(data, "sets")).length) throw new Refusal(`"${file}", which says whose rules are on, is missing, but a shop's rules have been on here, so nothing is checked. ${PUT_BACK}`);
    return { on: null, history: [] };
  }
  const s = readJson(file).json as Partial<State> | null;
  if (!s || typeof s !== "object" || !Array.isArray(s.history) || (s.on !== null && (typeof s.on?.set !== "string" || typeof s.on.sha256 !== "string" || !SET_NAME.test(s.on.set)))) throw new Refusal(`"${file}", which says whose rules are on, is damaged, so nothing is checked. ${PUT_BACK}`);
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
  if (last?.sha256 !== on.sha256) { const json = JSON.parse(text) as Json; last = { sha256: on.sha256, set: loadRuleSet(json), json }; }
  return last!;
}
/** The rules that are on in this data folder: the built-in ones until a shop's are loaded. Refuses when it cannot say. */
export const rulesOn = (data: string): RuleSet => onNow(data).set;
/** The same with the file itself, for a page or a worker, which has no folder to read and no set until it is sent one. */
export const rulesToSend = (data: string): { set: RuleSet; json: unknown } => onNow(data);
/** The environment name a program is told the key of its starter's rules by. */
export const RULES_KEY = "IVALDI_RULES_KEY";
/** The rules for a program another one starts (the shop files): read here, and refused if they are not the ones its starter holds. */
export function rulesAsTold(data: string): RuleSet {
  const set = rulesOn(data), told = process.env[RULES_KEY];
  if (told && told !== set.key) throw new Refusal("The shop's rules were changed just as this started, so nothing was made. Run it again.");
  return set;
}

/** What a number or a check is in a set now. */
export function valueOf(set: RuleSet, what: string): Value {
  if (Object.hasOwn(NUMBER_SCHEMA, what)) { const e = set.entry(what); return e.status === "waiting" ? "waiting" : e.value; }
  const r = set.rule(what);
  return r ? (r.on ? "on" : "off") : "left out";
}
/** Every number and check that differs between two sets. */
export const differences = (a: RuleSet, b: RuleSet): Change[] => [...Object.keys(NUMBER_SCHEMA), ...CHECK_IDS]
  .map((what) => ({ what, from: valueOf(a, what), to: valueOf(b, what) })).filter((c) => c.from !== c.to);

/** One change at a time, all of it or none: a set is written first, then what is on, in one move. */
function changing<T>(data: string, work: (s: State) => T): T {
  fs.mkdirSync(dir(data, "sets"), { recursive: true });
  const lock = dir(data, "rules.lock");
  // shortcut: a program stopped part way leaves the lock, and the words say to delete it; upgrade if that is ever met.
  try { fs.closeSync(fs.openSync(lock, "wx")); } catch (e) { if (codeOf(e) !== "EEXIST") throw e; throw new Refusal(`The rules are being changed by another program. Try again. If nothing else is running, delete "${lock}".`); }
  try { return work(readState(data)); } finally { fs.rmSync(lock); }
}
function putOn(data: string, s: State, json: Json | null, from: string, entry: Omit<Entry, "at" | "from" | "to">): Entry {
  let on: On | null = null;
  if (json) {
    // Said first, so a stop between the two files never looks like a lost shop.
    if (!fs.existsSync(dir(data, "rules.json"))) fs.writeFileSync(dir(data, "rules.json"), write({ on: null, history: [] }), { flush: true });
    const text = write(json), file = dir(data, "sets", `${setName(json)}.json`);
    try { fs.writeFileSync(file, text, { flag: "wx", flush: true }); } catch (e) {
      if (codeOf(e) !== "EEXIST") throw e;
      if (fs.readFileSync(file, "utf8") !== text) throw new Refusal(`${setName(json)} has been on here before with other rules in it. Give the changed file a higher version, so the history stays true.`);
    }
    on = { set: setName(json), sha256: sha(text) };
  }
  const done: Entry = { at: new Date().toISOString(), from, to: on?.set ?? setName(GERARDEN), ...entry };
  const file = dir(data, "rules.json");
  fs.writeFileSync(`${file}.new`, write({ on, history: [...s.history, done] }), { flush: true });
  fs.renameSync(`${file}.new`, file);
  return done;
}

/** Who and why, as words that print as they are. */
function person(who: Who): Who {
  const by = who.by.trim(), why = who.why.trim();
  if (!by || !why) throw new Refusal("Say who and why. The history of the rules keeps both.");
  if (/[\p{Cc}\p{Cf}]/u.test(by + why)) throw new Refusal("The name or the reason has a character that does not print. Type it again in plain words, on one line.");
  return { by, why };
}

/** Puts a shop's file on. shown: the key of the set the person was shown. Only a command with a person at it calls this. */
export function loadShop(data: string, file: string, who: Who, shown: string): Entry {
  const { set, json } = readSet(file);
  if (set.key !== shown) throw new Refusal(`"${file}" was changed while you were reading what it does. Nothing was put on. Look at it again.`);
  return changing(data, (s) => {
    // Loading is also the way out when what was on cannot be read, so that is said in the history instead of stopping here.
    let before: RuleSet | undefined;
    try { before = rulesOn(data); } catch (e) { if (!(e instanceof Refusal)) throw e; }
    return putOn(data, s, json, before ? setName(before) : "rules that could not be read", { ...person(who), changes: before ? differences(before, set) : [] });
  });
}
/** Goes back to the built-in rules. Only a command with a person at it calls this. */
export const useBuiltIn = (data: string, who: Who): Entry => changing(data, (s) => {
  if (!s.on) throw new Refusal("The built-in rules are already on.");
  let before: RuleSet | undefined;
  try { before = rulesOn(data); } catch (e) { if (!(e instanceof Refusal)) throw e; }
  return putOn(data, s, null, s.on.set, { ...person(who), changes: before ? differences(before, GERARDEN) : [] });
});

/** The set as it would be with one change: a new version, checked as any file is. The built-in set changed here becomes the shop's own. */
function changed(data: string, { set, json }: { set: RuleSet; json: Json }, what: string, to: Value): { set: RuleSet; json: Json } {
  const next = structuredClone(json);
  if (set === GERARDEN) { next.id = `${GERARDEN.id}-own`; next.name = `${GERARDEN.name}, changed here`; }
  const used = fs.existsSync(dir(data, "sets")) ? fs.readdirSync(dir(data, "sets")).flatMap((f) => (f.startsWith(`${next.id}@`) ? [Number(f.slice(next.id.length + 1, -".json".length))] : [])) : [];
  next.version = Math.max(next.id === set.id ? set.version : 0, ...used) + 1;
  next.date = new Date().toISOString().slice(0, "2026-12-24".length);
  if (Object.hasOwn(NUMBER_SCHEMA, what)) {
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
export function addDraft(data: string, what: string, to: Value, who: Who): Draft {
  const now = onNow(data), from = valueOf(now.set, what);
  if (from === to) throw new Refusal(`${what} is already ${to} in ${now.set.name}'s rules.`);
  changed(data, now, what, to); // refuses now what could not be approved later
  const words = person(who), folder = dir(data, "drafts");
  fs.mkdirSync(folder, { recursive: true });
  for (let n = Math.max(0, ...draftNumbers(data)) + 1; ; n++) {
    const d: Draft = { n, at: new Date().toISOString(), set: setName(now.set), what, from, to, ...words };
    try { fs.writeFileSync(path.join(folder, `${n}.json`), write(d), { flag: "wx" }); return d; } catch (e) { if (codeOf(e) !== "EEXIST") throw e; }
  }
}
const draftNumbers = (data: string): number[] => fs.existsSync(dir(data, "drafts")) ? fs.readdirSync(dir(data, "drafts")).filter((f) => /^\d+\.json$/.test(f)).map((f) => Number.parseInt(f)).sort((a, b) => a - b) : [];
const isValue = (x: unknown): x is Value => (typeof x === "number" && Number.isFinite(x)) || ["waiting", "on", "off", "left out"].includes(x as string);

/** One draft as it is written. */
export function readDraft(data: string, n: number): Draft {
  const file = dir(data, "drafts", `${n}.json`);
  if (!fs.existsSync(file)) throw new Refusal(`There is no draft ${n}. "ivaldi rules drafts" lists them.`);
  const d = readJson(file).json as Partial<Draft> | null;
  if (!d || d.n !== n || typeof d.what !== "string" || !(Object.hasOwn(NUMBER_SCHEMA, d.what) || CHECK_IDS.includes(d.what)) || !isValue(d.from) || !isValue(d.to)
    || typeof d.by !== "string" || typeof d.why !== "string" || typeof d.at !== "string" || !/^[\d:.TZ-]+$/.test(d.at) || typeof d.set !== "string" || !SET_NAME.test(d.set)) throw new Refusal(`Draft ${n} is damaged ("${file}"). Draft the change again.`);
  return { ...(d as Draft), ...person({ by: d.by, why: d.why }) };
}
/** The drafts nobody has approved, oldest first; one that cannot be read says so and hides no other. */
export function openDrafts(data: string): (Draft | { n: number; bad: string })[] {
  const done = new Set(readState(data).history.flatMap((e) => (e.draft ? [e.draft.n] : [])));
  return draftNumbers(data).filter((n) => !done.has(n)).map((n) => { try { return readDraft(data, n); } catch (e) { if (!(e instanceof Refusal)) throw e; return { n, bad: e.message }; } });
}

/** What a person types to approve a change: the rule's code, or the number's own name where the shop gives it no code. */
export const codeToType = (set: RuleSet, what: string): string => (Object.hasOwn(NUMBER_SCHEMA, what) ? set.entry(what).rule : set.rule(what)?.code) || what;

/** Approves the draft the person was shown. typed: what they typed. Only a command with a person at it calls this. */
export function approveDraft(data: string, shown: Draft, by: string, typed: string): Entry {
  return changing(data, (s) => {
    if (s.history.some((e) => e.draft?.n === shown.n)) throw new Refusal(`Draft ${shown.n} is already approved.`);
    const now = onNow(data), d = readDraft(data, shown.n);
    if (JSON.stringify(d) !== JSON.stringify(shown)) throw new Refusal(`Draft ${d.n} was changed while you were reading it. Nothing was approved. Look at it again.`);
    const from = valueOf(now.set, d.what);
    if (from !== d.from) throw new Refusal(`Draft ${d.n} changes ${d.what} from ${d.from}, but it is ${from} now. Nothing was approved. Draft it again.`);
    const code = codeToType(now.set, d.what);
    if (typed.trim() !== code) throw new Refusal(`That is not ${code}. Nothing was approved.`);
    return putOn(data, s, changed(data, now, d.what, d.to).json, setName(now.set), { ...person({ by, why: d.why }), changes: [{ what: d.what, from, to: d.to }], draft: { n: d.n, by: d.by } });
  });
}

/** Every change of the rules, oldest first; for one number or check, those that touched it. */
export const historyOf = (data: string, what?: string): Entry[] => readState(data).history
  .flatMap((e) => (what === undefined ? [e] : e.changes.some((c) => c.what === what) ? [{ ...e, changes: e.changes.filter((c) => c.what === what) }] : []));
