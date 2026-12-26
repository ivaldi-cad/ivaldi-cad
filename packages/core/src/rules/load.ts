// Reads a shop's rule set (docs/rule-sets.md sections 3, 5, 8 and 12). It checks the engine file,
// and the server-only sources file when one is given, against the engine's schema (schema.ts), and
// returns a frozen RuleSet that shares nothing with what it was read from. Pure: no file access,
// safe in a browser. Node callers read the files and hand them over; the browser gets no sources.
// A set is data: loading one runs no code.
//
// The checks run in this order, so the message that names the real fault wins: (1) not an object;
// (2) an em dash in any key or string, the engine file then the sources, and a character that does not print; (3) money in any key or
// string of the engine file (the sources stay on the server and may quote invoices); (4) the
// structure: format, sections, id, version, date, name, every entry of numbers and machines, then
// the missing numbers, then the bend rows (bends.ts), then the rules; (5) the sources. Every entry of numbers and machines is
// visited before a missing one is named, so a number under the wrong section is called misplaced,
// not missing.
import { letters, Refusal, shortened } from "../refusal.ts";
import { checkBends, placeOf, type ShopBends } from "./bends.ts";
import { ALWAYS_RUN, CHECK_IDS, MONEY, NUMBER_SCHEMA, PLACE_FORMATS, RULE_FORMAT, RULE_STATUSES, RULE_UNITS, STOCK_NUMBERS, type KeySpec, type RuleStatus, type RuleUnit } from "./schema.ts";

/** A number the shop has not given yet was asked for. What needs it stops in words; a check says it is not covered. */
export class Waiting extends Refusal {
  readonly key: string;
  constructor(message: string, key = "") { super(message); this.key = key; } // the words first, as a Refusal: checkDesign makes one again with more said
}
/** value: reading it while the status is waiting throws Waiting, so no caller can take a missing number for one. */
export interface NumberEntry { readonly value: number; readonly unit: RuleUnit; readonly rule: string; readonly status?: RuleStatus }
export interface RuleEntry { readonly check: string; readonly code: string; readonly name: string; readonly on: boolean }
export interface SourceEntry { readonly source: string; readonly date: string; readonly dated: "sourced" | "entered"; readonly note?: string }
export interface RuleSet {
  readonly format: typeof RULE_FORMAT; readonly id: string; readonly version: number; readonly date: string; readonly name: string;
  /** Its id, version and a fingerprint of its name, date and every value and rule: two sets with the same key give the same answers. What is remembered from a build is kept under it. */
  readonly key: string;
  /** Every number and machine key, in file order (numbers, laser, saw). */
  keys(): readonly string[];
  /** Refuses a key the set lacks. */
  entry(key: string): NumberEntry;
  /** entry(key).value */
  num(key: string): number;
  machine(kind: "laser" | "saw"): Readonly<Record<string, NumberEntry>>;
  /** The shop's own bend rows (tables.BENDS). The built-in set has none and bends by the published table (bends.json). */
  readonly bends: ShopBends;
  /** Refuses an id the engine does not have; an always-run check the set leaves out comes with the engine's code and name, on. */
  rule(check: string): RuleEntry | undefined;
  /** rule(check)?.on ?? false */
  on(check: string): boolean;
}

type Obj = Record<string, unknown>;
type Path = readonly (string | number)[];
type Section = KeySpec["section"];

/** What the RS2 loader reads; the sections RS3 adds are refused until the step that adds them (section 9, step 0). */
const SECTIONS = ["format", "id", "version", "date", "name", "numbers", "tables", "machines", "rules"];
const NOT_YET = ["extends", "stock", "members", "words"];
const MACHINES = ["laser", "saw"] as const;
const MACHINES_NOT_YET = ["brake"];
const SOURCE_SECTIONS = ["id", "numbers", "machines"];
const NUMBER_FIELDS = ["value", "unit", "rule", "status"];
const RULE_FIELDS = ["check", "code", "name", "on"];
const SOURCE_FIELDS = ["source", "date", "dated", "note"];
const DATED = ["sourced", "entered"] as const;
const SECTION_ORDER = ["numbers", ...MACHINES] as const;

/** Lower case letters, digits and hyphens; a hyphen only between them. */
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** The em dash, found by its code point so no spelling of it is in the source (the repo rule finds every one). */
// The em dash by its code point, compared character by character: a minifier folds String.fromCharCode(0x2014)
// into an escaped em dash in the page bundle, which the house rule forbids (RS2 merge; server.test.ts).
const EM_CODE = 0x2014;
const hasDash = (s: string) => [...s].some((ch) => ch.codePointAt(0) === EM_CODE);

