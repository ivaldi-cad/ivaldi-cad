// A stand-in for the modeller's thread that answers like it, with the version of the design saying how: v1 takes half a
// second to answer and finds 1 cu in, any other answers at once and finds 2.
import { parentPort } from "node:worker_threads";
import { activeRules } from "@gerarden-cad/core/rules/active";
import type { Sent } from "../src/modeller.ts";

parentPort!.on("message", ({ ask }: Sent) => {
  const slow = (ask as { design: { version: string } }).design.version === "v1";
  const answer = { answer: { solids: [] }, measures: [{ name: "Block", volume: slow ? 1 : 2, box: [0, 1, 0, 1, 0, 1] }], rules: activeRules().key };
  setTimeout(() => parentPort!.postMessage({ answer }), slow ? 500 : 0);
});
