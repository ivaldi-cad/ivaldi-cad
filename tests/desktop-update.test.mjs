// The parts of an update, a step back and the test copy that need no installer (step 4.6). The installers themselves are
// proven on GitHub's Windows machine by packages/desktop/smoke-update.ps1. Anything Windows only says so and returns.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { door, listing, marker, REAL, TEST, TEST_STYLE, testPage } from "../packages/desktop/copies.mjs";
import { needed } from "../packages/desktop/parts.mjs";
import { judge, LARGEST, start as doubleClick, understand, watch } from "../packages/desktop/smoke-app.mjs";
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

/** Every file in a folder, one on a line, as the packager's list has them. */
const every = (root) => fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath, e.name)).replaceAll(path.sep, "/")).filter((file) => !file.startsWith(".ivaldi-")).sort().join("\n");

/** An installed copy whose app only says what start.mjs gave it. */
function install(home, copy, id = "11111111") {
  const root = path.join(home, "v", id);
  for (const file of ["index.html", "app.js", "app.css", "style.css", "favicon.svg", "worker.js"]) put(path.join(root, "packages/app/dist", file), "");
  put(path.join(root, "package-lock.json"), '{"packages":{}}');
  put(path.join(root, ".ivaldi-installed"), marker(copy));
  for (const file of ["start.mjs", "copies.mjs", "still-starting.mjs"]) put(path.join(root, "packages/desktop", file), fs.readFileSync(path.join(desktop, file)));
  put(path.join(root, "packages/desktop/launch.mjs"), `export async function main() {
    const { IVALDI_DATA: data, IVALDI_BACKUP: backup, PORT: port } = process.env;
    console.log(JSON.stringify({ data, backup, port, cwd: process.cwd() }));
    return !process.env.QA_REOPENED;
  }`);
  put(path.join(root, ".ivaldi-offline"), every(root));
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

test("E45: a part of the program that is missing is named at the start, one of each kind, and an older version is asked only for its own parts", async (t) => {
  const root = folder(t), home = path.join(root, "Programs", REAL.name), env = { LOCALAPPDATA: path.join(root, "Local") };
  const now = install(home, REAL, "22222222"), before = install(home, REAL, "11111111"), list = path.join(now.root, ".ivaldi-offline");
  const parts = {
    "the page": "packages/app/dist/app.css", "a font": "tools/fonts/Barlow-Regular.ttf",
    "the sketch solver": "node_modules/@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm",
    "the 3D engine": "node_modules/replicad-opencascadejs/dist/replicad_single.wasm", "a program file": "packages/desktop/copies.mjs",
  };
  for (const file of Object.values(parts)) if (!fs.existsSync(path.join(now.root, file))) put(path.join(now.root, file), "");
  fs.rmSync(list);
  put(list, every(now.root));
  const says = (words) => assert.rejects(start(now, env), (error) => { assert.equal(error.stderr, `Ivaldi CAD could not start: a part of it is missing: ${words}\n`); return error.code === 1; });
  await start(now, env);
  for (const [name, file] of Object.entries(parts)) {
    const at = path.join(now.root, file);
    fs.renameSync(at, at + ".gone");
    await says(`${name} (${file}). Run Ivaldi CAD Setup again.`);
    fs.renameSync(at + ".gone", at);
  }
  // The list itself gone: an installed copy is still one, and is not told to run npm.
  fs.renameSync(list, list + ".gone");
  await says("a program file (.ivaldi-offline). Run Ivaldi CAD Setup again.");
  fs.renameSync(list + ".gone", list);
  // A whole folder gone, and a second kind with it: each kind once, and how many more.
  fs.rmSync(path.join(now.root, "packages/app"), { recursive: true });
  fs.rmSync(path.join(now.root, parts["the 3D engine"]));
  await says(`the 3D engine (${parts["the 3D engine"]}), the page (packages/app/dist/app.css), and 5 more files. Run Ivaldi CAD Setup again.`);
  fs.rmSync(path.join(now.root, ".ivaldi-installed"));
  await says(`the 3D engine (${parts["the 3D engine"]}), the page (packages/app/dist/app.css), and 5 more files. Extract the whole ZIP again.`);
  assert.equal((await start(before, env)).data, path.join(env.LOCALAPPDATA, "Ivaldi CAD", "data"));
});

test("E45: only what Ivaldi reads or starts is looked for: a copy without a test script or a note is a whole one, and each file it reads is asked for", async (t) => {
  const root = folder(t), env = { LOCALAPPDATA: path.join(root, "Local") }, app = install(path.join(root, "Programs", REAL.name), REAL);
  // Of this checkout, as the packager asks it of the program it packs.
  // The page is only there when it was built, which the update job on GitHub never does: one file of it stands for it.
  const list = [...new Set([...(await needed(path.resolve(desktop, "../.."))).split("\n"), "packages/app/dist/index.html"])];
  assert.deepEqual(list.filter((file) => file.startsWith("packages/desktop/")), ["copies", "launch", "reopen", "start", "still-starting"].map((name) => `packages/desktop/${name}.mjs`));
  // Named by no import: threads, second programs, and what is opened by its name.
  for (const file of ["packages/server/src/modeller-worker.ts", "packages/brep/src/step-in-worker.ts", "packages/render/src/watchdog.ts", "packages/render/blender/render.py",
    "packages/drawings/src/cover-scene.ts", "packages/core/src/rules/told.ts", "packages/core/package.json", "packages/shop/assets/gerarden_logo.png", "tools/shop-files.ts", "tools/fonts/Barlow-Regular.ttf", "fixtures/beds/king.design.json",
    "node_modules/@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm", "node_modules/replicad-opencascadejs/dist/replicad_single.wasm", "node_modules/playwright-core/package.json", "node_modules/playwright-core/browsers.json", "node_modules/pdfkit/js/standard-fonts/Helvetica.cjs", "package-lock.json"]) assert.ok(list.includes(file), file);
  assert.deepEqual(list.filter((file) => /\.(d\.ts|map|md)$|\/test\//.test(file)), []);
  assert.ok(!list.includes("packages/server/src/beds.ts"), "the bed website's own server, which the program never starts");

  const mine = new Set(every(app.root).split("\n")), nobodys = ["packages/desktop/smoke-update.ps1", "packages/desktop/shop-set.mjs", "node_modules/three/README.md", "node_modules/three/examples/jsm/loaders/STLLoader.js"];
  for (const file of [...list, ...nobodys]) if (!mine.has(file)) put(path.join(app.root, file), "");
  put(path.join(app.root, "package-lock.json"), '{"packages":{}}');
  put(path.join(app.root, ".ivaldi-offline"), list.join("\n"));
  await start(app, env);
  for (const file of nobodys) fs.rmSync(path.join(app.root, file));
  await start(app, env);
  // All of them gone but the one that looks: every one is counted, so every one is asked for.
  for (const file of list) if (file !== "packages/desktop/start.mjs") fs.rmSync(path.join(app.root, file));
  await assert.rejects(start(app, env), (error) => {
    const kinds = error.stderr.match(/\((?:packages|node_modules|tools|fixtures|package)[^)]*\)/g).length, more = Number(error.stderr.match(/and (\d+) more files/)[1]);
    return kinds === 5 && kinds + more === list.length - 1;
  });
});

test("E45: on Windows a name in other capitals is the same file, and elsewhere it is not", async (t) => {
  const root = folder(t), env = { LOCALAPPDATA: path.join(root, "Local") }, app = install(path.join(root, "Programs", REAL.name), REAL), page = path.join(app.root, "packages/app/dist");
  fs.renameSync(path.join(page, "app.css"), path.join(page, "APP.CSS"));
  if (process.platform === "win32") {
    fs.renameSync(page, path.join(path.dirname(page), "Dist"));
    await start(app, env);
  } else await assert.rejects(start(app, env), /missing: the page \(packages\/app\/dist\/app\.css\)/);
});

/** Runs lines of PowerShell with the functions of new-user.ps1, and answers what they print. */
const powershell = async (lines, env) => (await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `$ErrorActionPreference = 'Stop'; . '${path.join(desktop, "new-user.ps1")}'; ${lines}`],
  { env: { ...process.env, ...env }, windowsHide: true })).stdout.trim().split(/\r?\n/);