/** Sanity bounds by unit (section 5), never a shop rule. 1000 in is the drawing limit. */
const RANGES: Readonly<Record<RuleUnit, { readonly ok: (v: number) => boolean; readonly words: string }>> = {
  in: { ok: (v) => v >= 0.0001 && v <= 1000, words: "above 0 and at most 1000 in, 0.0001 the least" },
  deg: { ok: (v) => v > 0 && v < 180, words: "above 0 and under 180 degrees" },
  each: { ok: (v) => Number.isInteger(v) && v >= 1, words: "a whole number 1 or more" },
  "lb/in3": { ok: (v) => v > 0, words: "above 0" },
  "lb/sq ft": { ok: (v) => v > 0, words: "above 0" },
  "lb/ft": { ok: (v) => v > 0, words: "above 0" },
};

const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const oneOf = <T extends string>(list: readonly T[], x: unknown): x is T => typeof x === "string" && (list as readonly string[]).includes(x);
/** "a, b or c" (one of them), or "a, b and c" (all of them). */
const words = (list: readonly string[], join: "or" | "and" = "or") => `${list.slice(0, -1).join(", ")} ${join} ${list.at(-1)}`;
/** A value as the refusal shows it. */
const shown = (x: unknown) => (typeof x === "string" ? `"${x}"` : Array.isArray(x) ? "a list" : isObj(x) ? "an object" : String(x));
/** ", not <x>" when there is something to show, "; it has none" when it is missing. */
const not = (x: unknown) => (x === undefined ? "; it has none" : `, not ${shown(x)}`);
const isDay = (x: unknown): x is string => {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const [y, m, d] = x.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === x;
};
/** A character that does not print, or that starts a new line. */
export const HIDDEN = /[\p{C}\p{Zl}\p{Zp}]/u;
/** A whole emoji: it is typed as one key, so the marks that hold it together are not odd. Some keyboards put U+FE0F after one that needs none. */
const EMOJI = "\\p{Emoji_Presentation}\\uFE0F|\\p{RGI_Emoji}";
/** The text with each such mark in it as "?", but for those inside a whole emoji. The pattern is made here, where a mark was found: a browser too old for it still opens the program. */
const asked = (mark: RegExp, s: string) => (mark.test(s) ? s.replace(new RegExp(`${EMOJI}|(${mark.source})`, "gv"), (whole: string, odd?: string) => (odd ? "?" : whole)) : s);
/** A refusal never repeats an em dash it found, shown as [em dash], nor a character that does not print. */
const noDash = (s: string) => asked(HIDDEN, s).replaceAll(String.fromCodePoint(EM_CODE), "[em dash]");
/** A space that is not the plain one, or a mark or letter drawn as nothing (U+2800 is braille with no dots). HIDDEN has the rest: zero width, soft hyphen, direction. */
const UNTYPED = /(?! )\p{Zs}|\p{Default_Ignorable_Code_Point}|\u2800/u;
/** A shop's code, wherever its file has one: it is typed to approve a change, and what is typed is trimmed, so one with spaces round it could never match, nor one with a space in it that looks plain and is not. none: said where a code may be left out. */
function checkCode(where: string, code: string, refuse: (msg: string) => never, none = `, or "" for none`): void {
  if (code !== code.trim()) refuse(`${where} is ${shown(shortened(code))}; write the rule code with no spaces round it${none}.`);
  const seen = asked(UNTYPED, code);
  if (seen === code) return;
  let at = 0;
  while (seen[at] === code[at]) at++; // the first odd mark: it is in what is shown, however long the code
  const start = shortened(seen), part = start.startsWith(seen.slice(0, at + 1)) ? start : `...${shortened(letters(seen.slice(0, at)).slice(-20).join("") + seen.slice(at))}`;
  refuse(`${where} is ${shown(part)}, where ? is a space or a mark nobody can type; write the rule code in plain letters and plain spaces${none}.`);
}
const sectionPath = (s: Section) => (s === "numbers" ? "numbers" : `machines.${s}`);

