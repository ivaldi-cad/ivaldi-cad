import { after, test } from "node:test";
import assert from "node:assert/strict";
import cp, { execFile, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { SCHEMA } from "@gerarden-cad/core";
import { launch } from "../packages/desktop/launch.mjs";
import { sayWhileStarting } from "../packages/desktop/still-starting.mjs";
import { jobName, journalFile, recordDesign } from "../packages/server/src/journal.ts";

function testProfile(script) {
  const lookup = "$profile = [Environment]::GetFolderPath('UserProfile')";
  if (!script.includes(lookup)) throw new Error("Windows permission check changed: the test could not find the profile lookup");
  return script.replace(lookup, "$profile = $env:USERPROFILE");
}

test("the Windows permission check names a missing profile lookup before launching", () => {
  testProfile(fs.readFileSync(new URL("../packages/desktop/reopen.mjs", import.meta.url), "utf8"));
  assert.throws(() => testProfile("changed script"), /Windows permission check.*profile lookup/);
});

// The desktop program records each port it serves in the Windows profile (%LOCALAPPDATA%\IvaldiCAD-Desktop), so these tests
// get a profile of their own in a temporary folder. Windows finds the local app data folder through USERPROFILE but not the
// profile itself, so that one line of the permission check reads the variable; the rest of the check runs as written.
// NODE_OPTIONS carries both into every copy the tests start.
if (process.platform === "win32") {
  const profile = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "ivaldi-profile-"));
  after(() => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }));
  process.env.USERPROFILE = profile;
  process.env.LOCALAPPDATA = path.join(profile, "AppData", "Local");
  fs.mkdirSync(process.env.LOCALAPPDATA, { recursive: true });
  const preload = `data:text/javascript,${encodeURIComponent(`
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    ${testProfile}
    const original = cp.spawn;
    cp.spawn = (file, args, ...rest) => {
      const i = Array.isArray(args) ? args.indexOf("-EncodedCommand") : -1;
      if (i >= 0) {
        const script = testProfile(Buffer.from(args[i + 1], "base64").toString("utf16le"));
        args = args.with(i + 1, Buffer.from(script, "utf16le").toString("base64"));
      }
      return original(file, args, ...rest);
    };
    syncBuiltinESMExports();`)}`;
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ""} --import=${preload}`.trim();
  await import(preload);
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-launch-"));
  const servers = new Set();
  const previous = { IVALDI_DATA: process.env.IVALDI_DATA, IVALDI_BACKUP: process.env.IVALDI_BACKUP, PORT: process.env.PORT };
  t.after(async () => {
    try {
      await Promise.all([...servers].filter(server => server.listening).map(close));
      fs.rmSync(root, { recursive: true, force: true });
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
  const use = (data, backup = "off") => {
    process.env.IVALDI_DATA = data;
    process.env.IVALDI_BACKUP = backup;
  };
  const folder = name => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    return dir;
  };
  const open = async (port = 0, options = {}) => {
    const result = await launch({ port, open: false, ...options });
    if (result.server) servers.add(result.server);
    return result;
  };
  return { root, folder, open, use, servers };
}

const close = server => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
const portOf = result => Number(new URL(result.url).port);
const refusal = (port, check) => `Port ${port} is already in use, and that could not be confirmed as Ivaldi CAD on the same data and backup folders. ` +
  "Close every other Ivaldi CAD window, then open it again. Never run two copies on one data folder: change PORT in .env only when no Ivaldi CAD window is open and another program uses this port." + (check ? ` Check that did not pass: ${check}.` : "");
const NOT_PROVEN = "the program on that port did not prove it is this Ivaldi CAD";
const SAID_NO = "the Windows permission check did not pass";
const refused = error => error.message === refusal(/^Port (\d+)/.exec(error.message)?.[1]);

/** Another Ivaldi CAD process on these folders and this port: says its address, and whether it is a server of its own. */
const elsewhere = (port, data, backup, before = "") => [process.execPath, ["--input-type=module", "-e", `${before}
  const { launch } = await import(process.env.QA_LAUNCH);
  try { const { server, url } = await launch({ port: ${port}, open: false }); console.log(server ? "started" : "reopened", url); }
  catch (error) { console.error(error.message); process.exitCode = 1; }`], {
  env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: backup, QA_LAUNCH: new URL("../packages/desktop/launch.mjs", import.meta.url).href },
}];

test("the launcher's record of its port is written in the tests' own folder, not in this computer's profile", async t => {
  if (process.platform !== "win32") return;
  const inside = path.relative(fs.realpathSync.native(os.tmpdir()), process.env.LOCALAPPDATA);
  assert.ok(!inside.startsWith("..") && !path.isAbsolute(inside), "LOCALAPPDATA is this computer's own, not a temporary folder");
  const { folder, open, use } = fixture(t);
  use(folder("Data"));
  const port = portOf(await open());
  assert.ok(fs.statSync(path.join(process.env.LOCALAPPDATA, "IvaldiCAD-Desktop", String(port))).isFile());
});

test("same-listener reuse requires verified data and backup, and accepts safe aliases", async t => {
  const { root, folder, open, use } = fixture(t);
  const a = folder("A"), backup = folder("Backup");
  use(a, backup);
  const first = await open();
  const port = portOf(first);
  assert.match(first.url, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
  const page = await fetch(first.url);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Ivaldi CAD/);
  assert.deepEqual(await open(port), { server: null, url: first.url });

  const dataAlias = path.join(root, "Alias"), backupAlias = path.join(root, "BackupAlias");
  fs.symlinkSync(a, dataAlias, "junction");
  fs.symlinkSync(backup, backupAlias, "junction");
  use(dataAlias, backupAlias);
  assert.deepEqual(await open(port), { server: null, url: first.url });

  use(a, folder("OtherBackup"));
  await assert.rejects(open(port), refused);
  use(a);
  await assert.rejects(open(port), refused);
  fs.renameSync(backup, path.join(root, "OldBackup"));
  fs.mkdirSync(backup);
  use(a, backup);
  await assert.rejects(open(port), refused);
  assert.deepEqual(fs.readdirSync(a), []);
  assert.deepEqual(fs.readdirSync(backup), []);
});

test("concurrent bind attempts reuse one verified generation, and stale or unrelated listeners refuse", async t => {
  const { root, folder, open, use, servers } = fixture(t);
  const a = folder("A");
  use(a);
  const reservation = await open();
  const port = portOf(reservation);
  await close(reservation.server);
  const [first, second] = await Promise.all([open(port), open(port)]);
  const owner = first.server ?? second.server;
  assert.equal(Number(!!first.server) + Number(!!second.server), 1);
  assert.equal(first.url, second.url);
  fs.renameSync(a, path.join(root, "OldA"));
  fs.mkdirSync(a);
  await assert.rejects(open(port), refused);
  await close(owner);

  let requests = 0;
  const unrelated = http.createServer((_req, res) => { requests++; res.end("<title>Ivaldi CAD</title>"); });
  servers.add(unrelated);
  unrelated.listen(port, "127.0.0.1");
  await once(unrelated, "listening");
  await assert.rejects(open(port), { message: refusal(port, process.platform === "win32" ? NOT_PROVEN : undefined) });
  // A stale Windows slot permits one challenge, never a page request or reuse.
  assert.equal(requests, process.platform === "win32" ? 1 : 0);
  await close(unrelated);

  const restart = await open(port);
  assert.ok(restart.server);
  assert.deepEqual(await open(port), { server: null, url: restart.url });
});

test("a new binding allows missing data or backup, and those roots cannot prove reuse", async t => {
  const { root, folder, open, use } = fixture(t);
  const missingData = path.join(root, "NewData");
  use(missingData);
  const data = await open();
  await assert.rejects(open(portOf(data)), refused);
  fs.mkdirSync(missingData);
  await assert.rejects(open(portOf(data)), refused);

  use(folder("HasData"), path.join(root, "NewBackup"));
  const backup = await open();
  await assert.rejects(open(portOf(backup)), refused);
});

test("a second double-click while the first is still starting waits for it and starts nothing", async t => {
  if (process.platform !== "win32") return;
  const { folder, open, use } = fixture(t);
  const data = folder("Data");
  use(data);
  const reservation = await open(), port = portOf(reservation);
  await close(reservation.server);
  // The first copy's start is held up for longer than one check of a running copy may take (5 s).
  const first = spawn(...elsewhere(port, data, "off", slowCheck(1)));
  t.after(async () => { if (first.exitCode === null) { first.kill(); await once(first, "exit"); } });
  let said = "";
  first.stdout.on("data", chunk => { said += chunk; });
  while (!await fetch(`http://127.0.0.1:${port}`).then(r => r.status === 503, () => false)) await new Promise(r => setTimeout(r, 50));
  assert.equal(said, "", "the first copy is still starting");
  const early = await fetch(`http://127.0.0.1:${port}`);
  assert.equal(await early.text(), "Ivaldi CAD is still starting. It is waiting for Windows to say that nobody else can open its folder.");
  assert.equal(early.headers.get("refresh"), "2", "the page looks again by itself");
  const { stdout } = await promisify(execFile)(...elsewhere(port, data, "off"));
  assert.equal(stdout, `Ivaldi CAD is still starting in another window. Waiting for it...\nreopened http://127.0.0.1:${port}\n`);
  assert.equal(said.trim(), `started http://127.0.0.1:${port}`);
});