test("the Windows job is red when one part failed, also one that had printed PASSED", async (t) => {
  if (process.platform !== "win32") return t.diagnostic("Windows only");
  const says = { both: "PASSED\nPASSED", one: "PASSED", "a part that failed after it": "PASSED\nPASSED\nFAILED, part update: The installer test failed for Zoe" };
  assert.deepEqual(await powershell(`foreach ($said in ($env:SAYS | ConvertFrom-Json)) { try { Assert-AllPassed $said 2; 'green' } catch { "red: $_" } }`, { SAYS: JSON.stringify(Object.values(says)) }), [
    "green", "red: 1 of the 2 parts passed", "red: FAILED, part update: The installer test failed for Zoe"]);
});

test("Windows counts as German only when every part of it is, and the one that asks ended well", async (t) => {
  if (process.platform !== "win32") return t.diagnostic("Windows only");
  const right = "de-DE; 1,5; 03.12.2026; 0407:00000407; Germany";
  const answers = [["0", right], ["0", "en-US; 1,5; 03.12.2026; 0407:00000407; Germany"], ["0", "de-DE; 1.5; 03.12.2026; 0407:00000407; Germany"], ["0", "de-DE; 1,5; 12/3/2026; 0407:00000407; Germany"],
    ["0", "de-DE; 1,5; 03.12.2026; 0409:00000409; Germany"], ["0", "de-DE; 1,5; 03.12.2026; 0407:00000407; United States"], ["0", ""], ["1", right]];
  // Nothing of this computer is set: the commands that would are ones that do nothing, and the one that asks gives the answer above.
  const nothing = ["Set-WinCultureFromLanguageListOptOut", "Set-WinUserLanguageList", "Set-WinUILanguageOverride", "Set-WinHomeLocation", "Set-Culture"].map((name) => `function ${name} {}`).join("; ");
  const said = await powershell(`${nothing}; function powershell.exe { $global:LASTEXITCODE = [int]$answer[0]; $answer[1]; 'the rest' }
    foreach ($answer in ($env:ANSWERS | ConvertFrom-Json)) { try { Set-Language 'de-DE' 94 850 '${right}' 6>$null; 'green' } catch { 'red' } }`, { ANSWERS: JSON.stringify(answers) });
  assert.deepEqual(said, ["green", ...answers.slice(1).map(() => "red")]);
});

