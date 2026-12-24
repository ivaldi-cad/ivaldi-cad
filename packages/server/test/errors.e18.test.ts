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

test("E18: each file that cannot be opened is listed with its own reason, after the designs that can, and none is touched", async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e18-"));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  process.env.IVALDI_DATA = data;
  const { designs } = await import("../src/server.ts");
  const dir = path.join(data, "designs", "Shop Stock", "Mixed");
  fs.mkdirSync(dir, { recursive: true });
  const good = { schema: "gerarden-cad/design@1", customer: "Shop Stock", job: "Mixed", item: "Shelf", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
  const texts: Record<string, string> = {
    "Bench v1.json": JSON.stringify(good).slice(0, 60),
    "Desk v3.json": JSON.stringify({ ...good, schema: "gerarden-cad/design@12", item: "Desk", version: "v3" }),
    "Shelf v1.json": JSON.stringify(good),
    "Stool v1.json": JSON.stringify({ ...good, item: "Stool", qty: 0 }),
  };
  for (const [f, text] of Object.entries(texts)) fs.writeFileSync(path.join(dir, f), text);
  const list = designs().filter((d) => d.saved) as { name: string; saved: string; design: { item?: string }; cannotOpen?: true }[];
  assert.deepEqual(list.map((d) => [d.saved.split("/").at(-1), d.cannotOpen]), [["Shelf v1.json", undefined], ["Bench v1.json", true], ["Desk v3.json", true], ["Stool v1.json", true]]);
  assert.match(list[1]!.name, /^Shop Stock: Bench v1 \(cannot be opened here: the file is damaged/);
  assert.match(list[2]!.name, /^Shop Stock: Desk v3 \(cannot be opened here: it was saved by a newer Ivaldi CAD/);
  assert.match(list[3]!.name, /^Shop Stock: Stool v1 \(cannot be opened here: .*qty/);
  for (const [f, text] of Object.entries(texts)) assert.equal(fs.readFileSync(path.join(dir, f), "utf8"), text);
});
