// The server's modeller thread (modeller-worker.ts) with a made up failure in the middle of its work: the "fault" file in the
// data folder says which, and with none it works as it is. Each look notes the thread it was on.
import { threadId } from "node:worker_threads";
import fs from "node:fs";
import path from "node:path";
import { fault } from "./solid-faults.ts";

fault.replay = (real) => {
  const dir = process.env.IVALDI_DATA!, how = path.join(dir, "fault");
  fs.appendFileSync(path.join(dir, "threads"), `${threadId}\n`);
  switch (fs.existsSync(how) ? fs.readFileSync(how, "utf8") : "") {
    case "killed": process.exit(1); // in a thread this ends the thread alone, with no answer, as a kill or an end of memory does
    case "throws": throw new Error("made up failure");
    case "hangs": for (;;) { /* a step that never ends */ }
  }
  return real;
};
await import("../src/modeller-worker.ts");
