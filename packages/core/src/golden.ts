// Comparing a rebuilt design with a golden (HANDOFF 8.1, 8.2). A golden
// geometry file is one row per Fusion body; written rules per golden turn
// bodies into parts before anything is compared.
import { worldBox, type Box, type Part, type ItemPart } from "./part.ts";

export interface GoldenRow { name: string; comp: string; bb: number[] }
export interface GoldenRules {
  /** Bodies named "<x> (flange) <y>" and "<x> (leg) <y>" are one angle "<x> <y>". */
  mergeAngleBodies: boolean;
  /** Strip Fusion copy suffixes like " (1)". */
  stripCopySuffix: boolean;
  /** Names (after the rules above) of placeholder bodies to drop. */
  drop: string[];
  /** Body names to read as another (a label suffix a Fusion fix script added, like " (center)"); applied after the copy suffix is stripped. */
  rename?: Record<string, string>;
  /** Added to every golden box to move it onto our datum. */
  translate: [number, number, number];
}
export interface GoldenPart { name: string; box: Box }

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

export function goldenParts(rows: GoldenRow[], rules: GoldenRules): GoldenPart[] {
  const t = rules.translate;
  let list = rows.map((r) => {
    if (r.bb.length !== 6) throw new Error(`${r.name}: bounding box needs 6 numbers`);
    const b = r.bb;
    const box: Box = [b[0]! + t[0], b[1]! + t[0], b[2]! + t[1], b[3]! + t[1], b[4]! + t[2], b[5]! + t[2]];
    let name = r.name;
    if (rules.stripCopySuffix) name = name.replace(/ \(\d+\)$/, "");
    name = rules.rename?.[name] ?? name;
    return { name, box, angleKey: rules.mergeAngleBodies ? name.match(/^(.*) \((flange|leg)\)(.*)$/) : null };
  });
  const merged = new Map<string, GoldenPart>();
  const out: GoldenPart[] = [];
  for (const g of list) {
    if (!g.angleKey) { out.push({ name: squash(g.name), box: g.box }); continue; }
    const key = squash(g.angleKey[1]! + " " + g.angleKey[3]!);
    const m = merged.get(key);
    if (!m) { const p = { name: key, box: g.box }; merged.set(key, p); out.push(p); continue; }
    m.box = [Math.min(m.box[0], g.box[0]), Math.max(m.box[1], g.box[1]), Math.min(m.box[2], g.box[2]),
      Math.max(m.box[3], g.box[3]), Math.min(m.box[4], g.box[4]), Math.max(m.box[5], g.box[5])];
  }
  list = [];
  return out.filter((p) => !rules.drop.includes(p.name));
}

export interface Mismatch { kind: "missing" | "extra" | "box"; name: string; detail: string }
export interface Comparison { matched: number; goldenCount: number; ourCount: number; worst: number; mismatches: Mismatch[] }

const boxDiff = (a: Box, b: Box) => Math.max(...a.map((x, i) => Math.abs(x - b[i]!)));

/** Match every golden part to one of ours with the same name and the nearest box; tolerance 1/64" (HANDOFF 8.2). */
export function compareToGolden(parts: Part[], golden: GoldenPart[], tol = 1 / 64): Comparison {
  // Solid parts by their box; a bought item shown for fit (a hinge's three bodies) by each of its bodies.
  const ours = [
    ...parts.filter((p): p is Exclude<Part, ItemPart> => p.shape !== "item").map((p) => ({ name: squash(p.name), box: worldBox(p), used: false })),
    ...parts.filter((p): p is ItemPart => p.shape === "item").flatMap((p) => (p.bodies ?? []).map((b) => ({ name: squash(b.name), box: b.box, used: false }))),
  ];
  const mismatches: Mismatch[] = [];
  let matched = 0, worst = 0;
  // Greedy by distance across all candidate pairs, so duplicates (16 pickets of one name) pair up by position.
  const pairs: [number, number, number][] = [];
  golden.forEach((g, gi) => ours.forEach((o, oi) => { if (o.name === g.name) pairs.push([boxDiff(g.box, o.box), gi, oi]); }));
  pairs.sort((a, b) => a[0] - b[0]);
  const gUsed = new Set<number>();
  for (const [d, gi, oi] of pairs) {
    if (gUsed.has(gi) || ours[oi]!.used) continue;
    gUsed.add(gi); ours[oi]!.used = true;
    worst = Math.max(worst, d);
    if (d <= tol) matched++;
    else mismatches.push({ kind: "box", name: golden[gi]!.name, detail: `off by ${d.toFixed(4)}" (golden ${golden[gi]!.box.join(",")})` });
  }
  golden.forEach((g, gi) => { if (!gUsed.has(gi)) mismatches.push({ kind: "missing", name: g.name, detail: `golden box ${g.box.join(",")}` }); });
  ours.forEach((o) => { if (!o.used) mismatches.push({ kind: "extra", name: o.name, detail: `our box ${o.box.map((x) => +x.toFixed(4)).join(",")}` }); });
  return { matched, goldenCount: golden.length, ourCount: ours.length, worst, mismatches };
}
