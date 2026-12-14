// The goldens manifest (QA 2026-12-09, H7 and M18): goldens/MANIFEST.json
// holds the sha256 of every file under goldens/, so an edit to any byte fails
// a test (tests/goldens-manifest.test.mjs) instead of quietly re-blessing a
// golden, and each golden's state: rebuilt (a template builds it and every
// test compares the build with the golden), partial, or not-built. A release
// refuses while any golden is not rebuilt (tools/release-check.mjs).
//
// Usage:
//   node tools/goldens-manifest.mjs            what differs from the manifest (exit 1 if anything does)
//   node tools/goldens-manifest.mjs --add      add files that are new under goldens/; never changes a hash
//   node tools/goldens-manifest.mjs --accept <path> --ok "Dave 2026-12-09: ..."
//                                              take a changed file's new hash; only with Dave's dated OK,
//                                              which is written beside it (CLAUDE.md: never re-bless a golden)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const GOLDENS = path.join(ROOT, "goldens");
export const MANIFEST = path.join(GOLDENS, "MANIFEST.json");

/** Every file under goldens/ but the manifest, as forward-slash paths relative to goldens/. */
export function goldenFiles() {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      // KNOWN-DIFFERENCES.md is where Dave's dated OKs are written: a log, not a golden.
      else if (p !== MANIFEST && e.name !== "KNOWN-DIFFERENCES.md") out.push(path.relative(GOLDENS, p).split(path.sep).join("/"));
    }
  };
  walk(GOLDENS);
  return out.sort();
}
export const sha = (rel) => crypto.createHash("sha256").update(fs.readFileSync(path.join(GOLDENS, rel))).digest("hex");
export const readManifest = () => JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
/** The goldens a release still waits on: every one not rebuilt, but those Dave dropped with his dated word (state "dropped"). */
export const pendingGoldens = (m = readManifest()) => m.goldens.filter((g) => g.state !== "rebuilt" && !(g.state === "dropped" && /^Dave,? 20\d\d-\d\d-\d\d\b/.test(g.dropped ?? "")));
/** "rebuilt 4 of 14 (1 dropped)": the count the test run and the release gate print. */
export const goldenCount = (m = readManifest()) => {
  const dropped = m.goldens.filter((g) => g.state === "dropped" && !pendingGoldens(m).includes(g)).length, all = m.goldens.length - dropped;
  return `rebuilt ${all - pendingGoldens(m).length} of ${all}${dropped ? ` (${dropped} dropped)` : ""}`;
};

/** What differs: files changed, missing (in the manifest, not on disk) and new (on disk, not in the manifest). */
export function differences(m = readManifest()) {
  const files = goldenFiles();
  const changed = files.filter((f) => m.files[f] && m.files[f].sha256 !== sha(f));
  const missing = Object.keys(m.files).filter((f) => !files.includes(f));
  const added = files.filter((f) => !m.files[f]);
  return { changed, missing, added };
}

const write = (m) => fs.writeFileSync(MANIFEST, JSON.stringify(m, null, 2) + "\n");

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const m = readManifest();
  if (args[0] === "--add") {
    const { added } = differences(m);
    for (const f of added) m.files[f] = { sha256: sha(f) };
    m.files = Object.fromEntries(Object.entries(m.files).sort(([a], [b]) => a.localeCompare(b)));
    write(m);
    console.log(added.length ? `Added ${added.length}:\n${added.map((f) => "  " + f).join("\n")}` : "Nothing new.");
  } else if (args[0] === "--accept") {
    const f = args[1], i = args.indexOf("--ok"), ok = i > 0 ? args[i + 1] : undefined;
    if (!f || !m.files[f]) { console.error(`Give a file the manifest has, as goldens/ names it.`); process.exit(2); }
    if (!ok || !/\b20\d\d-\d\d-\d\d\b/.test(ok)) { console.error(`A changed golden is taken only with Dave's dated OK: --ok "Dave 2026-12-09: why". Put the difference in goldens/KNOWN-DIFFERENCES.md too.`); process.exit(2); }
    m.files[f] = { sha256: sha(f), accepted: ok };
    write(m);
    console.log(`Took the new ${f}: ${ok}`);
  } else {
    const d = differences(m);
    const lines = [...d.changed.map((f) => `changed  ${f}`), ...d.missing.map((f) => `missing  ${f}`), ...d.added.map((f) => `new      ${f}`)];
    console.log(lines.length ? lines.join("\n") : `Every golden file is as the manifest says (${Object.keys(m.files).length} files).`);
    const pending = pendingGoldens(m);
    console.log(`Goldens ${goldenCount(m)}.${pending.length ? ` Not yet: ${pending.map((g) => `${g.name} (${g.state})`).join("; ")}.` : ""}`);
    process.exit(lines.length ? 1 : 0);
  }
}
