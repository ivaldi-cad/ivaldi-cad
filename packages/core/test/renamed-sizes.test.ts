// Step 2.34a: a rename is told only when it is certain. Random edits of the named sizes, each with the truth known, made as
// the program makes them: a new size goes at the end, a rename keeps its place, one in use is not deleted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, type Design } from "../src/design.ts";
import { deleteSize, renamedSizes, renameSize, resolveSizes, type NamedSize } from "../src/sizes.ts";

const NAMES = ["gap", "rail", "span", "leg", "top", "lip"], VALUES = [2, 4, 8];
const design = (sizes: NamedSize[], w: (string | number)[]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], sizes,
  drawn: w.map((x, i) => ({ kind: "plate", name: `P${i}`, stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: x, h: 6 })) }) as unknown as Design;

/** One design, a few edits, and which size each one really is afterwards: old name to new name. */
function edited(rnd: () => number): { a: Design; b: Design; truth: Map<string, string>; steps: string[] } {
  const pick = <T>(l: readonly T[]) => l[Math.floor(rnd() * l.length)]!;
  const first = NAMES.toSorted(() => rnd() - 0.5).slice(0, 1 + Math.floor(rnd() * 4));
  const formula = (names: string[]) => (names.length && rnd() < 0.85 ? (rnd() < 0.7 ? pick(names) : `${pick(names)} + ${pick(names)}`) : 10);
  const a = design(first.map((name, i) => ({ name, value: i && rnd() < 0.2 ? `${first[0]} * 2` : pick(VALUES) })), Array.from({ length: Math.floor(rnd() * 4) }, () => formula(first)));
  let b = structuredClone(a);
  const truth = new Map(first.map((n) => [n, n])), steps: string[] = [];
  const names = () => b.sizes!.map((s) => s.name), free = () => pick(NAMES.filter((n) => !names().includes(n)));
  const point = (from: string, to: string) => { b = { ...b, drawn: b.drawn!.map((d) => ({ ...d, w: typeof (d as { w: unknown }).w === "string" ? String((d as { w: unknown }).w).replaceAll(from, to) : (d as { w: unknown }).w })) as Design["drawn"] }; };
  const drop = (n: string) => { b = deleteSize(b, n); for (const [k, v] of truth) if (v === n) truth.delete(k); };
  const add = (value: number) => { const n = free(); b = { ...b, sizes: [...b.sizes!, { name: n, value }] }; return n; };
  const edits: Record<string, () => void> = {
    delete: () => { const n = pick(names()), other = names().find((x) => x !== n); if (other && rnd() < 0.5) point(n, other); drop(n); },
    rename: () => { const n = pick(names()), to = free(); b = renameSize(b, n, to); for (const [k, v] of truth) if (v === n) truth.set(k, to); },
    add: () => { add(pick(VALUES)); },
    value: () => { const n = pick(names()), value = pick(VALUES); b = { ...b, sizes: b.sizes!.map((s) => (s.name === n ? { ...s, value } : s)) }; },
    use: () => { if (!b.drawn!.length) return; const i = Math.floor(rnd() * b.drawn!.length), w = formula(names()); b = { ...b, drawn: b.drawn!.map((d, j) => (j === i ? { ...d, w } : d)) as Design["drawn"] }; },
    swap: () => { const x = pick(names()), y = pick(names()); if (x === y) return; b = renameSize(renameSize(renameSize(b, x, "aside"), y, x), "aside", y); for (const [k, v] of truth) truth.set(k, v === x ? y : v === y ? x : v); },
    replace: () => { const n = pick(names()), to = add(pick(VALUES)); point(n, to); drop(n); },
  };
  for (let i = 1 + Math.floor(rnd() * 5); i > 0 && b.sizes!.length && b.sizes!.length < NAMES.length - 1; i--) {
    const what = pick(Object.keys(edits)), before = b, was = new Map(truth);
    try { edits[what]!(); resolveSizes(b); steps.push(what); } catch { b = before; truth.clear(); was.forEach((v, k) => truth.set(k, v)); } // refused, as the program does
  }
  return { a, b, truth, steps };
}

function sweep(count: number, seed: number) {
  let s = seed;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = { designs: 0, renames: 0, told: 0, wrong: [] as string[] };
  for (let i = 0; i < count; i++) {
    const { a, b, truth, steps } = edited(rnd), told = renamedSizes(a, b);
    out.designs++;
    out.renames += [...truth].filter(([k, v]) => k !== v).length;
    out.told += told.length;
    const say = (d: Design) => JSON.stringify([d.sizes!.map((x) => `${x.name}=${x.value}`), d.drawn!.map((x) => (x as { w: unknown }).w)]);
    for (const [from, to] of told) if (truth.get(from) !== to) out.wrong.push(`${from} -> ${to}: ${say(a)} ${say(b)} by ${steps.join(", ")}`);
  }
  return out;
}

test("20,000 random edits of the named sizes: no rename is told that was none, and real ones still are (step 2.34a)", () => {
  const r = sweep(20_000, 1);
  assert.deepEqual([r.wrong.length, r.wrong.slice(0, 5)], [0, []]);
  assert.ok(r.told > 150, `${r.told} told of ${r.renames}`);
});
