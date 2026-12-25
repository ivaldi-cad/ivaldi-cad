import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { waitsFor } from "./still-starting.mjs";

const route = "/.ivaldi-desktop-reopen-v1";
const hex = /^[a-f0-9]{64}$/;
const recordPattern = /^1 ([a-f0-9]{64}) ([a-f0-9]{64})\n$/;
const recordSize = 132;
const loopback = "127.0.0.1";
const budget = 5000;
// A running copy that gives no answer in time is on a busy PC, not a no: it is asked again, with longer. An answer is never asked twice.
const tries = [budget, 10000, 20000];
// The same patience in one go for Windows (askingWindows): a slow PowerShell is waited for, not started over.
const patience = 35000;
const PERMISSION = "the Windows permission check did not pass";
const PERMISSION_SLOW = "the Windows permission check gave no answer in time";
const PROOF = "the program on that port did not prove it is this Ivaldi CAD";
const PROOF_SLOW = "the running copy gave no answer in time";
/** `check` is one of the fixed phrases above, safe to show: it never names a folder. */
const notPassed = check => Object.assign(new Error(check), { check });
async function patiently(ask) {
  for (let i = 0; ; i++) {
    try { return await ask(tries[i]); }
    catch (e) { if (e.check !== PROOF_SLOW || i === tries.length - 1) throw e; }
  }
}
const startLimit = 120000; // a first start builds the app, up to a minute, longer on a slow PC
/** What a copy answers to everything until it is ready. It proves nothing: it only says that waiting is worth it. */
export const STARTING = { "Ivaldi-Desktop": "starting" };
const starting = headers => headers["ivaldi-desktop"] === STARTING["Ivaldi-Desktop"];
const yes = "ok\n";

// Paths supplied to this fixed script are checked against the OS-known profile.
// Inherit existing security and inspect it before putting any key bytes on disk.
// It answers "ok" to each line it is asked, and every time it looks at everything again. The first "no" ends it.
const checkAcl = Buffer.from(String.raw`
while ($null -ne ($asked = [Console]::In.ReadLine())) {
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$local = [Environment]::GetFolderPath('LocalApplicationData')
$profile = [Environment]::GetFolderPath('UserProfile')
if (!$local -or !$profile -or $local -cne $env:LOCALAPPDATA -or
    $local -cne [IO.Path]::Combine($profile, 'AppData', 'Local') -or
    $local -notmatch '^[A-Za-z]:\\') { exit 1 }
if ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($local)).DriveType -ne 'Fixed') { exit 1 }
$directory = Join-Path $local 'IvaldiCAD-Desktop'
$mode, $leaf = $asked.Split(' ')
if ($leaf -and $leaf -cnotmatch '^\d{1,5}(\.stage-[a-f0-9]{64})?$') { exit 1 }
$self = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$trusted = @($self, 'S-1-5-18', 'S-1-5-32-544')
$ancestorOwners = $trusted + 'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464'
function Check([string]$p, [bool]$private, [bool]$file) {
  $item = Get-Item -Force -LiteralPath $p
  if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
      $item.PSIsContainer -eq $file) { exit 1 }
  $acl = Get-Acl -LiteralPath $p
  $raw = [Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(), 0)
  if ($null -eq $raw.DiscretionaryAcl -or $raw.Owner.Value -notin $ancestorOwners -or
      ($private -and $raw.Owner.Value -ne $self)) { exit 1 }
  foreach ($ace in $raw.DiscretionaryAcl) {
    if ($ace.AceType -eq 'AccessDenied') { continue }
    if ($ace.AceType -ne 'AccessAllowed') { exit 1 }
    if ($ace.SecurityIdentifier.Value -in $trusted) { continue }
    if ($private) { exit 1 }
    if ([int]$ace.AceFlags -band [int][Security.AccessControl.AceFlags]::InheritOnly) { continue }
    # Only read/execute ancestor rights. A grant to add directories to a volume
    # root cannot change or remove the existing chain to the profile.
    $allowed = 0x001200a9
    if ($p -eq [IO.Path]::GetPathRoot($p)) { $allowed = $allowed -bor 4 }
    if ($ace.AccessMask -band (-bnot $allowed)) { exit 1 }
  }
}
for ($p = $local; $p; $p = [IO.Path]::GetDirectoryName($p)) {
  Check $p ($p -eq $local) $false
}
if ($mode -ne 'parent') {
  Check $directory $true $false
}
if ($leaf) { Check (Join-Path $directory $leaf) $true $true }
[Console]::Write('ok' + [char]10)
}
`, "utf16le").toString("base64");

function directory() {
  const local = process.env.LOCALAPPDATA;
  if (!local || !/^[a-z]:\\/i.test(local) || path.normalize(local) !== local) throw new Error("Invalid local profile");
  return path.join(local, "IvaldiCAD-Desktop");
}

function contains(parent, child) {
  const relative = path.relative(parent, child);
  return !relative || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep));
}

