// The parts of an update, a step back and the test copy that need no installer (step 4.6). The installers themselves are
// proven on GitHub's Windows machine by packages/desktop/smoke-update.ps1. Anything Windows only says so and returns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { door, listing, marker, REAL, TEST, TEST_STYLE, testPage } from "../packages/desktop/copies.mjs";
import { judge, LARGEST, start as doubleClick, watch } from "../packages/desktop/smoke-app.mjs";
import { buildDesign } from "@gerarden-cad/core";
import { designs } from "../packages/server/src/server.ts";

const desktop = path.resolve(import.meta.dirname, "../packages/desktop");
const run = promisify(execFile);

function folder(t) {
  // A space, accents and a bracket, as a Windows user name may have, and what a folder somebody picked may have.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "Ivaldi Zoë (1) & 50% "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  return root;
}
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

/** An installed copy whose app only says what start.mjs gave it. */
function install(home, copy, id = "11111111") {
  const root = path.join(home, "v", id);
  for (const file of ["index.html", "app.js", "app.css", "style.css", "favicon.svg", "worker.js"]) put(path.join(root, "packages/app/dist", file), "");
  put(path.join(root, "package-lock.json"), '{"packages":{}}');
  put(path.join(root, ".ivaldi-offline"), "");
  put(path.join(root, ".ivaldi-installed"), marker(copy));
  for (const file of ["start.mjs", "edge.mjs", "copies.mjs", "still-starting.mjs"]) put(path.join(root, "packages/desktop", file), fs.readFileSync(path.join(desktop, file)));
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
  const tested = install(path.join(root, "Programs", TEST.name), TEST);
  const copy = await start(tested, { LOCALAPPDATA, IVALDI_DATA: other, IVALDI_BACKUP: other, PORT: "5178" });
  assert.equal(copy.data, path.join(LOCALAPPDATA, "Ivaldi CAD Test", "data"));
  assert.equal(copy.backup, undefined);
  assert.equal(copy.port, "5179");
  assert.match(copy.said, /This is the TEST COPY/);
  assert.equal(fs.existsSync(other), false);
});

