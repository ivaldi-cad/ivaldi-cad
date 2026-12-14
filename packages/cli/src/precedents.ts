// What Gerarden has already built (HANDOFF 4.6): a port of the design agent's
// tools/precedent.py, which keeps its behaviour (search by furniture type,
// --size nearest first inside a type tier, the best 12 unless --all, exit 1
// when nothing is found), plus what the agent needs with no screen: --text to
// narrow by any words, --near to rank by a design's overall size, and for each
// piece its date, status and where its files are, read from the shop drawing
// library and the geometry digest the index points into.
//
// Nothing is copied into this repo. The index, the library and the digest are
// read at run time from the design agent folder (IVALDI_PRECEDENTS, else the
// default below), which is read only: this file never writes there.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Refusal } from "@gerarden-cad/core";

/** Where the design agent folder usually sits: the current user's Documents/codeBase (any user, any computer). */
export const DEFAULT_AGENT = path.join(os.homedir(), "Documents", "codeBase", "gfd-design-agent");
const EM_DASH = String.fromCharCode(0x2014);

/** The design agent folder: IVALDI_PRECEDENTS when set, else the default. */
export function agentRoot(): string {
  const env = process.env.IVALDI_PRECEDENTS?.trim();
  if (env) return path.resolve(env);
  // No folder named: the PC's own when it is there, else the private copy kept in this repo (cloud sessions, CI).
  if (fs.existsSync(indexFile(DEFAULT_AGENT))) return path.resolve(DEFAULT_AGENT);
  const bundled = path.resolve(import.meta.dirname, "..", "..", "..", "design-agent-data");
  return fs.existsSync(indexFile(bundled)) ? bundled : path.resolve(DEFAULT_AGENT);
}
export const indexFile = (root: string) => path.join(root, "reference", "precedent-index.md");

/**
 * Why the design agent folder is not here, in the words tools/preflight.mjs uses, or "" when
 * it is. A test that reads the folder skips with this reason (a cloud session has no copy),
 * and npm test counts the skip as a failure.
 */
export function agentMissing(root = agentRoot()): string {
  return fs.existsSync(indexFile(root)) ? "" : `The design agent folder is not at ${root} (no reference/precedent-index.md): set IVALDI_PRECEDENTS to it.`;
}

export interface Precedent {
  /** "Customer - Piece", or the piece alone, as precedent.py prints it. */
  name: string;
  customer: string;
  piece: string;
  /** The index section: the furniture type, as the library files it. */
  type: string;
  /** The overall size as the index gives it (text: the prints say it many ways). */
  size: string;
  /** Sizes as numbers: from the SolidWorks model when the digest has it (X length, Y depth, Z height), else as read from the size text. */
  overall?: { dims: number[]; text: string; from: "geometry digest" | "index" };
  date: string;
  /** house standard, client piece, or document (not a piece of furniture). */
  status: string;
  features: string;
  files: {
    /** The library file with the full entry (open it before drawing). */
    entry: string;
    /** The print the entry was transcribed from. */
    print?: string;
    /** The member-by-member geometry, when the SolidWorks model was digested. */
    geometry?: { file: string; model: string };
  };
  /** Raw text for scoring, as precedent.py sees it (not printed). */
  raw: { customer: string; piece: string; section: string; overall: string; features: string; where: string; extra: string };
}

// ---- reading

const lines = (file: string) => fs.readFileSync(file, "utf8").split(/\r?\n/);
/** Never print an em dash (house rule) or a dollar figure (money stays in price). */
const tidy = (s: string) => s.split(EM_DASH).join("-").replace(/\$\s?\d[\d,]*(\.\d+)?/g, "[money left out]").trim();
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);
const STOP = new Set(["print", "pdf", "the", "and", "with", "for", "of", "in", "inch", "final", "correct", "drawing", "x"]);
const keyWords = (s: string) => words(s).filter((w) => !STOP.has(w) && !/^(v|rev|ver|version)\d*$/.test(w));

interface LibraryEntry { pdf?: string; date: string; about: string }

/**
 * The library entries of one part file, by "who|piece" as the index names
 * them. Parts 1 to 3 have one "### Who - Piece (print.pdf)" heading per
 * entry; part 4 (Codey's laptop) has "### Category" then one
 * "- **Name** (tag): text" line per print, as the index builder reads them.
 */
