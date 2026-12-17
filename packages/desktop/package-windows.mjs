import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

if (process.platform !== "win32") throw new Error("Build the offline ZIP on Windows.");

const root = path.resolve(import.meta.dirname, "../..");
const output = path.join(root, "out/desktop");
const archive = path.join(output, "ivaldi-cad-windows.zip");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "Ivaldi Windows package "));
const stage = path.join(work, "Ivaldi CAD");
const source = path.join(work, "source.zip");

function run(command, args, cwd = root) {
  execFileSync(command, args, { cwd, stdio: "inherit", windowsHide: true });
}

try {
  fs.mkdirSync(stage);
  // Export committed sources and public fixtures, excluding the working tree and local data.
  run("git", ["archive", "--format=zip", `--output=${source}`, "HEAD", "--",
    "package.json", "package-lock.json", "packages", "fixtures/beds", "fixtures/consoles",
    "tools/shop-files.ts", "tools/rename-settled.ts"]);
  run("tar.exe", ["-xf", source, "-C", stage]);
  run(process.env.ComSpec || "cmd.exe", ["/d", "/c", "npm.cmd", "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], stage);
  run(process.execPath, ["packages/app/build.mjs"], stage);
  fs.writeFileSync(path.join(stage, ".ivaldi-offline"), "");

  // Workspace junctions point into the staging folder. The launcher recreates them after extraction.
  const { packages } = JSON.parse(fs.readFileSync(path.join(stage, "package-lock.json"), "utf8"));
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
