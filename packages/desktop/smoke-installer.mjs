import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { chromium } from "playwright";

const exec = promisify(execFile);
const uninstallKey = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\IvaldiCAD-Internal_is1";

test("install, run and uninstall Ivaldi CAD without Node on PATH", { timeout: 240000 }, async (t) => {
  assert.equal(process.platform, "win32");
  const installer = path.resolve(process.argv[2] ?? "out/desktop/ivaldi-cad-windows-x64-setup.exe");
  await fs.access(installer);
  const system = path.join(process.env.SystemRoot, "System32");
  const reg = path.join(system, "reg.exe");
  const registry = () => exec(reg, ["query", uninstallKey, "/reg:64"]);
  await assert.rejects(registry, { code: 1 }, "use a Windows profile without an existing Ivaldi CAD installer");

  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "Ivaldi installer test "));
  const installDir = path.join(scratch, "Installed app");
  const localAppData = path.join(scratch, "Profile");
  const uninstaller = path.join(installDir, "unins000.exe");
  const dataDir = path.join(localAppData, "Ivaldi CAD", "data");
  const cmd = path.join(system, "cmd.exe");
  const env = { ...process.env, LOCALAPPDATA: localAppData, PORT: "0", ComSpec: cmd };
  const isolatedNames = new Set(["path", "ivaldi_data", "ivaldi_backup", "node_options", "node_path"]);
  for (const key of Object.keys(env)) if (isolatedNames.has(key.toLowerCase())) delete env[key];
  env.Path = system;
  const options = { cwd: scratch, env, windowsHide: true, timeout: 120000 };
  const silent = ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"];
  const uninstall = () => exec(uninstaller, silent, options);
  let child;
  async function stopServer() {
    if (child && child.exitCode === null) {
      const closed = once(child, "close");
      await exec(path.join(system, "taskkill.exe"), ["/pid", String(child.pid), "/t", "/f"], options);
      await closed;
    }
  }
  t.after(async () => {
    await stopServer();
    if (await fs.stat(uninstaller).catch(() => null)) await uninstall();
    await fs.rm(scratch, { recursive: true, force: true });
  });

  await assert.rejects(exec(path.join(system, "where.exe"), ["node.exe"], options), { code: 1 });
  await exec(installer, [...silent, "/NOICONS", `/DIR=${installDir}`], options);
  await registry();
  const node = path.join(installDir, "runtime", "node.exe");
  assert.match((await exec(node, ["--version"], options)).stdout, /^v24\./);
  assert.match(await fs.readFile(path.join(installDir, "runtime", "LICENSE.txt"), "utf8"), /Node\.js/);

  const launchCmd = path.join(installDir, "packages", "desktop", "Ivaldi CAD.cmd");
  child = spawn(cmd, ["/d", "/s", "/c", `""${launchCmd}" --no-browser <nul"`], {
    ...options, windowsVerbatimArguments: true,
  });
  const url = await new Promise((resolve, reject) => {
    let output = "";
    const collect = (chunk) => {
      output += chunk;
      const match = output.match(/Ivaldi CAD is running at (http:\/\/127\.0\.0\.1:[1-9]\d*)/);
      if (match) resolve(match[1]);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.once("error", reject);
    child.once("close", (code) => reject(new Error(`Launcher exited ${code}: ${output}`)));
    t.signal.addEventListener("abort", () => reject(new Error(`Launcher did not report a URL: ${output}`)), { once: true });
  });

  const browser = await chromium.launch({
    channel: process.env.IVALDI_SMOKE_BROWSER,
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  let savedFile;
  let savedDesign;
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    const external = [];
    await page.route("**/*", (route) => {
      const requested = new URL(route.request().url());
      if (requested.origin === url) return route.continue();
      external.push(requested.href);
      return route.abort();
    });
    assert.ok((await page.goto(url)).ok());
    assert.match(await page.title(), /Ivaldi CAD/);
    await page.locator(".badge").waitFor();
    const result = await page.evaluate(async () => {
      const templates = await fetch("/api/templates");
      if (!templates.ok) throw new Error(`Templates returned ${templates.status}`);
      const designs = await (await fetch("/api/designs")).json();
      const from = designs.find(({ name }) => name.startsWith("Platform bed, king")).design;
      const response = await fetch("/api/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          from, params: { size: "queen" }, by: "Installer test", why: "Check that uninstall keeps designs",
          as: { customer: "Installer test", job: "Smoke", item: "Sample bed" },
        }),
      });
      return response.json();
    });
    assert.deepEqual(external, []);
    assert.equal(result.ok, true, JSON.stringify(result));
    savedFile = path.join(dataDir, result.saved);
    savedDesign = await fs.readFile(savedFile, "utf8");
    const design = JSON.parse(savedDesign);
    assert.equal(design.item, "Sample bed");
    assert.equal(design.params.size, "queen");
  } finally {
    await browser.close();
  }
  await stopServer();
  await uninstall();
  await assert.rejects(registry, { code: 1 });
  // Inno's uninstaller helper can take a moment to remove its own executable.
  for (let i = 0; i < 20 && await fs.stat(installDir).catch(() => null); i++) await delay(500);
  await assert.rejects(fs.access(installDir), { code: "ENOENT" });
  assert.equal(await fs.readFile(savedFile, "utf8"), savedDesign);
});
