// Cost, price and margin for a design (HANDOFF 4.5g). Node only: it reads the
// rates file from disk, and nothing in a browser may import it (HANDOFF 5.1;
// the server test checks the app bundle, and this package's test checks that
// no other package imports it).
//
// The model is the one the house notes agree on (gfd-design-agent
// pricing/pricing-model-notes.md): price from cost, that is the parts' material
// at invoice prices, bought items, finish and labour hours, then a markup on
// materials and labour at the sell rate. Overhead, crating and freight are not
// in it yet. A rate the file does not have is named as missing, never priced
// as zero, and a rate marked placeholder marks every total it reaches.
import fs from "node:fs";
import path from "node:path";
import { FINISH_WORDS, activeBought, activeSolids, buildDesign, feet, fraction, planSticks, sawnLength, solidsNotInText, stickLength, stock, v, weight, type Design, type Part } from "@gerarden-cad/core";

export interface Rate { value: number; unit: string; date: string; source: string; placeholder: boolean }
export interface Rates { about?: string; rates: Record<string, Rate> }

const RATES_FILE = path.resolve(import.meta.dirname, "../rates.json");

/** The rates file is private shop data (tools/private-data.mjs): say how to get it when it is not here. */
function readRatesFile(): string {
  if (!fs.existsSync(RATES_FILE)) throw new Error("The rates file is not here: it is private shop data. Run npm run private:pull (needs read access to the private data repo).");
  return fs.readFileSync(RATES_FILE, "utf8");
}

/** Read and check the rates file: every number needs its unit, date, source and placeholder flag. */
export function loadRates(text = readRatesFile()): Rates {
  const r = JSON.parse(text) as Rates;
  for (const [k, v] of Object.entries(r.rates ?? {})) {
    const ok = v && typeof v.value === "number" && Number.isFinite(v.value) && v.value >= 0 && typeof v.unit === "string" && v.unit.trim() !== ""
      && typeof v.date === "string" && /^20\d\d-\d\d-\d\d$/.test(v.date) && typeof v.source === "string" && v.source.trim().length > 10
      && typeof v.placeholder === "boolean";
    if (!ok) throw new Error(`The rate "${k}" needs a number, its unit, the day it was set (YYYY-MM-DD), where it came from, and placeholder true or false.`);
  }
  return r;
}

export interface PriceLine {
  key: string; what: string; stocks: string[];
  qty: number; unit: string; rate: number;
  /** price: null while any rate is missing (no price is shown for a design that is not fully priced). */
  cost: number; price: number | null;
  /** Steel: the whole sticks (or strap blanks) the saw list pulls for one piece; qty is their feet. */
  sticks?: number;
  /** The cost rests on a placeholder rate; placeholder: the cost or the price does. */
  costPlaceholder: boolean; placeholder: boolean;
}
export interface Missing { what: string; key: string; qty: number; unit: string }
export interface Priced {
  item: string; qty: number; ratesDate: string;
  lines: PriceLine[]; missing: Missing[];
  /** The modelled solids, by name: there is no price for one yet, so a design with any has no whole price (step 2.8b). */
  notPriced: string[];
  /** One piece. All null while any rate is missing or a solid is not priced: a part priced as nothing would make the margin a lie (QA M11). */
  cost: number | null; price: number | null; margin: number | null;
  /** The build quantity; null when price is. */
  total: { cost: number; price: number } | null;
  /** Rate keys marked placeholder that reach this price. */
  placeholders: string[]; placeholder: boolean; complete: boolean;
}

const NO_FINISH_WORK = new Set(["raw", "pine-raw"]);

