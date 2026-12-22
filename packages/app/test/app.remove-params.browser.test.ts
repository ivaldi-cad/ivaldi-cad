import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { Refusal, SCHEMA, type Design } from "@gerarden-cad/core";
import { canonicalDesign, draftScope, type Checkpoint } from "../src/rescue.ts";
import { buildModel } from "../src/model.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-remove-browser-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start, designs } = await import("../../server/src/server.ts");
const { run } = await import("@gerarden-cad/cli");
const { buildApp } = await import("../build.mjs");
const browserOptions = { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] };
const viewport = { width: 1400, height: 900 };
let server: Server, browser: Browser, port: number;
const closeServer = () => new Promise<void>((resolve) => server.close(() => resolve()));
before(async () => {
  await buildApp();
  server = await start(0);
  port = (server.address() as AddressInfo).port;
  browser = await chromium.launch(browserOptions);
});
after(async () => {
  await browser?.close();
  if (server?.listening) await closeServer();
  fs.rmSync(data, { recursive: true, force: true });
});

const receipt = (page: Page) => page.locator("[data-draft-checkpoint]");
const restore = (page: Page) => page.getByRole("button", { name: "Restore", exact: true });
const setting = (page: Page, key: string) => page.locator("#param-" + key);
const edit = async (page: Page, key: string, value: string) => {
  await setting(page, key).fill(value);
  await setting(page, key).press("Enter");
};
const stored = (page: Page, slot: string) => page.evaluate(async (slot) => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ivaldi-rescue");
    request.onupgradeneeded = () => request.transaction!.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const records = await new Promise<Checkpoint[]>((resolve, reject) => {
      const tx = db.transaction("drafts"), request = tx.objectStore("drafts").getAll();
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
    return { records, mirror: localStorage.getItem("ivaldi.rescue." + slot) };
  } finally { db.close(); }
}, slot);

test("a late journal refusal preserves the clear and requires confirmation to retry", async (t) => {
  const source: Design = { schema: SCHEMA, customer: "Synthetic", job: "Late journal refusal", item: "Coffee", version: "v1",
    qty: 1, template: "table.leg@1", params: { kind: "coffee", L: 48, H: 19 }, overrides: [] };
  const folder = path.join(data, "designs", source.customer, source.job);
  const file = path.join(folder, "Coffee v1.json"), next = path.join(folder, "Coffee v2.json");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(source));
  const recorded = await run(["record", "design", file, "--by", "QA", "--why", "Source"]);
  assert.equal(recorded.exit, 0, recorded.text);
  const journal = path.join(data, `journal/${source.customer} ${source.job}.jsonl`);
  const prefix = fs.readFileSync(journal);
  const entry = designs().find((row) => row.saved && (row.design as Design).job === source.job)!;
  const { slot } = await draftScope(entry);
  const append = fs.appendFileSync;
  t.mock.method(fs, "appendFileSync", (...args: Parameters<typeof append>) => {
    if (args[0] === journal && fs.existsSync(next)) throw new Refusal("Synthetic refusal after the version write.");
    return append(...args);
  });
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    const posts: string[] = [];
    page.on("request", (request) => { if (request.method() === "POST") posts.push(new URL(request.url()).pathname); });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.getByLabel("Design", { exact: true }).selectOption({ label: entry.name });
    await page.locator("nav.tabs button", { hasText: /^Parameters/ }).click();
    await edit(page, "L", "52");
    await edit(page, "H", "");
    await page.locator('tr[data-name="H"].changed .in-use').filter({ hasText: "18" }).waitFor();
    const bytes = JSON.stringify({ draft: { L: 52 }, drawn: null, sizes: null, clearedParams: ["H"] });
    await page.waitForFunction(({ key, bytes }) => JSON.parse(localStorage.getItem(key) ?? "null")?.bytes === bytes,
      { key: "ivaldi.rescue." + slot, bytes });
    const draft = await stored(page, slot);
    assert.equal(draft.records.length, 1);
    assert.equal(draft.records[0]!.bytes, bytes);
    await page.getByLabel("Your name", { exact: true }).fill("QA");
    await page.getByLabel("Why", { exact: true }).fill("Clear the override");
    const save = page.getByRole("button", { name: "Save as next version", exact: true });
    const response = page.waitForResponse((r) => r.url().endsWith("/api/save/v2") && r.request().method() === "POST");
    await save.click();
    assert.equal((await response).status(), 500);
    await page.getByRole("region", { name: "Unconfirmed Save" }).waitFor();
    assert.deepEqual(JSON.parse(fs.readFileSync(next, "utf8")).params, { kind: "coffee", L: 52 });
    assert.deepEqual(fs.readFileSync(journal), prefix);
    assert.deepEqual(await stored(page, slot), draft);
    const retry = page.waitForEvent("dialog");
    const click = save.click();
    const dialog = await retry;
    assert.match(dialog.message(), /duplicate version/);
    await dialog.dismiss();
    await click;
    assert.deepEqual(posts, ["/api/save/v2"]);
    assert.deepEqual(await stored(page, slot), draft);
  } finally {
    await context.close();
  }
});