/** How deep a set or its sources may nest. Gerarden's is 4 (machines.laser.LASER_SHEET_W.value); the walks below are recursive. */
const MAX_DEPTH = 8;
/** The path of the first object or list nested deeper than MAX_DEPTH, or undefined. Never goes deeper than that itself. */
function tooDeep(x: unknown, path: Path): Path | undefined {
  if (path.length > MAX_DEPTH) return path;
  const kids: [string | number, unknown][] = Array.isArray(x) ? x.map((y, i) => [i, y]) : isObj(x) ? Object.entries(x) : [];
  for (const [k, y] of kids) { const p = tooDeep(y, [...path, k]); if (p) return p; }
  return undefined;
}

/** Every key and string at any depth, with its path. */
function walk(x: unknown, path: Path, visit: (text: string, path: Path, key: boolean) => void): void {
  if (typeof x === "string") visit(x, path, false);
  else if (Array.isArray(x)) x.forEach((y, i) => walk(y, [...path, i], visit));
  else if (isObj(x)) for (const [k, y] of Object.entries(x)) { visit(k, [...path, k], true); walk(y, [...path, k], visit); }
}

/** Plain words for a path: numbers.TOE.unit, or rule "carcass.toe" name for an entry of the rules list. */
function named(path: Path, root: Obj): string {
  const [first, i, ...rest] = path;
  if (first === "rules" && typeof i === "number" && Array.isArray(root.rules)) {
    const r: unknown = root.rules[i];
    return [isObj(r) && typeof r.check === "string" ? `rule "${r.check}"` : `rules entry ${i + 1}`, ...rest].join(" ");
  }
  return placeOf(path.join("."));
}

const texts = new WeakMap<RuleSet, string>();
/** The text a set was read from, so a thread or another program can be given the same set and read it again (step 2.37). The sources are not in it. */
export const ruleText = (set: RuleSet): string => texts.get(set)!;

export function loadRuleSet(json: unknown, sources?: unknown): RuleSet {
  const set = read(json, sources);
  texts.set(set, JSON.stringify(json));
  return set;
}

