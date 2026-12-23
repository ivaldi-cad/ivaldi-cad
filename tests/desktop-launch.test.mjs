import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { SCHEMA } from "@gerarden-cad/core";
import { launch } from "../packages/desktop/launch.mjs";
import { portSetting } from "../packages/server/src/server.ts";
import { jobName, journalFile, recordDesign } from "../packages/server/src/journal.ts";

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
const refusal = port => `Port ${port} is already in use, and that could not be confirmed as Ivaldi CAD on the same data and backup folders. ` +
  "Close every other Ivaldi CAD window, then open it again. Never run two copies on one data folder: change PORT in .env only when no Ivaldi CAD window is open and another program uses this port.";
const refused = error => error.message === refusal(/^Port (\d+)/.exec(error.message)?.[1]);

/** Another Ivaldi CAD process on these folders and this port: says its address, and whether it is a server of its own. */
const elsewhere = (port, data, backup, before = "") => [process.execPath, ["--input-type=module", "-e", `${before}
  const { launch } = await import(process.env.QA_LAUNCH);
  try { const { server, url } = await launch({ port: ${port}, open: false }); console.log(server ? "started" : "reopened", url); }
  catch (error) { console.error(error.message); process.exitCode = 1; }`], {
  env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: backup, QA_LAUNCH: new URL("../packages/desktop/launch.mjs", import.meta.url).href },
}];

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
  await assert.rejects(open(port), refused);
  // A stale Windows slot permits one challenge, never a page request or reuse.
  assert.equal(requests, process.platform === "win32" ? 1 : 0);
  await close(unrelated);

  const restart = await open(port);
  assert.ok(restart.server);
  assert.deepEqual(await open(port), { server: null, url: restart.url });
});

