// Named sizes and formulas (WORKLIST D5, docs/superpowers/specs/2026-12-13-sizes-timeline-design.md, plans 1).
// The design file keeps what was typed; resolveSizes gives the design every size box as a number, so templates,
// checkDrawn and every output see numbers only. Our own small reader: no eval, no library.
import type { Design } from "./design.ts";
import type { DrawnStep } from "./drawn.ts";
import { Refusal } from "./refusal.ts";

export interface NamedSize { name: string; value: number | string; note?: string }

const NAME = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const IDENT = /[A-Za-z][A-Za-z0-9_]*/g;
const MIXED = String.raw`\d+\/\d+|\d+(?:\.\d+)?(?:\s+\d+\/\d+)?`;
const FEET = new RegExp(String.raw`^(\d+(?:\.\d+)?)'(?:\s*(${MIXED})"?)?`);
const INCHES = new RegExp(String.raw`^(${MIXED})"?`);

/** Every name a formula uses, as typed. */
export const formulaNames = (text: string): string[] => [...new Set(text.match(IDENT) ?? [])];

function mixed(s: string, text: string): number {
  const [w, f] = s.trim().split(/\s+/);
  const frac = (x: string) => { const [n, d] = x.split("/").map(Number) as [number, number]; if (d === 0) throw new Refusal(`The formula "${text}" divides by zero.`); return n / d; };
  return w!.includes("/") ? frac(w!) : Number(w) + (f ? frac(f) : 0);
}

/**
 * Works out a formula in inches: numbers (2, 0.75, 3/4, 1 1/2, each with an optional inch mark), feet (6' or 6' 8"),
 * names (any case, looked up in `names`, keys lower case), + - * /, brackets and a leading minus. Throws a Refusal.
 */
export function evalFormula(text: string, names: Readonly<Record<string, number>>): number {
  let i = 0;
  const skip = () => { while (text[i] === " ") i++; };
  const stuck = (want: string): never => {
    const seen = text.slice(0, i).trim();
    throw new Refusal(`${seen ? `After "${seen}"` : "At the start"}, ${want} was expected in "${text}".`.replace(/^After/, "after").replace(/^At/, "at"));
  };
  const number = (): number | undefined => {
    const r = text.slice(i);
    const f = FEET.exec(r);
    if (f) { i += f[0].length; return Number(f[1]) * 12 + (f[2] ? mixed(f[2], text) : 0); }
    const m = INCHES.exec(r);
    if (!m) return undefined;
    const after = r.slice(m[0].length);
    const trap = /^\d+$/.test(m[1]!) && /^-(\d+)\/(\d+)/.exec(after);
    if (trap) {
      const a = Number(m[1]), n = Number(trap[1]), d = Number(trap[2]);
      throw new Refusal(`Did you mean ${a} ${n}/${d} (${a + n / d}) or ${a} - ${n}/${d} (${a - n / d})? Write it with a space.`);
    }
    i += m[0].length;
    return mixed(m[1]!, text);
  };
  function primary(): number {
    skip();
    if (text[i] === "(") {
      i++;
      const v = expr();
      skip();
      if (text[i] !== ")") stuck("a closing bracket");
      i++;
      return v;
    }
    const n = number();
    if (n !== undefined) return n;
    const id = /^[A-Za-z][A-Za-z0-9_]*/.exec(text.slice(i));
    if (!id) return stuck("a number or a name");
    i += id[0].length;
    const v = names[id[0].toLowerCase()];
    if (v === undefined) throw new Refusal(`"${id[0]}" is not a named size or a setting.`);
    return v;
  }
  function unary(): number {
    skip();
    if (text[i] === "-") { i++; return -unary(); }
    return primary();
  }
  function term(): number {
    let v = unary();
    for (skip(); text[i] === "*" || text[i] === "/"; skip()) {
      const op = text[i++];
      const x = unary();
      if (op === "/" && x === 0) throw new Refusal(`The formula "${text}" divides by zero.`);
      v = op === "*" ? v * x : v / x;
    }
    return v;
  }
  function expr(): number {
    let v = term();
    for (skip(); text[i] === "+" || text[i] === "-"; skip()) v = text[i++] === "+" ? v + term() : v - term();
    return v;
  }
  if (text.trim() === "") throw new Refusal("A size box is empty: type a number, a fraction or a formula.");
  const v = expr();
  skip();
  if (i < text.length) stuck("an operator or the end");
  return v;
}

