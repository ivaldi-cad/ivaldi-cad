// Keeps the TypeScript node strips from each .ts file, so the next node that
// loads the same file reuses it (13 Dec 2026, "Make the test suite faster").
//
// Why: the tests start the ivaldi command, the shop tool and the server as new
// node processes hundreds of times a run, and each one strips the types from
// every .ts file it loads again. Measured on 13 Dec: one "ivaldi new" took
// 229 ms, of which about 125 ms was node stripping types; with this file it
// took 67 to 89 ms. The output is node's own (module.stripTypeScriptTypes,
// strip mode, the mode node runs .ts files in), stored under a hash of the
// source, so an edited file is stripped afresh and never served stale.
//
// tools/test.mjs loads it into every node of a test run (NODE_OPTIONS
// --import). It changes nothing outside a test run. Where this node has no
// module.registerHooks or stripTypeScriptTypes (before 22.15) it does nothing,
// and node strips as it always did.
import module from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DIR = process.env.IVALDI_TS_CACHE;
const strip = module.stripTypeScriptTypes;

/** What node would run for a .ts file's source: the same text, types blanked out, lines kept. */
export function stripped(source, dir = DIR) {
  const key = path.join(dir, `${crypto.createHash("sha256").update(source).digest("hex")}.js`);
  try { return fs.readFileSync(key, "utf8"); } catch { /* not kept yet */ }
  const out = quietly(() => strip(source, { mode: "strip" }));
  // Written beside, then renamed: two test files loading the same .ts at once never read half a file.
  const part = `${key}.${process.pid}.${crypto.randomUUID()}`;
  try { fs.writeFileSync(part, out); fs.renameSync(part, key); } catch { fs.rmSync(part, { force: true }); }
  return out;
}

// node warns that stripTypeScriptTypes is experimental, on standard error. Tests
// read the standard error of the programs they start, so that one warning is held back.
function quietly(fn) {
  const emit = process.emitWarning;
  process.emitWarning = (w, ...rest) => {
    const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type;
    if (type === "ExperimentalWarning" && /stripTypeScriptTypes/.test(String(w?.message ?? w))) return;
    return emit.call(process, w, ...rest);
  };
  try { return fn(); } finally { process.emitWarning = emit; }
}

const FORMATS = { "module-typescript": "module", "commonjs-typescript": "commonjs" };

if (DIR && typeof module.registerHooks === "function" && typeof strip === "function") {
  fs.mkdirSync(DIR, { recursive: true });
  module.registerHooks({
    load(url, context, nextLoad) {
      const r = nextLoad(url, context);
      const format = FORMATS[r.format];
      // node refuses to strip a .ts under node_modules; left to node, it still does.
      if (!format || r.source == null || url.includes("/node_modules/")) return r;
      return { ...r, format, source: stripped(Buffer.from(r.source).toString("utf8")), shortCircuit: true };
    },
  });
}