/** Makes the launcher's questions to Windows numbered `nths` take 7 s each: longer than a running copy gets to answer the first time. Each PowerShell it starts is said on stderr. */
const slowCheck = (...nths) => `
  import cp from "node:child_process";
  import { syncBuiltinESMExports } from "node:module";
  const original = cp.spawn;
  cp.spawn = (file, args, options) => {
    const i = Array.isArray(args) ? args.indexOf("-EncodedCommand") : -1;
    if (i >= 0) {
      console.error("PowerShell");
      const script = Buffer.from(args[i + 1], "base64").toString("utf16le"), loop = "[Console]::In.ReadLine())) {";
      if (!script.includes(loop)) throw new Error("Windows permission check changed: the test could not find where it is asked");
      args = args.with(i + 1, Buffer.from(script.replace(loop, loop + "\\nif (@(${nths}) -contains ++$asks) { Start-Sleep -Seconds 7 }"), "utf16le").toString("base64"));
    }
    return original(file, args, options);
  };
  syncBuiltinESMExports();`;

test("a slow check or a busy running copy does not stop a second double-click", async t => {
  if (process.platform !== "win32") return;
  const { folder, open, use } = fixture(t);
  const data = folder("Data");
  use(data);
  const owner = await open(), port = portOf(owner);
  const second = async before => {
    const { stdout, stderr } = await promisify(execFile)(...elsewhere(port, data, "off", before));
    assert.equal(stderr, before ? "PowerShell\n" : "", "a slow answer is waited for, not asked again of a new PowerShell");
    return stdout.trim();
  };
  // The permission check before the running copy is asked to prove itself, then the one after.
  assert.equal(await second(slowCheck(1)), `reopened ${owner.url}`);
  assert.equal(await second(slowCheck(2)), `reopened ${owner.url}`);
  // Both slow in one double-click: the check before the proof, and the one after.
  assert.equal(await second(slowCheck(1, 2)), `reopened ${owner.url}`);
  // The running copy is too busy to answer for 6 s the first time it is asked.
  owner.server.prependOnceListener("request", () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 6000));
  assert.equal(await second(), `reopened ${owner.url}`);
  // A slow check, then a busy running copy.
  owner.server.prependOnceListener("request", () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 6000));
  assert.equal(await second(slowCheck(1)), `reopened ${owner.url}`);
});

