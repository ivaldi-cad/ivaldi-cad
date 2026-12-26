// What a GitHub run has to test, from the files it changes (steps GP3a, GP3 and GP3c, 24 and 25 Dec 2026).
//   node tools/changed.mjs        decides: writes run=all, part, docs, quick or passed for test.yml, with the files of a part, and windows=yes, no, passed or save for windows-desktop.yml
//   node tools/changed.mjs beside, and alone  list the light test files, which docs and quick run: those that go beside others, and those that go one at a time (step GP3h)
//   node tools/changed.mjs once   the end of the quick job: fails unless node finished each light test file once (IVALDI_FINISHED)
//   node tools/changed.mjs ran    a test job that ended well: hands on the test files node finished in it (IVALDI_FINISHED)
//   node tools/changed.mjs lost   after a red test job: writes the jobs to do once more, or fails when one was not a lost machine
//   node tools/changed.mjs gate   the last job of test.yml: fails unless every job that had to run ran and passed
// Anything it cannot work out runs everything.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { QUIET_GAIN, UNKNOWN_WEIGHT, isQuiet, isTimed, machineLost, ranOnce } from "./test-run.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

// The documents that are safe: only light tests read them (tests/changed.test.mjs holds that). A file not named here
// is code. Left out: THIRD_PARTY.md, which the Windows installer packs (packages/desktop/package-windows.mjs), and
// docs/roadmap-assets: tools/compare-renders.mjs, which a heavy test runs, prints a logo from it.
const DOCUMENT = /^((CLAUDE|DECISIONS|HANDOFF|PLAN|PROOF|SETUP|STATUS)\.md|docs\/(?!roadmap-assets\/).+\.(md|html|pdf|png|jpg|svg))$/;
export const isDocument = (file) => DOCUMENT.test(file);

// What decides or runs the tests, and what builds the app every browser test opens: a change to it runs all of them.
const RUNNER = /^(tools\/(test[^/]*|changed|finished|preflight|ts-cache|goldens-manifest)|packages\/app\/build)\.mjs$/;
// Two lists that only light tests and the choosing itself read.
const LISTS = ["tools/test-weights.json", "tests/rules-hardcoded.counts.json"];
const SHEET = /^packages\/app\/src\/.+\.css$/;
/** Whether the heavy tests a changed file touches can be told: code, a document, a list, a style sheet of the app, or a type settings file, which every type check reads before the line. Any other file (a fixture, a lockfile, a workflow, a script) is not known, and runs everything. */
export const isKnown = (file) => isDocument(file) || LISTS.includes(file) || SHEET.test(file) || /^tsconfig[\w.-]*\.json$/.test(file) || (/^(packages|tests|tools)\/.+\.(tsx?|mjs)$/.test(file) && !RUNNER.test(file));

/**
 * all: every test. part: a ready pull request gets the light tests and the heavy ones it touches; the merge line runs every
 * test on the commit that lands (step GP3c). docs: only documents changed, so the light tests settle it. quick: a draft with
 * code in it gets the light tests. The merge queue, a push to main and the label `full` run everything, documents too.
 * passed: a push to main of the very commit a merge run just passed (its id in `merged`) has nothing left to prove.
 */
export function decide({ event, draft = false, full = false, files, merged }) {
  if (event === "push" && merged) return "passed";
  if (event !== "pull_request" || full || !files?.length) return "all";
  if (files.every(isDocument)) return "docs";
  if (draft) return "quick";
  return files.every(isKnown) ? "part" : "all";
}