export interface Resolved {
  /** The design with every size box a number; the same object when nothing needed working out. */
  design: Design;
  /** What each named size comes to, in inches. */
  values: Record<string, number>;
  /** For each named size, where it is used (a size's own formula reads "size top_w"; a box reads "Plate w"). */
  usedBy: Record<string, string[]>;
  /** Why a switched off flange could not be switched on: its sizes are counted as used, and one that is no good refuses nothing. */
  off: string[];
}

type Visit = (v: unknown, where: string) => unknown;

/** Every size box of the drawn steps, also of one that is switched off, in one place: a later kind adds its fields here. */
function mapDrawn(steps: readonly DrawnStep[], f: Visit): DrawnStep[] {
  return steps.map((s) => {
    const o = { ...(s as unknown as Record<string, unknown>) };
    const nm = String(o.name);
    const one = (t: Record<string, unknown>, k: string, label: string) => { if (k in t) t[k] = f(t[k], `${label} ${k}`); };
    const vec = (t: Record<string, unknown>, k: string, label: string) => {
      if (Array.isArray(t[k])) t[k] = (t[k] as unknown[]).map((x) => f(x, `${label} ${k}`));
    };
    const list = (k: string, fields: string[]) => {
      if (!Array.isArray(o[k])) return;
      o[k] = (o[k] as Record<string, unknown>[]).map((it, n) => {
        const c = { ...it };
        for (const fld of fields) one(c, fld, `${nm} ${k.replace(/s$/, "")} ${n + 1}`);
        return c;
      });
    };
    // How far in from the sides of its face a plate or a sketch stands (step 2.9g).
    if ((o.kind === "plate" || o.kind === "sketch") && typeof o.on === "object" && o.on) o.on = Object.fromEntries(Object.entries(o.on).map(([k, v]) => {
      if (typeof v !== "object" || !v) return [k, v];
      const c = { ...v } as Record<string, unknown>;
      one(c, "in", `${nm} ${k}`);
      return [k, c];
    }));
    if (o.kind === "member") { vec(o, "from", nm); vec(o, "to", nm); }
    else if (o.kind === "plate" && !("sketch" in o)) {
      for (const k of ["w", "h", "r", "chamfer"]) one(o, k, nm);
      vec(o, "at", nm);
      list("holes", ["x", "y", "d"]);
      list("slots", ["x", "y", "w", "h", "r"]);
      list("notches", ["at", "w", "depth"]);
      list("shape", ["x", "y", "r"]);
    }
    else if (o.kind === "extrude") one(o, "distance", nm);
    else if (o.kind === "revolve") one(o, "angle", nm);
    else if (o.kind === "hole") {
      if (o.depth !== "through") one(o, "depth", nm); // the word for all the way, not a name
      for (const top of ["counterbore", "countersink"]) {
        if (typeof o[top] !== "object" || !o[top]) continue;
        const c = { ...o[top] } as Record<string, unknown>;
        for (const k of ["d", "depth", "angle"]) one(c, k, `${nm} ${top}`);
        o[top] = c;
      }
    }
    else if (o.kind === "fillet") one(o, "r", nm);
    else if (o.kind === "chamfer") one(o, "d", nm);
    else if (o.kind === "shell") one(o, "thickness", nm);
    else if (o.kind === "flange") {
      for (const k of ["height", "angle", "from", "to"]) one(o, k, nm);
      list("holes", ["x", "y", "d"]);
      list("slots", ["x", "y", "w", "h", "r"]);
    }
    return o as unknown as DrawnStep;
  });
}