test("a slow permission check does not stop Ivaldi CAD starting", async t => {
  if (process.platform !== "win32") return;
  const { folder } = fixture(t);
  const data = folder("Data");
  // The first question, and the last one, after the record is written.
  for (const nth of [1, 4]) {
    const child = spawn(...elsewhere(0, data, "off", slowCheck(nth)));
    let said = "", failed = "";
    const ready = new Promise(resolve => child.stdout.on("data", chunk => { said += chunk; if (/^started .*\n/m.test(said)) resolve(); }));
    child.stderr.on("data", chunk => { failed += chunk; });
    await Promise.race([ready, once(child, "close")]);
    if (child.exitCode === null) { child.kill(); await once(child, "exit"); }
    assert.match(said, /^started http:\/\/127\.0\.0\.1:\d+\n/, failed);
    assert.equal(failed, "PowerShell\n", "a slow answer is waited for, not asked again of a new PowerShell");
  }
});

test("the window says that it is still starting after 3 s and every 5 s after that, until it has", t => {
  const said = t.mock.method(console, "log", () => {}).mock;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(performance, "now", () => 0); // the program has only just begun
  const done = sayWhileStarting();
  const lines = [3000, 4999, 1, 5000, 5000].map(ms => { t.mock.timers.tick(ms); return said.callCount(); });
  assert.deepEqual(lines, [1, 1, 2, 3, 4]);
  for (const { arguments: [line] } of said.calls) assert.match(line, /^Ivaldi CAD is still starting\. It is waiting for .+\. \d+ seconds so far\.$/);
  done();
  t.mock.timers.tick(20000);
  assert.equal(said.callCount(), 4);
});

