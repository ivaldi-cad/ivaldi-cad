import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type BrowserContext, type Page, type Request, type Response } from "playwright";
import { Refusal, SCHEMA, type Design } from "@gerarden-cad/core";
import { canonicalDesign, draftScope, type Checkpoint } from "../src/rescue.ts";
import { buildModel } from "../src/model.ts";
import { recordOf } from "./job-record.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-remove-browser-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start, designs } = await import("../../server/src/server.ts");
const { run } = await import("@gerarden-cad/cli");
const { buildApp } = await import("../build.mjs");
const browserOptions = { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] };
const viewport = { width: 1400, height: 900 };
const precedingTeardown: { step: string; ms: number }[] = [];

function projectParametersSample(payload: unknown) {
  const own = (key: string): unknown => {
    if (!payload || typeof payload !== "object") return undefined;
    const prototype = Object.getPrototypeOf(payload);
    if (prototype !== Object.prototype && prototype !== null) return undefined;
    return Object.getOwnPropertyDescriptor(payload, key)?.value;
  };
  const integer = (value: unknown): value is number =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
  const nullableBoolean = (value: unknown): value is boolean | null =>
    value === null || typeof value === "boolean";
  try {
    const captured = own("captured"), timerGapMs = own("timerGapMs"), frames = own("frames");
    const frameAgeMs = own("frameAgeMs"), present = own("present");
    const visible = own("visible"), enabled = own("enabled"), selected = own("selected");
    const model = own("model"), canvas = own("canvas"), meshes = own("meshes");
    if (!integer(captured) || captured > Date.now() || !integer(timerGapMs) || !integer(frames) ||
        !integer(frameAgeMs) || typeof present !== "boolean" ||
        !(present ? typeof visible === "boolean" && typeof enabled === "boolean" : visible === null && enabled === null) ||
        !nullableBoolean(selected) || typeof model !== "boolean" || typeof canvas !== "boolean" ||
        !nullableBoolean(meshes)) return undefined;
    return { captured, timerGapMs, frames, frameAgeMs, present, visible, enabled, selected, model, canvas, meshes };
  } catch {
    return undefined;
  }
}

function observeParameters(expected: string) {
  if (window !== window.top) return;
  const { removeParametersSample: send } = window as unknown as {
    removeParametersSample(kind: string, sample?: unknown): Promise<boolean>;
  };
  if (typeof send !== "function") return;
  const control = () => [...document.querySelectorAll("nav.tabs button")]
    .find((button) => /^Parameters/.test(button.textContent?.trim() ?? ""));
  const listeners = new AbortController();
  const inputSeen = new Set<string>();
  for (const kind of ["pointerdown", "click"]) {
    document.addEventListener(kind, (event) => {
      if (!inputSeen.has(kind) && event.isTrusted && event.target instanceof Element &&
          event.target.closest("nav.tabs button") === control()) {
        inputSeen.add(kind);
        void send(kind, snapshot()).then((active) => { if (!active || kind === "click") stop(); }, stop);
      }
    }, { capture: true, signal: listeners.signal });
  }
  let previous = performance.now(), lastFrame = previous, frames = 0, sending = false;
  let frame = requestAnimationFrame(function tick(now) {
    frames++;
    lastFrame = now;
    frame = requestAnimationFrame(tick);
  });
  const snapshot = (now = performance.now(), timerGapMs = Math.round(now - previous)) => {
    const button = control();
    const box = button?.getBoundingClientRect();
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="Design"]');
    const view = document.querySelector(".view");
    const shown = view?.getAttribute("data-shown");
    return {
      captured: Date.now(), timerGapMs, frames, frameAgeMs: Math.max(0, Math.round(now - lastFrame)),
      present: !!button,
      visible: button && box ? box.width > 0 && box.height > 0 && getComputedStyle(button).visibility === "visible" : null,
      enabled: button ? !button.matches(":disabled") && !button.closest('[aria-disabled="true"]') : null,
      selected: select ? select.selectedOptions[0]?.label === expected : null,
      model: !!document.querySelector(".meta"), canvas: !!view?.querySelector("canvas"),
      meshes: shown && /^\d{1,5}$/.test(shown) ? Number(shown) > 0 : null,
    };
  };
  const timer = setInterval(() => {
    const now = performance.now(), timerGapMs = Math.round(now - previous);
    previous = now;
    if (sending) return;
    sending = true;
    void send("sample", snapshot(now, timerGapMs))
      .then((active) => { if (!active) stop(); }, stop).finally(() => { sending = false; });
  }, 125);
  const stop = () => { clearTimeout(limit); clearInterval(timer); cancelAnimationFrame(frame); listeners.abort(); };
  const limit = setTimeout(stop, 30000);
}