function read(json: unknown, sources: unknown): RuleSet {
  // (1) Not an object.
  if (!isObj(json)) throw new Refusal("Rule set: this is not a rule set; a set is a parsed JSON object (read the file and parse it first).");
  const set = json;
  const id = typeof set.id === "string" && ID.test(set.id) ? set.id : "";
  const refuse: (msg: string) => never = (msg) => { throw new Refusal(`Rule set${id ? ` ${id}` : ""}: ${noDash(msg)}`); };

  // (1b) Nested deeper than any set needs: refused before the recursive walks below.
  const deepSet = tooDeep(set, []);
  if (deepSet) refuse(`${named(deepSet, set)} is nested more than ${MAX_DEPTH} levels deep; a rule set is at most ${MAX_DEPTH} levels deep.`);
  const deepSources = isObj(sources) ? tooDeep(sources, []) : undefined;
  if (deepSources) refuse(`in the sources, ${named(deepSources, sources as Obj)} is nested more than ${MAX_DEPTH} levels deep; a rule set is at most ${MAX_DEPTH} levels deep.`);

  // (2) An em dash anywhere, by its code point: the engine file, then the sources.
  walk(set, [], (text, path) => { if (hasDash(text)) refuse(`${named(path, set)} has an em dash; the house rule is a plain hyphen.`); });
  if (isObj(sources)) walk(sources, [], (text, path) => { if (hasDash(text)) refuse(`in the sources, ${named(path, sources)} has an em dash; the house rule is a plain hyphen.`); });

  // (2b) A character that does not print: it could make a rule read as another one on the screen of the person approving it.
  walk(set, [], (text, path) => { if (asked(HIDDEN, text) !== text) refuse(`${named(path, set)} has a character that does not print; write it in plain letters.`); });

  // (3) Money, in any key or string of the engine file, "_" and "." read as spaces.
  walk(set, [], (text, path, key) => {
    if (MONEY.test(text.replace(/[_.]/g, " "))) refuse(`${named(path, set)}${key ? "" : ` ${shown(text)}`} reads as money; a set holds no money, which stays on the server.`);
  });

  // (4) The structure: format, sections, then the header.
  if (set.format !== RULE_FORMAT) refuse(`format ${set.format === undefined ? "is missing" : `${shown(set.format)} is not one this version knows`}; Ivaldi CAD reads ${RULE_FORMAT}.`);
  for (const k of Object.keys(set)) {
    if (NOT_YET.includes(k)) refuse(`the section "${k}" is one this version of Ivaldi CAD does not read yet.`);
    if (!SECTIONS.includes(k)) refuse(`"${k}" is not a section of a rule set; a set has ${words(SECTIONS, "and")}.`);
  }
  const { version, date, name, numbers, machines, tables } = set;
  if (isObj(machines)) for (const k of Object.keys(machines)) {
    if (MACHINES_NOT_YET.includes(k)) refuse(`machines.${k} is a machine this version of Ivaldi CAD does not read yet.`);
    if (!oneOf(MACHINES, k)) refuse(`machines.${k} is not a machine the engine knows; it knows ${words(MACHINES, "and")}.`);
  }
  if (!id) refuse(`id must be lower case letters, digits and hyphens, such as "gerarden"${not(set.id)}.`);
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) refuse(`version must be a whole number 1 or more${not(version)}.`);
  if (!isDay(date)) refuse(`date must be a real day written YYYY-MM-DD${not(date)}.`);
  if (typeof name !== "string" || name.trim() === "") refuse(`name must say whose rules these are, such as "Gerarden Fabrication"${not(name)}.`);

  // Every entry of numbers and machines (unknown, misplaced, then the entry itself), and only then a missing one.
  if (!isObj(numbers)) refuse(`numbers must be an object holding one entry for each number${not(numbers)}.`);
  if (!isObj(machines)) refuse(`machines must be an object holding laser and saw${not(machines)}.`);
  const bySection: Record<Section, Obj> = { numbers, laser: {}, saw: {} };
  for (const kind of MACHINES) {
    const m = machines[kind];
    if (!isObj(m)) refuse(`machines.${kind} must be an object holding one entry for each number${not(m)}.`);
    bySection[kind] = m;
  }
  const entries: Record<string, NumberEntry> = {};
  const keys: string[] = [];
  for (const section of SECTION_ORDER) {
    for (const [key, e] of Object.entries(bySection[section])) {
      const where = `${sectionPath(section)}.${key}`;
      if (!Object.hasOwn(NUMBER_SCHEMA, key)) refuse(`${where} is not a number the engine reads.`);
      const spec = NUMBER_SCHEMA[key]!;
      if (spec.section !== section) refuse(`${where} belongs under ${sectionPath(spec.section)}.`);
      entries[key] = number(where, key, name, e, spec, refuse);
      keys.push(key);
    }
  }
  for (const [key, spec] of Object.entries(NUMBER_SCHEMA)) {
    if (spec.required && !Object.hasOwn(entries, key)) refuse(`${sectionPath(spec.section)}.${key} is missing; the engine reads it.`);
  }

  // The tables: the bend rows, the only one read yet.
  if (tables !== undefined && !isObj(tables)) refuse(`tables must be an object holding BENDS${not(tables)}.`);
  for (const k of Object.keys(tables ?? {})) if (k !== "BENDS") refuse(`tables.${k} is a table this version of Ivaldi CAD does not read yet.`);
  const bends = checkBends((tables as Obj | undefined)?.BENDS, { refuse, shown, not, isDay, checkCode });

  // The rules: each a check the engine has, listed once, with its fields; an always-run check on; the places in its name.
  const list: unknown = set.rules;
  if (!Array.isArray(list)) refuse(`rules must be a list of the house checks, each with its check, code, name and on${not(list)}.`);
  const rules: Record<string, RuleEntry> = {};
  for (const [i, r] of (list as unknown[]).entries()) {
    if (!isObj(r)) refuse(`rules entry ${i + 1} must be an object with its check, code, name and on${not(r)}.`);
    const { check, code, name: ruleName, on } = r;
    if (!oneOf(CHECK_IDS, check)) refuse(`rules: ${check === undefined ? `entry ${i + 1} names no check` : `${shown(check)} is not a check the engine has`}.`);
    const where = `rule "${check}"`;
    if (Object.hasOwn(rules, check)) refuse(`${where} is listed twice.`);
    for (const f of Object.keys(r)) if (!RULE_FIELDS.includes(f)) refuse(`${where} has a field "${f}" the engine does not read.`);
    if (typeof on !== "boolean") refuse(`${where} must be on (true) or off (false)${not(on)}.`);
    if (typeof code !== "string" || code === "") refuse(`${where} needs its code, the shop's rule code such as R32${not(code)}.`);
    checkCode(`${where} code`, code, refuse, "");
    if (typeof ruleName !== "string" || ruleName.trim() === "") refuse(`${where} needs its name, plain words for what the check looks for${not(ruleName)}.`);
    if (!on && Object.hasOwn(ALWAYS_RUN, check)) refuse(`${where} runs on every set; it cannot be switched off.`);
    places(where, ruleName, (k) => Object.hasOwn(entries, k), refuse);
    rules[check] = Object.freeze({ check, code, name: ruleName, on });
  }
  for (const [check, d] of Object.entries(ALWAYS_RUN)) if (!Object.hasOwn(rules, check)) rules[check] = Object.freeze({ check, code: d.code, name: d.name, on: true });

  // (5) The sources, when given.
  if (sources !== undefined) checkSources(sources, id, bySection, refuse);

  // The set: copied, frozen, looked up by own keys only (so "constructor" is not a number).
  const frozenKeys = Object.freeze(keys);
  const ofMachine = (kind: "laser" | "saw") => Object.freeze(Object.fromEntries(Object.keys(bySection[kind]).map((k) => [k, entries[k]!])));
  const byMachine = Object.freeze({ laser: ofMachine("laser"), saw: ofMachine("saw") });
  Object.freeze(entries);
  Object.freeze(rules);
  const there = `Rule set ${id}: `;
  const entry = (key: string): NumberEntry => {
    if (!Object.hasOwn(entries, key)) throw new Refusal(`${there}there is no number called ${noDash(String(key))}.`);
    return entries[key]!;
  };
  const rule = (check: string): RuleEntry | undefined => {
    if (!oneOf(CHECK_IDS, check)) throw new Refusal(`${there}"${noDash(String(check))}" is not a check the engine has.`);
    return Object.hasOwn(rules, check) ? rules[check] : undefined;
  };
  return Object.freeze({
    format: RULE_FORMAT, id, version, date, name,
    key: `${id}@${version} ${fingerprint(JSON.stringify([name, date, entries, rules, ...(bends.rule || bends.rows.length ? [bends] : [])]))}`, // no rows, no difference: the built-in set's key is as it was
    keys: () => frozenKeys,
    entry,
    num: (key: string) => entry(key).value,
    machine: (kind: "laser" | "saw") => {
      if (!oneOf(MACHINES, kind)) throw new Refusal(`${there}there is no machine called "${noDash(String(kind))}"; this version reads ${words(MACHINES, "and")}.`);
      return byMachine[kind];
    },
    bends,
    rule,
    on: (check: string) => rule(check)?.on ?? false,
  });
}

