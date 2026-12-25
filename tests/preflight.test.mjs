// The preflight (QA 2026-12-09, M26): a missing outside dependency fails in
// seconds, by name, before any test runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { missing, ROOT } from "../tools/preflight.mjs";

test("on this PC nothing is missing", async (t) => {
  const { agentMissing } = await import("../tools/preflight.mjs");
  const agent = agentMissing();
  if (agent) t.skip(agent);
  assert.deepEqual(missing().filter((x) => x !== agent), []);
});

test("Blender, the design agent folder and Python are each named when missing", () => {
  const m = missing({ ...process.env, BLENDER: "C:\\nowhere\\blender.exe", IVALDI_PRECEDENTS: "C:\\nowhere\\agent" }, "no-such-python-ivaldi");
  assert.equal(m.length, 3, m.join("\n"));
  assert.match(m[0], /^Blender 4\.5 LTS is not at C:\\nowhere\\blender\.exe/);
  assert.match(m[1], /design agent folder is not at .*nowhere/);
  assert.match(m[2], /Python is not on the PATH/);
});

test("npm test runs the preflight first, and the Python libraries are pinned and listed", () => {
  const run = fs.readFileSync(path.join(ROOT, "tools/test.mjs"), "utf8");
  assert.ok(run.indexOf("missing(") > 0 && run.indexOf("missing(") < run.indexOf("tsconfig.json"), "preflight before the type check");
  const req = fs.readFileSync(path.join(ROOT, "tools/requirements.txt"), "utf8");
  const third = fs.readFileSync(path.join(ROOT, "THIRD_PARTY.md"), "utf8");
  for (const [, name, ver] of req.matchAll(/^(\S+)==(\S+)$/gm)) assert.match(third, new RegExp(`^\| ${name} \(Python library\) \| ${ver.replace(/\./g, "\.")}\b`, "m"), name);
});

test("a missing design agent folder alone does not stop the run: npm test goes on, its tests skip by name, and the skips fail the run", async () => {
  const { agentMissing } = await import("../tools/preflight.mjs");
  const env = { ...process.env, IVALDI_PRECEDENTS: "/nowhere/agent" };
  const why = agentMissing(env);
  assert.match(why, /design agent folder is not at .*nowhere/);
  assert.ok(missing(env).includes(why), "still listed by missing()");
  assert.equal(agentMissing({ ...process.env, IVALDI_PRECEDENTS: path.join(ROOT, "no-such-dir") }).length > 0, true);
  const run = fs.readFileSync(path.join(ROOT, "tools/test.mjs"), "utf8");
  assert.match(run, /missing\(\)\.filter\(\(x\) => x !== agentMissing\(\)\)/, "test.mjs leaves only the design agent folder out of the stop list");
  assert.match(run, /skipped === 0/, "skips still fail the run");
});

test("the cloud setup installs what the preflight checks, and the session start hook runs it in cloud sessions only", () => {
  const setup = fs.readFileSync(path.join(ROOT, "tools/setup-cloud.sh"), "utf8");
  assert.match(setup, /pip install .*-r tools\/requirements\.txt/);
  assert.match(setup, /BPY_VERSION=4\.5\.10$/m, "the Blender pinned on the PC (DECISIONS, 7 Dec)");
  assert.match(setup, /export BLENDER=/);
  const hook = fs.readFileSync(path.join(ROOT, ".claude/hooks/session-start.sh"), "utf8");
  assert.match(hook, /CLAUDE_CODE_REMOTE:-\}" != "true"/);
  const settings = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude/settings.json"), "utf8"));
  assert.match(settings.hooks.SessionStart[0].hooks[0].command, /session-start\.sh/);
});

// Found on Dave's PC, 13 Dec 2026: the drawing cover test reads the cover's picture back out of the PDF, which pypdf does
// only with Pillow. Pillow was not listed, so a PC without it failed that test with a Python error instead of here, by name.
test("Pillow, which pypdf needs to read a picture out of a PDF, is pinned and checked before the tests run", () => {
  const req = fs.readFileSync(path.join(ROOT, "tools/requirements.txt"), "utf8");
  assert.match(req, /^pillow==\S+$/m, "pillow pinned in tools/requirements.txt");
  const pre = fs.readFileSync(path.join(ROOT, "tools/preflight.mjs"), "utf8");
  assert.match(pre, /import pypdf, ezdxf, PIL/, "the preflight imports PIL");
});

test("the design agent folder is found under the current user's own Documents, not one person's named folder", async () => {
  const os = await import("node:os");
  const { defaultAgent } = await import("../tools/preflight.mjs");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-home-"));
  try {
    assert.equal(defaultAgent(home), path.join(ROOT, "design-agent-data"), "no folder at home: the copy in this repo");
    const agent = path.join(home, "Documents", "codeBase", "gfd-design-agent");
    fs.mkdirSync(path.join(agent, "reference"), { recursive: true });
    fs.writeFileSync(path.join(agent, "reference", "precedent-index.md"), "");
    assert.equal(defaultAgent(home), agent, "a folder at home wins");
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
  for (const f of ["tools/preflight.mjs", "packages/cli/src/precedents.ts", "packages/cli/src/guide.ts"]) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), "utf8"), /dwred/, `${f} names no one's user folder`);
  }
});

test(".env.example names every setting a person can change, and npm test, the app and the preflight read .env", () => {
  const example = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
  const used = new Set();
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "data") continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.(ts|mjs)$/.test(e.name) && !/test/.test(f)) for (const [, n] of fs.readFileSync(f, "utf8").matchAll(/process\.env\.(IVALDI_[A-Z_]+)/g)) used.add(n);
  } };
  walk(path.join(ROOT, "packages")); walk(path.join(ROOT, "tools"));
  // Said by one program to the next, never by a person (IVALDI_RULES_*: a command to the tool it starts, core/src/rules/told.ts).
  const internal = new Set(["IVALDI_STUB_BLENDER_SECONDS", "IVALDI_STUB_BLENDER_LOG", "IVALDI_PROGRESS_MS", "IVALDI_TEST_GPU_FAULT", "IVALDI_TS_CACHE", "IVALDI_SHARD", "IVALDI_FINISHED", "IVALDI_RULES_FILE", "IVALDI_RULES_KEY"]);
  for (const n of used) if (!internal.has(n)) assert.match(example, new RegExp(`^#?${n}=`, "m"), `${n} is in .env.example`);
  assert.doesNotMatch(example, /(KEY|TOKEN|PASSWORD|SECRET)=\S/i, "no secret value in the example");
  for (const f of ["tools/test.mjs", "tools/preflight.mjs"]) assert.match(fs.readFileSync(path.join(ROOT, f), "utf8"), /loadEnvFile/, f);
  assert.match(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"), /--env-file-if-exists=\.env/);
  assert.ok(fs.existsSync(path.join(ROOT, "tools/setup-windows.ps1")) && fs.existsSync(path.join(ROOT, "SETUP.md")), "one-command setup and SETUP.md exist");
});

test(".env.example is tracked, not swallowed by the .env.* ignore rule", async () => {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync("git", ["check-ignore", "-q", ".env.example"], { cwd: ROOT });
  assert.equal(r.status, 1, ".env.example must not be git-ignored");
  assert.equal(spawnSync("git", ["check-ignore", "-q", ".env"], { cwd: ROOT }).status, 0, ".env stays ignored");
});
