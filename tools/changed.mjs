// What a GitHub run has to test, from the files it changes (steps GP3a and GP3, 24 Dec 2026).
//   node tools/changed.mjs        decides: writes run=all, docs, quick or passed for test.yml and windows-desktop.yml
//   node tools/changed.mjs light  lists the light test files, which docs and quick run
//   node tools/changed.mjs ran    a test job that ended well: hands on the test files node finished in it (IVALDI_FINISHED)
//   node tools/changed.mjs lost   after a red test job: writes the jobs to do once more, or fails when one was not a lost machine
//   node tools/changed.mjs gate   the last job of test.yml: fails unless every job that had to run ran and passed
// Anything it cannot work out runs everything.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UNKNOWN_WEIGHT, machineLost, ranOnce } from "./test-run.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

// The documents that are safe: only light tests read them (tests/changed.test.mjs holds that). A file not named here
// is code. Left out: THIRD_PARTY.md, which the Windows installer packs (packages/desktop/package-windows.mjs), and
// docs/roadmap-assets: tools/compare-renders.mjs, which a heavy test runs, prints a logo from it.
const DOCUMENT = /^((CLAUDE|DECISIONS|HANDOFF|PLAN|PROOF|SETUP|STATUS)\.md|docs\/(?!roadmap-assets\/).+\.(md|html|pdf|png|jpg|svg))$/;
export const isDocument = (file) => DOCUMENT.test(file);

/**
 * all: every test. docs: only documents changed, so the light tests settle it. quick: a draft with code in it gets the
 * light tests now and every test when it is ready. The merge queue and a push to main run everything, documents too.
 * passed: a push to main of the very commit a merge run just passed (its id in `merged`) has nothing left to prove.
 */
export function decide({ event, draft = false, files, merged }) {
  if (event === "push" && merged) return "passed";
  if (event !== "pull_request" || !files?.length) return "all";
  if (files.every(isDocument)) return "docs";
  return draft ? "quick" : "all";
}

/** The id of the merge run in which every test passed on this exact commit, if there is one. `api` reads a GitHub address of this repo. */
export function mergeRunOf(sha, api) {
  const { workflow_runs } = api(`actions/workflows/test.yml/runs?event=merge_group&head_sha=${sha}`);
  return workflow_runs.find((r) => r.event === "merge_group" && r.head_sha === sha
    && api(`actions/runs/${r.id}/jobs?per_page=100`).jobs.some((j) => j.name === "every test" && j.conclusion === "success"))?.id;
}

/**
 * The test jobs to do once more: those GitHub took the machine from (tools/test-run.mjs machineLost). `wrong` names every
 * job that ended badly in any other way, and then nothing is done again. `jobs` is GitHub's list, `look` reads one job's log and notes.
 */
export function lostJobs(jobs, look) {
  const bad = jobs.filter((j) => /^test \(\d+\)$/.test(j.name) && j.conclusion !== "success");
  const lost = bad.filter((j) => machineLost({ conclusion: j.conclusion, ...look(j) }));
  return { shards: lost.map((j) => Number(j.name.match(/\d+/)[0])), wrong: bad.filter((j) => !lost.includes(j)).map((j) => j.name) };
}

/** A test file as git names it, from the name node gives it: whole, and with backslashes on Windows. */
export const repoName = (file, root = ROOT, at = path) => at.relative(root, at.resolve(root, file)).replaceAll(at.sep, "/");

/**
 * Why the one required check is red, or "" when it is green. `needs` is GitHub's own record of the jobs before it. The
 * only skips with a reason: the full jobs on documents or a draft, the light job when every test runs, both when a
 * merge run passed this very commit, and the second try when no machine was lost. The only red job with a reason: a test
 * job whose machine was lost and that passed the second time. A job it does not know is red: say here what is expected of it.
 */
export function gate(needs, files) {
  const run = needs.pick?.outputs?.run;
  const none = { pick: "success", test: "skipped", lost: "skipped", again: "skipped", quick: "skipped" };
  const want = { all: { ...none, test: "success" }, docs: { ...none, quick: "success" }, passed: none };
  want.quick = want.docs;
  // The lost job passes only when every test job that failed had lost its machine.
  if (needs.test?.result === "failure" && needs.lost?.result === "success") Object.assign(want.all, { test: "failure", lost: "success", again: "success" });
  if (!Object.hasOwn(want, run)) return `the pick job did not say what to run (it ended in ${needs.pick?.result})`;
  const unknown = Object.keys(needs).filter((job) => !Object.hasOwn(none, job)).map((job) => `${job} is a job the check does not know`);
  const ended = Object.entries(want[run]).filter(([job, result]) => needs[job]?.result !== result)
    .map(([job, result]) => `${job} ended in ${needs[job]?.result}, not ${result}`);
  const ran = [needs.test, needs.again].flatMap((job) => Object.values(job?.outputs ?? {})).filter(Boolean).map((list) => JSON.parse(list));
  return [...unknown, ...ended, run === "all" && !ended.length && ranOnce(files, ran)].filter(Boolean).join("; ");
}

/** The files a pull request changes, or by hand the files this branch changes; a renamed file under both its names. Throws when git cannot say. */
export function changedFiles(event, cwd = ROOT) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 2 ** 20 });
  let base = "HEAD^1";
  // GitHub checks a pull request out merged into its base; with no second parent this is some other commit.
  if (event === "pull_request") git("rev-parse", "--verify", "HEAD^2");
  // By hand: the main that is already here. Never a fetch: --depth=1 once cut the local history short.
  else base = git("merge-base", "origin/main", "HEAD").trim();
  return git("diff", "--name-only", "--no-renames", "-z", base, "HEAD").split("\0").filter(Boolean);
}

