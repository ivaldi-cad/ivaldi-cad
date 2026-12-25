// The one list of tools the new screen reads (step S3): no two share a key or a name, every place names a tool that is there,
// and each has its one plain line. No browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BAR, found, keyOf, mark, PICKS, SPACES, tool, TOOLS } from "./next.list.ts";
import { ROWS } from "../src/next/keep.ts";

test("no two tools share a key, a name or an id, and each has one plain sentence that says what it does", () => {
  const twice = (all: string[]) => all.filter((x, i) => all.indexOf(x) !== i);
  assert.deepEqual(twice(TOOLS.flatMap((t) => t.key?.split(" ") ?? [])), [], "keys");
  assert.deepEqual(twice(TOOLS.map((t) => t.name)), [], "names");
  assert.deepEqual(twice(TOOLS.map((t) => t.id)), [], "ids");
  for (const t of TOOLS) assert.match(t.line, /^[A-Z].*\.$/, t.name);
  for (const t of TOOLS) assert.ok(!(t.run && t.old), `${t.name} works in one place`);
});

test("every tool on the bar and every workspace is in the list, and each says where it works", () => {
  assert.deepEqual(Object.keys(BAR), [...ROWS]);
  for (const id of [...Object.values(BAR).flat(2), ...Object.values(PICKS).flat(), ...SPACES.flatMap((w) => w.tool ?? [])]) assert.ok(tool(id), id);
  assert.equal(mark(tool("measure")), "");
  assert.equal(mark(tool("extrude")), "");
  assert.equal(mark(tool("fillet")), "");
  assert.equal(mark(tool("section")), "");
  assert.equal(mark(tool("arc")), "old screen");
  assert.equal(mark(tool("move")), "later");
});

test("the search puts a name that starts with what was typed first, and finds a tool by what it does", () => {
  assert.equal(found("ho")[0]!.id, "hole");
  assert.equal(found("list")[0]!.id, "cutlist");
  assert.ok(found("laser").some((t) => t.id === "shopfiles"));
  assert.deepEqual(found("no such thing"), []);
});

test("a key is read the way the list writes it", () => {
  const press = (key: string, more = {}) => keyOf({ key, ctrlKey: false, metaKey: false, shiftKey: false, ...more } as KeyboardEvent);
  assert.equal(press("h"), "H");
  assert.equal(press("k", { ctrlKey: true }), "Ctrl+K");
  assert.equal(press("F1", { ctrlKey: true }), "Ctrl+F1");
  assert.equal(press("F6"), "F6");
});
