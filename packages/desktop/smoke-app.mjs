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
 * Watches what this program starts, from now until `stop`, which answers with all it saw (`understand`). A watcher that
 * ended by itself, or said what cannot be so, is an error with its own words: never a start nobody saw anything wrong with.
 */
export async function watch(apart = true, script = path.join(import.meta.dirname, "smoke-watch.ps1")) {
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, ...apart ? ["-Apart", String(process.pid)] : []],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const closed = once(child, "close");
  let said = "", wrong = "", stopped;
  child.stderr.on("data", (chunk) => { wrong += chunk; });
  child.stdout.setEncoding("utf8");
  const first = new Promise((resolve) => child.stdout.on("data", (chunk) => { said += chunk; if (said.includes("\n")) resolve(); }));
  await Promise.race([first, closed.then(() => { throw new Error(`Nothing can watch the programs: ${wrong}`); })]);
  const stop = async () => {
    child.kill();
    await closed;
    if (child.signalCode === null) throw new Error(`What watches the programs ended by itself (${child.exitCode}): ${wrong}`);
    return understand(said.split(/\r?\n/).slice(0, -1), process.pid, child.pid);
  };
  return Object.assign(() => stopped ??= stop(), { id: child.pid });
}

/** One line of smoke-watch.ps1, with a name for everything in it. */
function read(line) {
  let look;
  try { look = JSON.parse(line); } catch { /* Said below. */ }
  const whole = (numbers) => numbers.every((n) => Number.isSafeInteger(n) && n >= 0);
  if (!whole([look?.at]) || !Array.isArray(look.idle) || !whole(look.idle) || !Array.isArray(look.all) ||
      !look.all.every((one) => Array.isArray(one) && one.length === 8 && whole(one.slice(0, 6)) && /^[0-9a-f]+$/.test(one[6]))) {
    throw new Error(`What watches the programs said what is no look: ${line.slice(0, 300)}`);
  }
  const all = look.all.map(([id, start, parent, cpu, work, inLine, may, name]) => ({ id, start, parent, cpu, work, inLine, may: BigInt(`0x${may}`), name }));
  return { at: look.at, idle: look.idle, all: new Map(all.map((one) => [one.id, one])) };
}

/**
 * What the watcher's lines say about the programs that `root` started, straight or through another: how many of their
 * threads were at work, how many stood in line, how many processors these may use, and how many of those processors
 * programs that are surely not Ivaldi's had. Whatever cannot be told is held to be Ivaldi's own.
 */
export function understand(lines, root, watcher) {
  // By number and start: Windows gives the number of a program that has ended to another one.
  const whose = new Map(), key = (one) => `${one.id} ${one.start}`;
  let before;
  return lines.map((line) => {
    const look = read(line), { at, idle, all } = look;
    if (at < before?.at) throw new Error(`The clock went back while the programs were watched, from ${before.at} to ${at}`);
    const tell = (one) => {
      const known = whose.get(key(one));
      if (known) return known;
      whose.set(key(one), "unknown");
      const from = [all, before?.all].map((then) => then?.get(one.parent)).find((parent) => parent && parent.start <= one.start);
      let answer = from ? tell(from) : "unknown";
      if (one.id === root) answer = "ours";
      else if (one.id === watcher) answer = "watcher";
      else if (!before && !from) answer = "other"; // it was there before anything of Ivaldi was started
      // Its number may have gone to a program that came and went between two looks.
      else if (from && all.get(from.id) !== from && answer !== "ours") answer = "unknown";
      whose.set(key(one), answer);
      return answer;
    };
    const mine = [], others = [];
    let processors = 0n;
    const worked = (one) => { const then = before?.all.get(one.id); return one.cpu - (then && key(then) === key(one) ? then.cpu : 0); };
    for (const one of all.values()) {
      const answer = tell(one);
      if (answer === "ours" && one.work + one.inLine) processors |= one.may;
      (answer === "other" ? others : mine).push(one);
    }
    const sum = (list, of) => list.reduce((total, one) => total + of(one), 0);
    const here = ({ may }) => !may || may & processors, their = others.filter(here), our = mine.filter(here), watched = idle.map((_, i) => i).filter((i) => processors >> BigInt(i) & 1n);
    // What the others had of these processors since the last look: no more than they worked, and no more than was neither
    // free nor Ivaldi's. When a program of Ivaldi's has ended, what it still did is not known, so nobody else had anything.
    const ended = before && [...before.all.values()].some((one) => ["ours", "unknown"].includes(whose.get(key(one))) && !(all.has(one.id) && key(all.get(one.id)) === key(one)));
    const time = before ? at - before.at : 0;
    const left = watched.length * time - sum(watched, (i) => idle[i] - before?.idle[i]) - sum(our, worked);
    const had = time && !ended ? Math.min(left, sum(their, worked)) / time : 0;
    before = look;
    return {
      at, processors: watched.length, work: sum(our, (one) => one.id === watcher ? 0 : one.work),
      inLine: sum(our, (one) => whose.get(key(one)) === "ours" && one.may ? one.inLine : 0),
      // At this look, and in the time before it. Windows counts in steps of 1/64 s: a tenth of a processor is nothing.
      others: Math.max(0, Math.min(sum(their, ({ work }) => work), Math.ceil(had - 0.1))),
      who: [...new Set(their.filter(({ work }) => work).map(({ name }) => name))],
    };
  });
}

/**
 * Whether a start was slow, or the machine it ran on was busy. Time is the machine's only as far as Ivaldi stood ready to
 * work and other programs really left it too few processors: all of it when they left none, half when it could use two and
 * they left one.
 * All other time is Ivaldi's own, whatever it did: at work, on every processor too, asleep, or waiting for Windows or the
 * disk. `looks` is what `watch` saw; one look speaks for the time since the last one, for a second at most, and time
 * nobody looked at is Ivaldi's too.
 */
export function judge(began, ended, looks, limit = 30) {
  let last = began, busy = 0;
  const others = new Map();
  for (const { at, processors, work, inLine, others: theirs, who } of looks) {
    if (at <= began || at > ended) continue;
    const could = Math.min(processors, work + inLine);
    if (could) busy += Math.min(at - last, 1000) * Math.max(0, could - Math.max(work, processors - theirs)) / could;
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
 * With SMOKE_CODE_PAGE its black window has that code page, as in another language's Windows. One that Windows does not have starts nothing.
 */
export function start(launcher, port, limit = 120000) {
  const since = Date.now(), began = performance.now(), seconds = () => `${((performance.now() - began) / 1000).toFixed(1)} s`;
  const page = process.env.SMOKE_CODE_PAGE, child = spawn(process.env.ComSpec, ["/d", "/s", "/c", `"${page ? `chcp ${page} >nul && ` : ""}"${launcher}" --no-browser <nul"`], {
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
