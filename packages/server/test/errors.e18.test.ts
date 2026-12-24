// Step 2.18, row E18: a saved design this program cannot open is said to be there, never left out without a word.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";

test("E18: a design saved by a newer Ivaldi is refused by name on the design list, and its file is not touched", async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e18-"));
  process.env.IVALDI_DATA = data;
  process.env.IVALDI_BACKUP = "off";
  const { start } = await import("../src/server.ts");
  const server = await start(0);
  t.after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });
  const file = path.join(data, "designs", "Shop Stock", "Newer", "Side table v2.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = JSON.stringify({ schema: "gerarden-cad/design@2", customer: "Shop Stock", job: "Newer", item: "Side table", version: "v2", qty: 1, template: "blank@1", params: {}, overrides: [] });
  fs.writeFileSync(file, text);
  const list = await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/designs`)).text();
  assert.equal(fs.readFileSync(file, "utf8"), text);
  assert.match(list, /Side table v2/, "the saved design is on the disk, and the list does not have it or say why");
});
