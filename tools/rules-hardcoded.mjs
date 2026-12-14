// The RS3 scanner (docs/rule-sets.md section 12, item 3; D-9, D-15): counts, per engine source file,
// the shop numbers and words still typed in the code rather than read from the rule set.
// (a) number literals in code other than 0, 1, 2 and the right angles; (b) shop words in strings;
// (c) numbers with units inside strings (24 ft, 1-1/2", 11 ga, 3/16). Comments are left out, and so is
// any line carrying a `// CAD: <reason>` marker (a tolerance, rounding, 25.4 mm to the inch, a midpoint).
// tests/rules-hardcoded.test.mjs pins the counts: they only go down.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const ALLOWED = new Set(["0", "1", "2", "90", "180", "270", "360"]);
const SHOP_WORDS = /\b(Gerarden|ProNest|HRPO|Blum|Weibida|WEIBIDA|Kyle|Brandon|Codey)\b/g;
const UNIT_NUMBERS = /\d+ ft\b|\d+(-\d+\/\d+)?"|\d+ ?ga\b|\d+\/\d+/g;
const NUMBER = /(?<![\w.])(\d+\.\d*|\.\d+|\d+)(e-?\d+)?(?![\w.])/gi;

/** Splits a source into code text and string texts, comments dropped, by line.
 * shortcut: a regex literal is read as code, so digits in one count as numbers; a real tokenizer if that ever misleads. */
export function split(src) {
  const code = [], strs = [];
  let i = 0, line = 0;
  const put = (arr, ch) => { (arr[line] ??= []).push(ch); };
  const stack = []; // open template literals: the brace depth at which each ${ began
  let depth = 0;
  // A slash opens a regex after an operator, an opening bracket or a keyword; after a name, a number or a closing bracket it divides.
  const regexMayStart = () => {
    const before = (code[line] ?? []).join("").trimEnd();
    if (!before) return true; // shortcut: a division continued from the line above would read as a regex; none in the engine today
    return /[(,=:[!&|?{};+\-*%<>~^]$/.test(before) || /\b(return|typeof|case|of|in)$/.test(before);
  };
  const readString = (q) => {
    i++;
    while (i < src.length && src[i] !== q) {
      if (src[i] === "\\") { put(strs, src[i + 1] ?? ""); i += 2; continue; }
      if (src[i] === "\n") { line++; }
      put(strs, src[i]); i++;
    }
    i++;
    put(strs, " ");
  };
  const readTemplate = () => {
    while (i < src.length) {
      const ch = src[i];
      if (ch === "\\") { put(strs, src[i + 1] ?? ""); i += 2; continue; }
      if (ch === "`") { i++; put(strs, " "); return; }
      if (ch === "$" && src[i + 1] === "{") { i += 2; stack.push(depth); depth++; put(strs, " "); return "code"; }
      if (ch === "\n") line++;
      put(strs, ch); i++;
    }
  };
  while (i < src.length) {
    const ch = src[i], nx = src[i + 1];
    if (ch === "/" && nx === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (ch === "/" && nx === "*") { const end = src.indexOf("*/", i + 2); const body = src.slice(i, end < 0 ? src.length : end + 2); line += body.split("\n").length - 1; i += body.length; continue; }
    if (ch === "/" && regexMayStart()) { // a regex literal: skipped whole, so a quote in it opens no string
      let inClass = false;
      for (i++; i < src.length && src[i] !== "\n"; i++) {
        if (src[i] === "\\") { i++; continue; }
        if (src[i] === "[") inClass = true;
        else if (src[i] === "]") inClass = false;
        else if (src[i] === "/" && !inClass) break;
      }
      i++;
      while (/[a-z]/.test(src[i] ?? "")) i++;
      put(code, " ");
      continue;
    }
    if (ch === "\"" || ch === "'") { readString(ch); put(code, " "); continue; }
    if (ch === "`") { i++; readTemplate(); put(code, " "); continue; }
    if (ch === "{") depth++;
    if (ch === "}") {
      depth--;
      if (stack.length && stack[stack.length - 1] === depth) { stack.pop(); i++; readTemplate(); put(code, " "); continue; }
    }
    if (ch === "\n") line++;
    else put(code, ch);
    i++;
  }
  const join = (arr) => Array.from({ length: line + 1 }, (_, k) => (arr[k] ?? []).join(""));
  return { code: join(code), strings: join(strs) };
}

/** The three counts for one source text. */
export function countSource(src) {
  const marked = new Set(src.split("\n").flatMap((l, k) => (/\/\/ CAD: \S/.test(l) ? [k] : [])));
  const { code, strings } = split(src);
  const c = { numbers: 0, words: 0, units: 0 };
  code.forEach((l, k) => { if (!marked.has(k)) c.numbers += [...l.matchAll(NUMBER)].filter((m) => !ALLOWED.has(m[0])).length; });
  strings.forEach((l, k) => {
    if (marked.has(k)) return;
    c.words += [...l.matchAll(SHOP_WORDS)].length;
    c.units += [...l.matchAll(UNIT_NUMBERS)].length;
  });
  return c;
}

/** Every engine source file (packages/<pkg>/src, not tests, not the rule set files) and its counts, sorted by path. */
export function scan() {
  const out = {};
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "rules" && e.name !== "node_modules") walk(p); }
      else if (/\.(ts|tsx|mjs|js)$/.test(e.name) && !/\.test\./.test(e.name)) out[path.relative(ROOT, p).split(path.sep).join("/")] = countSource(fs.readFileSync(p, "utf8"));
    }
  };
  for (const pkg of fs.readdirSync(path.join(ROOT, "packages")).sort()) {
    const src = path.join(ROOT, "packages", pkg, "src");
    if (fs.existsSync(src)) walk(src);
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}
