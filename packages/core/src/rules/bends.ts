// A shop's own bend rows (step AI3c; docs/rule-sets.md section 13): tables.BENDS of its rule file. Each row is one sheet of one
// material on the shop's own press, with who gave it and when. A wrong row makes a part the wrong size, so what is missing,
// zero, silly or not clear is refused in words, and nothing is filled in. Pure: safe in a browser.
import { bendDeduction, deductionK, sameSheet, SHEET_APART, type BendRow } from "../bend.ts";
import { Refusal } from "../refusal.ts";
import { parseInches } from "../units.ts";
import { BEND_MATERIALS } from "./schema.ts";

/** A row as the rule file has it: k, or deduction for the 90 degree bend deduction. min_flange is an outside height. */
interface FileRow { material: string; t: number; inside_r: number; k?: number; deduction?: number; min_flange?: number; tool?: string; by: string; date: string }
/** The same row with its K always there. */
export type ShopBend = Readonly<FileRow & BendRow>;
export interface ShopBends { /** The shop's code for its bend table, or "". */ readonly rule: string; readonly rows: readonly ShopBend[] }
/** A row in words, as a draft, the history and the flat's note say it, and as a person types it. */
export type BendWords = `inside radius ${string}`;

interface Ways { refuse: (msg: string) => never; shown: (x: unknown) => string; not: (x: unknown) => string; isDay: (x: unknown) => x is string }
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const TABLE_FIELDS = ["rule", "status", "rows"], ROW_FIELDS = ["material", "t", "inside_r", "k", "deduction", "min_flange", "tool", "by", "date"];
const LEAST = 0.001, MOST = 2, FLANGE_MOST = 12, R_MOST = 10, K_LEAST = 0.1, K_MOST = 0.5, LETTERS = 40; // CAD: sanity bounds, never a shop rule: inches, thicknesses, a K no chart goes under, the middle of the steel, and a name short enough for a DXF's one line
const isK = (x: unknown): x is number => typeof x === "number" && x >= K_LEAST && x <= K_MOST;
const within = (x: unknown, most: number): x is number => typeof x === "number" && x >= LEAST && x <= most; // no NaN and no text gets through

/** Checks tables.BENDS of a rule file. A row is named by its place, counted from 1, then its field: store.ts finds the line by it. */
export function checkBends(table: unknown, { shown, not, isDay, ...ways }: Ways): ShopBends {
  const refuse: (msg: string) => never = ways.refuse;
  if (table === undefined) return Object.freeze({ rule: "", rows: Object.freeze([]) });
  if (!isObj(table)) refuse(`tables.BENDS must be an object with its rule and rows${not(table)}.`);
  for (const f of Object.keys(table)) if (!TABLE_FIELDS.includes(f)) refuse(`tables.BENDS has a field "${f}" the engine does not read.`);
  const { rule, status, rows } = table;
  if (typeof rule !== "string") refuse(`tables.BENDS needs its rule, a rule code or "" for none${not(rule)}.`);
  if (rule !== rule.trim()) refuse(`tables.BENDS.rule is ${shown(rule)}; write the rule code with no spaces round it, or "" for none.`); // it is typed to approve a row
  if (status !== undefined && status !== "waiting") refuse(`tables.BENDS has status ${shown(status)}; it is waiting, with no rows, or it has no status.`);
  if (!Array.isArray(rows)) refuse(`tables.BENDS.rows must be a list of bend rows${not(rows)}.`);
  if (status === "waiting" && rows.length) refuse("tables.BENDS is waiting and has rows; take out one of them.");
  const read: ShopBend[] = [];
  for (const [i, r] of (rows as unknown[]).entries()) {
    const place = `tables.BENDS row ${i + 1}`;
    if (!isObj(r)) refuse(`${place} must be an object with its material, t, inside_r, k or deduction, by and date${not(r)}.`);
    for (const f of Object.keys(r)) if (!ROW_FIELDS.includes(f)) refuse(`${place} has a field "${f}" the engine does not read.`);
    const { material, t, inside_r, k, deduction, min_flange, tool, by, date } = r;
    if (typeof material !== "string" || !BEND_MATERIALS.includes(material)) refuse(`${place} material must be ${BEND_MATERIALS.slice(0, -1).join(", ")} or ${BEND_MATERIALS.at(-1)}${not(material)}.`);
    if (!within(t, MOST)) refuse(`${place} t must be the sheet's thickness in inches, ${LEAST} to ${MOST}${not(t)}.`);
    const who = `${place} (${material} ${t})`;
    if (!within(inside_r, MOST)) refuse(`${who} inside_r must be the inside radius in inches, ${LEAST} to ${MOST}${not(inside_r)}.`);
    if (inside_r > R_MOST * t) refuse(`${who} inside_r is ${inside_r}, more than ${R_MOST} times the thickness; if it is in millimetres, give it in inches.`);
    if (k !== undefined && deduction !== undefined) refuse(`${who} has both k and deduction; give one of them.`);
    if (k === undefined && deduction === undefined) refuse(`${who} needs k, or deduction for the 90 degree bend deduction in inches; it has neither.`);
    if (k !== undefined && !isK(k)) refuse(`${who} k must be a K factor, ${K_LEAST} to ${K_MOST}${not(k)}.`);
    let factor = k as number;
    if (deduction !== undefined) {
      factor = typeof deduction === "number" ? deductionK(inside_r, t, deduction) : NaN;
      const takes = (at: number) => bendDeduction({ material, t, inside_r, k: at }, 90) * 1e4, low = Math.ceil(takes(K_MOST)) / 1e4, high = Math.floor(takes(K_LEAST)) / 1e4; // CAD: a square bend, four places
      if (!isK(factor)) refuse(`${who} deduction is ${shown(deduction)}; for this thickness and inside radius a 90 degree bend deduction is ${low} to ${high} in, which is K ${K_LEAST} to ${K_MOST}.`);
    }
    if (min_flange !== undefined && !within(min_flange, FLANGE_MOST)) refuse(`${who} min_flange must be the shortest flange in inches, measured outside, ${LEAST} to ${FLANGE_MOST}${not(min_flange)}.`);
    const isName = (x: unknown): x is string => typeof x === "string" && x.trim() !== "" && x.length <= LETTERS;
    if (tool !== undefined && (!isName(tool) || tool.includes(","))) refuse(`${who} tool must be the shop's name for the tool, at most ${LETTERS} letters and no comma${not(tool)}.`);
    if (!isName(by)) refuse(`${who} by must say who gave the row, in at most ${LETTERS} letters${not(by)}.`);
    if (!isDay(date)) refuse(`${who} date must be the day the row was given, a real day written YYYY-MM-DD${not(date)}.`);
    const twin = read.findIndex((x) => x.material === material && sameSheet(x.t, t));
    if (twin >= 0) refuse(`${who} is for the same sheet as row ${twin + 1} (${material} ${read[twin]!.t}): they are less than ${SHEET_APART} in apart. Take out one of them.`);
    read.push(Object.freeze({ ...(r as unknown as FileRow), k: factor }));
  }
  return Object.freeze({ rule, rows: Object.freeze(read) });
}

