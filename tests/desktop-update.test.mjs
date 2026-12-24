// The parts of an update, a step back and the test copy that need no installer (step 4.6). The installers themselves are
// proven on GitHub's Windows machine by packages/desktop/smoke-update.ps1. Anything Windows only says so and returns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { door, marker, REAL, TEST, TEST_STYLE, testPage } from "../packages/desktop/copies.mjs";

const desktop = path.resolve(import.meta.dirname, "../packages/desktop");
const run = promisify(execFile);

function folder(t) {
  // A space, accents and a bracket, as a Windows user name may have.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "Ivaldi Zoë (1) "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  return root;
}
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

/** An installed copy whose app only says what start.mjs gave it. */
function install(home, copy, id = "11111111") {
  const root = path.join(home, "v", id);
  for (const file of ["index.html", "app.js", "style.css", "favicon.svg", "worker.js"]) put(path.join(root, "packages/app/dist", file), "");
  put(path.join(root, "package-lock.json"), '{"packages":{}}');
  put(path.join(root, ".ivaldi-offline"), "");
  put(path.join(root, ".ivaldi-installed"), marker(copy));
  for (const file of ["start.mjs", "edge.mjs"]) put(path.join(root, "packages/desktop", file), fs.readFileSync(path.join(desktop, file)));
  put(path.join(root, "packages/desktop/launch.mjs"), `export async function main() {
    const { IVALDI_DATA: data, IVALDI_BACKUP: backup, PORT: port, NODE_OPTIONS: options } = process.env;
    console.log(JSON.stringify({ data, backup, port, options, cwd: process.cwd() }));
    return !process.env.QA_REOPENED;
  }`);
  return { root, start: path.join(root, "packages/desktop/start.mjs") };
}
async function start(app, env = {}) {
  const { NODE_OPTIONS, IVALDI_DATA, IVALDI_BACKUP, PORT, ...rest } = process.env;
  const { stdout } = await run(process.execPath, [app.start], { cwd: os.tmpdir(), env: { ...rest, ...env } });
  const [first, ...more] = stdout.split("\n");
  return { ...JSON.parse(first), said: more.join("\n") };
}