function parametersTrace(page: Page, origin: string) {
  const start = performance.now();
  const ms = () => Math.round(performance.now() - start);
  const events: { step: string; ms: number; category?: string }[] = [];
  const mark = (step: string, category?: string) => {
    events.push({ step, ms: ms(), category });
    if (events.length > 32) events.shift();
  };
  const safe = (run: () => void) => {
    try { run(); } catch { /* The original action and error take precedence. */ }
  };
  let active = true, clicking = false, rejected = false;
  let sample: ReturnType<typeof projectParametersSample>;
  let pointerdown = false, click = false, nodeTicks = 0, lastNodeTick = 0, maxNodeGapMs = 0;
  const timer = setInterval(() => {
    const now = ms();
    maxNodeGapMs = Math.max(maxNodeGapMs, now - lastNodeTick);
    lastNodeTick = now;
    nodeTicks++;
  }, 125).unref();
  const category = (request: Request) => {
    const target = new URL(request.url());
    if (target.origin !== origin) return "other";
    if (request.isNavigationRequest()) return "document";
    if (target.pathname === "/api/designs") return "designs";
    if (target.pathname === "/api/templates") return "templates";
    if (target.pathname.startsWith("/api/")) return "api";
    return "asset";
  };
  const failedRequest = (request: Request) => safe(() => mark("request failed", category(request)));
  const response = (reply: Response) => safe(() => {
    if (reply.status() >= 400) mark("HTTP failure", category(reply.request()));
  });
  const close = () => safe(() => mark("page closed"));
  const crash = () => safe(() => mark("page crashed"));
  const pageError = () => safe(() => mark("page error"));
  page.on("requestfailed", failedRequest).on("response", response)
    .on("close", close).on("crash", crash).on("pageerror", pageError);
  return {
    mark,
    async install(expected: string) {
      try {
        await page.exposeFunction("removeParametersSample", (kind: unknown, payload: unknown) => {
          if (!active) return false;
          if (kind !== "sample" && !(clicking && (kind === "pointerdown" || kind === "click"))) return true;
          const next = projectParametersSample(payload);
          rejected = !next;
          if (next && (!sample || next.captured >= sample.captured)) sample = next;
          if (kind === "pointerdown") pointerdown = true;
          if (kind === "click") click = true;
          return true;
        });
        await page.addInitScript(observeParameters, expected);
      } catch {
        mark("probe unavailable");
      }
    },
    beginClick() { clicking = true; mark("Parameters click started"); },
    finish(outcome: "returned" | "threw") {
      active = false;
      clearInterval(timer);
      safe(() => page.off("requestfailed", failedRequest).off("response", response)
        .off("close", close).off("crash", crash).off("pageerror", pageError));
      safe(() => {
        const ageMs = sample ? Date.now() - sample.captured : null;
        console.error("Remove Parameters trace " + JSON.stringify({
          outcome, precedingTeardown, events, trustedPointerdown: pointerdown, trustedClick: click,
          observation: ageMs === null || ageMs < 0 ? "missing" : ageMs > 500 ? "stale" : "recent",
          rejected, ageMs, sample, nodeTicks, maxNodeGapMs: Math.max(maxNodeGapMs, ms() - lastNodeTick),
        }));
      });
    },
  };
}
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