/** A path in a rule file as a refusal says it: a bend row by its number from 1, as checkBends does. */
export const placeOf = (path: string): string => path.replace(/^tables\.BENDS\.rows\.(\d+)\.?/, (_, n) => `tables.BENDS row ${Number(n) + 1} `).trimEnd();

/** What a row is called in a draft and in the history: BENDS.steel.0.1196. */
export const bendName = (r: { readonly material: string; readonly t: number }): string => `BENDS.${r.material}.${r.t}`;
/** The sheet a row's name is for, or undefined when it is no such name. */
export function bendNamed(name: string): { material: string; t: number } | undefined {
  const m = /^BENDS\.([a-z]+)\.(\d*\.?\d+)$/.exec(name), t = Number(m?.[2]);
  return m && BEND_MATERIALS.includes(m[1]!) && within(t, MOST) ? { material: m[1]!, t } : undefined;
}

export const bendWords = (r: Readonly<FileRow>): BendWords =>
  `inside radius ${r.inside_r} in, ${r.deduction === undefined ? `K ${r.k}` : `90 degree deduction ${r.deduction} in`}${r.min_flange === undefined ? "" : `, shortest flange ${r.min_flange} in`}${r.tool === undefined ? "" : `, tool ${r.tool.trim()}`}, given ${r.date} by ${r.by.trim()}`;
const WORDS = /^inside radius ([^,]+), (K|(?:90 degree )?deduction) ([^,]+)(?:, shortest flange ([^,]+))?(?:, tool ([^,]+))?, given (\S+) by (.+)$/i;
/** What to type for a sheet that has no row, with places to fill in: a number of ours here could end up in a part. */
export const askForBend = (name: string): string => `Ask for it with: ivaldi rules draft "${name}=inside radius <inches>, K <factor>, given <YYYY-MM-DD> by <who gave it>" --by "<you>" --why "<why>". In place of K <factor> it may say 90 degree deduction <inches>.`;
export const isBendWords = (x: unknown): x is BendWords => typeof x === "string" && WORDS.test(x);
/** Reads the words of a row back. Only the shape is read here: the loader checks the numbers and the names, as it does a file's. */
export function readBendWords(name: string, words: string): FileRow {
  const sheet = bendNamed(name), m = WORDS.exec(words.trim());
  const no = (): never => { throw new Refusal(`"${words}" is not a bend row for ${name}. Type it like this: inside radius 0.125, K 0.42, given 2026-12-20 by Pat. In place of K it may say: 90 degree deduction 0.21. After that it may say: shortest flange 0.5, tool V 1.`); }; // CAD: an example, no shop's row
  if (!sheet || !m) return no();
  const [, r, kind, factor, flange, tool, date, by] = m as unknown as string[];
  const inches = (s: string): number => { try { return parseInches(s.trim().replace(/\s*(?:in|")$/i, "")); } catch { return no(); } };
  const byK = kind!.toLowerCase() === "k", k = byK && /^\d*\.?\d+$/.test(factor!.trim()) ? Number(factor) : NaN;
  if (byK && Number.isNaN(k)) no();
  return { ...sheet, inside_r: inches(r!), ...(byK ? { k } : { deduction: inches(factor!) }), ...(flange === undefined ? {} : { min_flange: inches(flange) }), ...(tool === undefined ? {} : { tool: tool.trim() }), by: by!.trim(), date: date! };
}
