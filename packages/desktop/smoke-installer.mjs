// Run by smoke-clean-profile.ps1 with the installed app's own Node, as the new Windows user:
//   node.exe smoke-installer.mjs <launcher> save|find <address the firewall must block>
// "save" clicks a design through to Save, closes the app, starts it again and finds the design. "find" only finds it.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright";

const [launcher, phase, blocked] = process.argv.slice(2);
assert.ok(phase === "save" || phase === "find");
const app = path.resolve(path.dirname(launcher), "../..");
const data = path.join(process.env.LOCALAPPDATA, "Ivaldi CAD", "data");
const design = path.join(data, "designs", "Installer test", "Smoke", "Sample bed v1.json");
assert.equal(process.execPath.toLowerCase(), path.join(app, "runtime", "node.exe").toLowerCase());

const reached = await new Promise((resolve) => {
  const socket = net.connect({ host: blocked, port: 443, timeout: 4000 });
  socket.once("connect", () => { socket.destroy(); resolve("connected"); });
  socket.once("error", (error) => resolve(error.code));
  socket.once("timeout", () => { socket.destroy(); resolve("timeout"); });
});
assert.ok(["EACCES", "EPERM", "ETIMEDOUT", "timeout"].includes(reached), `The bundled Node reached outside: ${reached}`);
console.log(`Bundled Node ${process.version} cannot reach ${blocked}:443 (${reached}).`);

/** Double-clicks the launcher, less the browser. Answers with the address it says, and whether it started or reopened. */
function start(port) {
  const child = spawn(process.env.ComSpec, ["/d", "/s", "/c", `""${launcher}" --no-browser <nul"`], {
    cwd: app, env: { ...process.env, PORT: String(port) }, windowsVerbatimArguments: true, windowsHide: true,
  });
  const closed = once(child, "close");
  let output = "";
  const said = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The launcher gave no address in 30 s: ${output}`)), 30000);
    const collect = (chunk) => {
      output += chunk;
      const match = output.match(/Ivaldi CAD is (already )?running at (http:\/\/127\.0\.0\.1:[1-9]\d*)/);
      if (match) { clearTimeout(timer); resolve({ url: match[2], reopened: !!match[1] }); }
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.once("close", (code) => { clearTimeout(timer); reject(new Error(`The launcher stopped (${code}): ${output}`)); });
  });
  const stop = async () => {
    if (child.exitCode === null) await promisify(execFile)(path.join(process.env.SystemRoot, "System32", "taskkill.exe"), ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
    await closed;
  };
  return { said, stop, closed };
}

const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });

async function withApp(check) {
  const running = start(0);
  try {
    const { url, reopened } = await running.said;
    assert.equal(reopened, false);
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 1400, height: 900 } });
    const external = [];
    page.on("request", (request) => { if (/^(https?|wss?):/.test(request.url()) && new URL(request.url()).origin !== url) external.push(request.url()); });
    assert.ok((await page.goto(url)).ok());
    assert.match(await page.title(), /Ivaldi CAD/);
    await page.locator(".badge").waitFor();
    await check(page, url);
    assert.deepEqual(external, [], "the page asked for something outside this computer");
    await page.close();
  } finally { await running.stop(); }
}

async function find(page) {
  const select = page.getByLabel("Design", { exact: true });
  const name = "Installer test: Sample bed v1 (saved)";
  await select.selectOption({ label: name });
  await page.locator("nav.tabs button", { hasText: /^Parameters/ }).click();
  await page.waitForFunction(() => document.querySelector('select[aria-label="Size"]')?.value === "queen");
  console.log(`Found and opened "${name}" with its saved size.`);
}

try {
  const outside = await browser.newPage();
  await assert.rejects(outside.goto(`https://${blocked}`), /ERR_(NETWORK_ACCESS_DENIED|INTERNET_DISCONNECTED|ADDRESS_UNREACHABLE|CONNECTION_\w+|TIMED_OUT)|Timeout/);
  await outside.close();
  console.log(`Edge cannot reach https://${blocked} either.`);

  if (phase === "save") {
    await withApp(async (page, url) => {
      await page.getByLabel("Design", { exact: true }).selectOption({ label: "Platform bed, king (house template)" });
      await page.locator("nav.tabs button", { hasText: /^Parameters/ }).click();
      await page.getByLabel("Size", { exact: true }).selectOption("queen");
      for (const [label, text] of [["Customer", "Installer test"], ["Job", "Smoke"], ["Item", "Sample bed"], ["Your name", "Installer test"], ["Why", "Check the installer keeps designs"]]) {
        await page.getByLabel(label, { exact: true }).fill(text);
      }
      await page.getByRole("button", { name: "Save as v1", exact: true }).click();
      await page.locator(".saved", { hasText: /^Saved v1 / }).waitFor();
      assert.equal(JSON.parse(fs.readFileSync(design, "utf8")).params.size, "queen");
      console.log(`Saved on screen to ${design}`);

      const second = start(new URL(url).port);
      try { assert.deepEqual(await second.said, { url, reopened: true }); await second.closed; } finally { await second.stop(); }
      console.log("A second double-click on this first run opened the running app.");
    });
  }
  await withApp(find);
} finally { await browser.close(); }