test("while it starts, the window says which of the things it can wait for it is waiting for", async t => {
  if (process.platform !== "win32") return;
  const { folder, open, use, servers } = fixture(t);
  const data = folder("Data");
  use(data);
  // Twenty times a second what the window would say at that moment.
  const often = `const { startingWords } = await import(${JSON.stringify(new URL("../packages/desktop/still-starting.mjs", import.meta.url).href)});
    setInterval(() => console.log(startingWords()), 50).unref();`;
  /** What it waited for, in that order. The start itself may fail, or go on as a server of its own. */
  const waited = async (port, before = "") => {
    const child = spawn(...elsewhere(port, data, "off", before + often));
    let said = "";
    const ready = new Promise(resolve => child.stdout.on("data", chunk => { said += chunk; if (/^started .*\n/m.test(said)) resolve(); }));
    await Promise.race([ready, once(child, "close")]);
    if (child.exitCode === null) { child.kill(); await once(child, "exit"); }
    return [...said.matchAll(/It is waiting for (.*)\.$/gm)].map(([, what]) => what).filter((what, i, all) => what !== all[i - 1]);
  };
  const files = "its own program files", windows = "Windows to say that nobody else can open its folder";
  const has = (all, ...some) => { for (const what of some) assert.ok(all.includes(what), `${what}? It said: ${all.join(" | ")}`); };

  has(await waited(0, `import fs from "node:fs"; const there = fs.existsSync; fs.existsSync = file => !/dist.index\\.html$/.test(file) && there(file);`), "the app to be built", windows);

  const owner = await open(), port = portOf(owner);
  const busy = ms => owner.server.prependOnceListener("request", () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms));
  busy(1000);
  has(await waited(port), windows, "the Ivaldi CAD that is already open to answer");
  await close(owner.server);

  const first = spawn(...elsewhere(port, data, "off", slowCheck(1)));
  t.after(async () => { if (first.exitCode === null) { first.kill(); await once(first, "exit"); } });
  while (!await fetch(`http://127.0.0.1:${port}`).then(r => r.status === 503, () => false)) await new Promise(r => setTimeout(r, 50));
  has(await waited(port), "the Ivaldi CAD that is starting in another window");

  // Another program there, which takes a second to answer. First with no record of a start on that port, and then with one that Windows says no to.
  const other = http.createServer((_req, res) => setTimeout(() => res.end("Different program"), 1000)).listen(0, "127.0.0.1");
  servers.add(other);
  await once(other, "listening");
  const place = other.address().port, asks = `the program on port ${place} to say whether it is Ivaldi CAD`;
  const none = await waited(place);
  assert.equal(none.filter(what => what !== files)[0], asks, none.join(" | "));
  const record = path.join(process.env.LOCALAPPDATA, "IvaldiCAD-Desktop", String(place));
  fs.writeFileSync(record, "");
  const refusedFolder = await waited(place, slowCheck(1).replace("Start-Sleep -Seconds 7", "Start-Sleep -Milliseconds 300; exit 1"));
  assert.deepEqual(refusedFolder.filter(what => what !== files), [windows, asks]);
});

test("a second double-click while the first is still writing its record reopens it", async t => {
  if (process.platform !== "win32") return;
  const { root, folder, open, use } = fixture(t);
  const data = folder("Data");
  use(data);
  // The last run's record stays on this port: the second window can read it before the first replaces it.
  const last = await open(), port = portOf(last);
  await close(last.server);
  const held = path.join(root, "held"), go = path.join(root, "go");
  const first = spawn(...elsewhere(port, data, "off", `
    import fs from "node:fs";
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (String(from).includes(".stage-")) {
        fs.writeFileSync(${JSON.stringify(held)}, "");
        while (!fs.existsSync(${JSON.stringify(go)})) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
      }
      return rename(from, to);
    };`));
  t.after(async () => { if (first.exitCode === null) { first.kill(); await once(first, "exit"); } });
  let said = "";
  const ready = new Promise(resolve => first.stdout.on("data", chunk => { said += chunk; if (/^started .*\n/m.test(said)) resolve(); }));
  while (!fs.existsSync(held)) await new Promise(r => setTimeout(r, 50));
  // The second has read the old record when it first asks: only then does the first write its own and get ready.
  const request = http.request;
  t.after(() => { http.request = request; });
  http.request = (...args) => {
    http.request = request;
    const req = request(...args), end = req.end.bind(req);
    req.end = () => { fs.writeFileSync(go, ""); ready.then(() => end()); return req; };
    return req;
  };
  assert.deepEqual(await open(port), { server: null, url: `http://127.0.0.1:${port}` });
});

test("a program that never answers on the port is refused, after longer tries", async t => {
  if (process.platform !== "win32") return;
  const { folder, open, use, servers } = fixture(t);
  use(folder("Data"));
  // Leaves a real record for this port, then puts a program there that takes requests and says nothing.
  const first = await open(), port = portOf(first);
  await close(first.server);
  let asked = 0;
  const mute = http.createServer(() => { asked++; });
  servers.add(mute);
  mute.listen(port, "127.0.0.1");
  await once(mute, "listening");
  t.after(() => mute.closeAllConnections());
  await assert.rejects(open(port), { message: refusal(port, "the running copy gave no answer in time") });
  mute.closeAllConnections();
  assert.equal(asked, 4); // the proof three times, then once whether it is still starting
});

test("cross-process reopening requires both live storage identities", async t => {
  const { folder, open, use } = fixture(t);
  const a = folder("A"), b = folder("B"), backup = folder("Backup");
  use(a, backup);
  const owner = await open();
  const program = [
    "const { launch } = await import(process.env.QA_LAUNCH);",
    "try { const result = await launch({port: Number(process.env.PORT), open:false});",
    "console.log(result.url); result.server?.close(); }",
    "catch (error) { console.error(error.message); process.exitCode = 1; }",
  ].join("\n");
  const run = (data, effectiveBackup = backup) => promisify(execFile)(process.execPath, ["--input-type=module", "-e", program], {
    env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: effectiveBackup, PORT: String(portOf(owner)),
      QA_LAUNCH: new URL("../packages/desktop/launch.mjs", import.meta.url).href },
  });
  const deny = (data, effectiveBackup = backup) => assert.rejects(run(data, effectiveBackup), error =>
    error.code === 1 && error.stdout === "" && error.stderr === refusal(portOf(owner), process.platform === "win32" ? NOT_PROVEN : undefined) + "\n" &&
    !error.stderr.includes(data) && !error.stderr.includes(effectiveBackup));
  if (process.platform === "win32") {
    assert.equal((await run(a)).stdout.trim(), owner.url);
    const alias = path.join(path.dirname(a), "BackupAlias");
    fs.symlinkSync(backup, alias, "junction");
    assert.equal((await run(a, alias)).stdout.trim(), owner.url);
  } else await deny(a);
  await deny(b);
  await deny(a, folder("WrongBackup"));
  await deny(a, "OFF");
  if (process.platform === "win32") {
    use(a);
    await close(owner.server);
    const disabled = await open(portOf(owner));
    assert.equal((await run(a, "off")).stdout.trim(), disabled.url);
    await deny(a, backup);
  }
  for (const folder of [a, b, backup]) assert.deepEqual(fs.readdirSync(folder), []);
});

