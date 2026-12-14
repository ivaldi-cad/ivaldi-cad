// Tests the commit itself, not the working tree (QA 2026-12-09, H8): makes a
// clean git worktree of HEAD (or the commit given), gives it a node_modules
// folder of its own, runs npm test there, and takes it all down again.
//
// Third-party packages are linked to the main tree's node_modules (nothing is
// downloaded); every @gerarden-cad/<pkg> is linked to the worktree's OWN
// packages/<pkg>, so a commit that leaves out a file another package needs
// fails here even while that file sits in the main tree. Before the tests run
// it proves that: the real path of @gerarden-cad/core must be inside the
// worktree, or it stops.
//
// Usage: node tools/clean-head.mjs [commit] [--keep]   (--keep leaves the worktree for a look)
//        node tools/clean-head.mjs --here   (in a worktree of its own, a helper's: link its node_modules the
//        same way, from the main tree's, and leave them; nothing is run or removed)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const here = args.includes("--here");
const git = (a, cwd) => spawnSync("git", a, { cwd, encoding: "utf8" }).stdout.trim();
// The main tree: the one whose .git the worktrees share; its node_modules is the one npm installed.
const ROOT = path.dirname(path.resolve(git(["rev-parse", "--path-format=absolute", "--git-common-dir"], process.cwd())));
const keep = args.includes("--keep");
const commit = args.find((a) => !a.startsWith("--")) ?? "HEAD";
const sh = (cmd, a, cwd = ROOT, inherit = false) => {
  const r = spawnSync(cmd, a, { cwd, encoding: "utf8", stdio: inherit ? "inherit" : "pipe", shell: process.platform === "win32" && cmd === "npm" });
  if (r.error) throw r.error;
  return r;
};

let wt;
if (here) {
  wt = git(["rev-parse", "--show-toplevel"], process.cwd());
  if (path.resolve(wt).toLowerCase() === ROOT.toLowerCase()) { console.error("--here is for a worktree of its own, not the main tree."); process.exit(2); }
  if (fs.existsSync(path.join(wt, "node_modules"))) { console.error(`${wt} already has node_modules.`); process.exit(2); }
} else {
  wt = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-clean-head-"));
  fs.rmdirSync(wt);
  const add = sh("git", ["worktree", "add", "--detach", wt, commit]);
  if (add.status !== 0) { console.error(add.stderr); process.exit(1); }
}
const sha = sh("git", ["rev-parse", "--short", "HEAD"], wt).stdout.trim();
console.log(`Clean copy of ${commit} (${sha}) in ${wt}`);

const links = [];
const link = (target, at) => { fs.symlinkSync(target, at, "junction"); links.push(at); };

/** A node_modules of the worktree's own: third-party entries linked to the main tree, our packages to the worktree's. */
function modules(fromDir, toDir) {
  if (!fs.existsSync(fromDir)) return;
  fs.mkdirSync(toDir, { recursive: true });
  for (const e of fs.readdirSync(fromDir, { withFileTypes: true })) {
    const from = path.join(fromDir, e.name), to = path.join(toDir, e.name);
    if (e.name === "@gerarden-cad") {
      fs.mkdirSync(to);
      for (const p of fs.readdirSync(from)) {
        const real = fs.realpathSync(path.join(from, p));
        const rel = path.relative(ROOT, real);
        if (rel.startsWith("..")) throw new Error(`@gerarden-cad/${p} points outside the repo: ${real}`);
        link(path.join(wt, rel), path.join(to, p));
      }
    } else if (e.isDirectory() || e.isSymbolicLink()) {
      link(fs.realpathSync(from), to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

let code = 1;
try {
  modules(path.join(ROOT, "node_modules"), path.join(wt, "node_modules"));
  if (fs.existsSync(path.join(wt, "spike"))) modules(path.join(ROOT, "spike", "node_modules"), path.join(wt, "spike", "node_modules"));
  const core = fs.realpathSync(path.join(wt, "node_modules", "@gerarden-cad", "core"));
  if (!core.toLowerCase().startsWith(fs.realpathSync(wt).toLowerCase() + path.sep)) {
    throw new Error(`@gerarden-cad/core resolves to ${core}, outside the clean copy: this would test the main tree.`);
  }
  console.log(`@gerarden-cad/core resolves inside the clean copy: ${core}`);
  if (here) { console.log(`Linked node_modules in ${wt}; take the links down with rmdir before removing the worktree.`); process.exit(0); }
  code = sh("npm", ["test"], wt, true).status ?? 1;
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
} finally {
  if (keep) console.log(`Kept: ${wt}`);
  else {
    // Take the links down one by one first, so nothing below a link is ever removed.
    for (const l of links.reverse()) { try { if (fs.lstatSync(l).isSymbolicLink()) fs.unlinkSync(l); } catch { try { fs.rmdirSync(l); } catch { /* left for git */ } } }
    const left = links.filter((l) => { try { fs.lstatSync(l); return true; } catch { return false; } });
    if (left.length) console.error(`Could not remove ${left.length} links; the worktree is kept at ${wt}.`);
    else sh("git", ["worktree", "remove", "--force", wt]);
  }
}
console.log(`Clean copy of ${sha}: npm test exit ${code}`);
process.exit(code);
