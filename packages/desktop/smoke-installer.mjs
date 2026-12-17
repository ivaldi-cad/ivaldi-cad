import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright";

const exec = promisify(execFile);
const [launcher, probeAddress] = process.argv.slice(2);
const installDir = path.join(process.env.LOCALAPPDATA, "Programs", "Ivaldi CAD");
const dataDir = path.join(process.env.LOCALAPPDATA, "Ivaldi CAD", "data");
assert.equal(process.execPath.toLowerCase(), path.join(installDir, "runtime", "node.exe").toLowerCase());
assert.match(process.version, /^v24\./);
assert.match(await fs.readFile(path.join(installDir, "runtime", "LICENSE.txt"), "utf8"), /Node\.js/);
console.log(`Bundled runtime ${process.version}: ${process.execPath}`);

if (probeAddress) {
  const status = await new Promise((resolve) => {
    const socket = net.connect({ host: probeAddress, port: 443 });
    socket.once("connect", () => { socket.destroy(); resolve("connected"); });
    socket.once("error", (error) => { resolve(error.code); });
    socket.setTimeout(4000, () => { socket.destroy(); resolve("timeout"); });
  });
  assert.ok(["EACCES", "EPERM", "ETIMEDOUT", "timeout"].includes(status), `TCP probe: ${status}`);
  console.log(`Bundled Node could not reach ${probeAddress}:443 (${status}); runner TCP control passed.`);
}

async function withServer(check) {
  const child = spawn(process.env.ComSpec, ["/d", "/s", "/c", `""${launcher}" --no-browser <nul"`], {
    cwd: installDir, env: { ...process.env, PORT: "0" }, windowsVerbatimArguments: true, windowsHide: true,
  });
  const closed = once(child, "close");
  let output = "";
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Launcher did not report a URL: ${output}`)), 30000);
      const collect = (chunk) => {
        output += chunk;
        const match = output.match(/Ivaldi CAD is running at (http:\/\/127\.0\.0\.1:[1-9]\d*)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      };
      child.stdout.on("data", collect);
      child.stderr.on("data", collect);
      child.once("error", (error) => { clearTimeout(timer); reject(error); });
      child.once("close", (code) => { clearTimeout(timer); reject(new Error(`Launcher exited ${code}: ${output}`)); });
    });
    await check(url);
  } finally {
    if (child.pid && child.exitCode === null) {
      await exec(path.join(process.env.SystemRoot, "System32", "taskkill.exe"),
        ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
    }
    await closed;
  }
}

const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
let saved;
async function inBrowser(url, check) {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const external = [];
  try {
    await page.route("**/*", (route) => {
      const requested = new URL(route.request().url());
      if (requested.origin === url) return route.continue();
      external.push(requested.href);
      return route.abort();
    });
    assert.ok((await page.goto(url)).ok());
    assert.match(await page.title(), /Ivaldi CAD/);
    await page.locator(".badge").waitFor();
    await check(page);
    assert.deepEqual(external, []);
  } finally {
    await page.close();
  }
}

try {
  await withServer((url) => inBrowser(url, async (page) => {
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
    assert.equal(result.ok, true, JSON.stringify(result));
    saved = result.saved;
    const design = JSON.parse(await fs.readFile(path.join(dataDir, saved), "utf8"));
    assert.equal(design.item, "Sample bed");
    assert.equal(design.params.size, "queen");
    console.log(`Saved via browser at ${url} in ${path.join(dataDir, saved)}`);
  }));
  await withServer((url) => inBrowser(url, async (page) => {
    const entries = await page.evaluate(async () => (await fetch("/api/designs")).json());
    const entry = entries.find((design) => design.saved === saved);
    assert.equal(entry?.design.params.size, "queen");
    const select = page.getByLabel("Design", { exact: true });
    const [selected] = await select.selectOption({ label: entry.name });
    assert.equal(await select.inputValue(), selected);
    console.log(`Reopened ${entry.name} in a fresh browser context after restarting the server at ${url}`);
  }));
} finally {
  await browser.close();
}