test("Windows owner checks refuse silently and live junctions must still match", async t => {
  if (process.platform !== "win32") return;
  const { root, folder, open, use } = fixture(t);
  const data = folder("Data"), backup = folder("Backup");
  const alternateData = folder("AlternateData"), alternateBackup = folder("AlternateBackup");
  const folders = [data, backup, alternateData, alternateBackup];
  const files = folders.map((dir, index) => {
    const file = path.join(dir, "owned.txt");
    fs.writeFileSync(file, `Synthetic fixture ${index}\n`);
    return file;
  });
  const snapshot = () => [folders.map(dir => fs.readdirSync(dir)), files.map(file => fs.readFileSync(file))];
  const before = snapshot();
  const dataAlias = path.join(root, "DataAlias"), backupAlias = path.join(root, "BackupAlias");
  fs.symlinkSync(data, dataAlias, "junction");
  fs.symlinkSync(backup, backupAlias, "junction");
  use(dataAlias, backupAlias);
  const owner = await open();
  const port = portOf(owner);
  const program = `
    import assert from "node:assert/strict";
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    import { promisify } from "node:util";
    const phase = process.env.QA_OWNER_CHECK;
    let probes = 0, failures = 0, openers = 0;
    for (const method of ["execFile", "execFileSync", "spawn", "spawnSync"]) {
      const original = cp[method];
      cp[method] = (file, args, options, ...rest) => {
        if (file === "cmd") {
          openers++;
          return { on() { return this; }, unref() {} };
        }
        const child = original(file, args, options, ...rest);
        if (args.includes("-EncodedCommand")) {
          const ask = child.stdin.write.bind(child.stdin);
          child.stdin.write = (line) => {
            if (++probes !== Number(phase)) return ask(line);
            failures++;
            // Run the actual Get-Item against a nonexistent leaf in the verified directory.
            return ask(line.split(" ")[0] + " 1.stage-" + "f".repeat(64) + "\\n");
          };
        }
        return child;
      };
    }
    cp.execFile[promisify.custom] = (...args) => new Promise((resolve, reject) => {
      cp.execFile(...args, (error, stdout) => error ? reject(error) : resolve({ stdout }));
    });
    syncBuiltinESMExports();
    const { launch } = await import(process.env.QA_LAUNCH);
    try {
      const result = await launch({port: Number(process.env.PORT)});
      result.server?.close();
      assert.equal(openers, 1);
      console.log(result.url);
    } catch (error) {
      assert.equal(openers, 0);
      assert.equal(failures, Number(!!phase));
      if (phase) assert.equal(probes, Number(phase));
      console.error(error.message);
      process.exitCode = 1;
    }`;
  const run = phase => promisify(execFile)(process.execPath, ["--input-type=module", "-e", program], {
    env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: backup, PORT: String(port), QA_OWNER_CHECK: phase,
      QA_LAUNCH: new URL("../packages/desktop/launch.mjs", import.meta.url).href },
  });
  const deny = async (phase, check = phase ? SAID_NO : NOT_PROVEN, message = refusal(port, check)) => {
    await assert.rejects(run(phase), error => {
      assert.equal(error.code, 1);
      assert.equal(error.stdout, "");
      assert.equal(error.stderr, message + "\n");
      return true;
    });
    assert.deepEqual(snapshot(), before);
  };
  assert.equal((await run("")).stdout.trim(), owner.url);
  for (const [alias, original, alternate] of [[dataAlias, data, alternateData], [backupAlias, backup, alternateBackup]]) {
    assert.equal(fs.realpathSync.native(alias), fs.realpathSync.native(original));
    fs.unlinkSync(alias);
    fs.symlinkSync(alternate, alias, "junction");
    assert.equal(fs.realpathSync.native(alias), fs.realpathSync.native(alternate));
    await deny("");
    fs.unlinkSync(alias);
    fs.symlinkSync(original, alias, "junction");
    assert.equal((await run("")).stdout.trim(), owner.url);
  }
  // A copy that is reopened: the question before it proves itself, and the one after.
  for (const nth of ["1", "2"]) await deny(nth);
  await close(owner.server);
  // A start where the last one left a record: the way to the folder, the folder, the old record, the new one empty, and the new one in place.
  for (const nth of ["1", "2", "3", "4", "5"]) await deny(nth, SAID_NO, NOT_VERIFIED);
});

