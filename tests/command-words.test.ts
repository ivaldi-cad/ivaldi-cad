// Check the actual answers, including details and examples. The connector is an independent list of commands.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMMANDS, run } from "../packages/cli/src/index.ts";
import { markdownGuide } from "../packages/cli/src/guide.ts";
import { commandWords } from "../packages/core/src/words/commands.ts";
import { toolWords } from "../packages/core/src/words/tools.ts";
import { description, TOOLS } from "../packages/mcp/src/tools.ts";

test("the command list, help pages and connector give each tool the same words", async () => {
  const page = readFileSync(new URL("../docs/phase6/agent-guide.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  assert.equal(page, markdownGuide());
  const names = Object.keys(commandWords);
  assert.deepEqual(Object.keys(COMMANDS), names);
  assert.deepEqual(TOOLS.map(t => t.command).sort(), names.toSorted());
  const list = await run(["help"]);
  for (const t of TOOLS) {
    const cmd = t.command;
    const { tool, summary, usage, details, examples } = commandWords[cmd]!;
    assert.ok(summary.startsWith(tool.line) && tool.more, cmd);
    assert.ok(description(t).includes(tool.more), cmd);
    const help = await run(["help", cmd]);
    assert.equal(help.exit, 0, cmd);
    assert.equal(help.json.summary, summary);
    assert.deepEqual(help.json.details, details);
    assert.deepEqual(help.json.examples, examples);
    assert.equal(help.json.usage, usage);
    assert.ok(list.text.split("\n").some(l => l.trimStart().startsWith(cmd + " ") && l.endsWith(summary)), cmd);
    const section = page.split(`## ivaldi ${cmd}\n\n`)[1]!.split("\n## ")[0]!;
    assert.ok(section.startsWith(summary + "\n"));
    const ai = description(t);
    assert.equal(ai.split("\n\nCommand line:")[0], [summary, ...(details.length ? ["", ...details] : [])].join("\n"));
    for (const words of [summary, usage, ...details, ...examples]) {
      for (const out of [help.text, section, ai]) assert.ok(out.includes(words), `${cmd} missing ${words}`);
    }
  }
});

test("a command for a screen tool points to the very same entry", () => {
  const shared = { new: "new", help: "help", compare: "changed", plate: "plate", member: "member", cutlist: "cutlist", parts: "parts", check: "checks", shop: "shopfiles", render: "renders" } as const;
  for (const [cmd, id] of Object.entries(shared)) assert.equal(commandWords[cmd]!.tool, toolWords[id], cmd);
});
