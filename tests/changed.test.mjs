// Which tests a GitHub run needs (tools/changed.mjs, step GP3a): a wrong "documents only" would let code land untested.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { changedFiles, decide, isDocument, testFiles } from "../tools/changed.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replaceAll("\r\n", "\n");
const pr = (files, draft = false) => decide({ event: "pull_request", draft, files });

test("documents only is docs, draft or not; one other file makes it code", () => {
  const docs = ["PLAN.md", "docs/steps/2.1.md", "docs/roadmap.html", "docs/Ivaldi CAD Roadmap.pdf"];
  assert.equal(pr(docs), "docs");
  assert.equal(pr(docs, true), "docs");
  assert.equal(decide({ event: "merge_group", files: docs }), "docs");
  for (const f of ["packages/core/src/bed.ts", "package.json", ".github/workflows/test.yml", "tools/test.mjs", "tests/fixtures/d2/README.md", "docs/history/ui-options/a.mjs", "docs/phase0/fusion-import.json",
    "docs/roadmap-assets/gerarden-logo.png", ".claude/agents/a.md", "README.md", "THIRD_PARTY.md", "packages/PLAN.md", "docs", "xdocs/a.md", "docs/a.md\n.ts", "new-thing"]) {
    assert.equal(pr([...docs, f]), "all", f);
    assert.equal(decide({ event: "merge_group", draft: true, files: [...docs, f] }), "all", `the queue always runs every test: ${f}`);
    assert.equal(pr([f], true), "quick", f);
  }
});

test("a push, an unknown event, or files that could not be worked out run everything, on a draft too", () => {
  for (const event of ["push", "workflow_dispatch", undefined]) assert.equal(decide({ event, files: ["PLAN.md"] }), "all");
  for (const files of [undefined, []]) for (const draft of [true, false]) assert.equal(pr(files, draft), "all");
});

