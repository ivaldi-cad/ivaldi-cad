// Autosave (pain points row 2, 14 Dec 2026): unsaved changes are kept in the browser's own storage as they are made, so a
// crashed tab or a dead battery costs nothing. A "crash" here is a new reader on the same storage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { keepWork, findWork, dropWork } from "../src/rescue.ts";

const store = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as Storage;
};
const key = "Coffee table v2|2026-12-14";

test("unsaved changes survive a crash and come back as they were", () => {
  const s = store();
  keepWork(s, key, { draft: { width: 48 }, drawn: null });
  assert.deepEqual(findWork(s, key), { draft: { width: 48 }, drawn: null });
});

test("nothing is kept for another design, or when there is nothing unsaved", () => {
  const s = store();
  keepWork(s, key, { draft: { width: 48 }, drawn: null });
  assert.equal(findWork(s, "End table|x"), null);
  keepWork(s, key, { draft: {}, drawn: null });
  assert.deepEqual(findWork(s, key), { draft: { width: 48 }, drawn: null }, "an empty state never wipes kept work: only Undo, Save or Discard does");
  dropWork(s, key);
  assert.equal(findWork(s, key), null);
});

test("a damaged or unwritable store says nothing and breaks nothing", () => {
  const s = store();
  s.setItem(`ivaldi.rescue.${key}`, "{not json");
  assert.equal(findWork(s, key), null);
  const full = { ...s, setItem() { throw new Error("quota"); } } as Storage;
  assert.doesNotThrow(() => keepWork(full, key, { draft: { a: 1 }, drawn: null }));
});

test("changed named sizes are kept too, and alone they are enough to keep (D5)", () => {
  const s = store();
  keepWork(s, key, { draft: {}, drawn: null, sizes: [{ name: "leg", value: "2 + 1/2" }] });
  assert.deepEqual(findWork(s, key)?.sizes, [{ name: "leg", value: "2 + 1/2" }]);
});
