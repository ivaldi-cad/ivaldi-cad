// The design file (HANDOFF 4.6): readable, diffable JSON. Parts, cut lists
// and geometry are built from it, never stored in it.
import type { Part } from "./part.ts";
import { checkDrawn, type DrawnStep } from "./drawn.ts";
import { Refusal } from "./refusal.ts";
import { activeRules } from "./rules/active.ts";
import { resolveSizes, type NamedSize } from "./sizes.ts";

export { Refusal, shortened } from "./refusal.ts";

export const SCHEMA = "gerarden-cad/design@1";

export interface Override { part: string; move: [number, number, number]; why: string }

export interface Design {
  schema: typeof SCHEMA;
  customer: string;
  job: string;
  item: string;
  version: string;
  /** How many of this piece get built (R75: one drawing set per piece, QTY in the name). */
  qty: number;
  template: string;
  params: Record<string, unknown>;
  overrides: Override[];
  /** Parts drawn from scratch and their sketches, replayed after the template and its overrides (drawn.ts; END-RESULT step 1). */
  drawn?: DrawnStep[];
  /** Named sizes (WORKLIST D5): any size box may name one or hold a formula; resolveSizes works them out (sizes.ts). */
  sizes?: NamedSize[];
  source?: Record<string, string>;
  /** customer: what the approval set says to the customer; each list given here replaces the template's. */
  drawing?: { dims?: unknown[]; notes?: string[]; customer?: Partial<CustomerNotes> };
}

/**
 * The customer's notes on an approval set (HANDOFF 4.5b): what we are
 * building, in the customer's words, and what we need them to confirm. Never
 * rule codes, gauges, cut methods, brands, internal holds or money.
 */
export interface CustomerNotes { spec: string[]; confirm: string[] }

export interface Build { parts: Part[]; notes: string[]; customer?: CustomerNotes }

// The em dash is found by its code point, 0x2014, so no spelling of it is in
// the source or in a bundle built from it (the repo rule finds every one).
const EM_CODE = 0x2014;
const isControl = (code: number) => code < 0x20 || code === 0x7f;
const WINDOWS_REFUSES = '<>:"/\\|?*';
/** The first character a name may not hold, or undefined. */
const notInAName = (s: string): string | undefined => [...s].find((ch) => {
  const code = ch.codePointAt(0)!;
  return isControl(code) || code === EM_CODE || WINDOWS_REFUSES.includes(ch);
});
/** Each control character as a space and each em dash as a hyphen, for showing a name back. */
const shown = (s: string) => [...s].map((ch) => { const code = ch.codePointAt(0)!; return isControl(code) ? " " : code === EM_CODE ? "-" : ch; }).join("");

/**
 * What a name may hold. Customer, job, item and version become folder and file
 * names, a line in every laser file and the title of every drawing, so none may
 * hold a path, a character Windows refuses in a file name, a line break or other
 * control character, or an em dash, nor start or end with a space or a dot
 * (QA 2026-12-09, H2 and H3). Throws a Refusal naming the field; returns the text.
 */
export function nameText(field: string, s: string): string {
  const c = notInAName(s);
  if (c !== undefined) {
    const code = c.codePointAt(0)!;
    const what = code === EM_CODE ? "an em dash (the house rule is never to use one; use a plain hyphen)"
      : isControl(code) ? "a line break or other control character"
      : c === "/" || c === "\\" ? `a "${c}", which would make it a folder path`
      : `a "${c}", which Windows does not allow in a file name`;
    throw new Refusal(`"${field}" has ${what}: "${shown(s)}". Names become folder and file names; take it out.`);
  }
  if (/^[ .]|[ .]$/.test(s)) throw new Refusal(`"${field}" must not start or end with a space or a dot: "${s}".`);
  return s;
}

/** The longest file name a disk takes, and the most of it a name may use when what comes after it (" - Run 12", ".json") is not given. */
const LONGEST = 255, STEM = 222; // CAD: bytes in a file name; 222 leaves room for the longest, " - Steel list (Kyle and Tone).csv"

/** Every character a disk refuses in a name, put as one it takes. */
const taken = (s: string) => [...s].map((ch) => { const code = ch.codePointAt(0)!; return code === EM_CODE ? "-" : isControl(code) || WINDOWS_REFUSES.includes(ch) ? "_" : ch; }).join("");
const bytes = (t: string) => [...t].reduce((n, c) => n + (c < "\u0080" ? 1 : c < "\u0800" ? 2 : c.length === 1 ? 3 : 4), 0); // CAD: bytes to a letter in UTF-8
/** The name when it fits the room; else cut short with a mark made from the whole text, so two long names that differ only at their ends stay two. */
const fit = (name: string, whole: string, room: number, size = bytes): string => {
  if (size(name) <= room) return name;
  const mark = `~${[0, 1].map((k) => [...whole].reduce((h, c) => Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0, 0x811c9dc5 + k).toString(16).padStart(8, "0")).join("")}`; // CAD: a hash (FNV-1a), twice over
  const cs = [...name];
  while (size(cs.join("")) > room - mark.length) cs.pop();
  return cs.join("").replace(/[ .]+$/, "") + mark;
};