test("a version counts as one to go back to only once it has started by itself", async (t) => {
  const app = install(folder(t), REAL), started = path.join(app.root, ".ivaldi-started"), env = { LOCALAPPDATA: path.join(app.root, "Local") };
  await start(app, { ...env, QA_REOPENED: "1" });
  assert.equal(fs.existsSync(started), false, "it only opened a copy that was already running");
  await start(app, env);
  assert.equal(fs.existsSync(started), true);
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
  const looks = (...seen) => seen.map(([work, inLine, others = 2], i) => ({ at: (i + 1) * 1000, processors: 2, work, inLine, others, who: ["other"] }));
  const own = (seen, ended = seen.length * 1000) => judge(0, ended, looks(...seen), 3).own;
  assert.equal(own([[1, 0], [0, 0], [2, 9], [2, 0]]), 4, "at work, asleep, and with so much to do that it fills both processors itself");
  assert.equal(own([[1, 1], [1, 7]]), 1, "it could use both processors, and others had one of them");
  assert.equal(own([[0, 1], [0, 3], [1, 0], [0, 1]]), 1, "ready to work, and no processor for any of them");
  assert.equal(own([[1, 1, 0], [0, 1, 0], [1, 7, 0]]), 3, "in line, and nobody else had a processor");
  assert.equal(own([[0, 2, 1], [0, 1, 1]]), 1.5, "others had one of the two: that is half of what two can use, and nothing of what one can");
  assert.equal(own([[0, 1]], 9000), 8, "nobody looked for 8 s");
  assert.equal(judge(0, 9000, [{ at: 9000, processors: 2, work: 0, inLine: 1, others: 2, who: [] }], 3).own, 8, "one look speaks for a second at most");
  assert.equal(judge(0, 4000, looks([1, 0], [1, 0], [1, 0], [1, 0]), 3).ok, false);
  assert.equal(judge(0, 4000, looks([1, 0], [0, 1], [1, 0], [1, 0]), 3).ok, true);
  assert.match(judge(0, 4000, looks([1, 0], [0, 1], [1, 0], [1, 0]), 3).words, /^4\.0 s, of which Ivaldi itself 3\.0 s and in line behind other programs 1\.0 s\. Limit 3 s\. Others at work in 4 looks: other 4x\.$/);
});

