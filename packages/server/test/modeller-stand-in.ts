// A stand-in for the modeller's thread that answers like it, with the version of the design saying how: v1 takes half a
// second to answer and finds 1 cu in, "held" is answered only once nobody waits for it, any other at once and finds 2.
import { parentPort } from "node:worker_threads";
import type { Sent } from "../src/modeller.ts";

parentPort!.on("message", ({ ask, drop }: Sent) => {
  if ((ask as { design: { version: string } }).design.version === "held") {
    const look = setInterval(() => { if (Atomics.load(drop, 0)) { clearInterval(look); parentPort!.postMessage({ refusal: "nobody waits" }); } }, 5);
    return;
  }
  const slow = (ask as { design: { version: string } }).design.version === "v1";
  const answer = { answer: { solids: [] }, measures: [{ name: "Block", volume: slow ? 1 : 2, box: [0, 1, 0, 1, 0, 1] }] };
  setTimeout(() => parentPort!.postMessage({ answer }), slow ? 500 : 0);
});