function readLibrary(file: string): Map<string, LibraryEntry> {
  const out = new Map<string, LibraryEntry>();
  const all = lines(file);
  const bullets = path.basename(file).includes("codey-laptop");
  const range = all[0]?.match(/\((\d{4})-(\d{4})/);
  const fileDate = range ? `${range[1]} to ${range[2]} (the library's dates for this set; not on each print)` : undefined;
  const add = (key: string, body: string[], pdf?: string) => {
    const type = body.map((l) => l.replace(/^[- ]+/, "")).find((l) => /^type:/i.test(l))?.split(":").slice(1).join(":").trim() ?? "";
    out.set(key, { ...(pdf ? { pdf } : {}), date: dateOf(body.join(" "), type, fileDate), about: type });
  };
  if (bullets) {
    for (const line of all) {
      const b = line.match(/^-\s+\*\*(.+?)\*\*\s*(?:\(([^)]*)\))?\s*:\s*(.*)$/);
      if (b) add(`|${b[1]!.trim()}${b[2]?.trim() ? ` (${b[2].trim()})` : ""}`, [line]);
    }
    return out;
  }
  let cur: { key: string; pdf?: string; body: string[] } | undefined;
  const finish = () => { if (cur) add(cur.key, cur.body, cur.pdf); cur = undefined; };
  for (const line of all) {
    if (line.startsWith("### ")) {
      finish();
      let head = line.slice(4).trim();
      const mp = head.match(/\((.*\.(?:pdf|PDF))\)\s*$/);
      if (mp) head = head.slice(0, mp.index).trim();
      const cut = head.includes(EM_DASH) ? [head.indexOf(EM_DASH), 1] : head.includes(" - ") ? [head.indexOf(" - "), 3] : undefined;
      const [who, piece] = cut ? [head.slice(0, cut[0]), head.slice(cut[0]! + cut[1]!)] : ["", head];
      cur = { key: `${who!.trim()}|${piece!.trim()}`, ...(mp ? { pdf: mp[1]! } : {}), body: [] };
    } else if (line.startsWith("## ")) finish();
    else cur?.body.push(line);
  }
  finish();
  return out;
}

function dateOf(body: string, type: string, fileDate?: string): string {
  const dated = body.match(/\bdated\s+([A-Za-z]{3,9}[- ]\d{1,2},?[- ]\d{4}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|[A-Za-z]+ \d{1,2}, \d{4})/i);
  if (dated) return dated[1]!;
  const named = type.match(/filename (\d{8})/i);
  if (named) return `not on the print (the file name has ${named[1]})`;
  if (/no date|not on (the )?print|date cut off|no title block/i.test(type)) return "not on the print";
  return fileDate ?? "not in the library entry";
}

interface Model { file: string; model: string; dims: [number, number, number]; keys: string[] }

/** The geometry digest's models: name and overall box, turned from SolidWorks axes (Y up) to ours (Z up). */
function readDigest(dir: string): Model[] {
  if (!fs.existsSync(dir)) return [];
  const out: Model[] = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md")).sort()) {
    const file = path.join(dir, f);
    let model = "";
    for (const line of lines(file)) {
      if (line.startsWith("### ")) { model = line.slice(4).trim(); continue; }
      const m = model && line.match(/^Overall X ([\d.]+) \S+ Y ([\d.]+) \S+ Z ([\d.]+)/);
      if (m) {
        const [X, Y, Z] = [Number(m[1]), Number(m[2]), Number(m[3])];
        out.push({ file, model: tidy(model), dims: [X, Z, Y], keys: keyWords(model) });
        model = "";
      }
    }
  }
  return out;
}