/** notPriced: the solids a caller with the kernel found; without one, those the drawn steps leave, and the bought parts, which have no rate. */
export function priceDesign(design: Design, rates: Rates = loadRates(), notPriced: string[] = [...activeSolids(design.drawn), ...activeBought(design.drawn).map((b) => b.name)]): Priced {
  const b = buildDesign(design);
  const R = rates.rates;
  const markup = R["materials markup"];
  const lines: PriceLine[] = [];
  const missing: Missing[] = [];
  const used = new Set<string>();
  const add = (key: string, what: string, stocks: string[], qty: number, unit: string, onMaterial: boolean, sticks?: number) => {
    const r = R[key];
    // A rate in another unit (a $/lb rate on feet of tube) is not multiplied: it is named as missing.
    if (!r || r.unit !== `$/${unit}`) { missing.push({ what: r ? `${what} (the rate is in ${r.unit}, this is priced in $/${unit})` : what, key, qty, unit }); return; }
    used.add(key);
    const cost = qty * r.value;
    let price = cost;
    if (onMaterial && markup) { used.add("materials markup"); price = cost * markup.value; }
    lines.push({ key, what, stocks, qty, unit: r.unit, rate: r.value, cost, price, ...(sticks === undefined ? {} : { sticks }), costPlaceholder: r.placeholder, placeholder: r.placeholder || (onMaterial && !!markup?.placeholder) });
  };

  // Material, one line per stock, in the order the parts first use it.
  const byStock = new Map<string, Part[]>();
  for (const p of b.parts) byStock.set(p.stock, [...(byStock.get(p.stock) ?? []), p]);
  for (const [id, ps] of byStock) {
    const s = stock(id);
    if (s.kind === "tube" || s.kind === "channel" || s.kind === "angle" || s.kind === "strap") {
      // Steel is bought in whole sticks: the saw list's stick plan (core planSticks, the same one shop's sawList runs) for
      // one piece, at the rates file's $/ft over each whole stick. Tubes and angle on 24 ft sticks, straps on the strap blank.
      const label = s.label + (s.kind === "tube" ? ` ${s.gauge.replace("ga", " ga")}` : "");
      const cuts = ps.flatMap((p) => (p.shape === "linear" ? [sawnLength(p.length)] : []));
      if (id.startsWith("slide plate")) {
        // One plate to a Blum mount blank (R16), whose length the house docs do not give: priced by the blank, never by the foot.
        add(`steel ${id}`, `${label}, ${cuts.length} blank${cuts.length === 1 ? "" : "s"}`, [id], cuts.length, "blank", true);
        continue;
      }
      const strap = s.kind === "strap";
      const stick = stickLength(s);
      const n = planSticks(cuts, stick).length;
      const words = strap ? `${n} x ${fraction(stick)}" strap blank${n === 1 ? "" : "s"}` : `${n} x ${feet(stick)}' stick${n === 1 ? "" : "s"}`;
      add(`steel ${id}`, `${label}, ${words}`, [id], (n * stick) / 12, "ft", true, n);
    } else if (s.kind === "sheet") {
      // Laser parts by their own weight plus the sheet they leave behind.
      const scrap = R["laser scrap"];
      const lb = ps.reduce((n, p) => n + weight(p), 0) * (1 + (scrap?.value ?? 0));
      if (scrap) used.add("laser scrap"); else missing.push({ what: "Laser scrap allowance", key: "laser scrap", qty: 1, unit: "share" });
      add(`steel ${id}`, `${s.label} laser parts`, [id], lb, "lb", true);
      const last = lines.at(-1);
      if (scrap?.placeholder && last?.key === `steel ${id}`) { last.costPlaceholder = true; last.placeholder = true; }
    } else if (s.kind === "wood") {
      const cuft = ps.reduce((n, p) => n + (p.shape === "board" ? s.w * s.t * p.length : p.shape === "panel" ? p.w * p.h * s.t : 0), 0) / 1728;
      add(`wood ${id}`, s.label, [id], cuft, "cu ft", true);
    } else {
      const n = ps.reduce((k, p) => k + (p.shape === "item" ? p.qty : 0), 0);
      add(`item ${id}`, s.label, [id], n, "each", true);
    }
  }

  // Finish, once a piece for each finish that needs work.
  for (const f of new Set(b.parts.map((p) => p.finish))) {
    if (NO_FINISH_WORK.has(f)) continue;
    const stocks = [...new Set(b.parts.filter((p) => p.finish === f).map((p) => p.stock))];
    add(`finish ${f}`, `Finish: ${FINISH_WORDS[f]}`, stocks, 1, "piece", true);
  }

  // Labour: hours a piece for the template, at cost and at the sell rate.
  const hours = R[`hours ${design.template}`], lc = R["labour cost"], ls = R["labour sell"];
  if (!hours || !lc || !ls) missing.push({ what: "Labour", key: !hours ? `hours ${design.template}` : !lc ? "labour cost" : "labour sell", qty: 1, unit: "piece" });
  else {
    for (const k of [`hours ${design.template}`, "labour cost", "labour sell"]) used.add(k);
    lines.push({ key: "labour", what: `Labour, ${hours.value} hr`, stocks: [], qty: hours.value, unit: "hr", rate: lc.value, cost: hours.value * lc.value, price: hours.value * ls.value, costPlaceholder: hours.placeholder || lc.placeholder, placeholder: hours.placeholder || lc.placeholder || ls.placeholder });
  }

  const placeholders = [...used].filter((k) => R[k]?.placeholder).sort();
  const head = { item: design.item, qty: design.qty, ratesDate: [...used].map((k) => R[k]!.date).sort().at(-1) ?? "", placeholders, placeholder: placeholders.length > 0 };
  // Any rate missing, or a solid left out: no total, no price and no margin, only the lines that have a cost and what is missing (QA M11).
  if (missing.length || notPriced.length) {
    return { ...head, lines: lines.map((l) => ({ ...l, price: null })), missing, notPriced, cost: null, price: null, margin: null, total: null, complete: false };
  }
  const cost = lines.reduce((n, l) => n + l.cost, 0), price = lines.reduce((n, l) => n + l.price!, 0);
  return {
    ...head, lines, missing, notPriced, cost, price, margin: price > 0 ? (price - cost) / price : 0,
    // Each piece on its own sticks: a build of several may share a stick's drop, so this is the most it can cost.
    total: { cost: cost * design.qty, price: price * design.qty },
    complete: true,
  };
}

