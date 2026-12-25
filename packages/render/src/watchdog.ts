// The watchdog: runs one program (Blender, for a render) and ends it when its
// time is up or its caller has gone, so no Blender is ever left holding the
// graphics card with nobody waiting for it (8 Dec 2026: Blenders whose tests
// had timed out kept the card at 100% for most of an hour).
//
//   node watchdog.ts <seconds> <program> [args...]
//
// The program's output and exit code pass straight through. The caller keeps
// a pipe open to the watchdog's stdin; that pipe closes when the caller ends,
// is killed, or gives up (it closes it on purpose), and then the program is
// ended. The program's number is said on stdout as it starts, so a render can
// write in its queue ticket which Blender holds the card (queue.ts):
//   IVALDI WATCHDOG STARTED <pid>
// Each ending is said on stdout, in a line the caller reads:
//   IVALDI WATCHDOG TIME UP <seconds>
//   IVALDI WATCHDOG STOPPED the caller has gone
import { spawn } from "node:child_process";
import path from "node:path";

/** This file, to run with node (process.execPath). */
export const WATCHDOG = path.resolve(import.meta.dirname, "watchdog.ts");

const [secondsArg, program, ...args] = process.argv.slice(2);
if (import.meta.filename === path.resolve(process.argv[1] ?? "")) {
  const seconds = Number(secondsArg);
  if (!program || !(seconds > 0)) {
    console.error("Usage: node watchdog.ts <seconds> <program> [args...]");
    process.exit(2);
  }
  const child = spawn(program, args, { stdio: ["ignore", "inherit", "inherit"] });
  if (child.pid) console.log(`IVALDI WATCHDOG STARTED ${child.pid}`);
  let ending = false;
  const end = (why: string, code: number) => {
    if (ending) return;
    ending = true;
    console.log(`IVALDI WATCHDOG ${why}`);
    child.kill("SIGKILL");
    // Give the system a moment to end it, then go whatever happened.
    setTimeout(() => process.exit(code), 3000).unref();
    child.once("exit", () => process.exit(code));
  };
  child.on("error", (e) => { console.log(`IVALDI WATCHDOG CANNOT START ${e.message}`); process.exit(5); });
  child.on("exit", (code, signal) => { if (!ending) process.exit(code ?? (signal ? 1 : 0)); });
  // After one more look at what has happened: a program that ended while this one stood still is not out of time.
  setTimeout(() => setImmediate(() => end(`TIME UP ${secondsArg}`, 4)), seconds * 1000).unref();
  // The caller's pipe: its end means the caller has gone or has given up.
  process.stdin.on("end", () => end("STOPPED the caller has gone", 3));
  process.stdin.on("close", () => end("STOPPED the caller has gone", 3));
  process.stdin.on("error", () => end("STOPPED the caller has gone", 3));
  process.stdin.resume();
}
