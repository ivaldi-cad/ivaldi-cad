// A stand-in for the modeller's thread that answers like it, with the version of the design saying how. "held" is answered
// only once nobody waits for it. "late" and "late-fail" are held until the test writes the "go" file in the data folder: then
// "late" finds 1 cu in and "late-fail" fails. v1 takes half a second and finds 1. Any other answers at once and finds 2.
import { parentPort } from "node:worker_threads";
import fs from "node:fs";
import path from "node:path";
import type { Sent } from "../src/modeller.ts";

const found = (volume: number) => ({ answer: { answer: { solids: [] }, measures: [{ name: "Block", volume, box: [0, 1, 0, 1, 0, 1] }] } });

parentPort!.on("message", ({ ask, data, drop }: Sent) => {
  const { version } = (ask as { design: { version: string } }).design;
  if (version === "held" || version.startsWith("late")) {
    const look = setInterval(() => {
      const go = version !== "held" && fs.existsSync(path.join(data, "go"));
      if (!go && !Atomics.load(drop, 0)) return;
      clearInterval(look);
      parentPort!.postMessage(!go ? { refusal: "nobody waits" } : version === "late" ? found(1) : { failed: "made up failure" });
    }, 5);
    return;
  }
  setTimeout(() => parentPort!.postMessage(found(version === "v1" ? 1 : 2)), version === "v1" ? 500 : 0);
});