/** The repo's files a test file imports, as git names them. */
export const importsOf = (file, source) => [...source.matchAll(/\b(?:from|import)\s*\(?\s*(["'])([^"'\n]+)\1/g)].flatMap(([, , name]) => {
  if (name.startsWith(".")) return [path.posix.join(path.posix.dirname(file), name)];
  const [, pkg, rest] = name.match(/^@gerarden-cad\/([^/]+)(?:\/(.+))?$/) ?? [];
  return pkg ? [`packages/${pkg}/${!rest ? "src/index.ts" : /\.\w+$/.test(rest) ? rest : `src/${rest}.ts`}`] : [];
});

/** Whether a text names a file by its file name: in a path, a command or a note. */
const names = (text, file) => new RegExp(`(?<![\\w.-])${path.posix.basename(file).replace(/[^\w-]/g, "\\$&")}(?![\\w-])`).test(text);

/** A file and every file it reaches by imports, as far as they are `within`. */
function reach(file, read, within, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const f of importsOf(file, read(file))) if (within.test(f)) reach(f, read, within, seen);
  return seen;
}

/** Where a test and the helpers it imports live. */
const HELPERS = /^(packages\/[^/]+\/test|tests)\//;

/**
 * Which heavy tests open the screen a changed style sheet is for. A sheet that main.tsx loads, itself or through a panel, is the new
 * screen's; one that index.html links is the old screen's (next/switch.ts turns it off on the new one); one that nothing loads counts for both.
 * shortcut: every sheet in the bundle is taken for the new screen's, as all are today; look again when the old screen goes (its tests then open the new one).
 */
function opening(files, read) {
  const sheets = files.filter((f) => SHEET.test(f));
  if (!sheets.length) return () => false;
  const app = "packages/app/src/", bundle = reach(`${app}main.tsx`, read, /^packages\/app\/src\//), page = read(`${app}index.html`);
  const linked = (f) => page.includes(`href="${f.slice(app.length)}"`), isNew = sheets.some((f) => bundle.has(f) || !linked(f)), isOld = sheets.some((f) => linked(f) || !bundle.has(f));
  return (test) => {
    // The test with the helpers it imports: next.page.ts opens the new screen for most.
    const text = [...reach(test, read, HELPERS)].map(read).join("\n");
    if (!/from "playwright"/.test(text) || !/\/build\.mjs"/.test(text)) return false;
    const opensNew = text.includes("screen=new");
    return (isNew && opensNew) || (isOld && (!opensNew || /screen=(old|\$\{)/.test(read(test))));
  };
}

/** Which heavy tests take a changed file in through the index of a package, their own import or that of a helper they import; an index reaches other packages too. */
function feeling(files, read) {
  const known = new Map();
  const reaches = (index) => {
    if (!known.has(index)) { const all = reach(index, read, /^packages\/[^/]+\/src\//); known.set(index, files.some((f) => all.has(f))); }
    return known.get(index);
  };
  return (test) => [...reach(test, read, HELPERS)].flatMap((f) => importsOf(f, read(f))).some((i) => /^packages\/[^/]+\/src\/index\.ts$/.test(i) && reaches(i));
}

/**
 * The heavy test files a change touches: those it changed, then those that import a changed file, then those that name one,
 * then those that open the screen of a changed style sheet, then those that take a changed file in through a package's index (step GP3g),
 * each the quickest first, as many as fit in `room` seconds by their weights. The rest are `left` to the merge line.
 * shortcut: for code a direct import, a name or an index is all it looks at, so a file reached through any other is left to the merge line, as every heavy test is; follow imports further when the line turns red too often.
 */
export function touched(files, heavy, weights, read, room = 600) {
  const cost = (f) => weights[f] ?? UNKNOWN_WEIGHT, run = [], left = [];
  const own = heavy.filter((f) => files.includes(f)), using = heavy.filter((f) => !own.includes(f) && importsOf(f, read(f)).some((i) => files.includes(i)));
  const naming = heavy.filter((f) => !own.includes(f) && !using.includes(f) && files.some((i) => names(read(f), i)));
  const opens = opening(files, read), showing = heavy.filter((f) => ![own, using, naming].some((l) => l.includes(f)) && opens(f));
  const feels = feeling(files, read), behind = heavy.filter((f) => ![own, using, naming, showing].some((l) => l.includes(f)) && feels(f));
  for (const f of [own, using, naming, showing, behind].flatMap((l) => l.sort((a, b) => cost(a) - cost(b)))) {
    if (cost(f) > room) left.push(f);
    else { room -= cost(f); run.push(f); }
  }
  return { run, left };
}

// Left to the Windows jobs of the merge line: code and tests that those jobs only reach through another file. They do pack all
// of packages, so a break in it can show there first. packages/server starts, saves and locks files there, so it counts.
// A file not named here runs them.
const FAR = /^(packages\/(app|brep|cli|core|drawings|geom|mcp|pricing|render|shop|solver)\/(src|test)\/.+\.(tsx?|css)|packages\/server\/test\/.+\.ts|tests\/(?!desktop-)[\w.-]+\.test\.(ts|mjs))$/;
// What they build from, change or import by its own path: packages/app/build.mjs, package-installer.mjs, desktop-launch. render.ts picks the installed program's browser, and png.ts reads its picture for shop-set.mjs.
const NEAR = ["packages/app/src/main.tsx", "packages/app/src/worker.ts", "packages/app/src/style.css", "packages/drawings/src/render.ts", "packages/render/src/png.ts", "packages/core/src/index.ts"];
export const isFeltOnWindows = (file) => NEAR.includes(file) || !(isDocument(file) || LISTS.includes(file) || FAR.test(file));
/** Whether the Windows jobs run: always in the line, on main, by hand and for the label `full`. */
export const needsWindows = ({ event, full = false, files }) => event !== "pull_request" || full || !files?.length || files.some(isFeltOnWindows);

/**
 * The id of the merge run in which every test passed on this exact commit, if there is one; or another workflow's, in which these jobs all did.
 * Of two the newest decides, and while one is going there is none. A run whose jobs have all ended is done: GitHub says so
 * of the run itself a second later. `api` reads a GitHub address of this repo.
 */
export function mergeRunOf(sha, api, workflow = "test.yml", names = ["every test"]) {
  const runs = api(`actions/workflows/${workflow}/runs?event=merge_group&head_sha=${sha}`).workflow_runs.filter((r) => r.event === "merge_group" && r.head_sha === sha)
    .sort((a, b) => Date.parse(b.run_started_at) - Date.parse(a.run_started_at))
    .map((r) => { const { jobs } = api(`actions/runs/${r.id}/jobs?per_page=100`); return { ...r, own: names.map((name) => jobs.filter((j) => j.name === name)) }; });
  const is = (r, good) => r.own.every((l) => l.length > 0 && l.every(good));
  if (!runs.length || runs.some((r) => r.status !== "completed" && !is(r, (j) => j.conclusion))) return undefined;
  return is(runs[0], (j) => j.conclusion === "success") ? runs[0].id : undefined;
}

/** The jobs of windows-desktop.yml that run on Windows. It is not a required check, so a commit can land with one of them red. */
export const WINDOWS_JOBS = ["package", "update-build", "update"];
/**
 * Whether main has its own copy of the installer people have: what a merge run saves only that run can see (step GP3f).
 * GitHub's list, and not actions/cache with lookup-only: a cache saved on Windows is not found from Linux.
 * shortcut: a cache is found by its key and its path, and the list tells only the key; change the key when the path changes.
 */
const mainHas = (key, api) => api(`actions/caches?ref=refs/heads/main&key=${key}`).actions_caches.some((c) => c.key === key && c.ref === "refs/heads/main");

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
 * only skips with a reason: the full jobs on documents or a draft, the light job when the test jobs run, both when a
 * merge run passed this very commit, and the second try when no machine was lost. The only red job with a reason: a test
 * job whose machine was lost and that passed the second time. A job it does not know is red: say here what is expected of it.
 * Less than the whole suite is for a pull request without the label `full`, and nothing else, and a part holds every light test.
 */
export function gate(needs, files, { event, full = false } = {}) {
  const run = needs.pick?.outputs?.run;
  if (["part", "docs", "quick"].includes(run) && (event !== "pull_request" || full)) return `${full ? "the label full" : event} takes the whole suite, not ${run}`;
  if (run === "passed" && event !== "push") return `${event} cannot leave its tests to another run`;
  const none = { pick: "success", test: "skipped", lost: "skipped", again: "skipped", quick: "skipped" };
  const all = { ...none, test: "success" }, want = { all, part: all, docs: { ...none, quick: "success" }, passed: none };
  want.quick = want.docs;
  // The lost job passes only when every test job that failed had lost its machine.
  if (needs.test?.result === "failure" && needs.lost?.result === "success") Object.assign(all, { test: "failure", lost: "success", again: "success" });
  if (!Object.hasOwn(want, run)) return `the pick job did not say what to run (it ended in ${needs.pick?.result})`;
  const unknown = Object.keys(needs).filter((job) => !Object.hasOwn(none, job)).map((job) => `${job} is a job the check does not know`);
  const ended = Object.entries(want[run]).filter(([job, result]) => needs[job]?.result !== result)
    .map(([job, result]) => `${job} ended in ${needs[job]?.result}, not ${result}`);
  const wrong = run === "part" && wrongPart(needs.pick.outputs.part, files);
  return [...unknown, ...ended, wrong, want[run] === all && !ended.length && !wrong && ranOnce(run === "part" ? JSON.parse(needs.pick.outputs.part) : [...files.light, ...files.heavy], ranBy(needs))].filter(Boolean).join("; ");
}

/** The files each finished test job ran. */
const ranBy = (needs) => [needs.test, needs.again].flatMap((job) => Object.values(job?.outputs ?? {})).filter(Boolean).map((list) => JSON.parse(list));

/** What is wrong with the list of a part, or "". */
function wrongPart(text, { light, heavy }) {
  let part;
  try { part = JSON.parse(text); } catch { /* no list */ }
  if (!Array.isArray(part) || !part.length) return "the pick job gave no list of the files of the part";
  const strange = part.filter((f) => !light.includes(f) && !heavy.includes(f)), missing = light.filter((f) => !part.includes(f));
  return [strange.length && `the part names what is no test file: ${strange.join(", ")}`, missing.length && `the part leaves out the light tests ${missing.join(", ")}`].filter(Boolean).join("; ");
}

/** What a green check stands for, in plain words, for the run's own page. */
export function meaning(needs, { light, heavy }) {
  const { run } = needs.pick.outputs, ran = ranBy(needs).flat(), lights = light.filter((f) => ran.includes(f)).length, heavies = heavy.filter((f) => ran.includes(f));
  const line = "The merge line runs the whole suite on the commit that lands.";
  if (run === "passed") return "Nothing ran again: the merge line ran the whole suite on this very commit.";
  if (run === "all") return `This was the whole suite: all ${lights + heavies.length} test files, each run once.`;
  if (run === "docs") return `This was the part before the line, not the whole suite: only documents changed, so the types and the ${light.length} light test files ran. ${line}`;
  if (run === "quick") return `This was a draft, not the whole suite: the types and the ${light.length} light test files ran.`;
  return `This was the part before the line, not the whole suite: the types, ${lights} light test files and ${heavies.length} of the ${heavy.length} heavy ones${heavies.length ? ` (${heavies.join(", ")})` : ""}. ${line}`;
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

// Heavy: the browser and render tests, any file of 10 s or more by the clock (tools/test-weights.json; a quiet one goes beside others), and these, which start a
// browser or build the app under another name. A new one not listed fails the quick job, which has no browser.
const HEAVY = new Set([
  "packages/app/test/build.test.ts", "packages/app/test/preview.test.ts", "packages/app/test/tools.test.ts",
  "packages/cli/test/cli.test.ts", "packages/cli/test/drawn-changes.test.ts", "packages/cli/test/errors.outputs.test.ts", "packages/cli/test/hardening.test.ts", "packages/cli/test/rules-held.test.ts", "packages/cli/test/shop-async.test.ts",
  "packages/cli/test/shop-run.test.ts", "packages/cli/test/solid-files.test.ts", "packages/cli/test/stuck-doors.test.ts", "packages/cli/test/table-leg.test.ts", "packages/cli/test/walk-faults.test.ts",
  "packages/drawings/test/cover.test.ts", "packages/drawings/test/long-notes.test.ts", "packages/mcp/test/solid-tools.test.ts", "packages/server/test/server.test.ts", "packages/server/test/shop.test.ts",
  "tests/compare-renders.test.mjs", "tests/desktop-launch.test.mjs", "tests/desktop-shop-set.test.mjs", "tests/fonts.test.mjs", "tests/render-signoff.test.mjs",
]);
// Light whatever they weigh: a change to documents only runs just the light tests, and these read a document (step GP3f). None may open a browser or build the app.
export const READERS = new Set(["packages/cli/test/phase6.test.ts"]);
export const isHeavy = (file, weights, source) => /\.browser\.test\.ts$|^packages\/render\//.test(file) || HEAVY.has(file) || (!READERS.has(file) && (weights[file] ?? UNKNOWN_WEIGHT) / (isQuiet(file, source) ? QUIET_GAIN : 1) >= 10);

/** Every tracked test file, light and heavy. */
export function testFiles() {
  const weights = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/test-weights.json"), "utf8"));
  const files = execFileSync("git", ["ls-files", "-z", "tests", "packages"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter((f) => /\.test\.(mjs|ts)$/.test(f));
  const heavy = files.filter((f) => isHeavy(f, weights, fs.readFileSync(path.join(ROOT, f), "utf8")));
  return { light: files.filter((f) => !heavy.includes(f)), heavy };
}

/** The light test files in the two parts of the quick job: those that go beside others, and those with a stopwatch, one at a time after them. */
export function lightParts(light, read) {
  const timed = (f) => isTimed(read(f));
  return { beside: light.filter((f) => !timed(f)), alone: light.filter(timed) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const github = (at) => execFileSync("gh", ["api", `repos/${process.env.GITHUB_REPOSITORY}/${at}`], { encoding: "utf8", stdio: "pipe", timeout: 60_000, maxBuffer: 64 * 2 ** 20 });
  const say = (name, value) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`); };
  const summary = (words) => { console.log(words); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${words}\n`); };
  const source = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
  /** The files node finished, each with its seconds. */
  const finished = () => fs.readFileSync(process.env.IVALDI_FINISHED, "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")).map(([f, ms]) => [repoName(f), Math.round(ms / 1000)]).sort(([a], [b]) => (a < b ? -1 : 1));
  const event = process.env.GITHUB_EVENT_NAME, full = process.env.FULL === "true";
  if (["beside", "alone"].includes(process.argv[2])) console.log(lightParts(testFiles().light, source)[process.argv[2]].join("\n"));
  else if (process.argv[2] === "once") {
    const took = finished(), wrong = ranOnce(testFiles().light, [took.map(([f]) => f)]);
    console.log(`the quick job ran these ${took.length} light test files to the end, each with its seconds:\n${took.map(([f, s]) => `${f} ${s}`).join("\n")}\n${wrong || "each light test file ran once"}`);
    if (wrong) process.exitCode = 1;
  } else if (process.argv[2] === "ran") {
    const index = process.env.IVALDI_SHARD.split("/")[0];
    const took = finished();
    console.log(`test job ${index} ran these ${took.length} test files to the end, each with its seconds (what tools/test-weights.json holds):\n${took.map(([f, s]) => `${f} ${s}`).join("\n")}`);
    say(`ran${index}`, JSON.stringify(took.map(([f]) => f)));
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
    summary(words);
    if (wrong.length || !names) process.exitCode = 1;
    else say("shards", JSON.stringify(shards));
  } else if (process.argv[2] === "gate") {
    const needs = JSON.parse(process.env.NEEDS), files = testFiles(), wrong = gate(needs, files, { event, full });
    if (needs.again?.result === "success") console.log(`GitHub shut down a machine: test job ${JSON.parse(needs.lost.outputs.shards).join(", ")} was done again, and passed`);
    console.log(wrong || "every job that had to run ran and passed");
    if (wrong) process.exitCode = 1;
    else summary(meaning(needs, files));
  } else {
    let files, merged;
    // The queue and main run everything whatever changed.
    if (!event || event === "pull_request") try { files = changedFiles(event); } catch (e) { console.log(`The changed files could not be worked out: ${e.message}`); }
    const api = (at) => JSON.parse(github(at)), installer = process.env.INSTALLER;
    let windows = needsWindows({ event, full, files }) ? "yes" : "no";
    // windows-desktop.yml gives the key of the installer people have, and asks about its own three jobs, not about the tests.
    if (event === "push" && !full && process.env.GH_TOKEN && installer) try {
      const id = mergeRunOf(process.env.GITHUB_SHA, api, "windows-desktop.yml", WINDOWS_JOBS);
      if (!id) console.log("no merge run passed the Windows jobs on this commit");
      else {
        const kept = mainHas(installer, api);
        summary(`The Windows jobs passed on this very commit in the merge line. That run keeps the installers ivaldi-cad-windows-x64-setup and ivaldi-cad-test-windows-x64-setup for 7 days: ${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${id}${kept ? "" : "\nMain's copy of the installer people have is gone, so the update is built and tried again here, which saves it."}`);
        windows = kept ? "passed" : "save";
      }
    } catch (e) { console.log(`The Windows merge run could not be looked up: ${e.message}`); }
    else if (event === "push" && process.env.GH_TOKEN) try {
      merged = mergeRunOf(process.env.GITHUB_SHA, api);
      // tools/roadmap.mjs reads this line to find the log with the tests in it.
      console.log(merged ? `every test passed on this commit in merge run ${merged}` : "no merge run passed this commit");
    } catch (e) { console.log(`The merge run could not be looked up: ${e.message}`); }
    let run = decide({ event, draft: process.env.DRAFT === "true", full, files, merged });
    if (run === "part") try {
      const { light, heavy } = testFiles(), chosen = touched(files, heavy, JSON.parse(fs.readFileSync(path.join(ROOT, "tools/test-weights.json"), "utf8")), source);
      say("part", JSON.stringify([...light, ...chosen.run]));
      const rest = heavy.filter((f) => !chosen.run.includes(f) && !chosen.left.includes(f)), list = (l) => l.map((f) => `\n  ${f}`).join("") || " none";
      console.log(`Heavy tests that this change changes, or that import or name a changed file or open the screen of a changed style sheet, or take a changed file in through a package's index, run now:${list(chosen.run)}\nThe same, but past 10 minutes, so left to the merge line:${list(chosen.left)}\nNone of these, left to the merge line:${list(rest)}`);
    } catch (e) { console.log(`The heavy tests it touches could not be worked out: ${e.message}`); run = "all"; }
    console.log(`${event ?? "by hand"}: run ${run}\n${(files ?? []).map((f) => `${isDocument(f) ? "document" : "code    "} ${f}`).join("\n")}`);
    say("run", run);
    say("windows", windows);
  }
}
