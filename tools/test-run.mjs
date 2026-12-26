// How long a test run gives each test file. The cloud's node applies
// --test-timeout to a whole test file, never to one test inside it, so a file's
// limit is shared by all its tests; node 26 (Dave's PC) limits each test that
// sets none of its own instead. The limits here hold either way (13 Dec 2026,
// shown by tests/test-runner.test.mjs).
// On 13 Dec the first full run in the cloud cut off two render files at 10
// minutes with every test in them passing: their renders take 2 to 4 minutes
// each on the processor, and each test allows itself 9.

/** A test that sets no limit of its own gets 10 minutes: the app test took 137 s with every core busy (8 Dec 2026). */
export const HANG = 600_000;

/** The browser app test files (about 60 tests each, 10 to 18 s each on a 2 core runner) get 30 minutes: at 10 they were cut off with every test passing (CI, 14 Dec 2026). */
export const BROWSER = 1_800_000;

/** Every limit the tests in a test file's source set themselves: test("name", { timeout: n }, ...), in ms. */
export function ownLimits(source) {
  return [...source.matchAll(/^test\([^\n]*?\{\s*timeout:\s*(\d+)\s*\}/gm)].map((m) => Number(m[1]));
}

/** How long a test file may take: its tests' own limits one after another, and HANG for those that set none. */
export function fileLimit(source) {
  return ownLimits(source).reduce((a, b) => a + b, 0) + HANG;
}

/**
 * A test file that can go beside others (step GP3c): nowhere does it, comments too, name a page, a clock, a timer or a time
 * limit. Doubt keeps it alone. One that draws a page without a word of it, through the program it tests, finds no browser
 * beside the others and is red: say "browser" in a comment in it.
 * Opening a supplier's STEP file has a limit of 10 s in the program (packages/brep/src/step-in.ts). It takes a call of the reader,
 * or a file to open: the text of one, or the tests' maker of them (packages/brep/test/outside-files.ts).
 */
export const isQuiet = (file, source) => !/browser|playwright|chromium|renderCover|blender|time-?out|time limit|performance|\bDate\.now\b|hrtime|cpuUsage|setTimeout|setInterval|\btimers?\b|\bdelay\b|openStep|readBought|readAll|outside-files|ISO-10303/i.test(file + source);
/**
 * A test file that holds a stopwatch: it takes one reading of a clock from another, or times a fixed piece of work (step GP3h).
 * In the quick job it has the machine to itself. One that waits until a moment, writes a date or only makes a clock stand still does not.
 */
export const isTimed = (source) => /\bfixedWork\(|\b(?:performance|Date)\.now\(\) - [a-z]|\bcpuUsage\(\w|\bhrtime(?:\.bigint\(|\(\w)/.test(source);
/** Where a quiet file looks for its browser. Playwright's error shows this path, and it says what to do. */
export const NO_PAGE = "/this-test-file-draws-a-page/so-say-browser-in-a-comment-in-it";

/**
 * The test files in runs of one limit each: the files whose tests set no limit
 * of their own under HANG, so a hang there still ends in 10 minutes, the quiet
 * ones apart; the rest under the longest of their file limits.
 */
export function runsOf(files, read) {
  const quiet = [], plain = [], timed = [], browser = [];
  for (const f of files) (/\.browser\.test\.ts$/.test(f) ? browser : ownLimits(read(f)).length ? timed : isQuiet(f, read(f)) ? quiet : plain).push(f);
  return [
    { files: quiet, limit: HANG, quiet: true },
    { files: plain, limit: HANG },
    { files: browser, limit: Math.max(BROWSER, ...browser.map((f) => fileLimit(read(f)))) },
    { files: timed, limit: Math.max(HANG, ...timed.map((f) => fileLimit(read(f)))) },
  ].filter((r) => r.files.length);
}

const escape = (s) => s.replace(/[\\.^$|?*+()[\]{}]/g, (c) => "\\" + c);

/**
 * The counts of a run, from each part's spec output: passed, failed (failed,
 * cancelled or cut off on time, and empty files) and skipped (skipped or todo).
 * node reports a test file with no test() calls as one passing "test" named
 * after the file: an empty suite, not a pass. A count that cannot be read is
 * NaN, so the run refuses.
 */
export function tally(outputs, files) {
  const count = (k) => outputs.reduce((n, o) => { const m = o.match(new RegExp(`^\\S* ?${k} (\\d+)\\s*$`, "m")); return n + (m ? +m[1] : NaN); }, 0);
  const empty = files.filter((f) => outputs.some((o) => new RegExp(`^✔ ${escape(f)} \\(`, "m").test(o)));
  return {
    passed: count("pass") - empty.length,
    failed: count("fail") + count("cancelled") + empty.length,
    skipped: count("skipped") + count("todo"),
    empty,
  };
}

/** Seconds one test file takes on a CI runner (tools/test-weights.json, the heavy ones the mean of CI runs 51608417274, 51619462754 and 51627166946, 24 Dec 2026; heavy Blender files vary 2x between runs); a file not listed counts as UNKNOWN_WEIGHT. */
export const UNKNOWN_WEIGHT = 3;

/**
 * Test files for job `index` of `count` (1-based): the heaviest file first onto the lightest job, so the
 * jobs finish together instead of the six browser files each owning a job (633 s against 90 s, CI 14 Dec 2026).
 * The last job also runs the type check, so it starts with `reserve` seconds already taken.
 * Quiet files go side by side (IVALDI_QUIET_CONCURRENCY), so a job's quiet files take as long as the longest of them and
 * the rest over QUIET_GAIN (run 51805714675: 1,452 s by the weights took 539 s). They are dealt first,
 * and a file goes to the job with the least so far, not to the one where it adds least: that is the job of the longest,
 * and with the heaviest beside it, it went towards its time limit (the review of step GP3c).
 * shortcut: weights are measured once and go stale; refresh them from a CI run's log when a job runs long.
 */
export const QUIET_GAIN = 2.7;
export function shardFiles(files, index, count, weights, reserve = 5, quiet = () => false) {
  const w = (f) => weights[f] ?? UNKNOWN_WEIGHT;
  const jobs = Array.from({ length: count }, (_, i) => ({ alone: i === count - 1 ? reserve : 0, beside: 0, longest: 0 }));
  const add = (j, f) => (beside.has(f) ? { ...j, beside: j.beside + w(f), longest: Math.max(j.longest, w(f)) } : { ...j, alone: j.alone + w(f) });
  const seconds = (j) => j.alone + j.longest + (j.beside - j.longest) / QUIET_GAIN;
  const bins = jobs.map(() => []), beside = new Set(files.filter(quiet)), heaviest = Math.max(0, ...[...beside].map(w));
  for (const f of [...files].sort((a, b) => beside.has(b) - beside.has(a) || w(b) - w(a) || (a < b ? -1 : 1))) {
    // The heaviest file that goes beside others gets little beside it, or it nears the limit of a file (tests/test-runner.test.mjs).
    const full = (j) => beside.has(f) && j.longest === heaviest && j.beside + w(f) >= 1.2 * heaviest;
    const now = jobs.map((j) => (full(j) ? Infinity : seconds(j))), k = now.indexOf(Math.min(...now));
    bins[k].push(f);
    jobs[k] = add(jobs[k], f);
  }
  return bins[index - 1].sort();
}

/**
 * A spec run cut down to what a lane must read (IVALDI_TEST_BRIEF=1): the counts, each failed or skipped test, and
 * the failing-tests section without its stack frames. A passing test costs no line. The full output is kept in a file.
 */
export function brief(stdout) {
  let failing = false;
  return stdout.split("\n").filter((l) => {
    if (/^✖ failing tests:/.test(l)) failing = true;
    if (/^\s+at /.test(l)) return false;
    return failing || /^\s*[✖﹣]/.test(l) || /^ℹ (tests|pass|fail|cancelled|skipped|todo) /.test(l);
  }).join("\n") + "\n";
}

/**
 * Whether GitHub took a job's machine away before its tests ended (step GP3b). `log` is the job's log, "" when GitHub has
 * none, and `notes` what GitHub wrote beside the job. Two ways, both seen: the runner says it was shut down and the log
 * stops, or the whole machine is gone and only GitHub's note is left. A time limit or a stopped run ends "cancelled"; a run
 * of ours that broke has neither line; a RESULT, or a test that failed before the machine went, is an answer.
 */
export function machineLost({ conclusion, log, notes }) {
  const [before, after] = log.split(/^\S+Z ##\[error\]The runner has received a shutdown signal\b/m);
  const gone = after !== undefined || notes.some((n) => /^The hosted runner\b.* lost communication with the server\./.test(n));
  return conclusion === "failure" && gone && !/^\S+Z RESULT /m.test(log) && !/^\S+Z (\s*✖ |TYPE CHECK FAILED)/m.test(before);
}

/** What is wrong when each test file did not run in full in exactly one job that finished, or "". `ran` holds each finished job's files. */
export function ranOnce(files, ran) {
  const times = new Map(files.map((f) => [f, 0]));
  for (const f of ran.flat()) times.set(f, (times.get(f) ?? 0) + 1);
  const list = (is) => [...times].filter(([, n]) => is(n)).map(([f]) => f).join(", ");
  const none = list((n) => n === 0), more = list((n) => n > 1);
  return [none && `no job finished ${none}`, more && `more than one job ran ${more}`].filter(Boolean).join("; ");
}
