import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { needed } from "./parts.mjs";

if (process.platform !== "win32") throw new Error("Build the offline ZIP on Windows.");

const root = path.resolve(import.meta.dirname, "../..");
const output = path.join(root, "out/desktop");
const archive = path.join(output, "ivaldi-cad-windows.zip");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "Ivaldi Windows package "));
const stage = path.join(work, "Ivaldi CAD");
const source = path.join(work, "source.zip");
// What builds and tests the program. Nobody needs it in the program itself.
const builders = ["smoke-*", "shop-*.mjs", "package-*.mjs", "parts.mjs", "new-user.ps1", "test-launcher.ps1", "windows-installer.iss"].map((name) => `:(exclude)packages/desktop/${name}`);

function run(command, args, cwd = root) {
  execFileSync(command, args, { cwd, stdio: "inherit", windowsHide: true });
}

try {
  fs.mkdirSync(stage);
  // Export committed sources and public fixtures, excluding the working tree and local data.
  run("git", ["archive", "--format=zip", `--output=${source}`, "HEAD", "--",
    "package.json", "package-lock.json", "THIRD_PARTY.md", "packages", ":(exclude)packages/*/test/*", ...builders, "fixtures/beds", "fixtures/consoles",
    "tools/shop-files.ts", "tools/rename-settled.ts", "tools/fonts"]);
  run("tar.exe", ["-xf", source, "-C", stage]);
  const { packages } = JSON.parse(fs.readFileSync(path.join(stage, "package-lock.json"), "utf8"));
  const modules = Object.entries(packages).filter(([name, entry]) => name.includes("node_modules/") && !entry.link);
  // npm ci refuses a download that does not match the lock file's hash, but only when the lock file has one.
  const unhashed = modules.filter(([, entry]) => !entry.integrity?.startsWith("sha512-")).map(([name]) => name);
  if (unhashed.length) throw new Error(`No SHA-512 in package-lock.json for: ${unhashed.join(", ")}`);
  run(process.env.ComSpec || "cmd.exe", ["/d", "/c", "npm.cmd", "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], stage);
  run(process.execPath, ["packages/app/build.mjs"], stage);

  // Every shipped package carries its licence. These three are published without the file.
  const notices = path.join(stage, "packages/desktop/notices"), installed = path.join(stage, "node_modules");
  fs.copyFileSync(path.join(notices, "dfa.txt"), path.join(installed, "dfa/LICENSE.txt"));
  fs.copyFileSync(path.join(notices, "brotli.txt"), path.join(installed, "brotli/LICENSE.txt"));
  fs.copyFileSync(path.join(installed, "playwright-core/LICENSE"), path.join(installed, "brotli/LICENSE-APACHE.txt"));
  fs.copyFileSync(path.join(installed, "esbuild/LICENSE.md"), path.join(installed, "@esbuild/win32-x64/LICENSE.md"));
  fs.copyFileSync(path.join(notices, "go.txt"), path.join(installed, "@esbuild/win32-x64/LICENSE-GO.txt"));
  const shipped = modules.map(([name]) => name).filter((name) => fs.existsSync(path.join(stage, name)));
  const unlicensed = shipped.filter((name) => !fs.readdirSync(path.join(stage, name)).some((file) => /^(licen[cs]e|copying)/i.test(file)));
  if (unlicensed.length) throw new Error(`No licence file in: ${unlicensed.join(", ")}`);
  console.log(`${shipped.length} npm packages shipped, each with its licence file.`);

  const read = await needed(stage), idle = fs.readdirSync(path.join(stage, "packages/desktop")).filter((file) => /\.(mjs|ps1|iss)$/.test(file) && !read.includes(`packages/desktop/${file}\n`));
  if (idle.length) throw new Error(`In the program, and Ivaldi reads or starts none of it: ${idle.join(", ")}`);
  fs.writeFileSync(path.join(stage, ".ivaldi-offline"), read);

  // Workspace junctions point into the staging folder. The launcher recreates them after extraction.
  for (const [name, workspace] of Object.entries(packages)) {
    if (workspace.link) fs.unlinkSync(path.join(stage, name));
  }
  fs.mkdirSync(output, { recursive: true });
  const built = path.join(output, `ivaldi-cad-windows.${process.pid}.zip`);
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
      "[IO.Compression.ZipFile]::CreateFromDirectory($env:IVALDI_ZIP_SOURCE, $env:IVALDI_ZIP_TARGET)"], {
      env: { ...process.env, IVALDI_ZIP_SOURCE: stage, IVALDI_ZIP_TARGET: built },
      stdio: "inherit",
      windowsHide: true,
    });
    fs.renameSync(built, archive);
  } finally {
    fs.rmSync(built, { force: true });
  }
  console.log(archive);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