/** A short mark of a text, to tell two sets apart (FNV-1a, 64 bits). It is no protection against someone who wants two to match. */
function fingerprint(text: string): string {
  let h = 0xcbf29ce484222325n; // CAD: the method's own start and step
  for (let i = 0; i < text.length; i++) h = BigInt.asUintN(64, (h ^ BigInt(text.charCodeAt(i))) * 0x100000001b3n); // CAD: the method's own step
  return h.toString(36); // CAD: letters and digits
}

/** One number's entry, checked against the engine's spec for its key, copied and frozen. */
function number(where: string, key: string, shop: string, e: unknown, spec: KeySpec, refuse: (msg: string) => never): NumberEntry {
  if (!isObj(e)) refuse(`${where} must be an entry with its value, unit and rule${not(e)}.`);
  for (const f of Object.keys(e)) if (!NUMBER_FIELDS.includes(f)) refuse(`${where} has a field "${f}" the engine does not read.`);
  const { value, unit, rule, status } = e;
  if (typeof unit !== "string") refuse(`${where} needs its unit; the engine reads it in ${spec.unit}.`);
  if (!oneOf(RULE_UNITS, unit)) refuse(`${where} has unit ${shown(unit)}, which the engine does not know (it knows ${words(RULE_UNITS)}).`);
  if (unit !== spec.unit) refuse(`${where} is in ${unit}; the engine reads it in ${spec.unit}.`);
  if (status !== undefined && !oneOf(RULE_STATUSES, status)) refuse(`${where} has status ${shown(status)}; a status is ${words(RULE_STATUSES)}.`);
  if (typeof rule !== "string") refuse(`${where} needs its rule, a rule code or "" for none${not(rule)}.`);
  checkCode(`${where}.rule`, rule, refuse);
  if (status === "waiting") {
    if (STOCK_NUMBERS.includes(key)) refuse(`${where} is waiting, but every part is made from the stock list, which needs it; give a value and mark it stand-in until the shop's own is known.`);
    if (value !== undefined) refuse(`${where} is waiting and has a value; take out one of them.`);
    return Object.freeze(Object.defineProperty({ unit, rule, status }, "value", { get(): number { throw new Waiting(`${shop} has not given ${key} yet (it is marked waiting), and this needs it.`, key); } }) as unknown as NumberEntry);
  }
  if (typeof value !== "number" || !Number.isFinite(value)) refuse(`${where} must be a number (${spec.unit})${not(value)}.`);
  if (!RANGES[unit].ok(value)) refuse(`${where} is ${value}; it must be ${RANGES[unit].words}.`);
  return Object.freeze(status === undefined ? { value, unit, rule } : { value, unit, rule, status });
}

