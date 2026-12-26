// What a setting and a named size take, show and refuse, for both screens (moved out of params.tsx and sizes.tsx in step S4,
// piece B2). A panel only shows these and calls them, so the two screens can never make two different designs. Below that, for
// the new screen: what was typed and not taken, kept until it is put right.
import { type Design, Refusal } from "@gerarden-cad/core/design";
import { deleteSize, notItself, renameSize, sizeRows, type NamedSize } from "@gerarden-cad/core/sizes";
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

/** Who a named size is, whatever it is called now: Undo and Redo bring back the very same sizes, so each keeps its own. */
interface Who { id: string; names: string[] }
const who = new WeakMap<object, Who>();
const whoIs = (s: NamedSize): Who => { if (!who.has(s)) who.set(s, { id: Math.random().toString(36).slice(2), names: [s.name] }); return who.get(s)!; }; // CAD: letters and digits of a random name; a page that is not https has no randomUUID
/** The sizes of a changed design are the ones they were, place by place. */
function same(from: Design, to: Design): Design {
  to.sizes?.forEach((s, i) => { const w = whoIs(from.sizes![i]!); who.set(s, w); if (w.names.at(-1) !== s.name) w.names = [...w.names.filter((n) => n !== s.name), s.name]; });
  return to;
}
export function withSize(design: Design, name: string, patch: Partial<NamedSize>): Design {
  notItself(name, patch.value);
  return same(design, { ...design, sizes: (design.sizes ?? []).map((s) => (s.name === name ? { ...s, ...patch } : s)) });
}
export function withNewSize(design: Design): Design {
  const sizes = design.sizes ?? [];
  let n = sizes.length + 1;
  while (sizes.some((s) => s.name.toLowerCase() === `size${n}`)) n++;
  const added = { name: `size${n}`, value: 0 };
  whoIs(added); // a new one, also when an old one had this name
  return { ...design, sizes: [...sizes, added] };
}
export const renamed = (design: Design, from: string, to: string): Design => (to.trim() === from ? design : same(design, renameSize(design, from, to.trim())));
const wordOf = (name: string) => new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`, "gi");
/** The same while another size is not right yet (the new screen): the core works no name out then, so the formulas wait aside and get the new name after. */
export function renamedMeanwhile(design: Design, from: string, to: string): Design {
  if (!sizeRows(design).error) return renamed(design, from, to);
  const sizes = design.sizes ?? [], out = renamed({ ...design, sizes: sizes.map((s) => (typeof s.value === "string" ? { ...s, value: 1 } : s)) }, from, to);
  return same(design, { ...out, sizes: out.sizes!.map((s, i) => { const { value } = sizes[i]!; return typeof value === "string" ? { ...s, value: value.replace(wordOf(from), () => to.trim()) } : s; }) });
}
export const withoutSize = deleteSize;
/** What is said when a change of the named sizes is refused. */
export const sizeRefusal = (e: unknown): string => (e instanceof Refusal ? e.message : `Not changed: ${(e as Error).message}`);

// ---- What was typed and not taken (the new screen). A box is known by what it holds: "param:L", or "size:", "name:" and "note:" with who the size is.
/** The text in a box as it was typed, whether it was refused, and which sizes the names in it meant. */
interface Held { text: string; refused?: boolean; uses?: Record<string, Who>; of?: Who }
export interface Unread { text: string; refused?: boolean | undefined }
export const boxId = (kind: "param" | "size" | "name" | "note", key: string) => `${kind}:${key}`;
const keyIn = (id: string) => id.slice(id.indexOf(":") + 1);

const AT = "ivaldi.typed.";
const here = new Map<string, Record<string, Held>>(), names = new WeakMap<object, string>();
const keyOf = (base: object) => { if (!names.has(base)) names.set(base, AT + canonicalDesign(base)); return names.get(base)!; };
/** What was typed on this design and not taken, also before the page was closed. Another design, or version, has its own. */
function heldOf(base: object): Record<string, Held> {
  const key = keyOf(base);
  if (!here.has(key)) {
    const seen = new Map<string, Who>(), read = (w: Partial<Who> | undefined) => { if (typeof w?.id !== "string" || !Array.isArray(w.names)) return undefined; if (!seen.has(w.id)) seen.set(w.id, { id: w.id, names: w.names.map(String) }); return seen.get(w.id); };
    let was: unknown;
    try { was = JSON.parse(localStorage.getItem(key) ?? "{}"); } catch { /* nothing kept, or not ours to read */ }
    here.set(key, Object.fromEntries(Object.entries((was ?? {}) as Record<string, Partial<Held> | null>).flatMap(([id, u]) => {
      const of = read(u?.of), uses = Object.entries(u?.uses ?? {}).flatMap(([n, w]) => { const it = read(w); return it ? [[n, it] as const] : []; });
      return typeof u?.text === "string" && (of || id.startsWith("param:")) ? [[id, { text: u.text, refused: u.refused === true, uses: Object.fromEntries(uses), ...(of ? { of } : {}) }]] : [];
    })));
  }
  return here.get(key)!;
}

export interface Open { base?: object | undefined; shownDesign?: unknown; info?: TemplateInfo | undefined }
const sizesIn = (design: unknown) => (design as Design | undefined)?.sizes ?? [];
/** Who each named size of the open design is. After the page is opened again a size is known by a name it had. */
export function whoAre({ base, shownDesign }: Open): Who[] {
  const sizes = sizesIn(shownDesign), known = base ? Object.values(heldOf(base)).flatMap((h) => [...(h.of ? [h.of] : []), ...Object.values(h.uses ?? {})]) : [];
  for (const s of sizes) {
    if (who.has(s)) continue;
    const free = known.filter((w) => !sizes.some((x) => who.get(x) === w)), it = free.find((w) => w.names.at(-1) === s.name) ?? free.find((w) => w.names.includes(s.name));
    if (it) who.set(s, it);
  }
  return sizes.map(whoIs);
}
/** The boxes of the open design that hold something not taken, with the names in them as they are now. One of a named size that is not there now, as after an undo, waits unseen. */
export function unreadOf(open: Open): Record<string, Unread> {
  if (!open.base) return {};
  const sizes = sizesIn(open.shownDesign), are = whoAre(open), nameOf = (w: Who | undefined) => sizes[are.findIndex((x) => x.id === w?.id)]?.name;
  return Object.fromEntries(Object.entries(heldOf(open.base)).filter(([, h]) => !h.of || nameOf(h.of)).map(([id, h]) =>
    [id, { refused: h.refused, text: h.text.replace(WORDS, (n) => { const w = h.uses?.[n.toLowerCase()], to = nameOf(w); return to && to.toLowerCase() !== n.toLowerCase() ? to : n; }) }]));
}
const WORDS = /[A-Za-z0-9_]+/g;
/** Keeps what a box holds, or lets it go. shortcut: two pages open on one design keep the text of the last one that typed; upgrade when people work that way. */
export function holdText(open: Open, id: string, held: Unread | undefined): void {
  if (!open.base) return;
  const key = keyOf(open.base), next = { ...heldOf(open.base) }, sizes = sizesIn(open.shownDesign), are = whoAre(open), words = new Set(held?.text.toLowerCase().match(WORDS));
  delete next[id];
  const of = id.startsWith("param:") ? undefined : are.find((w) => w.id === keyIn(id)), formula = /^(param|size):/.test(id);
  if (held) next[id] = { ...held, uses: Object.fromEntries(sizes.flatMap((s, i) => (formula && words.has(s.name.toLowerCase()) ? [[s.name.toLowerCase(), are[i]!]] : []))), ...(of ? { of } : {}) };
  here.set(key, next);
  try { if (Object.keys(next).length) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key); } catch { /* it holds until the page closes */ }
}

/** What a box would change, or why it cannot. The words are made when they are shown, so they name every size as it is called now. */
export function tried(open: Open, now: Now, id: string, text: string): { draft?: Draft | undefined; design?: Design; why?: string } {
  const params = open.info?.params ?? [], design = open.shownDesign as Design, param = id.startsWith("param:");
  try {
    if (param) {
      const p = params.find((x) => x.name === keyIn(id));
      return p ? { draft: text === shownSetting(p, settingNow(p, now)) ? undefined : withSetting(p, typedSetting(p, text), now) } : {};
    }
    const r = sizesIn(design)[whoAre(open).findIndex((w) => w.id === keyIn(id))]!;
    if (id.startsWith("name:")) return { design: renamedMeanwhile(design, r.name, text) };
    if (id.startsWith("note:")) return text === (r.note ?? "") ? {} : { design: withSize(design, r.name, { note: text }) };
    return text.trim() && text !== shownSize(r.value) ? { design: withSize(design, r.name, { value: typedValue(text, r.value) }) } : {};
  } catch (e) { return { why: param || id.startsWith("size:") ? settingWords((e as Error).message, params) : sizeRefusal(e) }; }
}

/** A box in the words of the screen. */
export const boxWords = (id: string, open: Open): string => {
  const key = keyIn(id), name = sizesIn(open.shownDesign)[whoAre(open).findIndex((w) => w.id === key)]?.name ?? key;
  return id.startsWith("param:") ? open.info?.params.find((p) => p.name === key)?.label ?? key : id.startsWith("name:") ? `the name of ${name}` : id.startsWith("note:") ? `the note on ${name}` : name;
};
/** The boxes that hold something not taken, by their names. */
export const unread = (open: Open): { id: string; box: string; text: string }[] => Object.entries(unreadOf(open)).map(([id, { text }]) => ({ id, box: boxWords(id, open), text }));
const heldWords = (all: ReturnType<typeof unread>) => `Save waits: ${all.map((u) => `${u.box} holds "${u.text}"`).join(", ")}, not taken yet.`;
/** Why Save waits, by the names of the boxes: what they hold, or what the piece cannot be built with. */
export const saveWaits = (open: Open & { refused?: string; draft: Draft }): string => {
  const all = unread(open);
  if (all.length) return `${heldWords(all)} Put ${all.length === 1 ? "it" : "them"} right under Sizes.`;
  if (!open.refused) return "";
  const id = blamed(open, open.refused), words = settingWords(open.refused, open.info?.params ?? []);
  return `Save waits: ${id ? `${boxWords(id, open)} cannot be built. ` : ""}${words}${id ? " Put it right under Sizes." : ""}`;
};
/** The same on the old screen, where such a box shows what the design has: the first one it names can be dropped there. */
export const oldSaveWaits = (open: Open): { words: string; first: string; drop: () => void } | undefined => {
  const all = unread(open), first = all[0];
  return first && { words: heldWords(all.slice(0, 1)), first: first.box, drop: () => holdText(open, first.id, undefined) };
};

// The box that was changed last, and the refusal that was put to a box: it stays there while the same words stand.
let blame: { of?: object | undefined; last?: string | undefined; text?: string; id?: string | undefined } = {};
const blameOf = (base: object | undefined) => (blame.of === base ? blame : (blame = { of: base }));
export const changedLast = (base: object | undefined, id: string): void => { blameOf(base).last = id; };
/** The box a refusal of the whole piece belongs to. */
export function blamed(open: Open & { draft: Draft }, raw: string): string | undefined {
  const b = blameOf(open.base);
  if (b.text !== raw) Object.assign(b, { text: raw, id: refusedBox(raw, b.last, open) });
  return b.id;
}
/** The refusal is gone, so the same words later are a new one. */
export const unblame = (base: object | undefined): void => { delete blameOf(base).text; };

/** A refusal in the names on the boxes, the few that name a setting by its code without quotes too. */
export const settingWords = (text: string, params: readonly ParamInfo[]): string =>
  plainNames(text.replace(/^(\w+)=/, (all, n: string) => (params.some((p) => p.name === n) ? `${params.find((p) => p.name === n)!.label}: ` : all)).replace(/\bsetting (\w+)/g, (all, n: string) => (params.some((p) => p.name === n) ? `setting "${n}"` : all)), params);
/** The box a refusal of the whole piece belongs to: the size it names, else the one changed last, else the only setting it names or that was changed. */
function refusedBox(text: string, last: string | undefined, open: Open & { draft: Draft }): string | undefined {
  const params = open.info?.params ?? [], sizes = sizesIn(open.shownDesign), are = whoAre(open), sizeBox = (n: string) => { const i = sizes.findIndex((s) => s.name === n); return i < 0 ? undefined : boxId("size", are[i]!.id); };
  const loop = [...text.matchAll(/\b(\w+) uses (?=\w)/g)].map((m) => sizeBox(m[1]!)).filter((id) => id !== undefined);
  if (loop.length) return last && loop.includes(last) ? last : loop[0];
  const own = /^(size|setting) "?([^":]+)"?:/.exec(text);
  if (own) return own[1] === "size" ? sizeBox(own[2]!) : boxId("param", params.find((p) => p.label === own[2] || p.name === own[2])?.name ?? own[2]!);
  if (last) return last;
  const named = params.filter((p) => text.includes(`"${p.label}"`) || text.startsWith(`${p.label} `)), changed = Object.keys(open.draft);
  const one = named.find((p) => changed.includes(p.name))?.name ?? named[0]?.name ?? (changed.length === 1 ? changed[0] : undefined);
  return one && boxId("param", one);
}