// Heavy: the browser and render tests, any file of 10 s or more (tools/test-weights.json), and these, which start a
// browser or build the app under another name. A new one not listed fails the quick job, which has no browser.
const HEAVY = new Set([
  "packages/app/test/build.test.ts", "packages/app/test/preview.test.ts", "packages/app/test/tools.test.ts",
  "packages/cli/test/errors.outputs.test.ts", "packages/cli/test/shop-run.test.ts", "packages/cli/test/table-leg.test.ts", "packages/cli/test/walk-faults.test.ts",
  "packages/drawings/test/cover.test.ts", "packages/server/test/server.test.ts",
  "tests/desktop-launch.test.mjs", "tests/fonts.test.mjs", "tests/render-signoff.test.mjs",
]);
export const isHeavy = (file, weights) => /\.browser\.test\.ts$|^packages\/render\//.test(file) || HEAVY.has(file) || (weights[file] ?? UNKNOWN_WEIGHT) >= 10;

/** Every tracked test file, light and heavy. */
export function testFiles() {
  const weights = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/test-weights.json"), "utf8"));
  const files = execFileSync("git", ["ls-files", "-z", "tests", "packages"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter((f) => /\.test\.(mjs|ts)$/.test(f));
  return { light: files.filter((f) => !isHeavy(f, weights)), heavy: files.filter((f) => isHeavy(f, weights)) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const github = (at) => execFileSync("gh", ["api", `repos/${process.env.GITHUB_REPOSITORY}/${at}`], { encoding: "utf8", stdio: "pipe", timeout: 60_000, maxBuffer: 64 * 2 ** 20 });
  const say = (name, value) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`); };
  const every = () => Object.values(testFiles()).flat();
  if (process.argv[2] === "light") console.log(testFiles().light.join("\n"));
  else if (process.argv[2] === "ran") {
    const index = process.env.IVALDI_SHARD.split("/")[0];
    const files = fs.readFileSync(process.env.IVALDI_FINISHED, "utf8").split("\n").filter(Boolean).map((f) => repoName(f)).sort();
    console.log(`test job ${index} ran these ${files.length} test files to the end:\n${files.join("\n")}`);
    say(`ran${index}`, JSON.stringify(files));
  } else if (process.argv[2] === "lost") {
    const { jobs } = JSON.parse(github(`actions/runs/${process.env.GITHUB_RUN_ID}/attempts/${process.env.GITHUB_RUN_ATTEMPT}/jobs?per_page=100`));
    const seen = new Map();
    for (const { id, name, conclusion } of jobs) if (conclusion === "failure" && /^test \(/.test(name)) {
      // Not with gh: it refuses to print a log with colour codes in it. GitHub sends the reader on to another host, and
      // fetch leaves the token behind there (the Fetch standard; a test holds it).
      const r = await fetch(`${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/actions/jobs/${id}/logs`,
        { headers: { authorization: `Bearer ${process.env.GH_TOKEN}` }, signal: AbortSignal.timeout(60_000) });
      // A machine that is gone leaves no log: 404. Any other trouble ends this job, and the check, red.
      if (!r.ok && r.status !== 404) throw new Error(`the log of ${name} could not be read: ${r.status}`);
      seen.set(id, { log: r.ok ? await r.text() : "", notes: JSON.parse(github(`check-runs/${id}/annotations`)).map((n) => n.message) });
    }
    const { shards, wrong } = lostJobs(jobs, ({ id }) => seen.get(id) ?? { log: "", notes: [] });
    const names = shards.map((n) => `test (${n})`).join(", ");
    const words = [names && `GitHub shut down the machine of ${names} before its tests ended. That is not a failed test.`,
      wrong.length ? `Nothing is done again: ${wrong.join(", ")} ended badly on its own.` : names ? `${names} is done once more in this run.` : "No test job ended badly."].filter(Boolean).join(" ");
    console.log(words);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${words}\n`);
    if (wrong.length || !names) process.exitCode = 1;
    else say("shards", JSON.stringify(shards));
  } else if (process.argv[2] === "gate") {
    const needs = JSON.parse(process.env.NEEDS), wrong = gate(needs, every());
    if (needs.again?.result === "success") console.log(`GitHub shut down a machine: test job ${JSON.parse(needs.lost.outputs.shards).join(", ")} was done again, and passed`);
    console.log(wrong || "every job that had to run ran and passed");
    if (wrong) process.exitCode = 1;
  } else {
    const event = process.env.GITHUB_EVENT_NAME;
    let files, merged;
    // The queue and main run everything whatever changed.
    if (!event || event === "pull_request") try { files = changedFiles(event); } catch (e) { console.log(`The changed files could not be worked out: ${e.message}`); }
    // Only test.yml gives a token: the Windows run on main always runs, and keeps the installer others start from.
    if (event === "push" && process.env.GH_TOKEN) try {
      merged = mergeRunOf(process.env.GITHUB_SHA, (at) => JSON.parse(github(at)));
      // tools/roadmap.mjs reads this line to find the log with the tests in it.
      console.log(merged ? `every test passed on this commit in merge run ${merged}` : "no merge run passed this commit");
    } catch (e) { console.log(`The merge run could not be looked up: ${e.message}`); }
    const run = decide({ event, draft: process.env.DRAFT === "true", files, merged });
    console.log(`${event ?? "by hand"}: run ${run}\n${(files ?? []).map((f) => `${isDocument(f) ? "document" : "code    "} ${f}`).join("\n")}`);
    say("run", run);
  }
}
