// Lane A1: the toolbar is built from one registry; every tool names a real group and ids are unique, so adding a tool never edits a panel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

// node cannot load .tsx, so bundle the registry the way the app build does.
const out = await esbuild.build({ entryPoints: [fileURLToPath(new URL("../src/panels/tools.tsx", import.meta.url))], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", jsxImportSource: "preact" });
const { GROUPS, TOOLS } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles![0]!.text).toString("base64"));

test("every tool sits in a known group and has a unique id", () => {
  for (const t of TOOLS as { id: string; group: string }[]) assert.ok((GROUPS as readonly string[]).includes(t.group), `${t.id}: unknown group ${t.group}`);
  assert.equal(new Set((TOOLS as { id: string }[]).map((t) => t.id)).size, TOOLS.length);
  for (const g of GROUPS) assert.ok((TOOLS as { group: string }[]).some((t) => t.group === g), `group ${g} is empty`);
});
