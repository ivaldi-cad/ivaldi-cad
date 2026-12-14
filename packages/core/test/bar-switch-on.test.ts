// The bar switched on (DECISIONS 2026-12-10, "Client C bar 2: switch on": once her v8 rebuilds and a bar's shop drawing
// set is checked; both done 12 Dec 2026): a design file names case.bar@1 and builds, as the app and ivaldi do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, buildDesign, SCHEMA, TEMPLATES } from "../src/index.ts";
import { CLIENT_C } from "./client-c-bar.ts";

test("case.bar@1 is a template: Client C's v8 builds from a design file, the same parts as the template's own build", () => {
  assert.ok(TEMPLATES["case.bar@1"]);
  const d = { schema: SCHEMA, customer: "Client C", job: "Wet Bar", item: "Wet Bar 82x30x36", version: "v8", qty: 1, template: "case.bar@1", params: CLIENT_C, overrides: [] };
  assert.deepEqual(buildDesign(d).parts, bar.build(CLIENT_C).parts);
});
