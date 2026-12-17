import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { launch } from "../packages/desktop/launch.mjs";

const exec = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");

function windowsCmd(folder, env = {}) {
  const cmd = path.join(folder, "packages", "desktop", "Ivaldi CAD.cmd");
  return spawn(process.env.ComSpec, ["/d", "/s", "/c", `""${cmd}" --no-browser <nul"`], {
    cwd: os.tmpdir(), env: { ...process.env, ...env }, windowsVerbatimArguments: true, windowsHide: true,
  });
}

function capture(child) {
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => { output += chunk; });
  return async () => {
    const [code] = await once(child, "close");
    return { code, output };
  };
}

if (process.platform === "win32") {
  test("the Windows CMD explains missing checkout dependencies and exits unsuccessfully", { timeout: 15000 }, async (t) => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), "Ivaldi checkout "));
    t.after(() => fs.rm(folder, { recursive: true, force: true }));
    const desktop = path.join("packages", "desktop");
    await fs.mkdir(path.join(folder, desktop), { recursive: true });
    for (const file of ["Ivaldi CAD.cmd", "launch.mjs"]) {
      await fs.copyFile(path.join(root, desktop, file), path.join(folder, desktop, file));
    }
    const { code, output } = await capture(windowsCmd(folder))();
    assert.match(output, /npm ci/);
    assert.equal(code, 1, output);
  });

  test("the Windows CMD serves the app, reuses Ivaldi, and refuses a foreign port", { timeout: 45000 }, async (t) => {
    const folder = process.env.IVALDI_WINDOWS_PACKAGE ?? root;
    const data = await fs.mkdtemp(path.join(os.tmpdir(), "Ivaldi empty data "));
    t.after(() => fs.rm(data, { recursive: true, force: true }));
    const env = { PORT: "0", IVALDI_DATA: data };
    const child = windowsCmd(folder, env);
    t.after(async () => {
      if (child.exitCode === null) await exec("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
    });
    let output = "";
    const url = await new Promise((resolve, reject) => {
      child.stdout.on("data", (chunk) => {
        output += chunk;
        const match = output.match(/Ivaldi CAD is running at (http:\/\/127\.0\.0\.1:[1-9]\d*)\r?\n/);
        if (match) resolve(match[1]);
      });
      child.stderr.on("data", (chunk) => { output += chunk; });
      child.once("error", reject);
      child.once("close", (code) => reject(new Error(`CMD stopped with exit code ${code}: ${output}`)));
      t.signal.addEventListener("abort", () => reject(new Error(`CMD did not report a URL: ${output}`)), { once: true });
    });
    if (process.env.IVALDI_WINDOWS_PACKAGE) assert.doesNotMatch(output, /Building the app/);
    const page = await fetch(url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Ivaldi CAD/);
    for (const asset of ["/app.js", "/worker.js", "/style.css", "/favicon.svg"]) {
      const response = await fetch(url + asset);
      assert.equal(response.status, 200, asset);
      assert.ok((await response.arrayBuffer()).byteLength > 0, asset);
    }
    for (const api of ["/api/designs", "/api/templates"]) {
      const response = await fetch(url + api);
      assert.equal(response.status, 200, api);
      assert.ok(await response.json(), api);
    }
    const reused = await capture(windowsCmd(folder, { ...env, PORT: new URL(url).port }))();
    assert.equal(reused.code, 0, reused.output);
    assert.match(reused.output, /already running/);
    const foreign = http.createServer((req, res) => res.end("Different program")).listen(0, "127.0.0.1");
    t.after(() => foreign.close());
    await once(foreign, "listening");
    const busy = await capture(windowsCmd(folder, { ...env, PORT: String(foreign.address().port) }))();
    assert.equal(busy.code, 1, busy.output);
    assert.match(busy.output, /in use by another program/);
  });
}

test("the launcher serves the app, and a second launch opens the running one instead of starting another", async () => {
  let first;
  try {
    first = await launch({ port: 0, open: false });
    assert.match(first.url, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/, "reports the port it really got");
    assert.equal(first.server.address().address, "127.0.0.1");
    const page = await fetch(first.url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Ivaldi CAD/);
    const port = Number(new URL(first.url).port);
    const second = await launch({ port, open: false });
    assert.equal(second.server, null, "did not start a second server");
    assert.equal(second.url, first.url);
  } finally { first?.server.close(); }
});