test("the test copy takes another port only from its own .env, and never the real copy's", async (t) => {
  const LOCALAPPDATA = folder(t), home = path.join(LOCALAPPDATA, "Programs", TEST.name), app = install(home, TEST);
  const refused = (port, env) => assert.rejects(start(app, { LOCALAPPDATA, ...env }), (error) => error.stderr.includes(`Port ${port} is the real Ivaldi CAD's. Put another one in `) && error.stderr.includes(TEST.name));
  put(path.join(home, ".env"), "PORT=5555\n");
  assert.equal((await start(app, { LOCALAPPDATA, PORT: "5178" })).port, "5555");
  await refused(5555, { PORT: "5555" });
  put(path.join(home, ".env"), "PORT=5178\n");
  await refused(5178);
  fs.rmSync(path.join(home, ".env"));
  put(path.join(LOCALAPPDATA, "Programs", REAL.name, ".env"), "PORT=5179\n");
  await refused(5179);
  // What is set for the whole computer is what the real copy uses, before its own .env.
  assert.equal((await start(app, { LOCALAPPDATA, PORT: "5178" })).port, "5179");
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

test("a version without the new screen's style file says it is not complete, and one from before that file still starts", async (t) => {
  const root = folder(t), home = path.join(root, "Programs", REAL.name), env = { LOCALAPPDATA: path.join(root, "Local") };
  const now = install(home, REAL, "22222222"), before = install(home, REAL, "11111111");
  for (const app of [now, before]) fs.rmSync(path.join(app.root, "packages/app/dist/app.css"));
  await assert.rejects(start(now, env), /The installed app is incomplete. Run Ivaldi CAD Setup again./);
  // Each version is asked by the start.mjs in its own folder, and the one from before has never heard of app.css.
  fs.writeFileSync(before.start, fs.readFileSync(before.start, "utf8").replace('"app.css", ', ""));
  assert.equal((await start(before, env)).data, path.join(env.LOCALAPPDATA, "Ivaldi CAD", "data"));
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

test("Setup deletes only what it listed in a version's folder, folders after what is in them, and never a whole folder", () => {
  const lines = listing(TEST, "11111111", ["packages\\app\\app.js", "packages\\", "runtime\\", "packages\\app\\", "package.json"]).split("\r\n");
  assert.equal(lines.shift(), "Ivaldi CAD Setup IvaldiCAD-Test 11111111");
  assert.deepEqual(lines, ["package.json", "packages\\", "packages\\app\\", "packages\\app\\app.js", "runtime\\", "door.cmd", ".ivaldi-started", ""]);
  const setup = fs.readFileSync(path.join(desktop, "windows-installer.iss"), "utf8");
  assert.doesNotMatch(setup, /DelTree|\[(Uninstall|Install)Delete\]/i);
  // The names it does delete, each one a file of Setup's own.
  assert.deepEqual([...setup.matchAll(/\bDeleteFile\((.+?)\)(?= then|;)/g)].map((match) => match[1]),
    ["Folder + '\\runtime\\node.exe'", "Folder + '\\' + Lines[I]", "Folder + '\\.ivaldi-files'", "Desktop('Old launcher.cmd')", "Desktop('door.tmp')"]);
});

test("one step back: the shortcut opens the version from before the update, and a second step changes nothing", async (t) => {
  if (process.platform !== "win32") return;
  const home = folder(t), at = path.join(home, "packages", "desktop"), shortcut = path.join(at, "Ivaldi CAD.cmd"), last = path.join(home, "v", "11111111", "door.cmd");
  const cmd = async (file, ...args) => (await run(process.env.ComSpec, ["/d", "/s", "/c", `""${file}" ${args.join(" ")} <nul"`], { cwd: os.tmpdir(), windowsVerbatimArguments: true })).stdout;
  const back = () => cmd(path.join(home, "Go back.cmd"), "--no-pause");
  for (const id of ["11111111", "22222222"]) put(path.join(home, "v", id, "packages", "desktop", "Ivaldi CAD.cmd"), `@echo version ${id} %*\r\n`);
  fs.copyFileSync(path.join(desktop, "Go back.cmd"), path.join(home, "Go back.cmd"));
  put(last, door("11111111"));
  const update = (before) => put(shortcut, door("22222222").replace("none", before));

  update("..\\..\\v\\11111111\\door.cmd");
  assert.match(await cmd(shortcut, "--no-browser"), /^version 22222222 --no-browser/);
  assert.match(await back(), /is back, in .*\r\nYour designs and settings were not touched/);
  assert.match(await cmd(shortcut, "--no-browser"), /^version 11111111 --no-browser/);
  assert.deepEqual(fs.readdirSync(at), ["Ivaldi CAD.cmd"]);
  await assert.rejects(back(), (error) => error.code === 1 && /There is no earlier version to go back to. Nothing was changed/.test(error.stdout));
  assert.match(await cmd(shortcut), /^version 11111111/);
  // The next update writes a new door over it, and the last version keeps its own.
  fs.rmSync(shortcut);
  update("..\\..\\v\\11111111\\door.cmd");
  assert.equal(fs.readFileSync(last, "utf8"), door("11111111"));

  // The version from before step 4.6 has its own launcher and no folder of its own.
  update("Old launcher.cmd");
  await assert.rejects(back(), (error) => error.code === 1 && /not on this computer any more. Nothing was changed/.test(error.stdout));
  assert.match(await cmd(shortcut), /^version 22222222/);
  put(path.join(at, "Old launcher.cmd"), "@echo the old one\r\n");
  await back();
  assert.match(await cmd(shortcut), /^the old one/);
});

test("the installer tests wait for a slow launcher as long as it runs, and one that never gives an address still fails", async (t) => {
  if (process.platform !== "win32") return;
  const root = folder(t), launcher = path.join(root, "packages/desktop/Ivaldi CAD.cmd"), app = path.join(root, "app.mjs"), lines = [];
  put(launcher, `@"${process.execPath}" app.mjs\r\n`);
  t.mock.method(console, "log", (line) => lines.push(line));
  const opened = async (script, limit) => {
    put(app, script);
    const running = doubleClick(launcher, undefined, limit);
    try { return await running.said; } finally { await running.stop(); }
  };
  await assert.rejects(opened('console.log("thinking"); setInterval(() => {}, 1000);', 8000), /^Error: The launcher gave no address in 8 s, and still ran: thinking/);
  assert.match(lines.join("\n"), /No address after \d+\.\d s, and the launcher still runs\. cmd\.exe, .*; node\.exe, /);
  await assert.rejects(opened('console.log("no such part"); process.exit(3);', 60000), /^Error: The launcher stopped \(3\): no such part/);
  // The launcher ends and its program lives on, with the launcher's output in hand: that still fails, and stop() ends it.
  const whole = fs.readFileSync(launcher);
  put(launcher, `@start "" /b "${process.execPath}" app.mjs\r\n`);
  await assert.rejects(opened('setInterval(() => {}, 1000);', 60000), /^Error: The launcher stopped \(0\)/);
  put(launcher, whole);
  lines.length = 0;
  assert.deepEqual(await opened('setTimeout(() => console.log("Ivaldi CAD is running at http://127.0.0.1:5999"), 3000); setInterval(() => {}, 1000);', 60000), { url: "http://127.0.0.1:5999", reopened: false });
  assert.match(lines.join("\n"), /^An address after ([3-9]|\d\d+)\.\d s: /);
});

test("the timed start opens the largest design that comes with Ivaldi CAD", () => {
  const parts = designs().filter(({ saved }) => !saved).map(({ name, design }) => ({ name, parts: buildDesign(design).parts.length }));
  assert.deepEqual(parts.sort((a, b) => b.parts - a.parts)[0], LARGEST);
});

test("a start is slow only by its own time: what it did, slept or waited for, and not the time other programs had the processors", () => {
  const looks = (...seen) => seen.map(([work, inLine], i) => ({ at: (i + 1) * 1000, processors: 2, work, inLine, who: ["other"] }));
  const own = (seen, ended = seen.length * 1000) => judge(0, ended, looks(...seen), 3).own;
  assert.equal(own([[1, 0], [0, 0], [2, 9], [2, 0]]), 4, "at work, asleep, and with so much to do that it fills both processors itself");
  assert.equal(own([[1, 1], [1, 7]]), 1, "it could use both processors, and others had one of them");
  assert.equal(own([[0, 1], [0, 3], [1, 0], [0, 1]]), 1, "ready to work, and no processor for any of them");
  assert.equal(own([[0, 1]], 9000), 8, "nobody looked for 8 s");
  assert.equal(judge(0, 9000, [{ at: 9000, processors: 2, work: 0, inLine: 1, who: [] }], 3).own, 8, "one look speaks for a second at most");
  assert.equal(judge(0, 4000, looks([1, 0], [1, 0], [1, 0], [1, 0]), 3).ok, false);
  assert.equal(judge(0, 4000, looks([1, 0], [0, 1], [1, 0], [1, 0]), 3).ok, true);
  assert.match(judge(0, 4000, looks([1, 0], [0, 1], [1, 0], [1, 0]), 3).words, /^4\.0 s, of which Ivaldi itself 3\.0 s and in line behind other programs 1\.0 s\. Limit 3 s\. Others at work in 4 looks: other 4x\.$/);
});

test("the timed start is red for a launcher that is slow, also on a busy machine, and not for the busy machine", async (t) => {
  if (process.platform !== "win32") return;
  const root = folder(t), launcher = path.join(root, "packages/desktop/Ivaldi CAD.cmd"), app = path.join(root, "app.mjs"), load = path.join(root, "load.mjs"), busy = path.join(root, "busy");
  t.mock.method(console, "log", () => {});
  // One processor for all of it, the first of those this test may use. The other programs are started by a cmd that ends, so they are nobody's; they stop with the file.
  const may = BigInt((await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[long][Diagnostics.Process]::GetCurrentProcess().ProcessorAffinity"], { windowsHide: true })).stdout.trim());
  const one = `/affinity ${(may & -may).toString(16)}`;
  put(launcher, `@start "" /b /wait ${one} "${process.execPath}" app.mjs\r\n`);
  put(load, `import fs from "node:fs"; const end = Date.now() + 60000; while (Date.now() < end && fs.existsSync(${JSON.stringify(busy)})) for (let i = 0; i < 1e7; i++);`);
  const other = async () => {
    put(busy, "");
    for (let i = 0; i < 6; i++) await once(spawn(process.env.ComSpec, ["/d", "/s", "/c", `"start "" /b ${one} "${process.execPath}" "${load}""`], { windowsVerbatimArguments: true, windowsHide: true, stdio: "ignore" }), "exit");
  };
  t.after(() => fs.rmSync(busy, { force: true }));
  const timed = async (script) => {
    put(app, `${script}; console.log("Ivaldi CAD is running at http://127.0.0.1:5999"); setInterval(() => {}, 1000);`);
    const stop = await watch(false), began = Date.now(), running = doubleClick(launcher, undefined, 60000);
    try { await running.said; return judge(began, Date.now(), await stop(), 4); } finally { await stop(); await running.stop(); }
  };
  const sleeps = "await new Promise((resolve) => setTimeout(resolve, 5000))", works = "while (process.cpuUsage().user < 1e6) for (let i = 0; i < 1e6; i++)";
  const slow = await timed(sleeps);
  assert.equal(slow.ok, false, slow.words);
  await other();
  const held = await timed(works);
  assert.ok(held.took > 4 && held.ok, `The machine was busy, not the launcher: ${held.words}`);
  const both = await timed(sleeps);
  assert.equal(both.ok, false, both.words);
  t.diagnostic(`slow: ${slow.words} | busy machine: ${held.words} | both: ${both.words}`);
});