const usd = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: number) => (Math.round(n * 100) / 100).toString();

/** A plain printout for Dave. Never for a customer: it shows cost and margin. */
export function priceText(p: Priced): string {
  const out: string[] = [`${p.item}: cost, price and margin, one piece (build qty ${p.qty}). INTERNAL: never send to a customer.`];
  if (p.placeholder) out.push(`PLACEHOLDER: these rates are not real yet: ${p.placeholders.join(", ")}.`);
  if (p.notPriced.length) out.push(`INCOMPLETE: ${solidsNotInText(p.notPriced, "this price")} So there is no total, no price and no margin.`);
  if (p.missing.length) {
    out.push(`INCOMPLETE: ${p.missing.length} rate${p.missing.length === 1 ? "" : "s"} missing, so there is no total, no price and no margin. Add these to the rates file:`);
    for (const m of p.missing) out.push(`  - ${m.what} (rate "${m.key}", ${num(m.qty)} ${m.unit})`);
  }
  out.push("");
  const per: Record<string, string> = { "$/ft": "ft", "$/lb": "lb", "$/cu ft": "cu ft", "$/each": "each", "$/piece": "piece" };
  const star = (on: boolean) => (on ? " *" : "  ");
  // While incomplete, the lines show their cost only: no price column.
  const rows = p.lines.map((l) => [l.what, `${num(l.qty)} ${per[l.unit] ?? l.unit}`, "$" + Number(l.rate.toFixed(4)).toString(), usd(l.cost) + star(l.costPlaceholder),
    ...(p.complete ? [usd(l.price!) + star(l.placeholder)] : [])]);
  const head = ["Line", "Qty", "Rate", "Cost  ", ...(p.complete ? ["Price  "] : [])];
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const fmt = (r: string[]) => r.map((c, i) => (i === 0 ? c.padEnd(w[i]!) : c.padStart(w[i]!))).join("  ").trimEnd();
  out.push(fmt(head), ...rows.map(fmt));
  if (p.placeholder) out.push("* rests on a PLACEHOLDER rate");
  out.push("");
  if (p.complete && p.cost !== null && p.price !== null && p.margin !== null && p.total) {
    out.push(`Cost ${usd(p.cost)}   Price ${usd(p.price)}   Margin ${(p.margin * 100).toFixed(1)}%`);
    if (p.qty > 1) out.push(`Build of ${p.qty}: cost ${usd(p.total.cost)}, price ${usd(p.total.price)} (each piece on its own sticks)`);
  } else if (p.missing.length) out.push("No total, price or margin until every rate above is in the rates file.");
  out.push(`Steel is priced on the whole sticks the saw list pulls. Not in these numbers: overhead, design hours, crating, freight. Newest rate used: ${p.ratesDate}.`);
  return out.join("\n");
}