/**
 * Asks Windows whether the folder and the record in it are private. Starting PowerShell is the slow part, half a second
 * and more on a busy PC, so one start of Ivaldi CAD starts it once and asks it everything. No answer is ever used again:
 * each question is looked up afresh, at the moment it matters. `work` gets the question to ask.
 */
async function askingWindows(work) {
  let running;
  const begin = () => {
    const system = process.env.SystemRoot;
    if (!system || !/^[a-z]:\\/i.test(system)) throw new Error("Invalid Windows system root");
    // PowerShell diagnostics can contain private paths. Capture only its verdict.
    const child = spawn(path.join(system, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", checkAcl], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    const it = { child, said: "", ended: false, heard: () => {} };
    const ended = () => { it.ended = true; it.heard(); };
    child.stdout.setEncoding("latin1").on("data", text => { it.said += text; it.heard(); });
    child.stdin.on("error", () => { /* It has ended, which "close" says too. */ });
    child.once("error", ended).once("close", ended);
    return it;
  };
  const verify = async (leaf = "", mode = "") => {
    waitsFor("Windows to say that nobody else can open its folder");
    const it = running ??= begin();
    it.said = "";
    it.child.stdin.write(`${mode} ${leaf}\n`);
    const slow = await new Promise(resolve => {
      const timer = setTimeout(resolve, patience, true);
      it.heard = () => { if (it.ended || it.said.length >= yes.length) { clearTimeout(timer); resolve(false); } };
      it.heard();
    });
    if (it.said === yes) return;
    running = undefined;
    it.child.kill();
    throw notPassed(slow ? PERMISSION_SLOW : PERMISSION);
  };
  try { return await work(verify); } finally { running?.child.stdin.end(); }
}

function readRecord(file) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.nlink !== 1 || st.size !== recordSize) throw new Error("Invalid launcher record");
  const fd = fs.openSync(file, "r");
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || opened.size !== recordSize ||
        st.ino !== opened.ino || st.dev !== opened.dev || st.ino === 0) throw new Error("Invalid launcher record");
    const bytes = Buffer.alloc(recordSize + 1);
    if (fs.readSync(fd, bytes, 0, bytes.length, 0) !== recordSize) throw new Error("Invalid launcher record");
    const fields = recordPattern.exec(bytes.subarray(0, recordSize).toString("latin1"));
    if (!fields || fields[0].length !== recordSize) throw new Error("Invalid launcher record");
    return { generation: fields[1], key: fields[2] };
  } finally { fs.closeSync(fd); }
}

function sameRecord(a, b) {
  return a.generation === b.generation && a.key === b.key;
}

export const publish = (port, roots, verifyBound) => askingWindows(verifyAcl => publishWith(verifyAcl, port, roots, verifyBound));

async function publishWith(verifyAcl, port, roots, verifyBound) {
  const dir = directory();
  for (const root of roots) {
    if (root && (contains(root, dir) || contains(dir, root))) throw new Error("Launcher record overlaps storage");
  }
  const leaf = String(port);
  const file = path.join(dir, leaf);
  const generation = randomBytes(32).toString("hex");
  const key = randomBytes(32).toString("hex");
  const stage = leaf + ".stage-" + generation;
  const stagingFile = path.join(dir, stage);
  await verifyAcl("", "parent");
  try { fs.mkdirSync(dir); } catch (e) { if (e.code !== "EEXIST") throw e; }
  await verifyAcl();
  let present = true;
  try { fs.lstatSync(file); } catch (e) { if (e.code !== "ENOENT") throw e; present = false; }
  if (present) {
    await verifyAcl(leaf);
    readRecord(file);
  }
  const fd = fs.openSync(stagingFile, "wx");
  try {
    try {
      await verifyAcl(stage);
      verifyBound();
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1 || st.size !== 0) throw new Error("Invalid launcher staging file");
      fs.writeFileSync(fd, `1 ${generation} ${key}\n`);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    verifyBound();
    fs.renameSync(stagingFile, file);
    // Until this is answered the caller says "starting" to everything, so nothing is proven with this record yet.
    await verifyAcl(leaf);
    if (!sameRecord({ generation, key }, readRecord(file))) throw new Error("Launcher record changed");
  } finally {
    try { fs.unlinkSync(stagingFile); } catch (e) { if (e.code !== "ENOENT") throw e; }
  }
  return { generation, key, file };
}

function proof(record, nonce, port, clientPort, roots) {
  return createHmac("sha256", Buffer.from(record.key, "hex")).update(JSON.stringify([
    "ivaldi-desktop-reopen-v1", record.generation, nonce, loopback, port, loopback, clientPort, roots,
  ])).digest();
}