test("the copy people have installed keeps its name, id, file and folders, and the test copy shares none of them", () => {
  assert.deepEqual(REAL, { name: "Ivaldi CAD", appId: "IvaldiCAD-Internal", listed: "Ivaldi CAD (Internal Test)", setup: "ivaldi-cad-windows-x64-setup", port: 5178 });
  assert.equal(TEST.name, "Ivaldi CAD Test");
  for (const key of Object.keys(REAL)) assert.notEqual(TEST[key], REAL[key], key);
  const setup = fs.readFileSync(path.join(desktop, "windows-installer.iss"), "utf8");
  assert.match(setup, /^DefaultDirName=\{localappdata\}\\Programs\\\{#Name\}\r?$/m);
  assert.match(setup, /^DefaultGroupName=\{#Name\}\r?$/m);
  assert.match(fs.readFileSync(path.join(desktop, "launch.mjs"), "utf8"), new RegExp(`PORT \\?\\? ${REAL.port}\\b`));
});

test("each copy opens its own data folder, and the test copy its own port, whatever Windows says", async (t) => {
  const root = folder(t), LOCALAPPDATA = path.join(root, "Local");
  const real = await start(install(path.join(root, "Programs", REAL.name), REAL), { LOCALAPPDATA });
  assert.equal(real.data, path.join(LOCALAPPDATA, "Ivaldi CAD", "data"));
  assert.equal(real.port, undefined);
  assert.doesNotMatch(real.said, /TEST/);
  const other = path.join(root, "Real designs");
  const copy = await start(install(path.join(root, "Programs", TEST.name), TEST), { LOCALAPPDATA, IVALDI_DATA: other, IVALDI_BACKUP: other });
  assert.equal(copy.data, path.join(LOCALAPPDATA, "Ivaldi CAD Test", "data"));
  assert.equal(copy.backup, undefined);
  assert.equal(copy.port, "5179");
  assert.match(copy.said, /This is the TEST COPY/);
  assert.equal(fs.existsSync(other), false);
});

test("E58: the person's own .env stays with the program, and means the same folders in every version", async (t) => {
  const home = folder(t);
  put(path.join(home, ".env"), "PORT=5999\nIVALDI_DATA=my designs\nIVALDI_BACKUP=off\n");
  const before = await start(install(home, REAL, "11111111")), after = await start(install(home, REAL, "22222222"));
  // launch.mjs makes a full path of a short one from the folder it runs in: before step 4.6 that was the program folder.
  assert.equal(fs.realpathSync(after.cwd), fs.realpathSync(home));
  for (const key of ["data", "backup", "port", "cwd"]) assert.equal(after[key], before[key], key);
  assert.deepEqual([after.data, after.port], ["my designs", "5999"]);
  assert.equal(fs.readFileSync(path.join(home, ".env"), "utf8"), "PORT=5999\nIVALDI_DATA=my designs\nIVALDI_BACKUP=off\n");
});

test("a version counts as one to go back to only once it has started by itself", async (t) => {
  const app = install(folder(t), REAL), started = path.join(app.root, ".ivaldi-started"), env = { LOCALAPPDATA: path.join(app.root, "Local") };
  await start(app, { ...env, QA_REOPENED: "1" });
  assert.equal(fs.existsSync(started), false, "it only opened a copy that was already running");
  await start(app, env);
  assert.equal(fs.existsSync(started), true);
});

test("the shop tool, and nothing else, draws with the Edge Windows has", async (t) => {
  const app = install(folder(t), REAL), { options } = await start(app, { LOCALAPPDATA: path.join(app.root, "Local") });
  put(path.join(app.root, "node_modules/playwright/package.json"), '{"type":"module","exports":"./index.js"}');
  put(path.join(app.root, "node_modules/playwright/index.js"), "export const chromium = { launch: (options) => console.log(JSON.stringify(options)) };");
  const script = 'import { chromium } from "playwright"; chromium.launch({ args: ["--x"] });';
  put(path.join(app.root, "tools/shop-files.ts"), script);
  put(path.join(app.root, "tools/other.ts"), script);
  const drawn = async (file) => JSON.parse((await run(process.execPath, [path.join(app.root, "tools", file)], { env: { ...process.env, NODE_OPTIONS: options } })).stdout);
  assert.deepEqual(await drawn("shop-files.ts"), { args: ["--x"], channel: "msedge" });
  assert.deepEqual(await drawn("other.ts"), { args: ["--x"] });
});

test("the test copy's page says so in the tab and on the screen, and a changed page is never left unmarked", () => {
  const html = fs.readFileSync(path.join(desktop, "../app/src/index.html"), "utf8");
  assert.match(testPage(html), /<title>TEST COPY: Ivaldi CAD Test<\/title>[^]*<div id="root"><\/div>\n<div id="test-copy" role="note">This is the TEST COPY\./);
  // The server blocks a style written in the page, so its look has to come with style.css.
  assert.doesNotMatch(testPage(html), /style=|<style/);
  assert.match(TEST_STYLE, /#test-copy \{/);
  assert.throws(() => testPage("<title>Something else</title>"), /The app's page changed/);
});

test("one step back: the shortcut opens the version from before the update, and a second step changes nothing", async (t) => {
  if (process.platform !== "win32") return;
  const home = folder(t), at = path.join(home, "packages", "desktop"), shortcut = path.join(at, "Ivaldi CAD.cmd"), last = path.join(at, "Last version.cmd");
  const cmd = async (file, ...args) => (await run(process.env.ComSpec, ["/d", "/s", "/c", `""${file}" ${args.join(" ")} <nul"`], { cwd: os.tmpdir(), windowsVerbatimArguments: true })).stdout;
  for (const id of ["11111111", "22222222"]) put(path.join(home, "v", id, "packages", "desktop", "Ivaldi CAD.cmd"), `@echo version ${id} %*\r\n`);
  fs.copyFileSync(path.join(desktop, "Go back.cmd"), path.join(home, "Go back.cmd"));
  put(shortcut, door("22222222"));
  put(last, door("11111111"));
  assert.match(await cmd(shortcut, "--no-browser"), /^version 22222222 --no-browser/);
  assert.match(await cmd(path.join(home, "Go back.cmd"), "--no-pause"), /is back, in .*\r\nYour designs and settings were not touched/);
  assert.match(await cmd(shortcut, "--no-browser"), /^version 11111111 --no-browser/);
  assert.deepEqual(fs.readdirSync(at), ["Ivaldi CAD.cmd"]);
  await assert.rejects(cmd(path.join(home, "Go back.cmd"), "--no-pause"), (error) => error.code === 1 && /There is no earlier version to go back to. Nothing was changed/.test(error.stdout));
  assert.match(await cmd(shortcut), /^version 11111111/);
});
