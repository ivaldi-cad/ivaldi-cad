// Step 2.18, row E22: a save that gets no answer says so within 30 seconds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { submitSave } from "../src/save.ts";

test("E22: a save with no answer after 30 seconds comes back as not confirmed, instead of saying Saving for ever", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // The server took the save and never answers; it lets go only if the page gives up on it.
  t.mock.method(globalThis, "fetch", (_url: string, init: RequestInit) => new Promise((_ok, no) => { init.signal?.addEventListener("abort", () => no(new Error("aborted"))); }));
  let done = false;
  void submitSave({ from: { version: "v1" }, params: { width: 48 }, by: "Test", why: "No answer" }).then(() => { done = true; });
  await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(30_000);
  await new Promise((r) => setImmediate(r));
  assert.ok(done, "30 seconds on, the save is still in progress and nothing has said so");
});