export function handleProof(req, res, record, port, liveRoots) {
  if (req.url !== route) return false;
  const headers = req.headersDistinct;
  const [nonce] = headers["ivaldi-nonce"] ?? [];
  const socket = req.socket;
  let answer;
  if (record && req.method === "GET" && headers.host?.length === 1 && headers.host[0] === `${loopback}:${port}` &&
      !headers.origin && !headers["content-length"] && !headers["transfer-encoding"] &&
      headers["ivaldi-nonce"]?.length === 1 && hex.test(nonce) && req.rawHeaders.join("").length <= 2048 &&
      socket.localAddress === loopback && socket.remoteAddress === loopback && socket.localPort === port) {
    try {
      const roots = liveRoots();
      if (roots && sameRecord(record, readRecord(record.file))) answer = proof(record, nonce, port, socket.remotePort, roots);
    } catch { /* Unverified listeners never answer a challenge. */ }
  }
  res.writeHead(answer ? 200 : 404, { "Content-Length": answer?.length ?? 0, "Cache-Control": "no-store", Connection: "close" });
  res.end(answer);
  return true;
}

function challenge(port, record, roots) {
  waitsFor("the Ivaldi CAD that is already open to answer");
  return patiently(timeout => new Promise((resolve, reject) => {
    const nonce = randomBytes(32).toString("hex");
    const signal = AbortSignal.timeout(timeout);
    const failed = error => reject(signal.aborted ? notPassed(PROOF_SLOW) : error);
    const req = http.request({
      host: loopback, port, path: route, maxHeaderSize: 2048,
      createConnection: () => net.connect({ host: loopback, port, family: 4 }),
      signal,
      headers: { "Ivaldi-Nonce": nonce, Connection: "close" },
    }, res => {
      const socket = res.socket;
      if (starting(res.headers)) {
        res.destroy();
        resolve("starting");
        return;
      }
      const expected = proof(record, nonce, port, socket.localPort, roots);
      let answer = Buffer.alloc(0);
      if (res.statusCode !== 200 || res.headersDistinct["content-length"]?.length !== 1 ||
          res.headers["content-length"] !== "32" || res.headers["transfer-encoding"] ||
          socket.localAddress !== loopback || socket.remoteAddress !== loopback || socket.remotePort !== port) {
        res.destroy();
        resolve(false);
        return;
      }
      res.on("error", failed);
      res.on("data", chunk => {
        if (answer.length + chunk.length > expected.length) {
          res.destroy();
          resolve(false);
        } else answer = Buffer.concat([answer, chunk]);
      });
      res.on("end", () => resolve(answer.length === expected.length && timingSafeEqual(answer, expected)));
    });
    req.on("error", failed);
    req.end();
  }));
}

/** Whether the program on this port says it is an Ivaldi CAD that is not ready yet. */
function stillStarting(port) {
  waitsFor(`the program on port ${port} to say whether it is Ivaldi CAD`);
  return new Promise(resolve => {
    http.get({ host: loopback, port, path: route, agent: false, maxHeaderSize: 2048, signal: AbortSignal.timeout(budget) }, res => {
      res.destroy();
      if (starting(res.headers)) waitsFor("the Ivaldi CAD that is starting in another window");
      resolve(starting(res.headers));
    }).on("error", () => resolve(false));
  });
}

/** True when the program on this port proves it is Ivaldi CAD on these folders; "starting" when it never got ready. */
export const verifyListener = (port, liveRoots) => askingWindows(verifyAcl => waitForListener(verifyAcl, port, liveRoots));

async function waitForListener(verifyAcl, port, liveRoots) {
  const deadline = performance.now() + startLimit;
  let told = false;
  while (performance.now() < deadline) {
    let result;
    try { result = await verifyOnce(verifyAcl, port, liveRoots); }
    // A wrong proof is an answer: the program is not asked anything more.
    catch (e) { if (e.check === PROOF || !await stillStarting(port)) throw e; result = "starting"; }
    if (result !== "starting") return result;
    if (!told) console.log("Ivaldi CAD is still starting in another window. Waiting for it...");
    told = true;
    while (performance.now() < deadline && await stillStarting(port)) await delay(250);
  }
  return "starting";
}

async function verifyOnce(verifyAcl, port, liveRoots) {
  const leaf = String(port);
  const file = path.join(directory(), leaf);
  // The record is written before a copy is ready, so with none here a copy that is not starting is not one to reopen.
  if (!fs.existsSync(file) && await stillStarting(port)) return "starting";
  await verifyAcl(leaf);
  const record = readRecord(file);
  const roots = liveRoots();
  const answer = roots && await challenge(port, record, roots);
  if (answer === false) {
    // A copy that was still starting may have written its record while it was asked: then the key here was the last run's.
    if (!sameRecord(record, readRecord(file))) return "starting";
    throw notPassed(PROOF);
  }
  if (answer !== true) return answer || false;
  await verifyAcl(leaf);
  const current = liveRoots();
  return !!current && sameRecord(record, readRecord(file)) &&
    await challenge(port, record, current) === true &&
    !!liveRoots() && sameRecord(record, readRecord(file));
}
