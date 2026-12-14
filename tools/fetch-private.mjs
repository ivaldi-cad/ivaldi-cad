// Brings the private shop data (customer and shop files kept out of the public engine repo,
// SafetyDav3/gerarden-private-data) next to this repo, in private-data/ (git ignores it).
// Needs a token that can read that repo: IVALDI_PRIVATE_TOKEN, else GH_TOKEN or GITHUB_TOKEN,
// else the one the `gh` command is signed in with. With none, it says so and exits 0: the
// public engine builds and tests without it, except for what reads the shop data.
// The token goes on the command line of one git call only, never in a URL, a remote or a file.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch (e) { if (e.code !== "ENOENT") throw e; }
const REPO = process.env.IVALDI_PRIVATE_REPO || "https://github.com/SafetyDav3/gerarden-private-data.git";
const DIR = path.join(ROOT, "private-data");
const say = (m) => console.error(`fetch-private: ${m}`);

function token() {
  for (const n of ["IVALDI_PRIVATE_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"]) if (process.env[n]?.trim()) return process.env[n].trim();
  const gh = spawnSync("gh", ["auth", "token"], { encoding: "utf8" });
  return gh.status === 0 ? gh.stdout.trim() : "";
}
// CI reads it over SSH with a read-only deploy key (IVALDI_PRIVATE_REPO=git@github.com:...): no token then.
const ssh = /^git@|^ssh:/.test(REPO);
const t = ssh ? "" : token();
if (!t && !ssh) {
  say("no token (set IVALDI_PRIVATE_TOKEN in .env, or sign in with `gh auth login`): skipping the private shop data. The public engine works without it.");
  process.exit(0);
}
const auth = ssh ? [] : ["-c", `http.extraheader=Authorization: Basic ${Buffer.from(`x-access-token:${t}`).toString("base64")}`];
const have = fs.existsSync(path.join(DIR, ".git"));
const r = have
  ? spawnSync("git", [...auth, "pull", "--ff-only", "--quiet"], { cwd: DIR, encoding: "utf8" })
  : spawnSync("git", [...auth, "clone", "--depth", "1", "--quiet", REPO, DIR], { encoding: "utf8" });
if (r.status !== 0) {
  const why = (t ? r.stderr.split(t).join("***") : r.stderr).trim().split("\n").pop();
  say(`could not ${have ? "update" : "clone"} the private data (token without access, or the repo is not there yet): ${why}`);
  process.exit(0);
}
// Its files go where the code reads them (goldens/, tests/fixtures/rs3/, the rates file...),
// paths this repo gitignores (tools/private-data.mjs).
const { place } = await import("./private-data.mjs");
say(`private shop data is in private-data/, ${place()} files put in place`);
