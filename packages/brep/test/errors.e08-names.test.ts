// Step 2.18, row E08: a STEP file that cannot be written is refused by the name of the part, so the shop knows which one to look at.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { getOC } from "replicad";
import { initKernel, replay, stepOfBodies } from "../src/index.ts";

before(() => initKernel());

test("E08: a part the modeller cannot write to STEP is named in the refusal", () => {
  const shape = replay([{ op: "extrude", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" }]).body!;
  const writer = (getOC() as unknown as { STEPCAFControl_Writer: { prototype: { Perform(...a: unknown[]): boolean } } }).STEPCAFControl_Writer.prototype, real = writer.Perform;
  writer.Perform = () => false; // the kernel's own answer when something in the file could not be written
  try { assert.throws(() => stepOfBodies([{ name: "Left arm", shape }]), /Left arm/); } finally { writer.Perform = real; }
});
