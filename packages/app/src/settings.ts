// What a setting and a named size take, show and refuse, for both screens (moved out of params.tsx and sizes.tsx in step S4,
// piece B2). A panel only shows these and calls them, so the two screens can never make two different designs. Below that, for
// the new screen: what was typed and not taken, kept until it is put right.
import { type Design, Refusal } from "@gerarden-cad/core/design";
import { deleteSize, renameSize, sizeRows, type NamedSize } from "@gerarden-cad/core/sizes";
import { editableInches, fractionWithDecimal, LIST_HINT, PrecisionRefusal, typedList, typedSize } from "@gerarden-cad/core/units";
import { canonicalDesign } from "./rescue.ts";
import { plainNames } from "./words.ts";

/** One setting as the server describes it (packages/cli/src/templates.ts, ParamInfo). */
export interface ParamInfo { name: string; label: string; kind: string; required: boolean; default?: unknown; defaultBySize?: Record<string, unknown>; sizeBy?: string; allowed?: string[]; about: string }
export interface TemplateInfo { id: string; title: string; params: ParamInfo[] }
export type Draft = Record<string, unknown>;

export const SAY = {
  inches: "Inches take 50, 50.5 or 50-1/2.", // CAD: examples of how a size is written
  formula: "A named size works too, such as width - 2 * leg.", // CAD: example of a formula
  sizes: "Named sizes: type a number, a fraction or a formula such as width - 2 * leg. Change one and everything that uses it rebuilds.", // CAD: example of a formula
  reading: "Reading the template's settings.", template: "From the template", add: "Add a size",
} as const;

export const shownSetting = (p: ParamInfo, v: unknown): string =>
  v === undefined ? "" : p.kind === "inches" && typeof v === "number" ? editableInches(v) : typeof v === "string" ? v : JSON.stringify(v);