test("a program is Ivaldi's by who started it, and what cannot be told is Ivaldi's own time", () => {
  // Looks at two processors, a quarter of a second apart, that had nothing free. Each program: number, start, parent, ms of work so far, at work, in line, processors, name.
  const seen = (...looks) => understand(looks.map((all, i) => JSON.stringify({ at: 1000 + 250 * i, idle: [7, 7], all })), 10, 11)
    .map(({ processors, work, inLine, others }) => [processors, work, inLine, others]);
  const root = [10, 5, 1, 0, 0, 0, "3", "node"], watcher = [11, 6, 10, 0, 0, 0, "4", "powershell"], base = [root, watcher];
  const load = (at, ms, may = "3", parent = 1) => [20, at, parent, ms, 2, 0, may, "load"], ivaldi = (...more) => [30, 100, 10, 0, 0, 1, "3", "ivaldi", ...more];
  assert.deepEqual(seen([...base, load(2, 0)], [...base, load(2, 500), ivaldi()])[1], [2, 0, 1, 2], "in line, and another program had both");
  assert.deepEqual(seen([...base, load(2, 0, "0")], [...base, load(2, 500, "0"), ivaldi()])[1], [2, 0, 1, 2], "also one that lets nobody in");
  assert.deepEqual(seen([...base, load(2, 0, "4")], [...base, load(2, 500, "4"), ivaldi()])[1], [2, 0, 1, 0], "but not one on another processor");
  assert.deepEqual(seen([...base, load(2, 0)], [...base, load(2, 0), ivaldi()])[1], [2, 0, 1, 0], "nor one that did no work");
  assert.deepEqual(seen(base, [...base, ivaldi()])[1], [2, 0, 1, 0], "nobody else there");
  assert.deepEqual(seen([...base, load(2, 0)], [...base, load(2, 500), ivaldi().with(6, "1")])[1], [1, 0, 1, 1], "it may use one processor only");
  assert.deepEqual(seen([...base, load(2, 0)], [...base, load(2, 500), ivaldi().with(6, "0")])[1], [0, 0, 0, 0], "it does not say which it may use");
  // The one that started it is there in one look, and gone in the next, with a child it started in between.
  const cmd = [25, 90, 10, 0, 0, 0, "3", "cmd"], child = [30, 100, 25, 0, 0, 1, "3", "ivaldi"], theirs = [25, 3, 1, 0, 0, 0, "3", "explorer"];
  assert.deepEqual(seen([...base, load(2, 0)], [...base, load(2, 0), cmd], [...base, load(2, 500), child], [...base, load(2, 1000), child])
    .slice(2), [[2, 0, 1, 0], [2, 0, 1, 2]], "of one of Ivaldi's that has ended: what that one still did is not known");
  assert.deepEqual(seen([...base, load(100, 500, "3", 25)]).at(-1), [0, 0, 0, 0]);
  assert.deepEqual(seen(base, [...base, load(100, 500, "3", 25), ivaldi()]).at(-1), [2, 2, 1, 0], "started by nobody knows who: its work is Ivaldi's");
  assert.deepEqual(seen([...base, load(2, 0)], [...base, load(2, 500), ivaldi(), [21, 100, 25, 250, 1, 0, "3", "?"]]).at(-1), [2, 1, 1, 1], "so nobody else had what it had");
  assert.deepEqual(seen([...base, load(2, 0)], [...base, load(2, 500), ivaldi(), [21, 100, 25, 250, 1, 0, "4", "?"]]).at(-1), [2, 0, 1, 2], "unless it cannot have been there");
  assert.deepEqual(seen([...base, theirs], [...base, load(100, 500, "3", 25), ivaldi()]).at(-1), [2, 2, 1, 0], "by a number that may have changed hands");
  assert.deepEqual(seen([...base, theirs], [...base, theirs, load(100, 500, "3", 25), ivaldi()]).at(-1), [2, 0, 1, 2], "by another program that is still there");
  assert.deepEqual(seen([...base, theirs], [...base, theirs, load(100, 500, "3", 25)], [...base, load(100, 1000, "3", 25), ivaldi()]).at(-1), [2, 0, 1, 2], "and it stays that one's");
  // The number of a program of somebody else's, now one of Ivaldi's.
  assert.deepEqual(seen([...base, load(2, 0)], [...base, [20, 100, 10, 0, 0, 1, "3", "ivaldi"]]).at(-1), [2, 0, 1, 0], "a number that Windows gave out again");
  // 64 processors, all of them.
  const all = "f".repeat(16), many = [0, 1].map((i) => JSON.stringify({ at: 1000 + 250 * i, idle: Array(64).fill(7), all: [...base, [20, 2, 1, i * 250, 1, 0, "0", "load"], ivaldi().with(6, all)] }));
  assert.deepEqual(understand(many, 10, 11).map(({ processors, others }) => [processors, others]), [[64, 0], [64, 1]]);
});