test("a late journal refusal preserves the clear and says what was written, and Save again finishes it with no second copy (E22)", async (t) => {
  const source: Design = { schema: SCHEMA, customer: "Synthetic", job: "Late journal refusal", item: "Coffee", version: "v1",
    qty: 1, template: "table.leg@1", params: { kind: "coffee", L: 48, H: 19 }, overrides: [] };
  const folder = path.join(data, "designs", source.customer, source.job);
  const file = path.join(folder, "Coffee v1.json"), next = path.join(folder, "Coffee v2.json");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(source));
  const recorded = await run(["record", "design", file, "--by", "QA", "--why", "Source"]);
  assert.equal(recorded.exit, 0, recorded.text);
  const journal = path.join(data, recordOf(data, `${source.customer} ${source.job}`));
  const prefix = fs.readFileSync(journal);
  const entry = designs().find((row) => row.saved && (row.design as Design).job === source.job)!;
  const { slot } = await draftScope(entry);
  const append = fs.appendFileSync;
  const fault = t.mock.method(fs, "appendFileSync", (...args: Parameters<typeof append>) => {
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
    await page.getByRole("alert").getByText(/Coffee v2 was written, but the job record was not\. Save again: that finishes the record and makes no second copy\./).waitFor();
    assert.equal(await page.getByRole("region", { name: "Unconfirmed Save" }).count(), 0, "what happened is known");
    assert.deepEqual(JSON.parse(fs.readFileSync(next, "utf8")).params, { kind: "coffee", L: 52 });
    assert.deepEqual(fs.readFileSync(journal), prefix);
    assert.deepEqual(await stored(page, slot), draft);
    assert.deepEqual(posts, ["/api/save/v2"]);
    fault.mock.restore();
    await save.click();
    await page.getByRole("status").getByText(/^Saved v2 as .*Coffee v2\.json, with who and why in the job record\./).waitFor();
    assert.deepEqual(fs.readdirSync(folder).sort(), ["Coffee v1.json", "Coffee v2.json"]);
    const added = fs.readFileSync(journal, "utf8").slice(prefix.toString().length).trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(added.map((e) => `${e.kind} ${e.version} ${e.why}`), ["design v2 Clear the override", "check v2 Built it and ran the house-rule checks"]);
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
    const journal = path.join(data, recordOf(data, `${source.customer} ${source.job}`));
    const prefix = fs.readFileSync(journal);
    const entry = designs().find((row) => row.saved && (row.design as Design).item === item)!;
    const { slot } = await draftScope(entry);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-removal-profile-"));
    const teardownStart = performance.now();
    const teardown = (step: string) => {
      if (!restored && L === 48) precedingTeardown.push({ step, ms: Math.round(performance.now() - teardownStart) });
    };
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
    const open = async (page: Page, name: string, traceFirstClick = false) => {
      page.setDefaultTimeout(10000);
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => { if (request.method() === "POST") posts.push(new URL(request.url()).pathname); });
      const origin = `http://127.0.0.1:${port}`;
      const trace = traceFirstClick ? parametersTrace(page, origin) : undefined;
      let outcome: "returned" | "threw" = "threw";
      try {
        if (trace) await trace.install(name);
        trace?.mark("navigation started");
        await page.goto(origin + "/");
        trace?.mark("navigation returned");
        trace?.mark("design selection started");
        await page.getByLabel("Design", { exact: true }).selectOption({ label: name });
        trace?.mark("design selection returned");
        trace?.beginClick();
        await page.locator("nav.tabs button", { hasText: /^Parameters/ }).click();
        outcome = "returned";
      } finally {
        trace?.finish(outcome);
      }
      return page;
    };
    const launch = async () => {
      context = await chromium.launchPersistentContext(profile, { ...browserOptions, viewport, reducedMotion: "reduce" });
      return open(context.pages()[0] ?? await context.newPage(), entry.name, !restored && L === 52);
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
        /** The draft is as it was, and the save nobody answered is kept beside it, and nothing else. */
        const besideAttempt = async () => {
          const { records, mirror } = await stored(page, slot);
          assert.deepEqual({ records: records.slice(0, 1), mirror }, work);
          assert.deepEqual(records.slice(1).map((r) => r.slot), ["unanswered:" + slot]);
        };
        await page.route(route, (r) => r.fulfill({ status: 200, json: {
          ok: true, from: "v1", version: "v2", design: { ...source, version: "v2", params: { ...source.params, L } },
          saved: `designs/Synthetic/${source.job}/${item} v2.json`, changes: [{ param: "L", from: 48, to: L }],
        } }));
        assert.equal((await submit()).status(), 200);
        await page.getByRole("region", { name: "Unconfirmed Save" }).waitFor();
        assert.deepEqual(posts, ["/api/save/v2"]);
        await besideAttempt();
        assert.deepEqual(fs.readdirSync(folder), [item + " v1.json"]);
        assert.deepEqual(fs.readFileSync(journal), prefix);
        const retry = page.waitForEvent("dialog");
        const click = save.click();
        const dialog = await retry;
        assert.match(dialog.message(), /duplicate version/);
        await dialog.dismiss();
        await click;
        assert.deepEqual(posts, ["/api/save/v2"]);
        await besideAttempt();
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

      teardown("persistent context close started");
      await context!.close();
      teardown("persistent context closed");
      context = undefined;
      teardown("server close started");
      await closeServer();
      teardown("server closed");
      server = await start(port);
      teardown("server restarted");
      const successor = designs().find((row) => row.saved === reply.saved)!;
      fresh = await browser.newContext({ viewport, reducedMotion: "reduce" });
      const reopened = await open(await fresh.newPage(), successor.name);
      await geometry(reopened, L, 18);
      assert.equal(await setting(reopened, "H").inputValue(), "");
      assert.equal(await setting(reopened, "L").inputValue(), String(L));
      assert.equal(await restore(reopened).count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      teardown("final cleanup started");
      listener.off("request", track);
      await context?.close();
      teardown("final persistent context cleanup returned");
      await fresh?.close();
      teardown("fresh context cleanup returned");
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
      teardown("profile removed");
    }
  });
}
