// The preflight names a missing test browser (step 4.17a). Without it 305 tests failed on a Windows computer and the
// preflight did not say why (docs/windows-tests.md). No browser is started here: the quick job on GitHub has none.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { browserMissing, ROOT } from "../tools/preflight.mjs";

const INSTALL = process.platform === "win32"
  ? "$env:PLAYWRIGHT_BROWSERS_PATH=0; npx playwright install chromium-headless-shell"
  : "PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium-headless-shell";

test("a missing test browser is named, with where it was looked for and the line that installs it inside the checkout", () => {
  const nowhere = path.join(ROOT, "no-such-browsers");
  const why = browserMissing({ ...process.env, PLAYWRIGHT_BROWSERS_PATH: nowhere });
  assert.ok(why.startsWith(`The test browser (Chromium headless shell) is not at ${nowhere}`), why);
  assert.ok(why.includes(INSTALL), why);
});

test("a browser installed inside the checkout is found, and the run is told to look there", () => {
  const inside = (env) => (env.PLAYWRIGHT_BROWSERS_PATH === "0" ? import.meta.filename : path.join(ROOT, "no-such-browser"));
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