test("the watcher keeps apart from what it watches, before the others, and that keeps to its own processors", async (t) => {
  if (process.platform !== "win32") return;
  const file = path.join(folder(t), "apart.mjs"), mask = "[long][Diagnostics.Process]::GetProcessById";
  const may = BigInt((await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `${mask}(${process.pid}).ProcessorAffinity`], { windowsHide: true })).stdout.trim());
  put(file, `import os from "node:os"; import { execFileSync } from "node:child_process"; import { watch } from ${JSON.stringify(pathToFileURL(path.join(desktop, "smoke-app.mjs")).href)};
    const stop = await watch(), may = (id) => execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "${mask}(" + id + ").ProcessorAffinity"], { windowsHide: true }).toString().trim();
    // As the drawing program of Edge does: it gives itself every processor there is.
    let wide = ""; try { wide = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "$me = [Diagnostics.Process]::GetCurrentProcess(); try { $me.ProcessorAffinity = ${may} } catch { }; Start-Sleep 1; [long][Diagnostics.Process]::GetCurrentProcess().ProcessorAffinity"], { windowsHide: true }).toString().trim(); } catch { }
    console.log(JSON.stringify({ wide, first: os.getPriority(stop.id) === os.constants.priority.PRIORITY_HIGH, its: may(stop.id), own: may(process.pid), looks: (await stop()).length }));`);
  const { stdout } = await run(process.env.ComSpec, ["/d", "/s", "/c", `"start "" /b /wait /affinity ${(may & -may).toString(16)} "${process.execPath}" "${file}""`], { windowsVerbatimArguments: true, windowsHide: true });
  const { wide, first, its, own, looks } = JSON.parse(stdout);
  assert.ok(first && looks > 0, stdout);
  assert.equal(BigInt(own), may & -may);
  assert.equal(wide, own, "a program it started took more processors");
  assert.ok(BigInt(its) !== 0n && (BigInt(its) & BigInt(own)) === 0n, stdout);
});

test("a watcher that stops by itself, says something else or sees the clock go back is red with its own words", async (t) => {
  if (process.platform !== "win32") return;
  const file = path.join(folder(t), "watcher.ps1"), look = (at) => `'{"at":${at},"idle":[5],"all":[[4,1,0,9,0,0,"0","System"]]}'`;
  const said = async (...lines) => {
    put(file, lines.join("\r\n"));
    const stop = await watch(false, file);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return stop();
  };
  const on = "Start-Sleep -Seconds 60";
  assert.equal((await said(look(1000), look(1250), on)).length, 2);
  await assert.rejects(said(look(1000), "[Console]::Error.WriteLine('It is broken'); exit 3"), /ended by itself \(3\)[^]*It is broken/);
  await assert.rejects(said(look(1000), "'one 2 3'", on), /is no look[^]*one 2 3/);
  await assert.rejects(said(look(1000), look("12.5"), on), /is no look[^]*12\.5/);
  await assert.rejects(said(look(1000), look(900), on), /clock[^]*1000[^]*900/);
});

