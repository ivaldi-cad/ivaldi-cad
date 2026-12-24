// The preflight names a missing test browser (step 4.17a). Without it 305 tests failed on a Windows computer and the
// preflight did not say why (docs/windows-tests.md). No browser is started here: the quick job on GitHub has none.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { browserMissing, ROOT } from "../tools/preflight.mjs";

const INSTALL = process.platform === "win32"
  ? "$env:PLAYWRIGHT_BROWSERS_PATH=0; npx playwright install chromium-headless-shell"
  : "PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium-headless-shell";

test("a missing test browser is named, with where it was looked for and the line that installs it inside the checkout", () => {
  const nowhere = path.join(ROOT, "no-such-browsers");
  const why = browserMissing({}, () => nowhere);
  assert.ok(why.startsWith(`The test browser (Chromium headless shell) is not at ${nowhere}`), why);
  assert.ok(why.includes(INSTALL), why);
});

test("a browser installed inside the checkout is found, and the run is told to look there", () => {
  const inside = (env) => (env.PLAYWRIGHT_BROWSERS_PATH === "0" ? process.execPath : path.join(ROOT, "no-such-browser"));
  const env = {};
  assert.equal(browserMissing(env, inside), "");
  assert.equal(env.PLAYWRIGHT_BROWSERS_PATH, "0");
  const elsewhere = { PLAYWRIGHT_BROWSERS_PATH: "somewhere" };
  assert.match(browserMissing(elsewhere, inside), /is not at /);
  assert.equal(elsewhere.PLAYWRIGHT_BROWSERS_PATH, "somewhere", "a folder the person chose is left alone");
});

test("npm test stops on a missing test browser, before the type check", () => {
  const run = fs.readFileSync(path.join(ROOT, "tools/test.mjs"), "utf8");
  assert.ok(run.indexOf("browserMissing()") > 0 && run.indexOf("browserMissing()") < run.indexOf("tsconfig.json"));
});

test("the browser must be an ordinary file with permission to run, including in the checkout", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-browser-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "headless");
  fs.writeFileSync(file, "", { mode: 0o600 });
  const env = { PLAYWRIGHT_BROWSERS_PATH: dir };
  assert.match(browserMissing(env, () => dir), /not a regular file/);
  if (process.platform === "win32") assert.equal(browserMissing(env, () => file), "");
  else assert.match(browserMissing(env, () => file), /not executable/);
  const fallback = {};
  assert.match(browserMissing(fallback, e => e.PLAYWRIGHT_BROWSERS_PATH ? dir : path.join(dir, "missing")), /not a regular file/);
  assert.equal(fallback.PLAYWRIGHT_BROWSERS_PATH, undefined);
});

test("the browser install command keeps the selected cache, including spaces and quotes", () => {
  const folder = "one's browser cache";
  const why = browserMissing({ ...process.env, PLAYWRIGHT_BROWSERS_PATH: folder });
  assert.ok(why.startsWith(`The test browser (Chromium headless shell) is not at ${path.join(ROOT, folder)}`), why);
  const set = process.platform === "win32"
    ? "$env:PLAYWRIGHT_BROWSERS_PATH='one''s browser cache';"
    : "PLAYWRIGHT_BROWSERS_PATH='one'\\''s browser cache'";
  assert.ok(why.endsWith(`${set} npx playwright install chromium-headless-shell`), why);
});