/** Every precedent in the index, in index order, with its library entry and geometry. A missing index is a refusal. */
export function loadPrecedents(root = agentRoot()): Precedent[] {
  const index = indexFile(root);
  if (!fs.existsSync(index)) {
    throw new Refusal(`There is no precedent index at ${index}. Point IVALDI_PRECEDENTS at the design agent folder (the one with reference/precedent-index.md).`);
  }
  const libDir = path.join(root, "reference", "shop-drawing-library");
  const libraries = new Map<string, Map<string, LibraryEntry>>();
  const library = (part: string) => {
    if (!libraries.has(part)) {
      const f = path.join(libDir, part);
      libraries.set(part, fs.existsSync(f) ? readLibrary(f) : new Map());
    }
    return libraries.get(part)!;
  };
  const models = readDigest(path.join(root, "reference", "geometry-digest"));

  // Exactly as precedent.py's load(): a row is five cells; skip the header and the separator.
  const ROW = /^\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|\s*$/;
  const out: Precedent[] = [];
  let section = "";
  for (const line of lines(index)) {
    const h = line.match(/^##+\s+(.*)$/);
    if (h) { section = h[1]!.trim(); continue; }
    const m = line.match(ROW);
    if (!m) continue;
    const cells = m.slice(1, 6).map((c) => c.trim()) as [string, string, string, string, string];
    if (cells[0].toLowerCase() === "customer") continue;
    if (cells.every((c) => [...c].every((ch) => "- :".includes(ch)))) continue;
    const [customer, piece, overall, features, where] = cells;
    const who = customer === "-" ? "" : customer, what = piece === "-" ? "" : piece;
    const lib = library(where).get(`${who}|${what}`);
    const cust = customer && customer !== "-" ? customer : "";
    const rowKeys = new Set(keyWords(`${who} ${what} ${lib?.pdf ?? ""}`));
    const model = models
      .filter((x) => x.keys.length >= 2 && x.keys.every((k) => rowKeys.has(k)))
      .sort((a, b) => b.keys.length - a.keys.length)[0];
    const dims = model ? model.dims : sizeNumbers(overall);
    const sectionName = tidy(section.replace(/\s*\(\d+\)\s*$/, ""));
    out.push({
      name: tidy(cust ? `${cust} - ${piece}` : piece),
      customer: tidy(who),
      piece: tidy(what),
      type: sectionName,
      size: tidy(overall === "-" ? "" : overall),
      ...(dims.length >= 2 ? {
        overall: model
          ? { dims, text: `${dims.map(fmt).join(" x ")} (X x Y x Z, from the SolidWorks model)`, from: "geometry digest" as const }
          : { dims, text: dims.map(fmt).join(" x "), from: "index" as const },
      } : {}),
      date: lib?.date ?? "not in the library entry",
      status: statusOf(sectionName, who, what, features),
      features: tidy(features === "-" ? "" : features),
      files: {
        entry: path.join(libDir, where),
        ...(lib?.pdf ? { print: tidy(lib.pdf) } : {}),
        ...(model ? { geometry: { file: model.file, model: model.model } } : {}),
      },
      // An em dash in the source becomes a hyphen here too; no search word can hold one.
      raw: Object.fromEntries(Object.entries({ customer, piece, section, overall, features, where, extra: `${lib?.pdf ?? ""} ${lib?.about ?? ""}` })
        .map(([k, v]) => [k, v.split(EM_DASH).join("-")])) as Precedent["raw"],
    });
  }
  return out;
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** The first "A x B (x C)" in a size text, as numbers (W, L, D or H letters allowed after each). */
function sizeNumbers(text: string): number[] {
  const n = String.raw`(\d+(?:\.\d+)?)\s*(?:"|in\b)?\s*(?:[A-Za-z]{1,2}\b)?\s*`;
  const m = text.match(new RegExp(`${n}[x×]\\s*${n}(?:[x×]\\s*${n})?`));
  return m ? [m[1], m[2], m[3]].filter((x): x is string => !!x).map(Number) : [];
}

function statusOf(section: string, who: string, piece: string, features: string): string {
  if (/install, assembly|other files|not furniture/i.test(section)) return "document, not a piece of furniture";
  if (/^\(?\s*(standard|showroom)\b/i.test(who) || /\bstandard\b/i.test(piece) || /\bkeep (this|as|print)\b/i.test(features)) return "house standard";
  return "client piece";
}

// ---- searching (precedent.py's score, first_number and sort, unchanged)

/** Rank by where the words land: the piece name is the strongest signal, the customer the weakest. */
export function score(p: Precedent, terms: string[]): number {
  const piece = `${p.raw.piece} ${p.raw.section}`.toLowerCase();
  const rest = `${p.raw.features} ${p.raw.overall}`.toLowerCase();
  const cust = p.raw.customer.toLowerCase();
  let s = 0;
  for (const t of terms) {
    if (piece.includes(t)) s += 10;
    else if (rest.includes(t)) s += 4;
    else if (cust.includes(t)) s += 1;
  }
  return s;
}

function firstNumber(text: string): number | undefined {
  const m = text.replace(/"/g, "").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : undefined;
}

/** How far a piece's sizes are from a design's overall size: the mean difference of the largest dimensions, largest to largest. */
export function sizeDistance(design: number[], dims: number[]): number | undefined {
  if (dims.length < 2) return undefined;
  const a = [...design].sort((x, y) => y - x), b = [...dims].sort((x, y) => y - x);
  const k = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < k; i++) sum += Math.abs(a[i]! - b[i]!);
  return Math.round((sum / k) * 100) / 100;
}

export interface Query { type: string[]; text: string[]; size?: number; near?: number[]; all: boolean }
export interface Hit { p: Precedent; score: number; distance?: number }

/**
 * Type always beats size (precedent.py): sorting by size first is how an 84
 * inch bathroom console outranks the 82 inch fireplace console you were
 * looking for. Size only breaks ties inside one relevance tier.
 */
export function search(all: Precedent[], q: Query): Hit[] {
  const scoreBy = q.type.length ? q.type : q.text;
  let hits: Hit[] = all.map((p) => ({ p, score: score(p, scoreBy) })).filter((h) => h.score > 0);
  if (q.text.length) {
    hits = hits.filter(({ p }) => {
      const hay = Object.values(p.raw).join(" ").toLowerCase();
      return q.text.every((t) => hay.includes(t));
    });
  }
  if (q.near) for (const h of hits) { const d = h.p.overall ? sizeDistance(q.near, h.p.overall.dims) : undefined; if (d !== undefined) h.distance = d; }
  const near = (h: Hit) => {
    if (q.near) return h.distance ?? 9999;
    if (q.size === undefined) return 0;
    const n = firstNumber(h.p.raw.overall);
    return n !== undefined ? Math.abs(n - q.size) : 9999;
  };
  return hits.sort((a, b) => b.score - a.score || near(a) - near(b));
}

/** A precedent as the agent reads it (no raw text). */
export function shown(h: Hit, q: Query): Record<string, unknown> {
  const { raw: _raw, ...p } = h.p;
  return { ...p, score: h.score, ...(q.near ? { distance: h.distance ?? null } : {}) };
}
