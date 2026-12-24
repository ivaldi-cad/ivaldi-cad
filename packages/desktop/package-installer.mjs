import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { door, listing, marker, REAL, TEST, TEST_STYLE, testPage } from "./copies.mjs";

if (process.platform !== "win32" || process.arch !== "x64") throw new Error("Build the installer on x64 Windows.");

const output = path.resolve(import.meta.dirname, "../../out/desktop");
const flags = process.argv.slice(2).filter((arg) => arg.startsWith("--"));
const zip = path.resolve(process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? path.join(output, "ivaldi-cad-windows.zip"));
const work = fs.mkdtempSync(path.join(os.tmpdir(), "Ivaldi installer "));
const stage = path.join(work, "payload");

function run(command, args) {
  execFileSync(command, args, { stdio: "inherit", windowsHide: true });
}

const sha256 = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/** Everything in a folder, from there, a folder with a \ at the end. */
const inside = (folder) => fs.readdirSync(folder, { recursive: true, withFileTypes: true })
  .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)) + (entry.isDirectory() ? "\\" : ""));

/** Names a version by what is in it, so the same version installed again is never taken for a newer one. */
function contentId(folder, entries) {
  const hash = createHash("sha256");
  for (const file of entries.filter((entry) => !entry.endsWith("\\")).sort()) hash.update(file + "\0").update(sha256(path.join(folder, file)));
  return hash.digest("hex").slice(0, 8);
}

function download(url, hash) {
  const file = path.join(work, new URL(url).pathname.split("/").pop());
  run("curl.exe", ["--fail", "--silent", "--show-error", "--location", "--retry", "2", "--output", file, url]);
  if (sha256(file) !== hash) throw new Error(`SHA-256 mismatch for ${path.basename(file)}`);
  return file;
}

try {
  fs.mkdirSync(stage);
  run("tar.exe", ["-xf", zip, "-C", stage]);
  const launcher = fs.readFileSync(path.join(stage, "packages/desktop/Ivaldi CAD.cmd"), "utf8");
  if (!launcher.includes(".ivaldi-installed") || !fs.existsSync(path.join(stage, ".ivaldi-offline"))) {
    throw new Error("Build the offline ZIP from the current committed checkout first.");
  }
  // The official Windows x64 LTS archive includes Node's full redistribution notices.
  const nodeVersion = "24.24.0";
  const nodeFolder = `node-v${nodeVersion}-win-x64`;
  const nodeZip = download(`https://nodejs.org/dist/v${nodeVersion}/${nodeFolder}.zip`,
    "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc");
  run("tar.exe", ["-xf", nodeZip, "-C", work, `${nodeFolder}/node.exe`, `${nodeFolder}/LICENSE`]);
  const runtime = path.join(stage, "runtime");
  fs.mkdirSync(runtime);
  fs.copyFileSync(path.join(work, nodeFolder, "node.exe"), path.join(runtime, "node.exe"));
  fs.copyFileSync(path.join(work, nodeFolder, "LICENSE"), path.join(runtime, "LICENSE.txt"));

  const compilerSetup = download("https://github.com/jrsoftware/issrc/releases/download/is-7_1_1/innosetup-7.1.1-x64.exe",
    "8a5a6711c3766a6e5fb74f280ba0e3551e719ce94538d901fdbd1f8f9920b3f0");
  const compiler = path.join(work, "compiler");
  run(compilerSetup, ["/PORTABLE=1", "/CURRENTUSER", "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", `/DIR=${compiler}`]);
  fs.copyFileSync(path.join(compiler, "license.txt"), path.join(stage, "Inno Setup License.txt"));

  function build(copy, setup, options = []) {
    fs.writeFileSync(path.join(stage, ".ivaldi-installed"), marker(copy));
    const entries = inside(stage), id = contentId(stage, entries), other = copy === TEST ? REAL : TEST;
    fs.writeFileSync(path.join(work, "door.cmd"), door(id));
    fs.writeFileSync(path.join(work, "files.txt"), listing(copy, id, entries));
    run(path.join(compiler, "ISCC.exe"), [
      "/Qp", `/O${work}`, `/DPayload=${stage}`, `/DDoor=${path.join(work, "door.cmd")}`, `/DList=${path.join(work, "files.txt")}`, `/DId=${id}`,
      `/DName=${copy.name}`, `/DAppId=${copy.appId}`, `/DListed=${copy.listed}`, `/DSetup=${setup}`,
      `/DOther=${other.appId}`, `/DOtherName=${other.name}`, ...options,
      path.join(import.meta.dirname, "windows-installer.iss"),
    ]);
    fs.mkdirSync(output, { recursive: true });
    const name = `${setup}.exe`, exe = path.join(output, name);
    fs.copyFileSync(path.join(work, name), exe);
    const hash = sha256(exe);
    fs.writeFileSync(`${exe}.sha256`, `${hash}  ${name}\n`);
    console.log(`${exe} (version ${id}, ${(fs.statSync(exe).size / 2 ** 20).toFixed(1)} MB, SHA-256 ${hash})`);
  }

  build(REAL, REAL.setup);
  if (flags.includes("--test")) {
    const page = path.join(stage, "packages/app/dist/index.html"), style = path.join(stage, "packages/app/dist/style.css");
    const real = [page, style].map((file) => [file, fs.readFileSync(file)]);
    fs.writeFileSync(page, testPage(fs.readFileSync(page, "utf8")));
    fs.appendFileSync(style, TEST_STYLE);
    build(TEST, TEST.setup);
    for (const [file, bytes] of real) fs.writeFileSync(file, bytes);
  }
  // Only for the proof (smoke-update.ps1): a newer version of the real copy of which nothing can start.
  if (flags.includes("--broken")) {
    fs.writeFileSync(path.join(runtime, "node.exe"), "not a program");
    build(REAL, "broken", ["/DQuick"]);
  }
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