test("the timed start is red for a launcher that is slow, also on a busy machine, and not for the busy machine", async (t) => {
  if (process.platform !== "win32") return;
  const root = folder(t), launcher = path.join(root, "packages/desktop/Ivaldi CAD.cmd"), app = path.join(root, "app.mjs"), load = path.join(root, "load.mjs"), busy = path.join(root, "busy");
  t.mock.method(console, "log", () => {});
  // One processor for all of it, the first of those this test may use. The other programs are started by a cmd that ends, so they are nobody's; they stop with the file.
  const may = BigInt((await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[long][Diagnostics.Process]::GetCurrentProcess().ProcessorAffinity"], { windowsHide: true })).stdout.trim());
  const first = may & -may, rest = may - first, one = `/affinity ${first.toString(16)}`, two = `/affinity ${(first + (rest & -rest)).toString(16)}`;
  const launchOn = (processors) => put(launcher, `@start "" /b /wait ${processors} "${process.execPath}" app.mjs\r\n`);
  launchOn(one);
  put(load, `import fs from "node:fs"; const end = Date.now() + 60000; while (Date.now() < end && fs.existsSync(${JSON.stringify(busy)})) for (let i = 0; i < 1e7; i++);`);
  const other = async (many, processors) => {
    put(busy, "");
    for (let i = 0; i < many; i++) await once(spawn(process.env.ComSpec, ["/d", "/s", "/c", `"start "" /b ${processors} "${process.execPath}" "${load}""`], { windowsVerbatimArguments: true, windowsHide: true, stdio: "ignore" }), "exit");
  };
  t.after(() => fs.rmSync(busy, { force: true }));
  const timed = async (script) => {
    put(app, `${script}; console.log("Ivaldi CAD is running at http://127.0.0.1:5999"); setInterval(() => {}, 1000);`);
    const stop = await watch(false), began = Date.now(), running = doubleClick(launcher, undefined, 60000);
    try { await running.said; return judge(began, Date.now(), await stop(), 4); } finally { await stop().catch(() => {}); await running.stop(); }
  };
  const sleeps = "await new Promise((resolve) => setTimeout(resolve, 7000))", works = "while (performance.now() < 7000) for (let i = 0; i < 1e6; i++)";
  // So many threads at work, for as long as that is so: until together they have done so many seconds of work, or until so much time has gone by.
  // With others at work it is the time: how soon a second of work is done there is up to the machine (once 3.2 s, run 51861515957), and then there was too little waiting to judge.
  const done = (seconds) => `process.cpuUsage().user < ${seconds}e6`, gone = "performance.now() < 7000";
  const threads = (many, on) => `const { Worker } = await import("node:worker_threads"); await Promise.all(Array.from({ length: ${many} }, () => new Promise((resolve) => new Worker(
    "while (${on}) for (let i = 0; i < 1e6; i++);", { eval: true }).on("exit", resolve))))`;
  const slow = await timed(sleeps);
  assert.equal(slow.ok, false, slow.words);
  // More to do than its one processor can: nobody else had it, however many processors the computer has.
  const full = await timed(threads(2, done(5)));
  assert.equal(full.ok, false, full.words);
  await other(6, one);
  const held = await timed(works);
  assert.ok(held.took > 4 && held.ok, `The machine was busy, not the launcher: ${held.words}`);
  const both = await timed(sleeps);
  assert.equal(both.ok, false, both.words);
  // On two processors, the others on one of them: a launcher with one thing to do had the second one for itself.
  launchOn(two);
  const free = await timed(threads(1, done(4.5)));
  assert.equal(free.ok, false, free.words);
  // And with others on both, it stands in line for both.
  await other(10, two);
  const pressed = await timed(threads(2, gone));
  assert.ok(pressed.took > 4 && pressed.ok, `The machine was busy, not the launcher: ${pressed.words}`);
  t.diagnostic(Object.entries({ slow, full, held, both, free, pressed }).map(([name, { words }]) => `${name}: ${words}`).join(" | "));
});
