// The shop run's last step renames "<job> - partial XXXX" to "<job> - Run <n>". On Windows a
// virus scanner or the search indexer can hold a file it just saw for a moment, and the rename
// then fails with EPERM, EBUSY or EACCES: a merged run of 9 Dec 2026 lost a whole shop run that
// way. The rename waits and tries again for a few seconds; any other fault is not retried.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renameSettled } from "../tools/rename-settled.ts";

const failing = (codes) => {
  const calls = [];
  return { calls, fn: (a, b) => { calls.push([a, b]); const c = codes.shift(); if (c) throw Object.assign(new Error(c), { code: c }); } };
};

test("a folder held for a moment is renamed once it is let go", () => {
  const r = failing(["EPERM", "EBUSY", "EACCES"]);
  renameSettled("a", "b", { rename: r.fn, waitMs: 1 });
  assert.equal(r.calls.length, 4);
});

test("a folder held for longer than the wait still fails, with the cause", () => {
  const r = failing(Array(100).fill("EPERM"));
  assert.throws(() => renameSettled("a", "b", { rename: r.fn, waitMs: 1, tries: 5 }), { code: "EPERM" });
  assert.equal(r.calls.length, 5);
});

test("any other fault is not retried", () => {
  const r = failing(["ENOENT"]);
  assert.throws(() => renameSettled("a", "b", { rename: r.fn, waitMs: 1 }), { code: "ENOENT" });
  assert.equal(r.calls.length, 1);
});