/**
 * The folder or file name a design is stored under: its customer, its job, or its item and version with ".json". Designs
 * are looked for by it, so this rule never changes: every name a disk could hold before is given as it always was. Only a
 * longer one is cut. Windows counts letters (UTF-16), other disks bytes, so a long Japanese name can be whole on one and cut on the other.
 */
export const storedName = (s: string, ending = "", windows = false): string => {
  const name = taken(s).replace(/^[ .]+|[ .]+$/g, "") || "_";
  // Windows will not make a file or folder called CON, PRN, AUX, NUL, COM1 to COM9 or LPT1 to LPT9, with or without an extension.
  return fit(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `_${name}` : name, s, LONGEST - ending.length, windows ? (t) => t.length : bytes) + ending;
};

/**
 * A text made safe as one file or folder name with its ending: no path, no character Windows refuses, no name Windows
 * keeps for itself, never empty, never too long; the ending is always whole. For files made new each time: a stored
 * design is found again by storedName.
 */
export const safeName = (s: string, ending = ""): string => {
  let name = taken(s).replace(ending ? /^[ .]+/g : /^[ .]+|[ .]+$/g, "") || "_";
  // More than storedName: the console's own names, raised digits, and a space before the dot.
  if (/^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[\d\u00b9\u00b2\u00b3]) *(\.|$)/i.test(name + ending)) name = `_${name}`;
  return fit(name, s, ending ? LONGEST - bytes(ending) : STEM) + ending;
};

const REQUIRED: (keyof Design)[] = ["schema", "customer", "job", "item", "version", "qty", "template", "params", "overrides"];

/**
 * Checks the shape of a design file; throws a Refusal naming what is wrong. `around`: leave the drawn steps' own insides
 * to stepList (steps.ts), so a design with a broken step can still be opened; shop files never use it. `lips`: as checkDrawn takes them.
 */
export function checkDesign(d: unknown, around = false, lips?: readonly DrawnStep[]): Design {
  if (typeof d !== "object" || d === null) throw new Refusal("A design must be a JSON object.");
  const o = d as Record<string, unknown>;
  for (const k of REQUIRED) if (!(k in o)) throw new Refusal(`The design is missing "${k}".`);
  if (o.schema !== SCHEMA) throw new Refusal(`This program reads ${SCHEMA} designs, not "${String(o.schema)}".`);
  for (const k of ["customer", "job", "item", "version", "template"] as const) {
    if (typeof o[k] !== "string" || o[k] === "") throw new Refusal(`"${k}" must be a non-empty text.`);
  }
  for (const k of ["customer", "job", "item", "version"] as const) nameText(k, o[k] as string);
  if (!Number.isInteger(o.qty) || (o.qty as number) < 1) throw new Refusal(`"qty" must be a whole number, 1 or more.`);
  if (typeof o.params !== "object" || o.params === null || Array.isArray(o.params)) throw new Refusal(`"params" must be an object.`);
  if (!Array.isArray(o.overrides)) throw new Refusal(`"overrides" must be a list.`);
  for (const ov of o.overrides as unknown[]) {
    const x = ov as Record<string, unknown>;
    if (typeof x?.part !== "string" || typeof x.why !== "string" || !Array.isArray(x.move) || x.move.length !== 3 || !x.move.every((n) => typeof n === "number")) {
      throw new Refusal(`Each override needs "part" (a part name), "move" ([x, y, z] inches) and "why".`);
    }
  }
  if (o.sizes !== undefined || o.drawn !== undefined) {
    // Checked as numbers, kept as typed (the file holds formulas; sizes.ts).
    const r = resolveSizes(around ? { ...(o as unknown as Design), drawn: [] } : (o as unknown as Design));
    if (around && o.drawn !== undefined && !(Array.isArray(o.drawn) && o.drawn.every((x) => typeof x === "object" && x !== null && typeof x.name === "string"))) {
      throw new Refusal(`"drawn" must be a list of drawn plates, members and sketches, each with a name.`);
    }
    try { if (o.drawn !== undefined && !around) checkDrawn(r.design.drawn, activeRules(), lips); }
    catch (e) {
      const used = Object.entries(r.usedBy).filter(([, w]) => w.length).map(([n]) => `${n} = ${r.values[n]}`);
      throw e instanceof Refusal && used.length ? new (e.constructor as typeof Refusal)(`${e.message} (Named sizes in use: ${used.join(", ")}.)`) : e;
    }
  }
  if (o.drawing !== undefined) {
    const dr = o.drawing as Record<string, unknown>;
    if (typeof dr !== "object" || dr === null || Array.isArray(dr)) throw new Refusal(`"drawing" must be an object.`);
    const c = dr.customer as Record<string, unknown> | undefined;
    if (c !== undefined) {
      if (typeof c !== "object" || c === null || Array.isArray(c)) throw new Refusal(`"drawing.customer" must be an object with "spec" and/or "confirm" lists.`);
      for (const k of Object.keys(c)) if (k !== "spec" && k !== "confirm") throw new Refusal(`"drawing.customer" has "spec" and "confirm" only, not "${k}".`);
      for (const k of ["spec", "confirm"] as const) {
        const l = c[k];
        if (l !== undefined && (!Array.isArray(l) || !l.every((x) => typeof x === "string" && x.trim() !== ""))) throw new Refusal(`"drawing.customer.${k}" must be a list of lines of text.`);
      }
    }
  }
  return o as unknown as Design;
}
