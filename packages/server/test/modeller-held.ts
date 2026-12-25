// The server's real modeller thread (modeller-worker.ts), stopped in the middle of its work: at the second time it looks whether
// anyone still waits. A question with "Held" in it stays there, as a step that takes long does, until nobody waits for it or
// the test writes the "go" file in the data folder. One with "Killed" in it ends the thread there, with no answer.
import { parentPort } from "node:worker_threads";
import fs from "node:fs";
import path from "node:path";
import type { Sent } from "../src/modeller.ts";

let asked = "", looks = 0;
parentPort!.on("message", ({ ask }: Sent) => { asked = JSON.stringify(ask); looks = 0; }); // before the modeller's own, which was put on later
const load = Atomics.load, still = new Int32Array(new SharedArrayBuffer(4)), go = path.join(process.env.IVALDI_DATA!, "go");
(Atomics as { load(flag: Int32Array, at: number): number }).load = (flag, at) => {
  if (++looks === 2) {
    if (asked.includes("Killed")) process.exit(1);
    if (asked.includes("Held")) while (!load(flag, at) && !fs.existsSync(go)) Atomics.wait(still, 0, 0, 5);
  }
  return load(flag, at);
};
await import("../src/modeller-worker.ts");
