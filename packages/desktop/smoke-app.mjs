// Shared by smoke-installer.mjs and smoke-update.mjs, which run as a new Windows user with the installed app's own Node.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";

/** The Edge that came with Windows, drawing 3D with no graphics card. */
export const EDGE = { channel: "msedge", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] };

/** The largest design that comes with Ivaldi CAD (tests/desktop-update.test.mjs looks that it is), as the list and the top bar name it. */
export const LARGEST = { name: "Client E: Vanity Wall v2 (vanity and wall unit)", parts: 307 };

/**
 * Watches what this program starts, from now until `stop`, which answers with all it saw: the time, how many of their
 * threads were at work and how many stood in line, how many processors there were for them, and who else was at work (smoke-watch.ps1).
 */
export async function watch(apart = true) {
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(import.meta.dirname, "smoke-watch.ps1"),
    "-Root", String(process.pid), ...apart ? ["-Apart"] : []], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const closed = once(child, "close");
  let said = "", wrong = "";
  child.stderr.on("data", (chunk) => { wrong += chunk; });
  const first = new Promise((resolve) => child.stdout.on("data", (chunk) => { said += chunk; if (said.includes("\n")) resolve(); }));
  await Promise.race([first, closed.then(() => { throw new Error(`Nothing can watch the programs: ${wrong}`); })]);
  return async () => {
    child.kill();
    await closed;
    return said.split(/\r?\n/).slice(0, -1).map((line) => { const [at, processors, work, inLine] = line.split(" ").map(Number), who = line.split(" ")[4]; return { at, processors, work, inLine, who: who ? [...new Set(who.split(","))] : [] }; });
  };
}

/**
 * Whether a start was slow, or the machine it ran on was busy. Time is the machine's only as far as Ivaldi stood ready to
 * work and other programs had the processors: all of it when it got none, half when it could use two and got one. All
 * other time is Ivaldi's own, whatever it did: at work, on every processor too, asleep, or waiting for Windows or the
 * disk. `looks` is what `watch` saw; one look speaks for the time since the last one, for a second at most, and time
 * nobody looked at is Ivaldi's too.
 */
export function judge(began, ended, looks, limit = 30) {
  let last = began, busy = 0;
  const others = new Map();
  for (const { at, processors, work, inLine, who } of looks) {
    if (at <= began || at > ended) continue;
    const could = Math.min(processors, work + inLine);
    if (could > work) busy += Math.min(at - last, 1000) * (could - work) / could;
    last = at;
    for (const name of who) others.set(name, (others.get(name) ?? 0) + 1);
  }
  const took = (ended - began) / 1000, own = took - busy / 1000;
  const most = [...others].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, times]) => `${name} ${times}x`).join(", ");
  return { took, own, ok: own <= limit, words: `${took.toFixed(1)} s, of which Ivaldi itself ${own.toFixed(1)} s and in line behind other programs ${(busy / 1000).toFixed(1)} s. ` +
    `Limit ${limit} s. Others at work in ${looks.length} looks: ${most || "nobody"}.` };
}

export async function nodeIsBlocked(blocked) {
  const reached = await new Promise((resolve) => {
    const socket = net.connect({ host: blocked, port: 443, timeout: 4000 });
    socket.once("connect", () => { socket.destroy(); resolve("connected"); });
    socket.once("error", (error) => resolve(error.code));
    socket.once("timeout", () => { socket.destroy(); resolve("timeout"); });
  });
  assert.ok(["EACCES", "EPERM", "ETIMEDOUT", "timeout"].includes(reached), `The bundled Node reached outside: ${reached}`);
  console.log(`Bundled Node ${process.version} cannot reach ${blocked}:443 (${reached}).`);
}

/** Does `each`, in PowerShell, with the launcher and every program under it, also when the launcher itself has ended. `since`: Windows gives old numbers out again. */
const programs = (launcher, since, each, signal) => promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
  `$ids = @(${launcher}); $since = [DateTimeOffset]::FromUnixTimeMilliseconds(${since}).LocalDateTime; Get-CimInstance Win32_Process | Sort-Object CreationDate | Where-Object { $_.CreationDate -ge $since -and ($_.ProcessId -in $ids -or $_.ParentProcessId -in $ids) } | ForEach-Object { $ids += $_.ProcessId; ${each} }`],
  { windowsHide: true, timeout: 60000, signal }).then(({ stdout }) => stdout.trim().replaceAll("\r\n", "; "), (error) => `Its programs could not be listed: ${error.message}`);

/**
 * Double-clicks the launcher, less the browser. Answers with the address it says, and whether it started or reopened.
 * With no port it takes the one the installed copy would. The launcher says nothing until the app answers, and on a busy
 * computer that takes more than half a minute (step 4.17b). So as long as it runs it is waited for, up to `limit` ms, and
 * the log says how long it took. At a quarter of that the log also says which programs are at it: still starting, or stuck.
 */
export function start(launcher, port, limit = 120000) {
  const since = Date.now(), began = performance.now(), seconds = () => `${((performance.now() - began) / 1000).toFixed(1)} s`;
  const child = spawn(process.env.ComSpec, ["/d", "/s", "/c", `""${launcher}" --no-browser <nul"`], {
    cwd: path.resolve(path.dirname(launcher), "../.."), env: port === undefined ? process.env : { ...process.env, PORT: String(port) }, windowsVerbatimArguments: true, windowsHide: true,
  });
  const closed = once(child, "close");
  const look = new AbortController();
  let output = "", answered = false, looked;
  const said = new Promise((resolve, reject) => {
    const slow = setTimeout(() => {
      const after = seconds();
      looked = programs(child.pid, since, "'{0}, {1:0.0} s of work' -f $_.Name, (($_.KernelModeTime + $_.UserModeTime) / 1e7)", look.signal)
        .then((found) => { if (!look.signal.aborted) console.log(`No address after ${after}, and the launcher still runs. ${found}`); });
    }, limit / 4);
    // The look has its own end, 60 s, and its answer belongs in the log before the failure.
    const timer = setTimeout(async () => { await looked; settle(); reject(new Error(`The launcher gave no address in ${limit / 1000} s, and still ran: ${output}`)); }, limit);
    const settle = () => { clearTimeout(slow); clearTimeout(timer); look.abort(); };
    const collect = (chunk) => {
      output += chunk;
      const match = output.match(/Ivaldi CAD is (already )?running at (http:\/\/127\.0\.0\.1:[1-9]\d*)/);
      if (match) { if (!answered) console.log(`An address after ${seconds()}: ${match[0]}`); answered = true; settle(); resolve({ url: match[2], reopened: !!match[1] }); }
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    const stopped = (code) => { settle(); reject(new Error(`The launcher stopped (${code}): ${output}`)); };
    child.once("close", stopped);
    // A program it started may live on and hold its output open: then "close" never comes.
    child.once("exit", (code) => setTimeout(stopped, 5000, code).unref());
  });
  const stop = async () => {
    const ended = child.exitCode === null && await promisify(execFile)(path.join(process.env.SystemRoot, "System32", "taskkill.exe"), ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, timeout: 10000 }).then(() => true, () => false);
    // A launcher that ended by itself, maybe only just now, may have left programs behind.
    if (!ended) await programs(child.pid, since, "Stop-Process -Id $_.ProcessId -Force");
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`The launcher, or a program it started, still ran 10 s after it was ended: ${output}`)), 10000); });
    try { await Promise.race([closed, late]); } finally { clearTimeout(timer); }
  };
  return { said, stop, closed };
}
