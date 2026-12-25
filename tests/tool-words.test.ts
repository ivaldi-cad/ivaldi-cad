// Step K1. Read the tools the same way as Find and the keyboard help, including tools that come later.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOLS, keyOf, tool } from "../packages/app/test/next.list.ts";
import { toolWords, type Words } from "../packages/core/src/words/tools.ts";

function compare(screen: typeof TOOLS, words: Record<string, Words>) {
  for (const { id, name, short, key, line, more } of screen) {
    const w = words[id];
    assert.ok(w, `No words for ${id}`);
    assert.deepEqual({ name, short, key, line, more }, { name: w.name, short: w.short, key: w.key, line: w.line, more: w.more }, `Second text for ${id}`);
    if (w.more !== undefined) assert.ok(w.more.trim() && w.more !== w.line, `Empty or repeated help for ${id}`);
  }
  for (const id of Object.keys(words)) assert.ok(screen.some(t => t.id === id), `No tool for ${id}`);
}

test("each screen tool has its own name, key and help, and every entry belongs to a tool", () => {
  compare(TOOLS, toolWords);
  assert.equal(tool("hide").key, "V");
  assert.equal(tool("sizes").name, "Named sizes");
  assert.ok(tool("frame").run && !tool("frame").old, "a frame is drawn here (step S4, piece A3)");
  for (const id of ["appearance", "quick", "undo", "redo"]) assert.equal(tool(id).more, undefined);
});

// An identical copy is a second source too. It would pass the value comparison until one of them changed.
test("the screen defines no tool words of its own", () => {
  for (const file of ["tools.tsx", "tools-make.tsx", "tools-read.tsx", "tools-shared.tsx"]) {
    const source = readFileSync(new URL(`../packages/app/src/next/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\b(?:name|short|key|line|more)\s*:\s*["'`]/, file);
  }
});

test("the Undo key and both Redo keys in Help find the right actions", () => {
  for (const [id, key, shiftKey] of [["undo", "z", false], ["redo", "y", false], ["redo", "z", true]] as const) {
    const pressed = keyOf({ key, ctrlKey: true, shiftKey } as KeyboardEvent);
    assert.equal(TOOLS.find(t => t.key?.split(" ").includes(pressed)), tool(id), pressed);
    assert.ok(tool(id).run);
  }
});

test("the comparison catches missing words, unused words and a second text", () => {
  const { hole, ...rest } = toolWords;
  assert.throws(() => compare(TOOLS, rest), /No words for hole/);
  assert.throws(() => compare(TOOLS, { ...toolWords, extra: hole }), /No tool for extra/);
  assert.throws(() => compare(TOOLS.map(t => t.id === "hole" ? { ...t, line: "Other text." } : t), toolWords), /Second text for hole/);
});