const usesItself = (name: string) => new Refusal(`${name} uses itself in its own formula, so it has no value.`);
/** Refuses a value for a named size that has the size's own name in it: no change of another size can put that right. */
export function notItself(name: string, value: unknown): void {
  if (typeof value === "string" && formulaNames(value).some((n) => n.toLowerCase() === name.toLowerCase())) throw usesItself(name);
}

/** Checks the named sizes list and works every size box out. Throws a Refusal in plain words. */
export function resolveSizes(design: Design): Resolved {
  const sizes = design.sizes ?? [];
  if (!Array.isArray(sizes)) throw new Refusal(`"sizes" must be a list of named sizes.`);
  const byName = new Map<string, NamedSize>();
  const settings = new Map<string, number>();
  for (const [k, v] of Object.entries(design.params)) if (typeof v === "number" && Number.isFinite(v)) settings.set(k.toLowerCase(), v);
  for (const s of sizes) {
    if (typeof s !== "object" || s === null || typeof s.name !== "string" || !NAME.test(s.name)) {
      throw new Refusal(`A named size needs a name of letters, digits and underscores, starting with a letter, 32 characters at most: ${JSON.stringify((s as { name?: unknown } | null)?.name)}.`);
    }
    if (typeof s.value === "number" ? !Number.isFinite(s.value) : typeof s.value !== "string") throw new Refusal(`The named size "${s.name}" must be a number or a formula.`);
    const k = s.name.toLowerCase();
    if (byName.has(k)) throw new Refusal(`The name "${s.name}" is used twice; a name may be used once, in any case.`);
    if (settings.has(k) || Object.hasOwn(design.params, s.name)) throw new Refusal(`"${s.name}" is a setting of the template already, so it cannot be a named size too.`);
    byName.set(k, s);
  }
  const values: Record<string, number> = {};
  const usedBy: Record<string, string[]> = Object.fromEntries(sizes.map((s) => [s.name, [] as string[]]));
  const stack: string[] = [];
  const valueOf = (s: NamedSize): number => {
    if (Object.hasOwn(values, s.name)) return values[s.name]!;
    if (typeof s.value === "number") return (values[s.name] = s.value);
    const at = stack.indexOf(s.name);
    if (at >= 0) {
      const loop = stack.slice(at);
      if (loop.length === 1) throw usesItself(s.name);
      const says = loop.map((n, j) => `${n} uses ${loop[(j + 1) % loop.length]}`);
      throw new Refusal(`${loop.length === 2 ? `${says[0]}, and ${says[1]}, so neither` : `${says.slice(0, -1).join(", ")}, and ${says.at(-1)}, so none of them`} has a value.`);
    }
    stack.push(s.name);
    const v = work(s.value, `size ${s.name}`);
    stack.pop();
    return (values[s.name] = v);
  };
  const work = (text: string, where: string): number => {
    const scope: Record<string, number> = Object.fromEntries(settings);
    for (const n of formulaNames(text)) {
      const k = n.toLowerCase();
      const s = byName.get(k);
      if (s) { if (!usedBy[s.name]!.includes(where)) usedBy[s.name]!.push(where); scope[k] = valueOf(s); }
      else if (!settings.has(k)) throw new Refusal(`${where}: "${n}" is not a named size or a setting. The named sizes are ${sizes.map((x) => x.name).join(", ") || "none yet"}.`);
    }
    try { return evalFormula(text, scope); }
    catch (e) { throw e instanceof Refusal ? new Refusal(`${where}: ${e.message}`) : e; }
  };
  for (const s of sizes) valueOf(s);
  let changed = false;
  const off: string[] = [];
  const numbers = design.drawn && Array.isArray(design.drawn) ? design.drawn.flatMap((step) => mapDrawn([step], (v, where) => {
    if (typeof v !== "string") return v;
    if (step.kind !== "flange" || step.off !== true) { changed = true; return work(v, where); }
    // A switched off flange keeps what was typed, and holds its sizes for when it is switched on again.
    for (const n of formulaNames(v)) {
      const users = usedBy[byName.get(n.toLowerCase())?.name ?? ""];
      if (users && !users.includes(where)) users.push(where);
    }
    try { work(v, where); } catch (e) { if (!(e instanceof Refusal)) throw e; off.push(e.message); }
    return v;
  })) : undefined;
  // A template setting typed as a formula: text made only of named sizes, numbers and operators. Any other text (a
  // choice such as "queen") stays as it is. shortcut: a plain number typed as text stays text, the app sends numbers.
  let params = design.params;
  for (const [k, v] of Object.entries(design.params)) {
    if (typeof v !== "string") continue;
    const names = formulaNames(v);
    if (names.length ? !names.every((n) => byName.has(n.toLowerCase())) : !/[-+*/()'"]/.test(v) || !/\d/.test(v)) continue;
    if (params === design.params) params = { ...params };
    params[k] = work(v, `setting ${k}`);
  }
  return { design: changed || params !== design.params ? { ...design, params, ...(numbers ? { drawn: numbers } : {}) } : design, values, usedBy, off };
}

/** Gives named sizes other names, [old, new], in the sizes and in every formula of the template's settings and the drawn size boxes. */
export function withNames(design: Design, names: readonly (readonly [string, string])[]): Design {
  const to = new Map(names.map(([from, name]) => [from.toLowerCase(), name]));
  const fix = (v: unknown) => (typeof v === "string" ? v.replace(/[A-Za-z0-9_]+/g, (n) => to.get(n.toLowerCase()) ?? n) : v);
  // A setting is a formula only when every name in it is a size (resolveSizes); any other text is a choice, left as typed.
  const sizeNames = new Set(design.sizes?.map((s) => s.name.toLowerCase()));
  const setting = (v: unknown) => (typeof v === "string" && formulaNames(v).every((n) => sizeNames.has(n.toLowerCase())) ? fix(v) : v);
  return {
    ...design,
    params: Object.fromEntries(Object.entries(design.params).map(([k, v]) => [k, setting(v)])),
    sizes: design.sizes?.map((s) => ({ ...s, name: to.get(s.name.toLowerCase()) ?? s.name, value: fix(s.value) as string | number })),
    ...(Array.isArray(design.drawn) ? { drawn: mapDrawn(design.drawn, fix) } : {}),
  };
}

/** Renames a named size and every formula that uses it, in one change. */
export function renameSize(design: Design, from: string, to: string): Design {
  resolveSizes(design); // the names are checked before one goes into a pattern
  const found = design.sizes?.find((s) => s.name.toLowerCase() === from.toLowerCase());
  if (!found) throw new Refusal(`There is no named size "${from}".`);
  if (to.toLowerCase() === "through") throw new Refusal(`"through" is the word for a hole that goes all the way, so it cannot be the new name of a size.`); // a depth of that name would turn into it
  const out = withNames(design, [[found.name, to]]);
  resolveSizes(out); // refuses a bad or repeated name before anything is kept
  return out;
}

/** Every box that can hold a formula, by where it is. */
function boxes(design: Design): [string, unknown][] {
  const out: [string, unknown][] = [];
  const add = (v: unknown, where: string) => { out.push([where, v]); return v; };
  for (const s of design.sizes ?? []) add(s.value, `size ${s.name}`);
  for (const [k, v] of Object.entries(design.params)) add(v, `setting ${k}`);
  if (Array.isArray(design.drawn)) mapDrawn(design.drawn, add);
  const seen = new Map<string, number>(); // x, y and z of one place have one label
  return out.map(([where, v]) => { const n = seen.get(where) ?? 0; seen.set(where, n + 1); return [`${where} #${n}`, v]; });
}

/**
 * The named sizes that were certainly renamed from design a to design b, as [old, new]. A new size goes at the end of the
 * list and a rename keeps its place, so a gone one and a new one belong together only between the same neighbours. Then
 * the value must be the same, and the boxes that are in both must use the new name exactly where they used the old one,
 * at least one of them, and a size that kept its name after them must hold in the same two ways: the last ones of a list
 * can be new. Anything else can as well be another size. What nobody can see: every size made again by hand, moved over
 * and deleted, until the file is the one a rename gives.
 */
export function renamedSizes(a: Design, b: Design): [string, string][] {
  const was = a.sizes ?? [], now = b.sizes ?? [], key = (s: NamedSize) => s.name.toLowerCase();
  const inA = new Map(was.map((s) => [key(s), s.name])), inB = new Set(now.map(key));
  const letters = now.flatMap((s): [string, string][] => { const old = inA.get(key(s)); return old !== undefined && old !== s.name ? [[old, s.name]] : []; });
  const stayed = (list: NamedSize[], other: { has(k: string): boolean }) => list.map(key).filter((k) => other.has(k)).join();
  if (stayed(was, inB) !== stayed(now, inA)) return letters;
  const between = (list: NamedSize[], other: { has(k: string): boolean }) => list.reduce<NamedSize[][]>((runs, s) => { if (other.has(key(s))) runs.push([]); else runs.at(-1)!.push(s); return runs; }, [[]]);
  const gone = between(was, inB), came = between(now, inA);
  const pairs = gone.flatMap((run, i) => (run.length === came[i]!.length ? run.map((from, j) => ({ from, to: came[i]![j]! })) : []));
  if (!pairs.length) return letters;
  const told = withNames(a, [...letters, ...pairs.map(({ from, to }) => [from.name, to.name] as const)]);
  const names = (v: unknown, k: string) => typeof v === "string" && formulaNames(v).some((n) => n.toLowerCase() === k);
  const old = boxes(a), then = new Map(boxes(b)), both = boxes(told).flatMap(([where, v], i) => (then.has(where) ? [{ was: old[i]![1], told: v, now: then.get(where) }] : []));
  /** The value is the same, and what uses the one is what uses the other. */
  const isOne = (from: NamedSize, to: NamedSize) => {
    const users = both.filter((x) => names(x.was, key(from)) || names(x.now, key(to)));
    return told.sizes![was.indexOf(from)]!.value === to.value && users.length > 0 && users.every((x) => x.told === x.now);
  };
  const lastSure = was.findLastIndex((s) => inB.has(key(s)) && isOne(s, now.find((x) => key(x) === key(s))!));
  return [...letters, ...pairs.filter(({ from, to }) => was.indexOf(from) < lastSure && isOne(from, to)).map(({ from, to }): [string, string] => [from.name, to.name])];
}

/** Deletes a named size nothing uses; refuses one in use, listing what uses it. */
export function deleteSize(design: Design, name: string): Design {
  const found = design.sizes?.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (!found) throw new Refusal(`There is no named size "${name}".`);
  const users = resolveSizes(design).usedBy[found.name]!;
  if (users.length) throw new Refusal(`${found.name} is used by ${users.join(", ")}; change those first.`);
  return { ...design, sizes: design.sizes!.filter((s) => s !== found) };
}

/** What the Sizes table shows: one row per named size. `error` says why there are no values when the list cannot be worked out, `off` is as in Resolved. */
export function sizeRows(design: Design): { rows: { name: string; value: number | string; note?: string; comes?: number; usedBy: string[] }[]; error?: string; off?: string[] } {
  const list = design.sizes ?? [];
  try {
    const r = resolveSizes(design);
    return { rows: list.map((s) => ({ ...s, comes: r.values[s.name]!, usedBy: r.usedBy[s.name]! })), ...(r.off.length ? { off: r.off } : {}) };
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    return { rows: list.map((s) => ({ ...s, usedBy: [] })), error: e.message };
  }
}

/** A size box's text as the file keeps it: a plain number or fraction becomes its number, a formula stays as typed. */
export function readSizeText(text: string): number | string {
  const t = text.trim();
  if (t === "") throw new Refusal("A size box is empty: type a number, a fraction or a formula.");
  return /^-?(\d+(\.\d+)?(\s+\d+\/\d+)?|\d+\/\d+|\.\d+)"?$/.test(t) ? evalFormula(t, {}) : t;
}
