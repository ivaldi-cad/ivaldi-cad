// Gerarden's shop data lives in a private repo, not in this one (14 Dec 2026, Dave:
// "public engine, shop data private"; "Customer data should have never been baked into
// this project"). It holds the goldens, the customer job fixtures, the rates file and the
// design agent data, at the same paths the code reads them from here. Those paths are
// gitignored here.
//
//   npm run private:pull    tools/fetch-private.mjs clones or updates it in private-data/,
//                           then its files are copied into place
//   npm run private:push    copy changed files back into private-data/, commit and push
//   npm run private:status  say whether the data is here
//
// Without it the code still runs; the tests that need the data are named and counted as
// skipped (tools/test.mjs), and skips fail the run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const STORE = path.join(ROOT, "private-data");
/** The paths, relative to the repo root, that come from the private repo. */
export const PRIVATE_PATHS = ["goldens", "design-agent-data", "precedents", "tests/fixtures/rs3", "packages/pricing/rates.json", "packages/pricing/test/pricing.test.ts"];

/** True when the shop data is in place (its goldens manifest is the marker). */
export function privateDataHere(root = ROOT) {
  return fs.existsSync(path.join(root, "goldens", "MANIFEST.json"));
}

/** Why it is not here, in plain words, or "" when it is. */
export function privateDataMissing(root = ROOT) {
  return privateDataHere(root) ? ""
    : "The private shop data (goldens, job fixtures, rates) is not here: run npm run private:pull (needs read access to SafetyDav3/gerarden-private-data).";
}

/** Does this source text read a private path? */
export function readsPrivate(text) {
  return /\bgoldens\b|fixtures\/rs3|fixtures", "rs3|\bprecedents\b|design-agent-data|rates\.json|private-data\//.test(text);
}

/**
 * The test files (relative to root) that read the private data, themselves or through a
 * local file they import, however deep.
 */
export function needsPrivate(files, root = ROOT) {
  const seen = new Map();
  const needs = (abs) => {
    if (seen.has(abs)) return seen.get(abs);
    seen.set(abs, false);
    let text = "";
    try { text = fs.readFileSync(abs, "utf8"); } catch { return false; }
    let hit = readsPrivate(text);
    for (const m of hit ? [] : text.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) {
      const base = path.resolve(path.dirname(abs), m[1]);
      const cands = [base, base.replace(/\.js$/, ".ts"), `${base}.ts`, `${base}.mjs`, path.join(base, "index.ts")];
      const f = cands.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
      if (f && needs(f)) { hit = true; break; }
    }
    seen.set(abs, hit);
    return hit;
  };
  return files.filter((f) => needs(path.join(root, f)));
}

function copyTree(from, to, rel) {
  const src = path.join(from, rel);
  if (!fs.existsSync(src)) return 0;
  if (fs.statSync(src).isFile()) {
    fs.mkdirSync(path.dirname(path.join(to, rel)), { recursive: true });
    fs.copyFileSync(src, path.join(to, rel));
    return 1;
  }
  let n = 0;
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name === ".git") continue;
    n += copyTree(from, to, path.join(rel, e.name));
  }
  return n;
}

/** The shop-data tests and their helpers: `*.private.test.ts` and `*.private.ts` beside the public ones, kept in the private repo's overlay/ (same path). */
export const isOverlay = (name) => /\.private\.(test\.)?(ts|mjs)$/.test(name);
function overlayFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git" || e.name === "private-data") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) overlayFiles(p, out);
    else if (isOverlay(e.name)) out.push(p);
  }
  return out;
}

/** Copy the private repo's files from private-data/ into place; how many. */
export function place() {
  let n = 0;
  for (const p of PRIVATE_PATHS) n += copyTree(STORE, ROOT, p);
  const over = path.join(STORE, "overlay");
  if (fs.existsSync(over)) for (const f of overlayFiles(over)) { const to = path.join(ROOT, path.relative(over, f)); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(f, to); n++; }
  return n;
}

function git(args) {
  const r = spawnSync("git", ["-C", STORE, ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${(r.stderr || r.stdout).trim()}`);
  return r.stdout;
}

/** Send changed shop data back: copy it into private-data/, commit, push. */
export function push(message = "Update shop data from Ivaldi") {
  if (!fs.existsSync(path.join(STORE, ".git"))) throw new Error("No private-data/ clone: run npm run private:pull first.");
  for (const p of PRIVATE_PATHS) copyTree(ROOT, STORE, p);
  for (const f of overlayFiles(ROOT)) { const to = path.join(STORE, "overlay", path.relative(ROOT, f)); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(f, to); }
  git(["add", "-A"]);
  if (!git(["status", "--porcelain"]).trim()) { console.log("private data: nothing changed"); return; }
  git(["commit", "-q", "-m", message]);
  git(["push", "-q"]);
  console.log("private data: changes pushed to SafetyDav3/gerarden-private-data");
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const cmd = process.argv[2];
  try {
    if (cmd === "pull") process.exit(spawnSync(process.execPath, [path.join(ROOT, "tools", "fetch-private.mjs")], { stdio: "inherit" }).status ?? 1);
    else if (cmd === "push") push(process.argv[3]);
    else console.log(privateDataMissing() || "private data: here");
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