const NOT_VERIFIED = `The private Ivaldi CAD launcher record could not be verified. Check that did not pass: ${SAID_NO}.`;

test("a start asks Windows with one PowerShell, and a folder others can open is refused, also when that changed since the last start or halfway this one", async t => {
  if (process.platform !== "win32") return;
  const { folder, open, use } = fixture(t);
  const data = folder("Data");
  use(data);
  let started = 0;
  const original = cp.spawn;
  cp.spawn = (file, args, ...rest) => { if (args.includes("-EncodedCommand")) started++; return original(file, args, ...rest); };
  syncBuiltinESMExports();
  t.after(() => { cp.spawn = original; syncBuiltinESMExports(); });
  const cost = async work => { started = 0; const result = await work(); assert.equal(started, 1, "PowerShell was started once"); return result; };

  const first = await cost(() => open()), port = portOf(first);
  // Reopened, by a second double-click: another process, which says each PowerShell it starts.
  const second = async () => (await promisify(execFile)(...elsewhere(port, data, "off", `
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    const original = cp.spawn;
    cp.spawn = (file, args, ...rest) => { if (args.includes("-EncodedCommand")) console.log("PowerShell"); return original(file, args, ...rest); };
    syncBuiltinESMExports();`))).stdout;
  assert.equal(await second(), `PowerShell\nreopened ${first.url}\n`);
  await close(first.server);
  await close((await cost(() => open(port))).server); // with the record of the last start there

  const own = path.join(process.env.LOCALAPPDATA, "IvaldiCAD-Desktop"), record = path.join(own, String(port));
  const icacls = (...args) => execFileSync(path.join(process.env.SystemRoot, "System32", "icacls.exe"), args, { windowsHide: true, stdio: "ignore" });
  const everyone = "*S-1-1-0", share = place => icacls(place, "/grant", `${everyone}:R`), unshare = place => icacls(place, "/remove:g", everyone);
  t.after(() => { for (const place of [process.env.LOCALAPPDATA, own, record]) if (fs.existsSync(place)) unshare(place); });
  for (const place of [process.env.LOCALAPPDATA, own, record]) {
    share(place);
    await cost(() => assert.rejects(open(port), { message: NOT_VERIFIED }));
    unshare(place);
    await close((await open(port)).server);
  }
  // Halfway: Windows has said yes to the folder and to the new record, and then the record is opened to everyone.
  const rename = fs.renameSync;
  t.after(() => { fs.renameSync = rename; });
  fs.renameSync = (from, to) => { rename(from, to); if (to === record) share(record); };
  await cost(() => assert.rejects(open(port), { message: NOT_VERIFIED }));
  fs.renameSync = rename;
  unshare(record);
  await close((await open(port)).server);
  // The same for a copy that runs, which is not reopened by a record others can read.
  const running = await open(port);
  share(record);
  await assert.rejects(second(), { stderr: refusal(port, SAID_NO) + "\n" });
  unshare(record);
  assert.equal(await second(), `PowerShell\nreopened ${running.url}\n`);
});