const bracket = (item = "Bracket") => ({ schema: SCHEMA, customer: "Synthetic", job: "Brackets", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
/** The first Save of a design drawn from scratch, as the app sends it: it makes the data and backup folders if there are none. */
async function firstSave(url, item = "Bracket") {
  const response = await fetch(url + "/api/save", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ from: bracket(item), params: {}, first: true, by: "QA", why: "First save",
      drawn: [{ kind: "plate", name: item, stock: "sheet 11ga", plane: "front", at: [6, 0, 0], w: 4, h: 4, r: 0.25 }] }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}
/** Reopening on these folders is refused, from this process and from one of its own. */
async function neverReopens(open, port, data, backup) {
  await assert.rejects(open(port), refused);
  await assert.rejects(promisify(execFile)(...elsewhere(port, data, backup)), error => error.stderr === refusal(port) + "\n");
}

test("folders missing at launch reopen before and after the first Save makes them, and only the same folders", async t => {
  const { root, folder, open, use } = fixture(t);
  const data = path.join(root, "NewData"), backup = path.join(root, "NewBackup");
  use(data, backup);
  const first = await open();
  const port = portOf(first), reopened = { server: null, url: first.url };
  // From this process, and as a second double-click: a process of its own (Windows only, as before).
  const same = async () => {
    assert.deepEqual(await open(port), reopened);
    if (process.platform === "win32") assert.equal((await promisify(execFile)(...elsewhere(port, data, backup))).stdout.trim(), `reopened ${first.url}`);
  };
  const others = async () => {
    for (const [d, b] of [[path.join(root, "OtherData"), backup], [data, path.join(root, "OtherBackup")], [data, "off"], [folder(`Has${fs.readdirSync(root).length}`), backup]]) {
      use(d, b);
      await assert.rejects(open(port), refused);
    }
    use(data, backup);
  };
  await same();
  await others();
  assert.equal(fs.existsSync(data) || fs.existsSync(backup), false, "reopening makes no folder");
  await firstSave(first.url);
  await same();
  await others();
  await firstSave(first.url, "Second bracket");
  await same();
  // From then on a folder is held to as one that was there from the start.
  fs.renameSync(data, path.join(root, "OldData"));
  await assert.rejects(open(port), refused);
  fs.mkdirSync(data);
  await assert.rejects(open(port), refused);
});

for (const swapped of ["data", "backup"]) for (const by of ["an empty folder", "a junction to another shop's folder"]) {
  test(`a ${swapped} folder made by the first Save and then replaced by ${by} is never reopened`, async t => {
    const { root, folder, open, use } = fixture(t);
    const other = folder("Other"), dirs = { data: path.join(root, "NewData"), backup: path.join(root, "NewBackup") };
    use(other);
    seed(other, "Other shop", 48);
    use(dirs.data, dirs.backup);
    const first = await open();
    await firstSave(first.url);
    // Nothing has asked this copy to prove its folders since the Save.
    fs.renameSync(dirs[swapped], path.join(root, "Original"));
    if (by === "an empty folder") fs.mkdirSync(dirs[swapped]);
    else fs.symlinkSync(other, dirs[swapped], "junction");
    await neverReopens(open, portOf(first), dirs.data, dirs.backup);
    fs.rmSync(dirs[swapped], { recursive: true });
    await neverReopens(open, portOf(first), dirs.data, dirs.backup);
  });
}

test("a folder somebody else made after launch is never proved, not by a Save into it and not once it is gone", async t => {
  const { root, folder, open, use } = fixture(t);
  const data = path.join(root, "NewData"), backup = path.join(root, "NewBackup");
  use(data, backup);
  const first = await open(), port = portOf(first);
  folder("NewBackup");
  await neverReopens(open, port, data, backup);
  await firstSave(first.url);
  await neverReopens(open, port, data, backup);
  fs.renameSync(backup, path.join(root, "OldBackup"));
  await neverReopens(open, port, data, backup);
});

for (const made of ["data", "backup"]) test(`a ${made} folder somebody else made is refused for good, gone or made again, with no Save in between`, async t => {
  const { root, open, use } = fixture(t);
  const dirs = { data: path.join(root, "NewData"), backup: path.join(root, "NewBackup") };
  use(dirs.data, dirs.backup);
  const first = await open(), port = portOf(first);
  assert.deepEqual(await open(port), { server: null, url: first.url });
  fs.mkdirSync(dirs[made]);
  await neverReopens(open, port, dirs.data, dirs.backup);
  fs.renameSync(dirs[made], path.join(root, "Gone"));
  await neverReopens(open, port, dirs.data, dirs.backup);
  fs.mkdirSync(dirs[made]);
  await neverReopens(open, port, dirs.data, dirs.backup);
});

test("a data folder somebody else made is refused once the app has listed its designs, though it is gone", async t => {
  const { root, open, use } = fixture(t);
  const data = path.join(root, "NewData");
  use(data);
  const first = await open();
  seed(data, "Listed", 48);
  const listed = await (await fetch(first.url + "/api/designs")).json();
  assert.equal(listed.filter(d => d.saved).length, 1);
  fs.renameSync(data, path.join(root, "Gone"));
  await neverReopens(open, portOf(first), data, "off");
});

test("a data folder somebody else made while a request was still arriving is refused once that request has read it", async t => {
  const { root, open, use } = fixture(t);
  const data = path.join(root, "NewData");
  use(data);
  const first = await open();
  const body = JSON.stringify({ from: bracket(), params: {}, first: true, by: "QA", why: "First save" });
  const request = http.request(first.url + "/api/save", { method: "POST", headers: { "Content-Type": "application/json", Origin: first.url, "Content-Length": body.length } });
  const received = once(first.server, "request");
  request.flushHeaders();
  await received;
  const file = path.join(data, "designs", "Synthetic", "Brackets", "Bracket v1.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(bracket()));
  const answered = once(request, "response");
  request.end(body);
  const [answer] = await answered;
  assert.equal(answer.statusCode, 400);
  assert.match(String(Buffer.concat(await answer.toArray())), /already has v1/);
  fs.renameSync(data, path.join(root, "Gone"));
  await neverReopens(open, portOf(first), data, "off");
});

test("a backup folder somebody else made is refused once a Save has read it, though nothing was written there", async t => {
  const { root, folder, open, use } = fixture(t);
  const data = path.join(root, "NewData"), backup = path.join(root, "NewBackup");
  use(data, backup);
  const first = await open();
  folder("NewBackup");
  fs.writeFileSync(path.join(backup, path.basename(journalFile(jobName(bracket()), data))), "x".repeat(1 << 16)); // longer than the record a first Save makes
  assert.match(JSON.stringify(await firstSave(first.url)), /is longer than this PC's copy/);
  fs.renameSync(backup, path.join(root, "Gone"));
  await neverReopens(open, portOf(first), data, backup);
});

test("a data folder somebody else made after launch is never proved once a render was sent into it", async t => {
  const { root, open, use } = fixture(t);
  const data = path.join(root, "NewData");
  use(data);
  const first = await open();
  const { file } = seed(data, "Render run", 48);
  // Refused for its view before Blender is looked for.
  const answer = await fetch(first.url + "/api/render", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: first.url },
    body: JSON.stringify({ saved: path.relative(data, file).split(path.sep).join("/"), view: "no such view" }),
  });
  assert.equal(answer.status, 400, await answer.text());
  fs.renameSync(data, path.join(root, "OldData"));
  await neverReopens(open, portOf(first), data, "off");
});

test("a backup folder first made by the shop files tool, in its own process, is never proved", async t => {
  const { root, folder, open, use } = fixture(t);
  const data = folder("Data"), backup = path.join(root, "NewBackup");
  use(data);
  const { file } = seed(data, "Shop run", 48);
  use(data, backup);
  const first = await open(), port = portOf(first);
  assert.deepEqual(await open(port), { server: null, url: first.url });
  const made = fetch(first.url + "/api/shop", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: first.url },
    body: JSON.stringify({ saved: path.relative(data, file).split(path.sep).join("/"), by: "QA", why: "Shop run" }),
  });
  // The job record is copied to the backup folder first, long before the files are made and the request is answered.
  while (!fs.existsSync(backup)) await new Promise(r => setTimeout(r, 20));
  await neverReopens(open, port, data, backup);
  await made;
  await neverReopens(open, port, data, backup);
  fs.renameSync(backup, path.join(root, "OldBackup"));
  await neverReopens(open, port, data, backup);
});

