// Step K1. Read the tools the same way as Find and the keyboard help, including tools that come later.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOLS } from "../packages/app/test/next.list.ts";
import { toolWords, type Words } from "../packages/core/src/words/tools.ts";

function compare(screen: typeof TOOLS, words: Record<string, Words>) {
  for (const { id, name, key, line } of screen) {
    const w = words[id];
    assert.ok(w, `No words for ${id}`);
    assert.deepEqual({ name, key, line }, { name: w.name, key: w.key, line: w.line }, `Second text for ${id}`);
    assert.ok(w.more.length, `No longer help for ${id}`);
  }
  for (const id of Object.keys(words)) assert.ok(screen.some(t => t.id === id), `No tool for ${id}`);
}

test("each screen tool has its own name, key and help, and every entry belongs to a tool", () => {
  compare(TOOLS, toolWords);
});

test("the comparison catches missing words, unused words and a second text", () => {
  const { hole, ...rest } = toolWords;
  assert.throws(() => compare(TOOLS, rest), /No words for hole/);
  assert.throws(() => compare(TOOLS, { ...toolWords, extra: hole }), /No tool for extra/);
  assert.throws(() => compare(TOOLS.map(t => t.id === "hole" ? { ...t, line: "Other text." } : t), toolWords), /Second text for hole/);
});