function seed(root, job, L) {
  const source = {
    schema: SCHEMA, customer: "Synthetic", job, item: "Coffee", version: "v1", qty: 1,
    template: "table.leg@1", params: { kind: "coffee", L, H: 19 }, overrides: [],
  };
  const file = path.join(root, "designs", source.customer, job, "Coffee v1.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(source));
  recordDesign(source, { by: "QA", why: "Synthetic source" });
  return { source, file, journal: journalFile(jobName(source)) };
}

const bytes = file => fs.readFileSync(file);

test("overlapping cold launches keep their entry port, data and backup", async t => {
  const { folder, open, use } = fixture(t);
  const a = folder("A"), b = folder("B"), aBackup = folder("ABackup"), bBackup = folder("BBackup");
  use(a, aBackup);
  const aDesign = seed(a, "Cold routing", 48);
  const reservation = await open();
  const port = portOf(reservation);
  await close(reservation.server);
  use(b, bBackup);
  const bDesign = seed(b, "Cold routing", 50);
  const files = [aDesign.file, bDesign.file, aDesign.journal, bDesign.journal,
    path.join(aBackup, path.basename(aDesign.journal)), path.join(bBackup, path.basename(bDesign.journal))];
  const before = files.map(bytes);

  use(a, aBackup);
  process.env.PORT = String(port);
  const pendingA = open(0, { port: undefined, rebuild: true });
  // Both calls capture their environment in the same JS turn, before either build can start.
  use(b, bBackup);
  process.env.PORT = "0";
  const pendingB = open(0, { port: undefined, rebuild: true });
  const [first, second] = await Promise.all([pendingA, pendingB]);

  const readLength = async ({ url }) => {
    const response = await fetch(url + "/api/designs");
    assert.equal(response.status, 200);
    const designs = await response.json();
    return designs.find(({ design }) => design.job === "Cold routing")?.design.params.L;
  };
  const lengths = await Promise.all([readLength(first), readLength(second)]);
  assert.deepEqual(files.map(bytes), before);
  t.diagnostic(JSON.stringify({ requestedA: port, a: first.url, b: second.url, lengths, saveRequests: 0 }));
  assert.equal(portOf(first), port);
  assert.notEqual(first.url, second.url);
  assert.deepEqual(lengths, [48, 50]);

  use(a, bBackup);
  await assert.rejects(open(port), refused);
  use(a, aBackup);
  assert.deepEqual(await open(port), { server: null, url: first.url });
  use(b, bBackup);
  assert.deepEqual(await open(portOf(second)), { server: null, url: second.url });
});

test("a known root replaced during cold start refuses before serving", async t => {
  const { root, folder, open, use } = fixture(t);
  const data = folder("Data"), backup = folder("Backup");
  use(data, backup);
  const pending = open(0, { rebuild: true });
  fs.renameSync(backup, path.join(root, "OldBackup"));
  fs.mkdirSync(backup);
  await assert.rejects(pending, /The data or backup folder changed while Ivaldi CAD was starting/);
  assert.deepEqual(fs.readdirSync(data), []);
  assert.deepEqual(fs.readdirSync(backup), []);
});

async function save(url, source, L) {
  const response = await fetch(url + "/api/save", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ from: source, params: { L }, by: "QA", why: "Verify desktop routing" }),
  });
  const answer = await response.json();
  assert.equal(response.status, 200, JSON.stringify(answer));
  assert.equal(answer.saved, `designs/Synthetic/${source.job}/Coffee v2.json`);
  return answer.saved;
}

test("A-B-A saves on the intended ports and preserves the originals and other journals", async t => {
  const { folder, open, use } = fixture(t);
  const a = folder("A"), b = folder("B"), aBackup = folder("ABackup"), bBackup = folder("BBackup");
  use(a, aBackup);
  const aDesign = seed(a, "Desktop routing", 48);
  const first = await open();
  use(b, bBackup);
  const bDesign = seed(b, "Desktop routing", 50);
  const other = seed(b, "Other job", 48);
  const originals = [aDesign.file, bDesign.file, other.file].map(bytes);
  const aBefore = bytes(aDesign.journal), bBefore = bytes(bDesign.journal), otherBefore = bytes(other.journal);
  const aCopy = path.join(aBackup, path.basename(aDesign.journal));
  const bCopy = path.join(bBackup, path.basename(bDesign.journal));

  use(a, bBackup);
  await assert.rejects(open(portOf(first)), refused);
  assert.deepEqual(bytes(aDesign.journal), aBefore);
  assert.deepEqual(bytes(aCopy), aBefore);
  assert.deepEqual(bytes(bDesign.journal), bBefore);
  assert.deepEqual(bytes(bCopy), bBefore);
  assert.deepEqual(bytes(other.journal), otherBefore);
  assert.deepEqual([aDesign.file, bDesign.file, other.file].map(bytes), originals);

  use(b, bBackup);
  await assert.rejects(open(portOf(first)), refused);
  const second = await open();
  assert.notEqual(second.url, first.url);
  use(a, aBackup);
  const reopened = await open(portOf(first));
  assert.deepEqual(reopened, { server: null, url: first.url });

  // Even with the launch environment back on A, the ordinary Save on B uses B.
  const saved = await save(second.url, bDesign.source, 52);
  assert.equal(JSON.parse(bytes(path.join(b, saved))).params.L, 52);
  assert.equal(fs.existsSync(path.join(a, saved)), false);
  assert.deepEqual(bytes(aDesign.journal), aBefore);
  assert.deepEqual(bytes(aCopy), aBefore);
  const bAfter = bytes(bDesign.journal);
  assert.ok(bAfter.length > bBefore.length);
  assert.deepEqual(bAfter.subarray(0, bBefore.length), bBefore);
  assert.deepEqual(bytes(bCopy), bAfter);

  use(b, bBackup);
  assert.equal(await save(reopened.url, aDesign.source, 54), saved);
  assert.equal(JSON.parse(bytes(path.join(a, saved))).params.L, 54);
  assert.equal(JSON.parse(bytes(path.join(b, saved))).params.L, 52);
  assert.deepEqual(bytes(bDesign.journal), bAfter);
  assert.deepEqual(bytes(bCopy), bAfter);
  const aAfter = bytes(aDesign.journal);
  assert.ok(aAfter.length > aBefore.length);
  assert.deepEqual(aAfter.subarray(0, aBefore.length), aBefore);
  assert.deepEqual(bytes(aCopy), aAfter);
  assert.deepEqual(bytes(other.journal), otherBefore);
  assert.deepEqual([aDesign.file, bDesign.file, other.file].map(bytes), originals);
  t.diagnostic(JSON.stringify({ a: first.url, b: second.url, saved, aLength: 54, bLength: 52 }));
});

