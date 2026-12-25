// The server's real modeller thread (modeller-worker.ts), stopped in the middle of its work: at the second time it looks whether
// anyone still waits. A question with "Held" in it stays there, as a step that takes long does, until nobody waits for it or
// the test writes the "go" file in the data folder. One with "Killed" in it ends the thread there, with no answer. The "asked"
// file there has a line for each question as a thread gets it, and one for each time that thread looks.
import { parentPort, threadId } from "node:worker_threads";
import fs from "node:fs";
import path from "node:path";
import type { Sent } from "../src/modeller.ts";

let asked = "", looks = 0;
parentPort!.on("message", ({ what, ask }: Sent) => { asked = JSON.stringify(ask); looks = 0; note(`${what} ${(ask as { design?: { item: string } }).design?.item ?? ""}`.trim()); }); // before the modeller's own, which was put on later
const note = (line: string) => fs.appendFileSync(path.join(process.env.IVALDI_DATA!, "asked"), `${threadId} ${line}\n`);
const load = Atomics.load, still = new Int32Array(new SharedArrayBuffer(4)), go = path.join(process.env.IVALDI_DATA!, "go");
(Atomics as { load(flag: Int32Array, at: number): number }).load = (flag, at) => {
  note("look");
  if (++looks === 2) {
    if (asked.includes("Killed")) process.exit(1);
    if (asked.includes("Held")) while (!load(flag, at) && !fs.existsSync(go)) Atomics.wait(still, 0, 0, 5);
  }
  return load(flag, at);
};
await import("../src/modeller-worker.ts");
