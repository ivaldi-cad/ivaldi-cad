#!/usr/bin/env node
// Rules that must never bend, as a hook (a CLAUDE.md line is followed about 4 times in 5; a hook every time):
// no --no-verify, no force push, and no edit to a golden file except goldens/KNOWN-DIFFERENCES.md (Dave's rule: never re-bless).
// PreToolUse: exit 2 blocks the call and sends the reason back to Claude. Plain Node, no dependencies.
//   node guard.mjs bash   on Bash    node guard.mjs edit   on Write|Edit|MultiEdit|NotebookEdit
import { readFileSync } from "node:fs";

const NO_VERIFY = "git --no-verify skips the checks that keep main green. Fix what the hook or test says instead.";
const NO_FORCE = "No force push. If a branch must restart, use --force-with-lease and say so in the PR.";
const NO_GOLDEN = "Never re-bless a golden to make a test pass. Record the difference in goldens/KNOWN-DIFFERENCES.md with Dave's dated OK.";

/** The reason a shell command is refused, or null. shortcut: reads common command forms (global options, clustered flags), not every shell trick; upgrade if an agent finds a way round it. */
export function refuseCommand(cmd) {
  for (const raw of cmd.split(/[;&|\n]+/)) {
    const seg = raw.replace(/'[^']*'|"[^"]*"/g, "''"); // quoted text is a value, not an option
    const toks = seg.trim().split(/\s+/);
    const g = toks.indexOf("git");
    if (g >= 0) {
      let i = g + 1;
      while (i < toks.length && toks[i].startsWith("-")) i += /^-[Cc]$/.test(toks[i]) || /^--(git-dir|work-tree|namespace)$/.test(toks[i]) ? 2 : 1; // git's global options
      const sub = toks[i], opts = toks.slice(i + 1);
      if (opts.includes("--no-verify") || (sub === "commit" && opts.some((o) => /^-[a-zA-Z]*n/.test(o)))) return NO_VERIFY;
      if (sub === "push" && opts.some((o) => o === "--force" || /^-[a-zA-Z]*f/.test(o) || /^\+\S/.test(o))) return NO_FORCE;
    }
    if (touchesGolden(raw)) return NO_GOLDEN;
  }
  return null;
}

// A shell write to a golden: a redirect, tee, sed -i, rm, truncate, or cp/mv whose last word is the golden.
function touchesGolden(seg) {
  const m = seg.match(/goldens\/(?!KNOWN-DIFFERENCES\.md)\S*/);
  if (!m) return false;
  if (/>\s*["']?\S*goldens\//.test(seg) || /\b(tee|truncate|rm)\b|\bsed\s+(-\S*i|--in-place)/.test(seg)) return true;
  return /\b(cp|mv|install)\b/.test(seg) && /goldens\/\S*["']?\s*$/.test(seg);
}

/** The reason an edit of this path is refused, or null. */
export function refusePath(p) {
  const rel = String(p ?? "").replace(/\\/g, "/");
  if (/(^|\/)goldens\//.test(rel) && !/(^|\/)goldens\/KNOWN-DIFFERENCES\.md$/.test(rel)) return NO_GOLDEN;
  return null;
}

function input() { try { return JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { return {}; } }

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const ti = input().tool_input ?? {};
  const why = process.argv[2] === "bash" ? refuseCommand(String(ti.command ?? "")) : refusePath(ti.file_path ?? ti.notebook_path);
  if (why) { process.stderr.write(why + "\n"); process.exit(2); }
}