/** A setting's help as one short line and the rest: the line ends at the first semicolon, sentence end or bracket (UX-05). */
export function foldHelp(about: string): { short: string; rest: string } {
  const m = /;\s|\.\s|\s\(/.exec(about);
  if (!m) return { short: about, rest: "" };
  const cut = about[m.index] === "." ? m.index + 1 : m.index;
  return { short: about.slice(0, cut), rest: about.slice(cut).replace(/^[;\s]+/, "") };
}

/** Reads what was typed the way the setting's kind says; throws words when it cannot. */
function read(p: ParamInfo, text: string): unknown {
  const t = text.trim();
  if (p.kind === "inches") {
    try {
      const value = typedSize(t, `${p.name}=`);
      if (typeof value === "number" || /^[\w\s.+\-*/()'"]+$/.test(value)) return value;
      throw new Error();
    } catch (error) {
      if (error instanceof PrecisionRefusal) throw error;
      throw new Error(`${p.label}: "${t}" is not inches. Write 50, 50.5, 50-1/2 or a formula such as width - 2 * leg.`); // CAD: examples of how a size is written
    }
  }
  if (p.kind === "count") {
    if (!/^\d+$/.test(t)) throw new Error(`${p.label}: "${t}" is not a whole number.`);
    return Number(t);
  }
  if (p.kind === "text" || p.kind === "choice") return t;
  let v: unknown;
  if (p.kind === "list" || p.kind === "settings") v = typedList(t, p.name);
  else try { v = JSON.parse(t); } catch { v = undefined; }
  if (v === undefined) throw new Error(`${p.label}: that is not readable. Write it as the design file does (JSON), for example [{"w": 12}]. ${LIST_HINT}`); // CAD: example of a bay's width
  return v;
}
/** The value a setting's box holds: an empty one is the default again, unless the setting must be given. */
export const typedSetting = (p: ParamInfo, text: string): unknown => (text.trim() === "" && !p.required ? undefined : read(p, text));

/** Compare parsed parameter values without collapsing undefined, null or distinct numbers into the same JSON. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const entries = Object.entries(a);
  const other = Object.entries(b);
  return entries.length === other.length && entries.every(([key, value], i) =>
    key === other[i]![0] && sameValue(value, other[i]![1]));
}

/** A design's settings as they stand: what the design has, with what was changed since. */
export interface Now { params: Record<string, unknown>; draft: Draft }
export const settingNow = (p: ParamInfo, { params, draft }: Now): unknown => (p.name in draft ? draft[p.name] : params[p.name]);
/** The changes with one setting set, or undefined when that changes nothing. A setting put back as it was is no change. */
export function withSetting(p: ParamInfo, v: unknown, { params, draft }: Now): Draft | undefined {
  const next = { ...draft };
  if (JSON.stringify(v) === JSON.stringify(params[p.name]) || (v === "" && params[p.name] === undefined)) delete next[p.name];
  else next[p.name] = v;
  const had = Object.hasOwn(draft, p.name);
  return had === Object.hasOwn(next, p.name) && (!had || sameValue(draft[p.name], next[p.name])) ? undefined : next;
}

// The default in use: one for every size, or the one for this design's size (or its kind, for the leg tables: sizeBy).
const sizeKey = (p: ParamInfo, { params, draft }: Now) => { const k = p.sizeBy ?? "size"; const v = k in draft ? draft[k] : params[k]; return typeof v === "string" ? v : undefined; };
export const fallback = (p: ParamInfo, now: Now): unknown => p.default ?? (p.defaultBySize && sizeKey(p, now) !== undefined ? p.defaultBySize[sizeKey(p, now)!] : undefined);
export const inUse = (p: ParamInfo, now: Now): string => `${shownSetting(p, fallback(p, now))} (${p.default === undefined && sizeKey(p, now) ? `${sizeKey(p, now)} ` : ""}default)`;
/** What an empty box says: the default in use, or whether one is needed. */
export const emptyBox = (p: ParamInfo, now: Now): string => (fallback(p, now) !== undefined ? inUse(p, now) : p.required ? "required" : "default");
/** The first line of a list, for no choice made; undefined when a choice must be made and there is one. */
export const noChoice = (p: ParamInfo, now: Now): string | undefined => (settingNow(p, now) !== undefined && p.required ? undefined
  : fallback(p, now) !== undefined ? `default (${shownSetting(p, fallback(p, now))})` : p.allowed!.includes("none") ? "default" : "none");
export const wasWords = (p: ParamInfo, params: Record<string, unknown>): string => `was ${params[p.name] === undefined ? "the default" : shownSetting(p, params[p.name])}`;

export const shownSize = (v: number | string): string => (typeof v === "number" ? editableInches(v) : v);
/** The value a named size's box holds; an empty box keeps the one it had. */
export const typedValue = (text: string, was: number | string): number | string => (text.trim() ? typedSize(text.trim()) : was);
export const comesTo = (comes: number | undefined): string => (comes === undefined ? "" : fractionWithDecimal(comes));
export const exactly = (comes: number | undefined): string => (comes === undefined ? "" : `${comes} in`);
/** The template's own sizes, that a formula can use as well. */
export const templateSizes = (design: Design): [string, string][] => Object.entries(design.params).flatMap(([k, v]) => (typeof v === "number" ? [[k, comesTo(v)] as [string, string]] : []));

export const withSize = (design: Design, name: string, patch: Partial<NamedSize>): Design => ({ ...design, sizes: (design.sizes ?? []).map((s) => (s.name === name ? { ...s, ...patch } : s)) });
export function withNewSize(design: Design): Design {
  const sizes = design.sizes ?? [];
  let n = sizes.length + 1;
  while (sizes.some((s) => s.name.toLowerCase() === `size${n}`)) n++;
  return { ...design, sizes: [...sizes, { name: `size${n}`, value: 0 }] };
}
export const renamed = (design: Design, from: string, to: string): Design => (to.trim() === from ? design : renameSize(design, from, to.trim()));
const wordOf = (name: string) => new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`, "gi");
/** The same while another size is not right yet (the new screen): the core works no name out then, so the formulas wait aside and get the new name after. */
export function renamedMeanwhile(design: Design, from: string, to: string): Design {
  if (!sizeRows(design).error) return renamed(design, from, to);
  const sizes = design.sizes ?? [], out = renamed({ ...design, sizes: sizes.map((s) => (typeof s.value === "string" ? { ...s, value: 1 } : s)) }, from, to);
  return { ...out, sizes: out.sizes!.map((s, i) => { const { value } = sizes[i]!; return typeof value === "string" ? { ...s, value: value.replace(wordOf(from), () => to.trim()) } : s; }) };
}
export const withoutSize = deleteSize;
/** What is said when a change of the named sizes is refused. */
export const sizeRefusal = (e: unknown): string => (e instanceof Refusal ? e.message : `Not changed: ${(e as Error).message}`);

// ---- What was typed and not taken (the new screen). A box is known by what it holds: "param:L", "size:leg", "name:leg", "note:leg".
/** The text in a box as it was typed; and why it was refused, when it was. */
export interface Unread { text: string; why?: string }
export type AllUnread = Record<string, Unread>;
export const boxId = (kind: "param" | "size" | "name" | "note", name: string) => `${kind}:${name}`;
const nameIn = (id: string) => id.slice(id.indexOf(":") + 1);

const AT = "ivaldi.typed.";
const here = new Map<string, AllUnread>(), names = new WeakMap<object, string>();
const keyOf = (base: object) => { if (!names.has(base)) names.set(base, AT + canonicalDesign(base)); return names.get(base)!; };
/** What was typed on this design and not taken, also before the page was closed. Another design, or version, has its own. */
export function unreadOf(base: object | undefined): AllUnread {
  if (!base) return {};
  const key = keyOf(base);
  if (!here.has(key)) {
    let was: unknown;
    try { was = JSON.parse(localStorage.getItem(key) ?? "{}"); } catch { /* nothing kept, or not ours to read */ }
    here.set(key, Object.fromEntries(Object.entries((was ?? {}) as Record<string, Partial<Unread> | null>).flatMap(([id, u]) =>
      (typeof u?.text === "string" ? [[id, { text: u.text, ...(typeof u.why === "string" ? { why: u.why } : {}) }]] : []))));
  }
  return here.get(key)!;
}
/** shortcut: two pages open on one design keep the text of the last one that typed; upgrade when people work that way. */
export function keepUnread(base: object, next: AllUnread): void {
  const key = keyOf(base);
  here.set(key, next);
  try { if (Object.keys(next).length) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key); } catch { /* it holds until the page closes */ }
}
/** A renamed size takes its boxes with it, and what still stands typed in another box follows it as every formula does. */
export function renameUnread(all: AllUnread, from: string, to: string): AllUnread {
  const word = wordOf(from);
  return Object.fromEntries(Object.entries(all).map(([id, u]) => [/^(size|name|note):/.test(id) && nameIn(id) === from ? id.replace(/:.*/, `:${to}`) : id,
    /^(param|size):/.test(id) ? { ...u, text: u.text.replace(word, () => to) } : u]));
}

interface Open { base?: object | undefined; shownDesign?: unknown; info?: TemplateInfo | undefined }
const sizesIn = (design: unknown) => (design as Design | undefined)?.sizes ?? [];
/** A box in the words of the screen. */
export const boxWords = (id: string, params: readonly ParamInfo[]): string => {
  const name = nameIn(id);
  return id.startsWith("param:") ? params.find((p) => p.name === name)?.label ?? name : id.startsWith("name:") ? `the name of ${name}` : id.startsWith("note:") ? `the note on ${name}` : name;
};
/** The boxes of the open design that hold something not taken. One of a named size that is not there now, as after an undo, waits unseen. */
export function unread({ base, shownDesign, info }: Open): { id: string; box: string; text: string }[] {
  if (!base) return [];
  return Object.entries(unreadOf(base)).filter(([id]) => id.startsWith("param:") || sizesIn(shownDesign).some((s) => s.name === nameIn(id)))
    .map(([id, { text }]) => ({ id, box: boxWords(id, info?.params ?? []), text }));
}
/** Why Save waits, by the names of the boxes. */
export const saveWaits = (open: Open): string => {
  const all = unread(open);
  return all.length ? `Save waits: ${all.map((u) => `${u.box} holds "${u.text}"`).join(", ")}, not taken yet. Put ${all.length === 1 ? "it" : "them"} right under Sizes.` : "";
};

/** A refusal in the names on the boxes, the few that name a setting by its code without quotes too. */
export const settingWords = (text: string, params: readonly ParamInfo[]): string =>
  plainNames(text.replace(/^(\w+)=/, (all, n: string) => (params.some((p) => p.name === n) ? `${params.find((p) => p.name === n)!.label}: ` : all)).replace(/\bsetting (\w+)/g, (all, n: string) => (params.some((p) => p.name === n) ? `setting "${n}"` : all)), params);
/** The box a refusal of the whole piece belongs to: the size it names, else the one changed last, else the only setting it names or that was changed. */
export function refusedBox(text: string, last: string | undefined, params: readonly ParamInfo[], design: unknown, draft: Draft): string | undefined {
  const sizes = sizesIn(design).map((s) => s.name), loop = [...text.matchAll(/\b(\w+) uses (?=\w)/g)].map((m) => m[1]!).filter((n) => sizes.includes(n)).map((n) => boxId("size", n));
  if (loop.length) return last && loop.includes(last) ? last : loop[0];
  const own = /^(size|setting) "?([^":]+)"?:/.exec(text);
  if (own) return own[1] === "size" ? boxId("size", own[2]!) : boxId("param", params.find((p) => p.label === own[2] || p.name === own[2])?.name ?? own[2]!);
  if (last) return last;
  const named = params.filter((p) => text.includes(`"${p.label}"`) || text.startsWith(`${p.label} `)), changed = Object.keys(draft);
  const one = named.find((p) => changed.includes(p.name))?.name ?? named[0]?.name ?? (changed.length === 1 ? changed[0] : undefined);
  return one && boxId("param", one);
}
