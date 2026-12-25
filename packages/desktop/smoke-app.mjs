// Shared by smoke-installer.mjs and smoke-update.mjs, which run as a new Windows user with the installed app's own Node.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";

/** The Edge that came with Windows, drawing 3D with no graphics card. */
export const EDGE = { channel: "msedge", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] };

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

/** The launcher and every program under it, with the seconds of work each has done. */
const programs = (launcher) => promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
  `$ids = @(${launcher}); Get-CimInstance Win32_Process | Sort-Object CreationDate | Where-Object { $_.ProcessId -in $ids -or $_.ParentProcessId -in $ids } | ForEach-Object { $ids += $_.ProcessId; '{0}, {1:0.0} s of work' -f $_.Name, (($_.KernelModeTime + $_.UserModeTime) / 1e7) }`],
  { windowsHide: true, timeout: 60000 }).then(({ stdout }) => stdout.trim().replaceAll("\r\n", "; "), (error) => `Its programs could not be listed: ${error.message}`);

/**
 * Double-clicks the launcher, less the browser. Answers with the address it says, and whether it started or reopened.
 * With no port it takes the one the installed copy would. The launcher says nothing until the app answers, and on a busy
 * computer that takes more than half a minute (step 4.17b). So as long as it runs it is waited for, up to `limit` ms, and
 * the log says how long it took. At a quarter of that the log also says which programs are at it: still starting, or stuck.
 */
export function start(launcher, port, limit = 120000) {
  const began = performance.now(), seconds = () => `${((performance.now() - began) / 1000).toFixed(1)} s`;
  const child = spawn(process.env.ComSpec, ["/d", "/s", "/c", `""${launcher}" --no-browser <nul"`], {
    cwd: path.resolve(path.dirname(launcher), "../.."), env: port === undefined ? process.env : { ...process.env, PORT: String(port) }, windowsVerbatimArguments: true, windowsHide: true,
  });
  const closed = once(child, "close");
  let output = "", answered = false;
  const said = new Promise((resolve, reject) => {
    const slow = setTimeout(async () => console.log(`No address after ${seconds()}, and the launcher still runs. ${await programs(child.pid)}`), limit / 4);
    const timer = setTimeout(() => reject(new Error(`The launcher gave no address in ${limit / 1000} s, and still ran: ${output}`)), limit);
    const settle = () => { clearTimeout(slow); clearTimeout(timer); };
    const collect = (chunk) => {
      output += chunk;
      const match = output.match(/Ivaldi CAD is (already )?running at (http:\/\/127\.0\.0\.1:[1-9]\d*)/);
      if (match) { if (!answered) console.log(`An address after ${seconds()}: ${match[0]}`); answered = true; settle(); resolve({ url: match[2], reopened: !!match[1] }); }
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.once("close", (code) => { settle(); reject(new Error(`The launcher stopped (${code}): ${output}`)); });
  });
  const stop = async () => {
    if (child.exitCode === null) await promisify(execFile)(path.join(process.env.SystemRoot, "System32", "taskkill.exe"), ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
    await closed;
  };
  return { said, stop, closed };
}
