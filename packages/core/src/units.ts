import { Refusal } from "./refusal.ts";
import { evalFormula } from "./sizes.ts";

// Inches everywhere inside the program. Drawings and cut lists show fractions
// to the nearest 1/16, with the model decimal in brackets where the value is
// not an exact sixteenth (case-goods-common.md section 8, R64).

/** Tolerance for "the same length" inside the program (inches). */
export const EPS = 1e-6;

/**
 * The nearest whole number of steps of 1/`perInch`, a half up. A size read off the model carries last digits that come from where
 * the part stands (12.004999999999995, 12.005000000000003), so they go first, to a millionth of an inch: on the half of a step
 * equal parts would round apart. The printed fraction, the cut and saw lists, the laser pack and the drawer order read this.
 */
export function nearestStep(inches: number, perInch: number): number {
  return Math.round(Math.round(inches * 1e6) / (1e6 / perInch)); // CAD: a millionth of an inch
}

/** A size without those last digits, the same for equal parts wherever they stand. */
export const settled = (inches: number): number => nearestStep(inches, 1e6) / 1e6; // CAD: a millionth of an inch

/** Nearest whole number of sixteenths. */
export function toSixteenths(inches: number): number {
  return nearestStep(inches, 16);
}

/** True when the value sits on a sixteenth (to 1e-4"). */
export function isSixteenth(inches: number): boolean {
  return Math.abs(inches * 16 - Math.round(inches * 16)) < 16e-4;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** 80.6414 -> "80-5/8", 0.5 -> "1/2", 44 -> "44", -1.25 -> "-1-1/4". */
export function fraction(inches: number): string {
  if (!Number.isFinite(inches)) return "?";
  const s = toSixteenths(inches);
  if (!Number.isFinite(s)) return "?";
  const sign = s < 0 ? "-" : "";
  const a = Math.abs(s);
  const whole = Math.floor(a / 16);
  const num = a % 16;
  if (num === 0) return sign + String(whole);
  const g = gcd(num, 16);
  const frac = `${num / g}/${16 / g}`;
  return sign + (whole === 0 ? frac : `${whole}-${frac}`);
}

export const IN_PER_FT = 12; // CAD: inches to the foot
/** Inches as feet, to 3 places, the one way every list, check and quote writes them: 288 -> "24", 250 -> "20.833". */
export const feet = (inches: number): string => String(Math.round(inches / IN_PER_FT * 1e3) / 1e3); // CAD: 3 places

/** Model decimal, up to 4 places, no trailing zeros: 80.64140 -> "80.6414". */
export function decimal(inches: number): string {
  const v = Math.round(inches * 1e4) / 1e4;
  return String(Object.is(v, -0) ? 0 : v);
}

/** Cut-list form: "80-5/8 [80.6414]" when not a sixteenth, else "80-5/8". */
export function fractionWithDecimal(inches: number): string {
  const rounded = fraction(inches);
  const exact = decimal(inches);
  return rounded === "?" || Number.isInteger(Number(exact) * 16) ? rounded : `${rounded} [${exact}]`; // CAD: sixteenths to the inch
}

/**
 * A size in words, on a drawing's lines and in every note: a real one that would read as zero gets its decimal alone, 0.0100.
 * It is held to four decimals, and that is enough: a size less than 0.00005 off a sixteenth reads as that sixteenth, so one
 * less than 0.00005 off nothing is 0.
 */
export function dimensionSize(inches: number): string {
  const exact = Number(decimal(inches));
  return exact && toSixteenths(inches) === 0 ? exact.toFixed(4) : fractionWithDecimal(inches); // CAD: four decimal places on paper
}

/**
 * Parses "80-5/8", "80 5/8", "5/16", "44", "80.6414", and the cut-list form "80-5/8 [80.6414]" (fractionWithDecimal) as
 * its exact decimal, so a size shown that way reads back unchanged (QA BUG-08); its two halves must agree to 1/32.
 */
export function parseInches(text: string): number {
  const b = text.trim().match(/^(.+?)\s*\[\s*(-?\d+(?:\.\d+)?)\s*\]$/);
  if (b) {
    const exact = Number(b[2]);
    if (Math.abs(parseInches(b[1]!) - exact) > 1 / 32) throw new Error(`not a length in inches: "${text}"`);
    return exact;
  }
  const t = text.trim();
  const m = t.match(/^(-?)(\d+)(?:[- ](\d+)\/(\d+))?$/) ?? null;
  if (m) {
    const v = Number(m[2]) + (m[3] ? Number(m[3]) / Number(m[4]) : 0);
    return m[1] ? -v : v;
  }
  const f = t.match(/^(-?)(\d+)\/(\d+)$/);
  if (f) return (f[1] ? -1 : 1) * Number(f[2]) / Number(f[3]);
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  throw new Error(`not a length in inches: "${text}"`);
}

/** Leave full precision visible for old designs and measurements supplied by geometry. */
export function editableInches(value: number): string {
  return Number(decimal(value)) === value ? fractionWithDecimal(value) : String(value);
}

export class PrecisionRefusal extends Refusal {}

/** Check only new input. Keep dependencies live, but compute constant expressions once. */
export function typedSize(text: string, label = ""): number | string {
  const t = text.trim();
  if (/\.\d{5}/.test(t)) throw new PrecisionRefusal(`${label}${t} has too many decimal places. Type at most four, such as 12.1235, or a fraction such as 12-1/8.`); // CAD: typing examples
  if (/[a-z]/i.test(t)) return t;
  let n: number;
  try { n = parseInches(t.replace(/"$/, "")); }
  catch {
    // The editor's 4-1/2 is a mixed number. Subtraction is written 4 - 1/2.
    const formula = t.replace(/(?<![\w.])\d+-\d+\/\d+/g, (m) => m.replace("-", " "))
      .replace(/(?<![\d.])\.(?=\d)/g, "0.").replace(/(?<=\d)\.(?=$|\s)/g, "");
    n = evalFormula(formula, {});
  }
  const kept = Number(decimal(n));
  if (!Number.isFinite(kept)) throw new Refusal(`${label}${t} is not a size. Type a number or fraction in inches.`);
  return kept;
}

/** Fields without named dependencies take numbers only. */
export function typedInches(text: string, label = ""): number {
  const value = typedSize(text, label);
  if (typeof value !== "number") throw new Refusal("Type a size in inches.");
  return value;
}

/** The keys that hold a size inside a template's lists and groups. Anything under another key is a count or a name. */
const SIZE_KEYS = new Set(["gusset_x", "gusset_y", "shelves", "wood_shelves", "runs", "faces", "face", "cutout", "spread", "mid", "x", "y", "z", "w", "h", "d", "r", "W", "D"]);

export const LIST_HINT = 'If a fraction or sum is unclear, put it in double quotes, for example "10 / 3".'; // CAD: arithmetic example in inches
const JSON_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

/** Keep JSON structure and quoted text intact. Only a complete numeric entry
 * between delimiters can be an unquoted expression, and only in a size field. */
export function typedList(text: string, name: string): unknown {
  // Index the original spellings before JSON.parse loses trailing zeros.
  const literals: string[] = [];
  const indexed = text.replace(/"(?:\\.|[^"\\])*"|[^"[\]{},:]+/g, token => {
    const t = token.trim();
    if (!JSON_NUMBER.test(t) && !/^[\d.()+*/\s-]+$/.test(t)) return token;
    return String(literals.push(t) - 1);
  });
  let value: unknown;
  try { value = JSON.parse(indexed); } catch { return undefined; }
  let invalid = false;
  const walk = (v: unknown, key: string, where: string): unknown => {
    if (Array.isArray(v)) return v.map((x, i) => walk(x, key, `${where} ${i + 1}`));
    if (typeof v === "object" && v !== null) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k, `${where} ${k}`)]));
    if (typeof v === "number") {
      const literal = literals[v]!;
      if (!SIZE_KEYS.has(key)) {
        if (!JSON_NUMBER.test(literal)) invalid = true;
        return Number(literal);
      }
      v = literal;
    }
    if (!SIZE_KEYS.has(key) || typeof v !== "string") return v;
    try {
      const size = typedSize(v, `${where}=`);
      if (typeof size === "string" && JSON_NUMBER.test(size)) {
        const n = Number(size);
        const underflow = n === 0 && /[1-9]/.test(size.split(/[eE]/)[0]!);
        if (underflow || !Number.isFinite(n) || Number(decimal(n)) !== n)
          throw new PrecisionRefusal(`${where}=${v} cannot be kept as typed. Write a finite number with at most four decimal places.`);
        return n;
      }
      return size;
    } catch (e) {
      throw e instanceof PrecisionRefusal ? e : new Refusal(`${where}=${v} is not a size. Type a number or fraction in inches. ${LIST_HINT}`);
    }
  };
  const result = walk(value, name, name);
  return invalid ? undefined : result;
}