test("git's list: a rename counts under both names, a deletion counts, and what is not a merge is refused", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-changed-")), up = path.join(dir, "up"), clone = path.join(dir, "clone");
  try {
    const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8", stdio: "pipe" });
    const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(up, f)), { recursive: true }); fs.writeFileSync(path.join(up, f), s); };
    const commit = (m) => { git(up, "add", "-A"); git(up, "commit", "-qm", m); };
    fs.mkdirSync(up);
    git(up, "init", "-qb", "main");
    put("src/a.ts", "one\ntwo\nthree\n"); put("docs/old.md", "old\n"); commit("base");
    git(up, "checkout", "-qb", "change");
    fs.renameSync(path.join(up, "src/a.ts"), path.join(up, "docs/a.md")); fs.rmSync(path.join(up, "docs/old.md")); commit("move code into docs, delete a document");
    git(up, "checkout", "-q", "main"); put("lib/landed.ts", "x\n"); commit("main moves on");
    assert.throws(() => changedFiles("pull_request", up), "one parent: not a pull request's merge");
    git(up, "checkout", "-qb", "merged"); git(up, "merge", "-q", "--no-edit", "change");
    const want = ["docs/a.md", "docs/old.md", "src/a.ts"];
    assert.deepEqual(changedFiles("pull_request", up).sort(), want);
    assert.equal(pr(want), "all", "code renamed to a document is still code");
    git(dir, "clone", "-q", "-b", "merged", up, clone);
    assert.deepEqual(changedFiles("merge_group", clone).sort(), want);
    // A document stacked in the queue on code that has not landed: the code counts too.
    put("docs/next.md", "n\n"); commit("next in the queue"); git(clone, "pull", "-q");
    assert.deepEqual(changedFiles("merge_group", clone).sort(), ["docs/a.md", "docs/next.md", "docs/old.md", "src/a.ts"]);
    git(clone, "remote", "remove", "origin");
    assert.throws(() => changedFiles("merge_group", clone), "main cannot be fetched");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("no heavy test, and no program or tool it uses, reads a document on the safe list; every test that reads one is light", () => {
  const { light, heavy } = testFiles();
  // A path written whole ("docs/x.md", "PLAN.md") or in pieces (path.join(ROOT, "docs", ...)), comments left out.
  const reads = (f) => [...read(f).replace(/^\s*(\/\/|\*).*$/gm, "").matchAll(/(["'`])((?:(?!\1).)+)\1/g)].map((m) => m[2]).filter((s) => s === "docs" || isDocument(s));
  const tools = heavy.flatMap((f) => [...read(f).matchAll(/tools\/[\w-]+\.(?:mjs|ts)/g)].map((m) => m[0])).filter((f) => fs.existsSync(path.join(ROOT, f)));
  const programs = execFileSync("git", ["ls-files", "packages/*.ts", "packages/*.tsx", "packages/*.mjs"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => f && !/\/test\//.test(f));
  assert.deepEqual([...new Set([...heavy, ...tools, ...programs])].flatMap((f) => reads(f).map((d) => `${f} reads ${d}`)), []);
  // The tests that read documents today, found by reading every test (24 Dec 2026): the detector sees them and they are light.
  for (const f of ["tests/brand-files.test.ts", "tests/preflight.test.mjs", "tests/product-name.test.mjs", "tests/roadmap.test.mjs", "packages/cli/test/phase6.test.ts", "packages/mcp/test/mcp.test.ts"]) {
    assert.ok(light.includes(f), `${f} is light`);
    assert.ok(reads(f).length, `the detector sees ${f}`);
  }
});

test("the workflow: a draft or a failed document test never reports test (1) to test (12) as passed, and no main or queue run is cancelled", () => {
  const yml = read(".github/workflows/test.yml");
  assert.match(yml, /types: \[opened, synchronize, reopened, ready_for_review\]/);
  // Every test unless told docs or quick, so an empty answer runs everything; the short jobs only on docs.
  assert.match(yml, /if: \$\{\{ !cancelled\(\) && needs\.pick\.outputs\.run != 'docs' && needs\.pick\.outputs\.run != 'quick' \}\}/);
  assert.match(yml, /if: \$\{\{ !cancelled\(\) && needs\.pick\.outputs\.run == 'docs' \}\}/);
  assert.match(yml, /QUICK: \$\{\{ needs\.quick\.result \}\}\n\s+run: .*\[ "\$QUICK" = success \]/);
});

test("a newer push cancels an older run of the same kind only: never a draft run a ready one or the other way round, and nothing on main or in the queue", () => {
  const yml = read(".github/workflows/test.yml");
  // The workflow's own expressions: ==, && and || mean the same in JavaScript for these values.
  const [group, cancel] = ["group: tests-", "cancel-in-progress: "].map((k) => new Function("github", "format", `return ${yml.split(`  ${k}\${{ `)[1].split(" }}\n")[0]}`));
  const format = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => String(a[i]));
  let id = 0;
  const run = (event_name, ref, draft) => ({ event_name, ref, run_id: ++id, event: draft === undefined ? {} : { pull_request: { draft } } });
  /** Whether the second run stops the first, running or waiting. */
  const stops = (first, second) => group(first, format) === group(second, format);
  const pull = (draft, n = 1) => run("pull_request", `refs/pull/${n}/merge`, draft);
  assert.equal(stops(pull(false), pull(true)), false, "a late draft run leaves the full run alone");
  assert.equal(stops(pull(true), pull(false)), false, "a ready run leaves the draft run alone");
  for (const draft of [true, false]) {
    assert.equal(stops(pull(draft), pull(draft)) && cancel(pull(draft), format), true, "a newer push, same kind");
    assert.equal(stops(pull(draft, 1), pull(draft, 2)), false, "another pull request");
  }
  for (const [event, ref] of [["push", "refs/heads/main"], ["merge_group", "refs/heads/gh-readonly-queue/main/pr-1-a"]]) {
    assert.equal(stops(run(event, ref), run(event, ref)) || cancel(run(event, ref), format), false, event);
  }
});
