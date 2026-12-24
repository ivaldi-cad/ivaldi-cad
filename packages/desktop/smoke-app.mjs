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

/**
 * Double-clicks the launcher, less the browser. Answers with the address it says, and whether it started or reopened.
 * With no port it takes the one the installed copy would.
 */
export function start(launcher, port) {
  const child = spawn(process.env.ComSpec, ["/d", "/s", "/c", `""${launcher}" --no-browser <nul"`], {
    cwd: path.resolve(path.dirname(launcher), "../.."), env: port === undefined ? process.env : { ...process.env, PORT: String(port) }, windowsVerbatimArguments: true, windowsHide: true,
  });
  const closed = once(child, "close");
  let output = "";
  const said = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The launcher gave no address in 30 s: ${output}`)), 30000);
    const collect = (chunk) => {
      output += chunk;
      const match = output.match(/Ivaldi CAD is (already )?running at (http:\/\/127\.0\.0\.1:[1-9]\d*)/);
      if (match) { clearTimeout(timer); resolve({ url: match[2], reopened: !!match[1] }); }
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.once("close", (code) => { clearTimeout(timer); reject(new Error(`The launcher stopped (${code}): ${output}`)); });
  });
  const stop = async () => {
    if (child.exitCode === null) await promisify(execFile)(path.join(process.env.SystemRoot, "System32", "taskkill.exe"), ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
    await closed;
  };
  return { said, stop, closed };
}
