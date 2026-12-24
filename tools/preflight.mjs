// What the test suite needs on the machine beyond npm (QA 2026-12-09, M26):
// Blender 4.5 for renders, the design agent folder for precedents,
// Python with pypdf, ezdxf and Pillow (tools/requirements.txt) for reading PDFs and
// DXFs back, and the headless browser the app tests start. npm test runs this first, so a missing one fails in seconds, by
// name, instead of as dozens of failures minutes later.
// Usage: node tools/preflight.mjs   (exit 1 and a list when anything is missing)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(import.meta.dirname, "..");
// A .env in the repo (see .env.example) sets this computer's own paths; real environment variables win.
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch (e) { if (e.code !== "ENOENT") throw e; }
// The same defaults the code uses: packages/render/src/blender.ts and packages/cli/src/precedents.ts.
const PINNED_BLENDER = "C:\\Program Files\\Blender Foundation\\Blender 4.5\\blender.exe";

/** Where the design agent folder usually sits: the current user's Documents/codeBase (any user, any computer). */
export const homeAgent = (home = os.homedir()) => path.join(home, "Documents", "codeBase", "gfd-design-agent");

/** The user's own folder when it is there, else the private copy in this repo (design-agent-data). */
export function defaultAgent(home = os.homedir()) {
  const bundled = path.join(ROOT, "design-agent-data");
  const own = homeAgent(home);
  return fs.existsSync(path.join(own, "reference", "precedent-index.md")) ? own : bundled;
}

/**
 * Why the design agent folder (gfd-design-agent, on Dave's PC only) is not here, in plain
 * words; empty when it is. Its absence alone does not stop npm test (a cloud session has no
 * copy): the tests that read it skip with this reason, and a skip fails the run.
 */
export function agentMissing(env = process.env) {
  const agent = path.resolve(env.IVALDI_PRECEDENTS?.trim() || defaultAgent());
  return fs.existsSync(path.join(agent, "reference", "precedent-index.md")) ? ""
    : `The design agent folder is not at ${agent} (no reference/precedent-index.md): set IVALDI_PRECEDENTS to it.`;
}

/** Every missing thing, in plain words with how to fix it; empty when all is there. */
export function missing(env = process.env, python = "python") {
  const out = [];
  const blender = env.BLENDER || PINNED_BLENDER;
  if (!fs.existsSync(blender)) out.push(`Blender 4.5 LTS is not at ${blender}: install it there, or set BLENDER to its blender.exe.`);
  const agent = agentMissing(env);
  if (agent) out.push(agent);
  const py = spawnSync(python, ["-c", "import pypdf, ezdxf, PIL"], { encoding: "utf8" });
  if (py.error) out.push(`Python is not on the PATH as "${python}": install Python 3.10 or later, then pip install -r tools/requirements.txt.`);
  else if (py.status !== 0) {
    const mod = /No module named '([^']+)'/.exec(py.stderr)?.[1] ?? "pypdf, ezdxf or Pillow";
    out.push(`Python has no ${mod}: pip install -r tools/requirements.txt.`);
  }
  return out;
}

const BROWSER_PATH = "require('playwright-core/lib/coreBundle').registry.registry.findExecutable('chromium-headless-shell').executablePath()";

/** The file Playwright would start for the app tests with this env; empty when the npm packages are not installed. */
function browserAt(env) {
  return spawnSync(process.execPath, ["-p", BROWSER_PATH], { cwd: ROOT, env, encoding: "utf8" }).stdout.trim();
}

function browserProblem(file) {
  try {
    if (!fs.statSync(file).isFile()) return `at ${file} is not a regular file`;
    if (process.platform !== "win32") fs.accessSync(file, fs.constants.X_OK);
    return "";
  } catch (error) {
    if (error.code === "ENOENT") return null;
    return `at ${file} is not executable (${error.code})`;
  }
}

/** Separate from missing(): the quick job on GitHub has no browser and runs no test that needs one. */
export function browserMissing(env = process.env, at = browserAt) {
  const file = at(env);
  if (!file) return "Playwright is not installed: run npm ci in this folder.";
  let problem = browserProblem(file);
  if (problem === "") return "";
  const selected = env.PLAYWRIGHT_BROWSERS_PATH;
  if (!selected) {
    const inside = browserProblem(at({ ...env, PLAYWRIGHT_BROWSERS_PATH: "0" }));
    if (inside === "") {
      env.PLAYWRIGHT_BROWSERS_PATH = "0";
      return "";
    }
    problem = inside ?? problem;
  }
  // The setting may come from .env, which the Playwright installer does not read.
  const windows = process.platform === "win32";
  const folder = selected && selected !== "0" ? `'${selected.replaceAll("'", windows ? "''" : "'\\''")}'` : "0";
  const set = windows ? `$env:PLAYWRIGHT_BROWSERS_PATH=${folder};` : `PLAYWRIGHT_BROWSERS_PATH=${folder}`;
  const why = problem ?? `is not at ${file}`;
  return `The test browser (Chromium headless shell) ${why}. Install it${windows ? " (PowerShell)" : ""}: ${set} npx playwright install chromium-headless-shell${problem ? " --force" : ""}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = [...missing(), browserMissing()].filter(Boolean);
  if (m.length) { console.log(`MISSING before the tests can run:\n${m.map((x) => `  - ${x}`).join("\n")}`); process.exit(1); }
  console.log("preflight: Blender, the design agent folder, Python, pypdf, ezdxf, Pillow and the test browser are all there");
}