const checkout = path.resolve(import.meta.dirname, "..");

test("Part of E45: a missing part is named: the double-click names the missing step when the packages were never installed (packages/desktop/smoke-clean-profile.ps1 tries on GitHub's Windows machine: German and Japanese regional settings, 2 processor cores, no graphics card, no network, a user name with a space and an accent, opening within 30 s, saving; smoke-update.ps1 there: a plate drawn, saved and made with a user's Windows set to German and to Japanese, and each kind of part of the program taken out and named; not tried: Windows' own words in German or Japanese)", async t => {
  const { root } = fixture(t);
  const desktop = path.join(root, "packages", "desktop");
  fs.mkdirSync(desktop, { recursive: true });
  fs.copyFileSync(path.join(checkout, "packages/desktop/start.mjs"), path.join(desktop, "start.mjs"));
  await assert.rejects(promisify(execFile)(process.execPath, [path.join(desktop, "start.mjs")]), error =>
    error.code === 1 && error.stderr === "Ivaldi CAD could not start: Install the checkout dependencies with npm ci from the repository folder, then launch again.\n");
});

test("Setup, its refusal and the README name the same oldest Windows", () => {
  const read = file => fs.readFileSync(path.join(checkout, "packages/desktop", file), "utf8");
  const setup = read("windows-installer.iss");
  const [, version, build] = /Windows 10 version (\w+) \(build (\d+)\)/.exec(read("README.md"));
  assert.equal(/^MinVersion=([\d.]+)/m.exec(setup)[1], `10.0.${build}`);
  assert.equal(/^WindowsVersionNotSupported=.*Windows 10 version (\w+)/m.exec(setup)[1], version);
});

// The checkout, or the ZIP the Windows job has just extracted (IVALDI_WINDOWS_PACKAGE).
test("the Windows CMD (the ZIP's own when IVALDI_WINDOWS_PACKAGE is set) serves the app, reopens it, and refuses a port another program has", async t => {
  if (process.platform !== "win32") return;
  const { folder, servers } = fixture(t);
  const packaged = process.env.IVALDI_WINDOWS_PACKAGE;
  const cmd = path.join(packaged ?? checkout, "packages", "desktop", "Ivaldi CAD.cmd");
  const env = { ...process.env, IVALDI_BACKUP: "off", IVALDI_DATA: folder("Data") };
  const doubleClick = (port, before = "") => {
    const child = spawn(process.env.ComSpec, ["/d", "/s", "/c", `""${cmd}" --no-browser <nul"`], {
      cwd: os.tmpdir(), env: { ...env, PORT: String(port), NODE_OPTIONS: `${env.NODE_OPTIONS} --import=data:text/javascript,${encodeURIComponent(before)}` }, windowsVerbatimArguments: true, windowsHide: true,
    });
    const run = { child, output: "", closed: once(child, "close") };
    for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { run.output += chunk; });
    return run;
  };
  const first = doubleClick(0);
  try {
    let url;
    while (!(url = /Ivaldi CAD is running at (\S+)/.exec(first.output)?.[1])) {
      assert.equal(first.child.exitCode, null, first.output);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (packaged) assert.doesNotMatch(first.output, /Building the app/);
    for (const page of ["/", "/app.js", "/worker.js", "/style.css", "/favicon.svg", "/api/designs", "/api/templates"]) {
      const response = await fetch(url + page);
      assert.equal(response.status, 200, page);
      assert.ok((await response.arrayBuffer()).byteLength > 0, page);
    }
    const second = doubleClick(new URL(url).port);
    assert.equal((await second.closed)[0], 0, second.output);
    assert.match(second.output, /already running/);
  } finally {
    if (first.child.exitCode === null) await promisify(execFile)("taskkill.exe", ["/pid", String(first.child.pid), "/t", "/f"]);
    await first.closed;
  }
  // A start that Windows holds up for 7 s: the window is never blank, and says what it waits for until the app is there.
  const slow = doubleClick(0, slowCheck(1));
  try {
    while (!/ is running at /.test(slow.output)) {
      assert.equal(slow.child.exitCode, null, slow.output);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.match(slow.output, /^Ivaldi CAD is starting\.\.\.\r\n[^]*Ivaldi CAD is still starting\. It is waiting for Windows to say that nobody else can open its folder\. \d+ seconds so far\.\n[^]*Ivaldi CAD is running at /);
  } finally {
    if (slow.child.exitCode === null) await promisify(execFile)("taskkill.exe", ["/pid", String(slow.child.pid), "/t", "/f"]);
    await slow.closed;
  }
  const other = http.createServer((_req, res) => res.end("Different program")).listen(0, "127.0.0.1");
  servers.add(other);
  await once(other, "listening");
  const busy = doubleClick(other.address().port);
  assert.equal((await busy.closed)[0], 1, busy.output);
  assert.ok(busy.output.includes(refusal(other.address().port)), busy.output);
  assert.match(busy.output, /could not start: /);
});