for (const restored of [false, true]) for (const L of [48, 52]) {
  test(`${restored ? "restored" : "direct"} H clear with L${L} saves the live default and reopens it from disk`, async () => {
    const item = `Coffee ${restored ? "restored" : "direct"} L${L}`;
    const source: Design = { schema: SCHEMA, customer: "Synthetic", job: item, item, version: "v1",
      qty: 1, template: "table.leg@1", params: { kind: "coffee", L: 48, H: 19 }, overrides: [] };
    const folder = path.join(data, "designs", "Synthetic", source.job);
    const sourceFile = path.join(folder, item + " v1.json");
    const original = JSON.stringify(source, null, 2) + "\n";
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(sourceFile, original);
    const recorded = await run(["record", "design", sourceFile, "--by", "QA", "--why", "Source"]);
    assert.equal(recorded.exit, 0, recorded.text);
    const jobRecord = fs.readdirSync(data, { recursive: true, encoding: "utf8" })
      .find((file) => path.basename(file) === `${source.customer} ${source.job}.jsonl`);
    assert.ok(jobRecord);
    const journal = path.join(data, jobRecord);
    const prefix = fs.readFileSync(journal);
    const entry = designs().find((row) => row.saved && (row.design as Design).item === item)!;
    const { slot } = await draftScope(entry);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-removal-profile-"));
    const errors: string[] = [], posts: string[] = [], wire: string[] = [];
    const listener = server;
    const track = (req: import("node:http").IncomingMessage) => {
      if (req.method !== "POST") return;
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => wire.push(Buffer.concat(chunks).toString("utf8")));
    };
    listener.on("request", track);
    let context: BrowserContext | undefined, fresh: BrowserContext | undefined;
    const open = async (page: Page, name: string) => {
      page.setDefaultTimeout(10000);
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => { if (request.method() === "POST") posts.push(new URL(request.url()).pathname); });
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.getByLabel("Design", { exact: true }).selectOption({ label: name });
      await page.locator("nav.tabs button", { hasText: /^Parameters/ }).click();
      return page;
    };
    const launch = async () => {
      context = await chromium.launchPersistentContext(profile, { ...browserOptions, viewport, reducedMotion: "reduce" });
      return open(context.pages()[0] ?? await context.newPage(), entry.name);
    };
    const geometry = async (p: Page, length: number, height: number) => {
      const model = buildModel({ ...source, params: { kind: "coffee", L: length, H: height } });
      await p.locator(".meta").filter({ hasText: `${model.parts.length} parts, ${model.cut.weightLb.toFixed(1)} lb` }).waitFor();
    };
    try {
      let page = await launch();
      await geometry(page, 48, 19);
      const params = L === 48 ? {} : { L };
      if (L !== 48) {
        await edit(page, "L", String(L));
        await geometry(page, L, 19);
      }
      await edit(page, "H", "");
      await geometry(page, L, 18);
      await page.locator('tr[data-name="H"].changed .in-use').filter({ hasText: "18" }).waitFor();
      const id = await receipt(page).getAttribute("data-draft-checkpoint");
      assert.ok(id);
      const checkpoint = { slot, id, bytes: JSON.stringify({ draft: params, drawn: null, sizes: null, clearedParams: ["H"] }) };
      const work = { records: [checkpoint], mirror: JSON.stringify(checkpoint) };
      assert.deepEqual(await stored(page, slot), work);
      if (restored) {
        await context!.close();
        context = undefined;
        page = await launch();
        await geometry(page, 48, 19);
        await restore(page).click();
        await geometry(page, L, 18);
        assert.equal(await receipt(page).getAttribute("data-draft-checkpoint"), id);
        assert.deepEqual(await stored(page, slot), work);
      }
      assert.equal(await setting(page, "H").inputValue(), "");
      assert.equal(await setting(page, "D").inputValue(), "");
      assert.equal(await page.locator('tr[data-name="D"].changed').count(), 0);
      await page.getByLabel("Your name", { exact: true }).fill("QA");
      await page.getByLabel("Why", { exact: true }).fill("Commit the clear");
      const save = page.getByRole("button", { name: "Save as next version", exact: true });
      const submit = async () => {
        const response = page.waitForResponse((r) => r.request().method() === "POST");
        await save.click();
        return response;
      };
      let newer: Awaited<ReturnType<typeof stored>> | undefined;
      if (!restored && L === 52) {
        const sibling = await open(await context!.newPage(), entry.name);
        await geometry(sibling, 48, 19);
        await restore(sibling).waitFor();
        await edit(sibling, "L", "54");
        await geometry(sibling, 54, 19);
        const newerId = await receipt(sibling).getAttribute("data-draft-checkpoint");
        assert.ok(newerId && newerId !== id);
        const newerCheckpoint = { slot, id: newerId, bytes: JSON.stringify({ draft: { L: 54 }, drawn: null, sizes: null }) };
        newer = { records: [newerCheckpoint], mirror: JSON.stringify(newerCheckpoint) };
        assert.deepEqual(await stored(sibling, slot), newer);
      }
      if (restored && L === 52) {
        const route = "**/api/save/v2";
        await page.route(route, (r) => r.fulfill({ status: 200, json: {
          ok: true, from: "v1", version: "v2", design: { ...source, version: "v2", params: { ...source.params, L } },
          saved: `designs/Synthetic/${source.job}/${item} v2.json`, changes: [{ param: "L", from: 48, to: L }],
        } }));
        assert.equal((await submit()).status(), 200);
        await page.getByRole("region", { name: "Unconfirmed Save" }).waitFor();
        assert.deepEqual(posts, ["/api/save/v2"]);
        assert.deepEqual(await stored(page, slot), work);
        assert.deepEqual(fs.readdirSync(folder), [item + " v1.json"]);
        assert.deepEqual(fs.readFileSync(journal), prefix);
        const retry = page.waitForEvent("dialog");
        const click = save.click();
        const dialog = await retry;
        assert.match(dialog.message(), /duplicate version/);
        await dialog.dismiss();
        await click;
        assert.deepEqual(posts, ["/api/save/v2"]);
        assert.deepEqual(await stored(page, slot), work);
        await page.unroute(route);
        page.once("dialog", (dialog) => dialog.accept());
      }
      const response = await submit();
      const reply = await response.json();
      assert.equal(response.status(), 200, reply.refusal);
      const raw = response.request().postData()!;
      assert.deepEqual(wire, [raw]);
      assert.deepEqual(JSON.parse(raw), { from: source, params, by: "QA", why: "Commit the clear", removeParams: ["H"] });
      assert.deepEqual(posts, Array(restored && L === 52 ? 2 : 1).fill("/api/save/v2"));
      await page.locator(".saved").filter({ hasText: /^Saved v2 / }).waitFor();
      const tombstone = { slot, id, bytes: null };
      const expected = newer ?? { records: [tombstone], mirror: JSON.stringify(tombstone) };
      await page.waitForFunction(({ key, value }) => localStorage.getItem(key) === value,
        { key: "ivaldi.rescue." + slot, value: expected.mirror });
      assert.deepEqual(await stored(page, slot), expected);
      assert.deepEqual(fs.readdirSync(folder).sort(), [item + " v1.json", item + " v2.json"]);
      assert.equal(fs.readFileSync(sourceFile, "utf8"), original);
      assert.deepEqual(fs.readFileSync(journal).subarray(0, prefix.length), prefix);
      const saved = JSON.parse(fs.readFileSync(path.join(data, reply.saved), "utf8"));
      assert.deepEqual(saved, { ...source, version: "v2", params: { kind: "coffee", L } });
      const records = fs.readFileSync(journal).subarray(prefix.length).toString("utf8").trim().split("\n").map((line) => JSON.parse(line));
      assert.deepEqual(records.map(({ kind, version }) => [kind, version]), [["design", "v2"], ["check", "v2"]]);
      assert.deepEqual(records[0].data.from, { version: "v1", sha256: createHash("sha256").update(canonicalDesign(source)).digest("hex") });

      await context!.close();
      context = undefined;
      await closeServer();
      server = await start(port);
      const successor = designs().find((row) => row.saved === reply.saved)!;
      fresh = await browser.newContext({ viewport, reducedMotion: "reduce" });
      const reopened = await open(await fresh.newPage(), successor.name);
      await geometry(reopened, L, 18);
      assert.equal(await setting(reopened, "H").inputValue(), "");
      assert.equal(await setting(reopened, "L").inputValue(), String(L));
      assert.equal(await restore(reopened).count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      listener.off("request", track);
      await context?.close();
      await fresh?.close();
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    }
  });
}
