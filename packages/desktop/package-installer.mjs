import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

if (process.platform !== "win32" || process.arch !== "x64") throw new Error("Build the installer on x64 Windows.");

const output = path.resolve(import.meta.dirname, "../../out/desktop");
const zip = path.resolve(process.argv[2] ?? path.join(output, "ivaldi-cad-windows.zip"));
const name = "ivaldi-cad-windows-x64-setup.exe";
const work = fs.mkdtempSync(path.join(os.tmpdir(), "Ivaldi installer "));
const stage = path.join(work, "payload");

function run(command, args) {
  execFileSync(command, args, { stdio: "inherit", windowsHide: true });
}

const sha256 = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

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
  fs.writeFileSync(path.join(stage, ".ivaldi-installed"), "");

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

  // RemoveDirectory removes the junction itself without deleting anything it points to.
  const cleanup = path.join(work, "remove-junctions.iss");
  const { packages } = JSON.parse(fs.readFileSync(path.join(stage, "package-lock.json"), "utf8"));
  const removal = [];
  for (const [name, workspace] of Object.entries(packages)) {
    if (!workspace.link) continue;
    if (!/^node_modules\/@gerarden-cad\/[a-z0-9-]+$/.test(name)) throw new Error(`Unexpected workspace junction: ${name}`);
    removal.push(`    RemoveDir(ExpandConstant('{app}\\${name.replaceAll("/", "\\")}'));`);
  }
  fs.writeFileSync(cleanup, removal.join("\r\n") + "\r\n");

  run(path.join(compiler, "ISCC.exe"), [
    "/Qp", `/O${work}`, `/DPayload=${stage}`, `/DJunctionCleanup=${cleanup}`,
    path.join(import.meta.dirname, "windows-installer.iss"),
  ]);
  fs.mkdirSync(output, { recursive: true });
  const exe = path.join(output, name);
  fs.copyFileSync(path.join(work, name), exe);
  const hash = sha256(exe);
  fs.writeFileSync(`${exe}.sha256`, `${hash}  ${name}\n`);
  console.log(`${exe} (${(fs.statSync(exe).size / 2 ** 20).toFixed(1)} MB, SHA-256 ${hash})`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