/** The places for numbers in a rule's name, {KEY:format}; a brace left over is a stray. */
function places(where: string, name: string, has: (key: string) => boolean, refuse: (msg: string) => never): void {
  const rest = name.replace(/\{([^{}]*)\}/g, (place: string, inside: string) => {
    const colon = inside.indexOf(":");
    if (colon < 0) refuse(`${where} name: the place ${place} has no format; write {KEY:format}, the format one of ${words(PLACE_FORMATS)}.`);
    const key = inside.slice(0, colon), format = inside.slice(colon + 1);
    if (!oneOf(PLACE_FORMATS, format)) refuse(`${where} name: the place ${place} has a format the engine does not know; it knows ${words(PLACE_FORMATS)}.`);
    if (!has(key)) refuse(`${where} name: the place ${place} names a number the set does not have.`);
    return "";
  });
  if (/[{}]/.test(rest)) refuse(`${where} name has a brace that is not a place; a place is written {KEY:format}.`);
}

/** The server-only sources file: its id, and one entry for each number of the set, no more, each with a real source and date. */
function checkSources(sources: unknown, id: string, set: Readonly<Record<Section, Obj>>, refuse: (msg: string) => never): void {
  if (!isObj(sources)) refuse("the sources are not a parsed JSON object.");
  for (const k of Object.keys(sources)) if (!SOURCE_SECTIONS.includes(k)) refuse(`the sources have a section "${k}" this version of Ivaldi CAD does not read; they hold ${words(SOURCE_SECTIONS, "and")}.`);
  const { id: theirId, numbers, machines } = sources;
  if (typeof theirId !== "string") refuse(`the sources do not say which set they are for; they need "id": "${id}".`);
  if (theirId !== id) refuse(`the sources are for ${shown(theirId)}, not "${id}".`);
  if (!isObj(numbers)) refuse(`in the sources, numbers must be an object holding one entry for each number${not(numbers)}.`);
  if (!isObj(machines)) refuse(`in the sources, machines must be an object holding laser and saw${not(machines)}.`);
  for (const k of Object.keys(machines)) if (!oneOf(MACHINES, k)) refuse(`the sources have machines.${k}, which this version of Ivaldi CAD does not read.`);
  const theirs: Record<Section, Obj> = { numbers, laser: {}, saw: {} };
  for (const kind of MACHINES) {
    const m = machines[kind];
    if (!isObj(m)) refuse(`in the sources, machines.${kind} must be an object holding one entry for each number${not(m)}.`);
    theirs[kind] = m;
  }
  // Every entry they hold, then every number they lack.
  for (const section of SECTION_ORDER) {
    for (const [key, e] of Object.entries(theirs[section])) {
      const where = `${sectionPath(section)}.${key}`;
      if (!Object.hasOwn(set[section], key)) refuse(`the sources have ${where}, which the set does not have.`);
      if (!isObj(e)) refuse(`in the sources, ${where} must be an entry with its source, date and dated${not(e)}.`);
      for (const f of Object.keys(e)) if (!SOURCE_FIELDS.includes(f)) refuse(`in the sources, ${where} has a field "${f}" the engine does not read.`);
      const { source, date, dated, note } = e;
      if (typeof source !== "string" || source.trim().length <= 10) refuse(`in the sources, ${where} needs a source of more than 10 characters saying where the number came from${not(source)}.`);
      if (!isDay(date)) refuse(`in the sources, ${where} date must be a real day written YYYY-MM-DD${not(date)}.`);
      if (!oneOf(DATED, dated)) refuse(`in the sources, ${where} dated must be sourced or entered${not(dated)}.`);
      if (note !== undefined && (typeof note !== "string" || note.trim() === "")) refuse(`in the sources, ${where} note must be words${not(note)}.`);
    }
  }
  for (const section of SECTION_ORDER) {
    for (const key of Object.keys(set[section])) if (!Object.hasOwn(theirs[section], key)) refuse(`the sources have no entry for ${sectionPath(section)}.${key}.`);
  }
}