test("a folder that cannot be told for sure still starts, and never proves reuse", async t => {
  const { root, open, use } = fixture(t);
  const data = path.join(root, "Data");
  fs.writeFileSync(data, ""); // a file where the folder should be: something is there, and it has no folder identity
  use(data);
  const first = await open();
  assert.ok(first.server);
  await assert.rejects(open(portOf(first)), refused);
});

test("a second double-click while the first is still starting waits for it and starts nothing", async t => {
  if (process.platform !== "win32") return;
  const { folder, open, use } = fixture(t);
  const data = folder("Data");
  use(data);
  const reservation = await open(), port = portOf(reservation);
  await close(reservation.server);
  // The first copy's start is held up for longer than one check of a running copy may take (5 s).
  const first = spawn(...elsewhere(port, data, "off", `
    import cp from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    const original = cp.spawn;
    let held = false;
    cp.spawn = (...args) => {
      const child = original(...args), once = child.once.bind(child);
      child.once = (event, done) => once(event, (...x) => { if (event === "close" && !held) { held = true; setTimeout(done, 7000, ...x); } else done(...x); });
      return child;
    };
    syncBuiltinESMExports();`));
  t.after(async () => { if (first.exitCode === null) { first.kill(); await once(first, "exit"); } });
  let said = "";
  first.stdout.on("data", chunk => { said += chunk; });
  while (!await fetch(`http://127.0.0.1:${port}`).then(r => r.status === 503, () => false)) await new Promise(r => setTimeout(r, 50));
  assert.equal(said, "", "the first copy is still starting");
  const { stdout } = await promisify(execFile)(...elsewhere(port, data, "off"));
  assert.equal(stdout, `Ivaldi CAD is still starting in another window. Waiting for it...\nreopened http://127.0.0.1:${port}\n`);
  assert.equal(said.trim(), `started http://127.0.0.1:${port}`);
});

test("a PORT left blank is the usual port, not a random one", () => {
  assert.deepEqual(["", "  ", undefined, "0", "6001"].map(portSetting), [5178, 5178, 5178, 0, 6001]);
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
    error.code === 1 && error.stdout === "" && error.stderr === refusal(portOf(owner)) + "\n" &&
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
        if (options?.env?.IVALDI_DESKTOP_ACL_LEAF !== undefined) {
          probes++;
          const fail = phase === "initial" && probes === 1 || phase === "final" && probes === 2 ||
            phase === "publish" && method.endsWith("Sync");
          if (fail) {
            failures++;
            // Run the actual Get-Item against a nonexistent leaf in the verified directory.
            const leaf = options.env.IVALDI_DESKTOP_ACL_LEAF + ".stage-" + "f".repeat(64);
            options = { ...options, env: { ...options.env, IVALDI_DESKTOP_ACL_LEAF: leaf } };
          }
        }
        return original(file, args, options, ...rest);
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
      if (phase === "final") assert.equal(probes, 2);
      console.error(error.message);
      process.exitCode = 1;
    }`;
  const run = phase => promisify(execFile)(process.execPath, ["--input-type=module", "-e", program], {
    env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: backup, PORT: String(port), QA_OWNER_CHECK: phase,
      QA_LAUNCH: new URL("../packages/desktop/launch.mjs", import.meta.url).href },
  });
  const deny = async (phase, message = refusal(port)) => {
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
  await deny("initial");
  await deny("final");
  await close(owner.server);
  await deny("publish", "The private Ivaldi CAD launcher record could not be verified.");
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
