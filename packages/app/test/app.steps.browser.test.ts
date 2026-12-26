// WORKLIST D6: a design with a broken step opens; the timeline shows that step red with its reason, the step that waits on
// it, and a turned-off step struck through; the Checks list says so; the steps that build are still in the view.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { buildAround, buildDesign, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";
import { foldedBox } from "@gerarden-cad/core/sheet";
import { meshBox } from "@gerarden-cad/geom";
import { looseEnds } from "../../shop/test/dxf-read.ts";
import { readStep } from "../../brep/test/step-file.ts";
import type { SolidsAnswer } from "../../server/src/solids.ts";
import { recordOf } from "./job-record.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-steps-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

/** What the page asked the shop for, less the number it gave its question. */
function shopAsk(r: { request(): { postDataJSON(): unknown } }): object {
  const { ask, ...sent } = r.request().postDataJSON() as { ask: string };
  assert.match(ask, /^[0-9a-f-]{36}$/);
  return sent;
}

/** The fingerprint the list of designs gives with a saved version. */
const printOf = async (saved: string) => ((await (await fetch(`${url}api/designs`)).json()) as { saved?: string; print?: string }[]).find((d) => d.saved === saved)!.print;

test("Shop warns only after a finalized run's output append fails", { timeout: 240000 }, async (t) => {
  const customer = "Synthetic", job = "Recording Control", item = "Recorded Plate", by = "QA 212";
  const jobName = `${customer} ${job}`, out = path.join(data, "shop");
  const final = (n: number) => path.join(out, `${jobName} - Run ${n}`);
  const display = (n: number) => `shop/${jobName} - Run ${n}`;
  const hash = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
  const inventory = (dir: string) => Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile()).map((e) => {
      const full = path.join(e.parentPath, e.name), bytes = fs.readFileSync(full);
      return [path.relative(dir, full).split(path.sep).join("/"), { bytes: bytes.length, sha256: hash(bytes) }];
    }));
  const plate = { kind: "plate", name: "Plate", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 };
  const v1 = { schema: SCHEMA, customer, job, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [plate] };
  const oldSaved = "designs/Recording Control.json";
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  fs.writeFileSync(path.join(data, oldSaved), JSON.stringify(v1));
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  t.after(() => page.close());
  await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await page.goto(url);
  const panel = page.getByRole("region", { name: "Shop files" });
  async function open(version: string) {
    await page.getByLabel("Design").selectOption({ label: `${customer}: ${item} ${version} (saved)` });
    await page.getByRole("button", { name: "Make shop files" }).click();
    await panel.getByLabel("Your name").fill(by);
  }
  async function run(why: string) {
    await panel.getByLabel("Why").fill(why);
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/api/shop", { timeout: 120000 }),
      panel.getByRole("button", { name: "Make them" }).click(),
    ]);
    return { status: res.status(), body: await res.json() };
  }
  await open("v1");
  const first = await run("Ordinary run");
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.dir, display(1));
  const firstFiles = inventory(final(1));
  assert.equal(Object.keys(firstFiles).length, 15);
  await panel.getByRole("region", { name: "Shop results" }).getByText(display(1), { exact: true }).waitFor();
  assert.equal(await panel.getByRole("alert").count(), 0);
  await panel.getByRole("button", { name: "Close" }).click();
  const save = await page.request.post(new URL("api/save", url).href, {
    data: { from: v1, drawn: [{ ...plate, w: 13 }], params: {}, by, why: "Widen the plate" },
  });
  assert.equal(save.status(), 200, await save.text());
  const { saved } = await save.json() as { saved: string };
  const original = [oldSaved, saved].map((file) => fs.readFileSync(path.join(data, file)));
  await page.reload();
  await open("v2");

  const log = path.join(data, recordOf(data, jobName));
  const proof = path.join(data, "recording-fault.json"), preload = path.join(data, "recording-fault.mjs");
  const tool = path.resolve(import.meta.dirname, "../../../tools/shop-files.ts");
  fs.writeFileSync(preload, `
    import assert from "node:assert/strict";
    import fs from "node:fs";
    import path from "node:path";
    import { createHash } from "node:crypto";
    const expected = ${JSON.stringify({ tool, source: path.join(data, saved), data, out, log, by, jobName, item, final: final(2), proof })};
    const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
    const why = arg("--why");
    if (process.argv[2] && path.resolve(process.argv[1]) === expected.tool &&
        path.basename(process.argv[2]) === path.basename(expected.source) && fs.readFileSync(process.argv[2], "utf8") === fs.readFileSync(expected.source, "utf8") && process.env.IVALDI_DATA === expected.data &&
        arg("--out") === expected.out && arg("--drawn") === expected.by &&
        ["Before final placement", "Output append fails"].includes(why)) {
      const rename = fs.renameSync, append = fs.appendFileSync;
      let moved = false;
      fs.renameSync = function(from, to) {
        const result = rename.apply(this, arguments);
        if (to === expected.final && path.dirname(from) === expected.out &&
            path.basename(from).startsWith(expected.jobName + " - partial ")) {
          assert.equal(fs.existsSync(from), false);
          assert.equal(fs.realpathSync(to), path.join(fs.realpathSync(expected.out), path.basename(expected.final)));
          moved = true;
        }
        return result;
      };
      fs.appendFileSync = function(file, line, opts) {
        if (file === expected.log && opts?.flag === "a") {
          const entry = JSON.parse(line);
          if (entry.job === expected.jobName && entry.item === expected.item && entry.version === "v2" && entry.by === expected.by) {
            if (why === "Before final placement" && entry.kind === "check") {
              assert.equal(moved, false);
              assert.equal(fs.existsSync(expected.final), false);
              throw new Error("ITEM212_TEST_EXCEPTION_CHECK_APPEND");
            }
            if (why === "Output append fails" && entry.kind === "output" && entry.why === why) {
              assert.equal(moved, true);
              assert.equal(entry.data.files.length, 15);
              for (const f of entry.data.files) {
                const bytes = fs.readFileSync(path.join(expected.final, f.name));
                assert.deepEqual([bytes.length, createHash("sha256").update(bytes).digest("hex")], [f.bytes, f.sha256]);
              }
              fs.writeFileSync(expected.proof, line, { flag: "wx" });
              throw new Error("ITEM212_TEST_EXCEPTION_OUTPUT_APPEND");
            }
          }
        }
        return append.apply(this, arguments);
      };
    }
  `);
  const opts = process.env.NODE_OPTIONS;
  process.env.NODE_OPTIONS = `${opts ?? ""} --import=${pathToFileURL(preload).href}`.trim();
  t.after(() => { if (opts === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = opts; });

  const prefix = fs.readFileSync(log, "utf8");
  const early = await run("Before final placement");
  assert.equal(early.status, 500);
  assert.deepEqual(Object.keys(early.body).sort(), ["ok", "refusal"]);
  await panel.getByRole("alert").filter({ hasText: /^Not made:/ }).waitFor();
  assert.deepEqual(fs.readdirSync(out), [path.basename(final(1))]);
  assert.ok(fs.readFileSync(log, "utf8") === prefix, "the early failure leaves the journal bytes intact");
  const late = await run("Output append fails");
  assert.equal(late.status, 500);
  const pending = JSON.parse(fs.readFileSync(proof, "utf8"));
  const kept = inventory(final(2));
  assert.equal(Object.keys(kept).length, 15);
  assert.deepEqual(fs.readdirSync(out).sort(), [path.basename(final(1)), path.basename(final(2))]);
  const afterFailure = fs.readFileSync(log, "utf8");
  assert.ok(afterFailure.startsWith(prefix));
  const check = JSON.parse(afterFailure.slice(prefix.length));
  assert.deepEqual([check.kind, check.version, check.by], ["check", "v2", by]);
  assert.equal(check.data.failed.length, 0);
  assert.equal(pending.prev, hash(afterFailure.trimEnd().split("\n").at(-1)!));
  assert.deepEqual(late.body, { ok: false, recordingFailedIn: display(2) });
  const alert = panel.getByRole("alert");
  await alert.getByText(display(2), { exact: true }).waitFor();
  assert.equal(await alert.innerText(), `Shop files were written to ${display(2)}. The job history entry could not be confirmed. Retrying creates a new run.`);
  assert.equal(await panel.getByRole("region", { name: "Shop results" }).count(), 0);
  assert.equal(await panel.locator("a, [download]").count(), 0);

  const retry = await run("Retry output");
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.dir, display(3));
  assert.deepEqual(fs.readdirSync(out).filter((name) => name.startsWith(jobName)).sort(),
    [1, 2, 3].map((n) => path.basename(final(n))));
  await panel.getByRole("region", { name: "Shop results" }).getByText(display(3), { exact: true }).waitFor();
  assert.equal(await alert.count(), 0);
  assert.deepEqual(inventory(final(1)), firstFiles);
  assert.deepEqual(inventory(final(2)), kept);
  assert.deepEqual([oldSaved, saved].map((file) => fs.readFileSync(path.join(data, file))), original);
  const afterRetry = fs.readFileSync(log, "utf8");
  assert.ok(afterRetry.startsWith(afterFailure));
  const lines = afterRetry.trimEnd().split("\n");
  const entries = lines.map((line) => JSON.parse(line));
  for (let i = 1; i < lines.length; i++) assert.equal(entries[i].prev, hash(lines[i - 1]!));
  const [retryCheck, output] = afterRetry.slice(afterFailure.length).trimEnd().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual([retryCheck.kind, output.kind, output.version, output.by, output.why], ["check", "output", "v2", by, "Retry output"]);
  assert.equal(output.data.sha256, pending.data.sha256);
  assert.equal(output.data.sha256, retryCheck.data.sha256);
  assert.deepEqual(Object.fromEntries(output.data.files.map(({ name, bytes, sha256 }: { name: string; bytes: number; sha256: string }) =>
    [name, { bytes, sha256 }])), inventory(final(3)));
});

test("flange revisions with the same part ID cannot bleed across designs or an in-flight Save", async (t) => {
  const source = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const [base, lower, upper] = source.drawn;
  const make = (item: string, span: number) => ({
    ...source, item, drawn: [{ ...base, w: "span" }, lower, upper], sizes: [{ name: "span", value: span }],
  });
  const a = make("Flange Alpha", 13), b = make("Flange Beta", 17);
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const originals = [a, b].map((design) => {
    const file = path.join(folder, `${design.item}.json`);
    const bytes = Buffer.from(JSON.stringify(design));
    fs.writeFileSync(file, bytes);
    return { file, bytes };
  });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const problems: string[] = [];
  try {
    await page.addInitScript(() => {
      localStorage.setItem("ivaldi.explodeUsed", "yes");
      const send = Worker.prototype.postMessage;
      let release: (() => void) | undefined;
      let held = false;
      Worker.prototype.postMessage = function (...args: [message: { design?: { item?: string; version?: string } }, options?: Transferable[] | StructuredSerializeOptions]) {
        if (!held && args[0]?.design?.item === "Flange Beta" && args[0].design.version === "v2") {
          held = true;
          release = () => Reflect.apply(send, this, args);
          document.documentElement.dataset.betaHeld = "yes";
          return;
        }
        Reflect.apply(send, this, args);
      };
      window.addEventListener("release-beta-model", () => release?.(), { once: true });
    });
    const down = [b.drawn[0], { ...lower, way: "down" }, upper];
    const edited = await page.request.post(new URL("api/save", url).href, {
      data: { from: b, params: {}, drawn: down, by: "Test", why: "Reverse the lower bend" },
    });
    assert.equal(edited.status(), 200);
    const b2 = await edited.json();
    assert.equal(b2.design.version, "v2");
    assert.deepEqual(b2.design.drawn, down);
    const b2Path = path.join(data, b2.saved);
    const b2Bytes = fs.readFileSync(b2Path);
    const beforeRefusal = fs.readdirSync(folder, { recursive: true }).sort();

    const picker = page.getByLabel("Design");
    const compare = page.getByRole("button", { name: "Compare flat", exact: true });
    const checks = page.getByRole("tab", { name: /^Checks/ });
    const flat = page.getByRole("region", { name: "Developed flat" });
    const widthBox = page.getByLabel("Value of span");
    const responseFor = (item: string, width: number, version?: string) => page.waitForResponse((response) => {
      if (!response.ok() || !response.url().endsWith("/api/solids")) return false;
      const { design } = response.request().postDataJSON();
      return design.item === item && (!version || design.version === version) &&
        design.sizes.some(({ value }: { value: number }) => value === width);
    });
    const check = async (response: Awaited<ReturnType<typeof responseFor>>, width: number, way: "up" | "down") => {
      const { solids } = await response.json() as SolidsAnswer;
      assert.equal(solids.length, 1);
      const folded = solids[0]!;
      assert.equal(folded.mesh.id, "d1");
      assert.deepEqual(meshBox(folded.mesh).map((n) => +n.toFixed(4) + 0),
        way === "up" ? [0, width, -1.4402, 0.0598, 0, 6] : [0, width, 0, 1.5, 0, 6]);
      await flat.getByRole("img", { name: new RegExp(`Base, ${width} × 7.392 in`) }).waitFor();
      await flat.getByText(`Lower bend · ${way} 90°`, { exact: true }).waitFor();
      assert.equal(await flat.locator("[data-bend]").count(), 1);
      await page.locator('.timeline [data-step="Lower bend"]').filter({ hasText: `· ${way} 90°` }).waitFor();
      t.diagnostic(JSON.stringify({ item: response.request().postDataJSON().design.item, width, way, box: folded.box }));
    };
    await page.goto(url);
    let reply = responseFor(a.item, 13);
    await picker.selectOption({ label: "Synthetic fixture: Flange Alpha v1 (saved)" });
    await compare.press("Enter");
    await check(await reply, 13, "up");
    await checks.press("Enter");
    await page.locator(".checks").getByText(/overall 13 x 1-1\/2 x 6/).waitFor();
    assert.equal(await page.locator(".view").getAttribute("data-shown"), "1");

    reply = responseFor(b.item, 17, "v2");
    await picker.selectOption({ label: "Synthetic fixture: Flange Beta v2 (saved)" });
    await page.locator("html[data-beta-held=yes]").waitFor();
    if (await page.locator(".view").getAttribute("data-shown") !== "0") problems.push("Alpha mesh remained visible while Beta was loading");
    if (await page.locator(".checks").getByText(/overall 13 x 1-1\/2 x 6/).count()) problems.push("Alpha check dimensions remained visible while Beta was loading");
    assert.equal(await flat.getByRole("img").count(), 0);
    await page.evaluate(() => window.dispatchEvent(new Event("release-beta-model")));
    await check(await reply, 17, "down");

    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const reverse = page.getByRole("button", { name: "Reverse Lower bend", exact: true });
    const reversedOnly = responseFor(b.item, 17);
    await reverse.press("Enter");
    await check(await reversedOnly, 17, "up");
    await page.getByText("1 change", { exact: true }).waitFor();
    const undoReverse = responseFor(b.item, 17);
    await page.getByRole("button", { name: "Undo changes", exact: true }).press("Enter");
    await check(await undoReverse, 17, "down");

    const changeWidth = async () => {
      const next = responseFor(b.item, 18);
      await widthBox.fill("18");
      await widthBox.press("Tab");
      await check(await next, 18, "down");
    };
    await changeWidth();
    const undo = responseFor(b.item, 17);
    await page.getByRole("button", { name: "Undo changes", exact: true }).press("Enter");
    await check(await undo, 17, "down");
    assert.equal(await widthBox.inputValue(), "17");
    await changeWidth();
    const reversed = responseFor(b.item, 18);
    await reverse.press("Enter");
    await check(await reversed, 18, "up");
    await page.getByLabel("Your name").fill("Test");
    await page.getByLabel("Why").fill("Widen the reversed flange");

    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => { releaseSave = resolve; });
    await page.route("**/api/save", async (route) => {
      await saveGate;
      await route.fulfill({ status: 400, json: { ok: false, refusal: "Synthetic refusal before writing." } });
    }, { times: 1 });
    const refused = page.waitForResponse((response) => response.url().endsWith("/api/save"));
    try {
      await page.getByRole("button", { name: "Save as next version" }).press("Enter");
      await page.getByRole("button", { name: "Saving", exact: true }).waitFor();
      if (await picker.isEnabled()) {
        page.once("dialog", (dialog) => dialog.accept());
        await picker.selectOption({ label: "Synthetic fixture: Flange Alpha v1 (saved)" });
      }
      const active = await picker.locator("option:checked").textContent();
      if (!active?.includes("Flange Beta v2")) problems.push("The editor switched to Alpha while Beta Save was pending");
    } finally {
      releaseSave();
    }
    const rejection = await refused;
    assert.equal(rejection.status(), 400);
    assert.equal(rejection.request().postDataJSON().from.item, b.item);
    await page.getByRole("alert").and(page.getByText("Save refused. Synthetic refusal before writing.", { exact: true })).waitFor();
    assert.equal(await picker.isEnabled(), true);
    assert.match((await picker.locator("option:checked").textContent())!, /Flange Beta v2/);
    assert.equal(await widthBox.inputValue(), "18");
    await flat.getByRole("img", { name: /Base, 18 × 7.392 in/ }).waitFor();
    await flat.getByText("Lower bend · up 90°", { exact: true }).waitFor();
    assert.equal(await page.locator(".view").getAttribute("data-shown"), "1");
    assert.deepEqual(fs.readdirSync(folder, { recursive: true }).sort(), beforeRefusal);
    const current = await page.request.get(new URL("api/designs", url).href);
    assert.ok(current.ok());
    const revisions = ((await current.json()) as { design: Design }[]).map(({ design }) => design);
    assert.deepEqual(revisions.filter(({ item }) => item === b.item).map(({ version }) => version).sort(), ["v1", "v2"]);
    for (const { file, bytes } of originals) assert.deepEqual(fs.readFileSync(file), bytes);
    assert.deepEqual(fs.readFileSync(b2Path), b2Bytes);

    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/save")),
      page.getByRole("button", { name: "Save as next version" }).press("Enter"),
    ]);
    assert.equal(response.status(), 200);
    assert.equal(response.request().postDataJSON().from.item, b.item);
    const v3 = await response.json();
    assert.equal(v3.design.item, b.item);
    assert.equal(v3.design.version, "v3");
    assert.deepEqual(v3.design.drawn, b.drawn);
    assert.deepEqual(v3.design.sizes, [{ name: "span", value: 18 }]);
    const checked = await page.request.get(new URL("api/designs", url).href);
    assert.ok(checked.ok());
    const afterRetry = (await checked.json()) as { design: Design }[];
    assert.deepEqual(afterRetry.filter(({ design }) => design.item === b.item).map(({ design }) => design.version).sort(), ["v1", "v2", "v3"]);
    t.diagnostic("Beta Save refused with HTTP 400 and no new files. Retry saved Beta v3 with HTTP 200.");
    await picker.locator("option:checked").filter({ hasText: "Flange Beta v3" }).waitFor({ state: "attached" });
    await flat.getByRole("img", { name: /Base, 18 × 7.392 in/ }).waitFor();
    await page.close();

    const reopened = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await reopened.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await reopened.goto(url);
      const catalogue = reopened.getByLabel("Design");
      assert.equal(await catalogue.locator("option").filter({ hasText: /Flange Alpha v[23]/ }).count(), 0);
      const current = reopened.waitForResponse((r) => r.ok() && r.url().endsWith("/api/solids") &&
        r.request().postDataJSON().design.item === b.item);
      await catalogue.selectOption({ label: "Synthetic fixture: Flange Beta v3 (saved)" });
      await reopened.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
      await current;
      await reopened.getByRole("img", { name: /Base, 18 × 7.392 in/ }).waitFor();
      await reopened.getByText("Lower bend · up 90°", { exact: true }).waitFor();
    } finally {
      await reopened.close();
    }
    for (const { file, bytes } of originals) assert.deepEqual(fs.readFileSync(file), bytes);
    assert.deepEqual(fs.readFileSync(b2Path), b2Bytes);
    assert.deepEqual(problems, []);
  } finally {
    await page.close();
  }
});

test("an unsaved Reverse restores only its design after a same-origin server restart and can be discarded", async (t) => {
  const source = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const [base, lower, upper] = source.drawn;
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const originals = [["Rescue Alpha", 12], ["Rescue Beta", 16]].map(([item, width]) => {
    const file = path.join(folder, `${item}.json`);
    const bytes = Buffer.from(JSON.stringify({ ...source, item, drawn: [{ ...base, w: width }, lower, upper] }));
    fs.writeFileSync(file, bytes);
    return { file, bytes };
  });
  const beforeRecovery = fs.readdirSync(folder, { recursive: true }).sort();
  const serverUrl = new URL("../../server/src/server.ts", import.meta.url).href;
  let port = 0;
  const withProcess = async (run: (origin: string, pid: number) => Promise<void>) => {
    const child = spawn(process.execPath, [...process.execArgv, "--input-type=module", "--eval", `
      const { start } = await import(${JSON.stringify(serverUrl)});
      const web = await start(${port});
      process.send(web.address().port);
      process.once("message", () => web.close(() => process.disconnect()));
    `], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
    const exited = once(child, "exit");
    try {
      const address = await Promise.race([once(child, "message").then(([p]) => Number(p)),
        exited.then(([code]) => { throw new Error(`Recovery server exited before listening (${code})`); })]);
      if (port) assert.equal(address, port);
      port = address;
      assert.ok(child.pid);
      await run(`http://127.0.0.1:${port}/`, child.pid);
    } finally {
      if (child.connected) child.send("stop");
      assert.equal((await exited)[0], 0);
    }
  };
  const choose = async (page: Page, name: "Alpha" | "Beta") => {
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: Rescue ${name} v1 (saved)` });
  };
  const shape = async (page: Page, width: number, way: "up" | "down") => {
    await page.getByRole("img", { name: `Developed flat of Base, ${width} × 7.392 in`, exact: true }).waitFor();
    await page.getByText(`Lower bend · ${way} 90°`, { exact: true }).waitFor();
    await page.locator('.timeline [data-step="Lower bend"][title*="Folded preview."]')
      .filter({ hasText: `· ${way} 90°` }).waitFor();
  };
  const compare = (page: Page) => page.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
  const keys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("ivaldi.rescue.") && JSON.parse(localStorage.getItem(key)!).bytes !== null).sort());
  let initialPid = 0;
  let savedStorage: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
  await withProcess(async (origin, pid) => {
    initialPid = pid;
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await page.goto(origin);
      await choose(page, "Beta");
      await compare(page);
      await shape(page, 16, "up");
      await page.getByRole("button", { name: "Reverse Lower bend", exact: true }).press("Enter");
      await shape(page, 16, "down");
      await page.waitForFunction(() => Object.keys(localStorage).some((key) => key.startsWith("ivaldi.rescue.") &&
        key.includes("Rescue Beta") && JSON.parse(localStorage.getItem(key)!).bytes?.includes('"way":"down"')));
      assert.equal((await keys(page)).length, 1);
      await page.close({ runBeforeUnload: false });
      const storage = await context.storageState();
      savedStorage = { cookies: [], origins: storage.origins.filter((entry) => entry.origin === new URL(origin).origin) };
      assert.equal(savedStorage.origins.length, 1);
    } finally {
      await context.close();
    }
  });

  await withProcess(async (origin, pid) => {
    assert.notEqual(pid, initialPid);
    assert.ok(savedStorage);
    for (const action of ["Restore", "Discard"] as const) {
      const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, storageState: savedStorage });
      try {
        const page = await context.newPage();
        await page.goto(origin);
        await choose(page, "Alpha");
        await compare(page);
        await shape(page, 12, "up");
        assert.equal(await page.getByRole("button", { name: "Restore", exact: true }).count(), 0);
        await choose(page, "Beta");
        await shape(page, 16, "up");
        if (action === "Restore") {
          const folded = page.waitForResponse((response) => {
            if (!response.ok() || !response.url().endsWith("/api/solids")) return false;
            const { design } = response.request().postDataJSON();
            return design.item === "Rescue Beta" && design.drawn.some(({ kind, way }: { kind: string; way?: string }) =>
              kind === "flange" && way === "down");
          });
          await page.getByRole("button", { name: "Restore", exact: true }).press("Enter");
          const { solids } = await (await folded).json() as SolidsAnswer;
          assert.deepEqual(solids.map(({ mesh }) => [mesh.id, meshBox(mesh).map((n) => +n.toFixed(4) + 0)]),
            [["d1", [0, 16, 0, 1.5, 0, 6]]]);
        } else {
          await page.getByRole("button", { name: "Discard", exact: true }).press("Enter");
        }
        await shape(page, 16, action === "Restore" ? "down" : "up");
        if (action === "Discard") {
          await page.waitForFunction(() => !Object.keys(localStorage).some((key) => key.startsWith("ivaldi.rescue.") && JSON.parse(localStorage.getItem(key)!).bytes !== null));
          assert.deepEqual(await keys(page), []);
          await page.reload();
          await choose(page, "Beta");
          await compare(page);
          await shape(page, 16, "up");
          assert.equal(await page.getByRole("button", { name: "Restore", exact: true }).count(), 0);
        }
      } finally {
        await context.close();
      }
    }
    t.diagnostic(JSON.stringify({ beforePid: initialPid, afterPid: pid, origin, restored: "Beta, 16 in, Lower down", discarded: "Beta, 16 in, Lower up", alpha: "12 in, Lower up" }));
  });
  assert.deepEqual(fs.readdirSync(folder, { recursive: true }).sort(), beforeRecovery);
  for (const { file, bytes } of originals) assert.deepEqual(fs.readFileSync(file), bytes);
});

test("a single flanged plate distinguishes the stock envelope from its folded and flat previews", async (t) => {
  const source = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const [base, ...bends] = source.drawn;
  const item = "Flat comparison control";
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${item}.json`);
  const bytes = Buffer.from(JSON.stringify({
    ...source, item, drawn: [{ ...base, w: "span" }, ...bends], sizes: [{ name: "span", value: 12 }],
  }));
  fs.writeFileSync(file, bytes);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  let reopened: Page | undefined;
  try {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(url);
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} v1 (saved)` });
    const checks = page.getByRole("tab", { name: /^Checks/ });
    const table = page.locator("table.checks");
    const panel = page.getByRole("region", { name: "Developed flat" });
    const noFailures = async () => {
      await table.getByRole("row").filter({ hasText: /4\.3 Nothing floats/ }).waitFor();
      assert.equal(await table.locator("tr.fail, tr.skip").count(), 0);
    };
    const show = async (width: number) => {
      await panel.getByRole("img", { name: new RegExp(`Base, ${width} × 7.392 in`) }).waitFor();
      await panel.getByText(/published numbers, not calibrated/).waitFor();
      await noFailures();
    };
    await page.locator('.timeline [data-step="Upper bend"][data-state="off"]').waitFor();
    await checks.press("Enter");
    await noFailures();
    await page.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
    await show(12);
    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const span = page.getByLabel("Value of span");
    const folded = page.waitForResponse((response) => response.url().endsWith("/api/solids") &&
      response.request().postDataJSON().design.sizes?.some(({ value }: { value: number }) => value === 13));
    await span.fill("13");
    await span.press("Tab");
    const reply = await folded;
    assert.ok(reply.ok());
    const { solids } = await reply.json() as SolidsAnswer;
    const mesh = solids.find(({ name }) => name === "Base")?.mesh;
    assert.ok(mesh);
    const bounds = meshBox(mesh).map((value) => +value.toFixed(4) + 0);
    assert.deepEqual(bounds, [0, 13, -1.4402, 0.0598, 0, 6]);
    await checks.press("Enter");
    await show(13);
    const r83 = table.getByRole("row").filter({ hasText: /R83 Z up, base at Z = 0/ });
    await r83.getByText(/overall 13 x 1-1\/2 x 6/).waitFor();
    await r83.getByText(/those bounds are the folded shape/).waitFor();
    assert.match(await r83.innerText(), /PASS/);
    t.diagnostic(JSON.stringify({ bounds, r83: await r83.innerText() }));

    if (process.env.IVALDI_R83_EVIDENCE) {
      await page.getByRole("button", { name: "Fit", exact: true }).press("Enter");
      await page.screenshot({ path: path.join(process.env.IVALDI_R83_EVIDENCE, "item183-clarified-1440x900.png") });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await show(13);
    if (process.env.IVALDI_R83_EVIDENCE) {
      await r83.evaluate((row) => row.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: path.join(process.env.IVALDI_R83_EVIDENCE, "item183-clarified-390x844.png") });
    }
    assert.deepEqual(fs.readFileSync(file), bytes);

    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    await page.getByLabel("Your name").fill("Test");
    await page.getByLabel("Why").fill("Verify the saved flange sizes");
    const [save] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith("/api/save")),
      page.getByRole("button", { name: "Save as next version" }).press("Enter"),
    ]);
    assert.equal(save.status(), 200);
    const saved = await save.json();
    assert.equal(saved.version, "v2");
    assert.equal(saved.check.result, "pass");
    assert.deepEqual(saved.design.drawn, [{ ...base, w: "span" }, ...bends]);
    assert.deepEqual(saved.design.sizes, [{ name: "span", value: 13 }]);
    await page.close();

    reopened = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    await reopened.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await reopened.goto(url);
    await reopened.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} v2 (saved)` });
    await reopened.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
    await reopened.getByRole("img", { name: /Developed flat of Base, 13 × 7.392 in/ }).waitFor();
    await reopened.locator('.timeline [data-step="Upper bend"][data-state="off"]').waitFor();
    assert.deepEqual(fs.readFileSync(file), bytes);
  } finally {
    await page.close();
    await reopened?.close();
  }
});

test("compare flat follows the current folded part on laptop and narrow screens", async (t) => {
  const design = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const item = "Flat comparison";
  const base = design.drawn[0];
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${item}.json`);
  const bytes = Buffer.from(JSON.stringify({
    ...design, item, sizes: [{ name: "span", value: 12 }],
    drawn: [{ ...base, w: "span" }, ...design.drawn.slice(1), { ...base, name: "Plain", at: [0, 10, 0] }],
  }));
  fs.writeFileSync(file, bytes);
  const snapshot = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .map((entry) => path.join(entry.parentPath, entry.name)).sort()
    .map((entry) => [entry, fs.statSync(entry).isFile() ? fs.readFileSync(entry) : null]);
  const before = snapshot();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(url);
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} v1 (saved)` });
    const toggle = page.getByRole("button", { name: "Compare flat", exact: true });
    const panel = page.getByRole("region", { name: "Developed flat" });
    const diagram = panel.getByRole("img");
    const canvas = page.locator(".view canvas").first();
    const show = async (w: number) => {
      await diagram.and(panel.getByRole("img", { name: new RegExp(`Base, ${w} × 7.392 in`) })).waitFor();
      const viewBox = (await diagram.getAttribute("viewBox"))!.split(" ").map(Number);
      assert.equal(viewBox[2], w);
      assert.ok(Math.abs(viewBox[3]! - 7.392307068) < 1e-9);
      const bends = diagram.locator("[data-bend]");
      assert.equal(await bends.count(), 1);
      assert.equal(await bends.getAttribute("data-bend"), "bottom");
      assert.equal(await bends.getAttribute("x2"), String(w));
      assert.match(await panel.innerText(), /Lower bend · up 90°/);
      assert.match(await panel.innerText(), /not calibrated/);
      assert.doesNotMatch(await panel.innerText(), /Upper bend/);
      return viewBox;
    };
    await toggle.press("Enter");
    await show(12);
    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const span = page.getByLabel("Value of span");
    await span.fill("0");
    await span.press("Tab");
    await panel.getByText(/comparison unavailable/).waitFor();
    assert.equal(await diagram.count(), 0);
    await span.fill("13");
    await span.press("Tab");
    t.diagnostic(JSON.stringify({ developedViewBox: await show(13) }));

    const shot = async (name: string) => {
      if (process.env.IVALDI_FLAT_EVIDENCE) await page.screenshot({
        path: path.join(process.env.IVALDI_FLAT_EVIDENCE, `item181-${name}.png`),
      });
    };
    await page.getByRole("button", { name: "Fit", exact: true }).press("Enter");
    const foldedBox = await canvas.boundingBox(), panelBox = await panel.boundingBox();
    assert.ok(foldedBox && panelBox && foldedBox.x + foldedBox.width <= panelBox.x + 1);
    await shot("laptop-1440x900");

    const rollback = page.getByLabel("Roll back to");
    await rollback.selectOption({ label: "step 1: Base" });
    await panel.getByText(/comparison unavailable/).waitFor();
    assert.equal(await diagram.count(), 0);
    await rollback.selectOption({ label: "every step" });
    await show(13);

    await page.getByRole("tab", { name: /^Checks/ }).press("Enter");
    const r83 = page.locator("table.checks").getByRole("row").filter({ hasText: /R83 Z up, base at Z = 0/ });
    await r83.getByText(/overall 13 x 11-1\/2 x 6/).waitFor();
    await r83.getByText(/overall rule-check bounds in rounded inch fractions/).waitFor();
    assert.match(await r83.innerText(), /For flanged plates, those bounds are the folded shape/);
    const disconnected = page.locator("table.checks tr.fail").filter({ hasText: /4\.3 Nothing floats/ });
    await disconnected.waitFor();
    assert.match(await disconnected.innerText(), /2 connected groups, 0 joints/);
    assert.equal(await disconnected.locator(".parts").innerText(), "Plain 12 x 6");
    const tree = page.getByRole("tree", { name: "Parts tree" });
    const expand = tree.getByRole("button", { name: "Open Drawn", exact: true });
    if (await expand.count()) await expand.press("Enter");
    await tree.locator("button.name").filter({ hasText: /^Plain/ }).press("Enter");
    await panel.getByText(/comparison unavailable/).waitFor();
    await tree.locator("button.name").filter({ hasText: /^Base/ }).press("Enter");
    await show(13);

    await page.setViewportSize({ width: 390, height: 844 });
    await canvas.waitFor({ state: "hidden" });
    await show(13);
    const narrowPanel = await panel.boundingBox();
    const note = await panel.getByText(/published numbers, not calibrated/).boundingBox();
    assert.ok(narrowPanel && note && note.y + note.height <= narrowPanel.y + narrowPanel.height);
    await shot("narrow-390x844");
    await page.getByRole("button", { name: "Folded", exact: true }).press("Enter");
    await canvas.waitFor({ state: "visible" });
    await panel.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Developed flat", exact: true }).press("Enter");
    await show(13);
    await toggle.press("Enter");
    await panel.waitFor({ state: "hidden" });
    await canvas.waitFor({ state: "visible" });
    assert.deepEqual(snapshot(), before);
  } finally {
    await page.close();
  }
});

test("the editor previews folded flange geometry for the current timeline revision", async (t) => {
  const fixture = fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url));
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, "Folded preview.json");
  const design = { ...JSON.parse(fixture.toString("utf8")), item: "Folded preview" };
  const bytes = Buffer.from(JSON.stringify(design));
  fs.writeFileSync(file, bytes);
  const withLowerBend = (item: string, patch: Record<string, number>) => ({
    ...design, item, drawn: [design.drawn[0], { ...design.drawn[1], ...patch }, design.drawn[2]],
  });
  const partial = withLowerBend("Partial bend", { from: 1 });
  fs.writeFileSync(path.join(folder, "Partial bend.json"), JSON.stringify(partial));
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(url);
    const reply = (item = design.item) => page.waitForResponse((response) => response.url().endsWith("/api/solids")
      && response.request().postDataJSON().design.item === item);
    const first = reply();
    await page.getByLabel("Design").selectOption({ label: "Synthetic fixture: Folded preview v1 (saved)" });
    const lower = page.locator('.timeline [data-step="Lower bend"]');
    await page.locator('.timeline [data-step="Upper bend"][data-state="off"]').waitFor();
    const canvas = page.locator(".view canvas").first();
    const folded = () => lower.and(page.locator('[title*="Folded preview."][title*="not calibrated"]')).waitFor();
    const measure = async (pending: ReturnType<typeof reply>, width: number) => {
      const response = await pending;
      assert.ok(response.ok());
      const { solids } = await response.json() as SolidsAnswer;
      assert.equal(solids.length, 1);
      const { name, mesh } = solids[0]!;
      assert.equal(name, "Base");
      assert.equal(mesh.id, "d1");
      const box = meshBox(mesh).map((n) => Number(n.toFixed(4)) + 0);
      assert.deepEqual(box, [0, width, -1.4402, 0.0598, 0, 6]);
      assert.deepEqual(solids[0]!.box, meshBox(mesh));
      const end: [number, number][] = [];
      for (let i = 0; i < mesh.positions.length; i += 3) {
        if (mesh.positions[i + 1]! < -1) end.push([mesh.positions[i]!, mesh.positions[i + 2]!]);
      }
      assert.deepEqual([...new Set(end.map(([x]) => x))].sort((a, b) => a - b), [0, width]);
      assert.ok(end.every(([, z]) => Math.abs(z) <= 0.0600), "only the lower edge has the projecting flange");
      assert.ok(mesh.indices.length > 36, "the folded surface has more faces than a box");
      t.diagnostic(JSON.stringify({ width, box, triangles: mesh.indices.length / 3 }));
      await folded();
    };
    await measure(first, 12);
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    const shot = (label: string) => canvas.screenshot(process.env.IVALDI_FOLD_EVIDENCE
      ? { path: path.join(process.env.IVALDI_FOLD_EVIDENCE, `item180-${label}.png`) } : {});
    const folded12 = await shot("folded-12");
    const rollback = page.getByLabel("Roll back to");
    await rollback.selectOption({ label: "step 1: Base" });
    await lower.and(page.locator('[data-state="off"]')).waitFor();
    const flat = await shot("rolled-back");
    assert.notDeepEqual(flat, folded12);

    const restored = reply();
    await rollback.selectOption({ label: "every step" });
    await measure(restored, 12);
    const rebuilt = reply();
    await page.locator('.timeline [data-step="Base"]').press("Enter");
    await page.getByLabel("Width", { exact: true }).fill("13");
    await page.getByLabel("Width", { exact: true }).press("Enter");
    await page.getByRole("button", { name: "Update the part" }).press("Enter");
    await measure(rebuilt, 13);
    assert.notDeepEqual(await shot("folded-13"), flat);
    assert.deepEqual(fs.readFileSync(file), bytes);

    await page.getByRole("button", { name: "Undo changes", exact: true }).press("Enter");
    const partialReply = reply(partial.item);
    await page.getByLabel("Design").selectOption({ label: "Synthetic fixture: Partial bend v1 (saved)" });
    const noFold = await partialReply;
    assert.ok(noFold.ok());
    assert.deepEqual((await noFold.json() as SolidsAnswer).solids, []);
    await lower.and(page.locator('[data-state="built"][title*="inspect the part before the bend"]')).filter({ hasText: "· up 90°" }).waitFor();
    await shot("unsupported");

    const invalid = withLowerBend("Invalid bend", { angle: 0 });
    await page.locator("input[type=file]").setInputFiles({
      name: "Invalid bend.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(invalid)),
    });
    await lower.and(page.locator('[data-state="broken"][title*="angle must be"]')).waitFor();
    assert.equal(await lower.and(page.locator('[title*="Folded preview."]')).count(), 0);
  } finally {
    await page.close();
  }
});

test("broken, waiting and turned-off steps show on the timeline and in the checks; the rest still builds", async () => {
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
  const bad = { ...T.newSketch("Bad sketch", "front", [0, 0, 0]), points: { p1: [0, 0] }, items: { l1: { line: ["p1", "p9"] } } };
  const drawn = [bad, { kind: "plate", name: "Foot", stock: "sheet 11ga", sketch: "Bad sketch" }, { ...rail, name: "Spare", off: true }, rail];
  const f = path.join(data, "Broken steps.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Steps", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Broken steps\.json/.test(document.querySelector("select[aria-label=Design] option:checked")?.textContent ?? ""));
  const chip = (name: string) => p.locator(`.timeline [data-step="${name}"]`);
  await p.locator('.timeline [data-step="Bad sketch"][data-state="broken"]').waitFor();
  assert.equal(await chip("Bad sketch").getAttribute("data-state"), "broken");
  assert.match((await chip("Bad sketch").getAttribute("title"))!, /p9/);
  assert.equal(await chip("Foot").getAttribute("data-state"), "waits");
  assert.match((await chip("Foot").getAttribute("title"))!, /waits on Bad sketch, which is broken/);
  assert.equal(await chip("Spare").getAttribute("data-state"), "off");
  assert.equal(await chip("Rail").getAttribute("data-state"), "built");
  assert.match((await p.locator(".meta").textContent())!, /^1 parts/);
  await p.getByRole("tab", { name: /Checks/ }).click();
  await p.getByText('Step "Bad sketch"').waitFor();
  await p.getByText('Step "Spare"').waitFor();
  await p.close();
});

test("roll back: the piece shows as it was after a step, later steps leave the view, and every step comes back", async () => {
  const rail = (name: string, y: number) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 10], to: [24, y, 10] });
  const f = path.join(data, "Three rails.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Rails", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [rail("Rail A", 10), rail("Rail B", 20), rail("Rail C", 30)] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /^3 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.getByLabel("Roll back to").selectOption({ label: "step 2: Rail B" });
  await p.waitForFunction(() => /^2 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  assert.match((await p.locator(".timeline .rolled-note").textContent())!, /saving keeps every step/);
  assert.equal(await p.locator('.timeline [data-step="Rail C"]').getAttribute("data-state"), "off");
  await p.getByLabel("Roll back to").selectOption({ label: "every step" });
  await p.waitForFunction(() => /^3 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.close();
});

const stepRail = (name: string, y: number) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 10], to: [24, y, 10] });
/** A sketch that may be saved: its corner fixed and both sides sized. */
const sizedBox = (name: string, at: [number, number, number], w: number, h: number) => {
  const sketch = T.rectangle(T.newSketch(name, "top", at), [0, 0], [w, h]).sketch;
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return sketch;
};
const stepNames = (p: Page) => p.locator(".timeline [data-step]").evaluateAll((els) => els.map((e) => e.getAttribute("data-step")));
const stepRow = (p: Page, name: string, state: string) => p.locator(`.timeline [data-step="${name}"][data-state="${state}"]`);
const partCount = (p: Page, n: number) => p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n} parts`), n);
const changeStep = async (p: Page, name: string, button: string) => {
  await p.getByLabel("Step to change").selectOption(name);
  await p.getByRole("group", { name: "Change a step" }).getByRole("button", { name: button, exact: true }).click();
};
async function openSteps(p: Page, item: string, drawn: object[]) {
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.locator('select[aria-label="Design"] option:checked').waitFor({ state: "attached" });
  await p.locator("input[type=file]").setInputFiles({ name: `${item}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Shop Stock", job: "Steps", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })) });
  await p.waitForFunction((names) => JSON.stringify([...document.querySelectorAll(".timeline [data-step]")].map((e) => e.getAttribute("data-step"))) === names,
    JSON.stringify(drawn.map((d) => (d as { name: string }).name)));
}

test("move a step, turn one off and add one at the marker: Save and reopen keep the steps, their order and the shape", async () => {
  const drawn = [stepRail("Rail A", 10), sizedBox("Profile", [0, 0, 0], 2, 3), { kind: "extrude", name: "Block", sketch: "Profile", distance: 4 },
    stepRail("Rail B", 20), stepRail("Rail C", 30)];
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const volume = (n: string) => p.locator("[data-modelled]").filter({ hasText: `Block: ${n} cu in` }).waitFor();
  const check = async () => {
    await stepRow(p, "Fillet 1", "built").waitFor();
    await stepRow(p, "Rail B", "off").waitFor();
    await volume("23.14");
    await partCount(p, 3); // the block is a part since step 2.8b
    await p.locator('.view[data-shown="3"]').waitFor(); // two rails and the block
    assert.deepEqual(await stepNames(p), ["Profile", "Rail A", "Block", "Fillet 1", "Rail B", "Rail C"]);
  };
  try {
    await openSteps(p, "Kept steps", drawn);
    await volume("24.00");
    await partCount(p, 4);

    await changeStep(p, "Rail A", "Move later");
    assert.deepEqual(await stepNames(p), ["Profile", "Rail A", "Block", "Rail B", "Rail C"]);
    await changeStep(p, "Rail B", "Turn off");
    await stepRow(p, "Rail B", "off").waitFor();
    await partCount(p, 3);

    await p.getByLabel("Roll back to").selectOption({ label: "step 3: Block" });
    await partCount(p, 2);
    await p.locator("[data-fillet]").click();
    const dialog = p.getByRole("dialog", { name: "Fillet" });
    await dialog.getByLabel("Edge group").selectOption("Z");
    await dialog.getByLabel("Radius").fill("1/2");
    await volume("23.14");
    await dialog.getByRole("button", { name: "OK" }).click();
    await check();

    await p.getByRole("tab", { name: /^Parameters/ }).click();
    await p.getByLabel("Your name").fill("Test");
    await p.getByLabel("Why").fill("Reorder the steps");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const answer = await response.json();
    assert.ok(answer.ok, answer.refusal);
    const saved = JSON.parse(fs.readFileSync(path.join(data, answer.saved), "utf8")) as Design;
    const [railA, profile, block, railB, railC] = drawn;
    assert.deepEqual(saved.drawn, [profile, railA, block,
      { kind: "fillet", name: "Fillet 1", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 }, { ...railB, off: true }, railC]);

    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Shop Stock: Kept steps ${answer.version} (saved)` });
    await check();
    assert.equal(await p.getByText(/unsaved change/).count(), 0);
    await changeStep(p, "Rail B", "Turn on");
    await stepRow(p, "Rail B", "built").waitFor();
    await partCount(p, 4);
  } finally { await p.close(); }
});

test("a move that puts a step before what it needs is refused in plain words and changes nothing", async () => {
  const drawn = [sizedBox("Profile", [0, 0, 0], 2, 3), { kind: "extrude", name: "Block", sketch: "Profile", distance: 4 },
    { kind: "fillet", name: "Rounded", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 }];
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await openSteps(p, "Refused moves", drawn);
    await stepRow(p, "Rounded", "built").waitFor();
    for (const [name, button, words] of [
      ["Block", "Move earlier", "Block is made from Profile, so it stays after Profile."],
      ["Profile", "Move later", "Block is made from Profile, so Profile stays before Block."],
      ["Rounded", "Move earlier", "Rounded changes Block, so it stays after Block."],
      ["Block", "Move later", "Rounded changes Block, so Block stays before Rounded."],
      ["Rounded", "Move later", "Rounded is already last"],
    ] as const) {
      await changeStep(p, name, button);
      await p.getByText(words, { exact: true }).first().waitFor();
      assert.deepEqual(await stepNames(p), ["Profile", "Block", "Rounded"]);
      assert.equal(await p.getByText(/unsaved change/).count(), 0);
    }
  } finally { await p.close(); }
});

test("a step broken by a move, or waiting on a turned-off one, keeps the other solids on screen, saves, reopens and stays out of the shop", async () => {
  const centres = T.circle(T.newSketch("Centres", "top", [0, 0, 0]), [2, 2], [2.25, 2]).sketch;
  centres.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const block = { kind: "extrude", name: "Block", sketch: "Profile", distance: 3, way: "toward" };
  const tray = { kind: "shell", name: "Tray", into: "Block", open: { axis: "Z", side: "max" }, thickness: 0.5 };
  const drill = { kind: "hole", name: "Drill", sketch: "Centres", into: "Block", depth: "through" };
  const far = { kind: "extrude", name: "Far block", sketch: "Far profile", distance: 1, way: "toward" };
  const sketches = [sizedBox("Profile", [0, 0, 0], 4, 4), centres, sizedBox("Far profile", [12, 0, 0], 2, 3)];
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const farStays = async () => {
    await stepRow(p, "Far block", "built").waitFor();
    await p.locator("[data-modelled]").filter({ hasText: "Far block: 6.00 cu in" }).waitFor();
    assert.equal(await p.getByText(/result unavailable/i).count(), 0);
  };
  try {
    for (const { item, drawn, step, button, stuck, state, shown } of [
      { item: "Broken tray", drawn: [...sketches, block, tray, drill, far], step: "Drill", button: "Move earlier", stuck: "Tray", state: "broken", shown: 2 },
      { item: "Waiting drill", drawn: [...sketches, block, drill, far], step: "Block", button: "Turn off", stuck: "Drill", state: "waits", shown: 1 },
    ]) {
      await openSteps(p, item, drawn);
      await farStays();
      await changeStep(p, step, button);
      const check = async () => {
        await stepRow(p, stuck, state).waitFor();
        await farStays();
        await p.locator(`.view[data-shown="${shown}"]`).waitFor();
      };
      await check();
      await p.getByRole("tab", { name: /^Parameters/ }).click();
      await p.getByLabel("Your name").fill("Test");
      await p.getByLabel("Why").fill("Keep the work");
      const [response] = await Promise.all([
        p.waitForResponse((r) => r.url().endsWith("/api/save")),
        p.getByRole("button", { name: /^Save as/ }).click(),
      ]);
      const answer = await response.json();
      assert.ok(answer.ok, answer.refusal);

      await p.reload();
      await p.getByLabel("Design", { exact: true }).selectOption({ label: `Shop Stock: ${item} ${answer.version} (saved)` });
      await check();
      const shop = await p.evaluate(async (saved) => {
        const { print } = ((await (await fetch("/api/designs")).json()) as { saved?: string; print?: string }[]).find((d) => d.saved === saved)!;
        const r = await fetch("/api/shop", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ saved, print, by: "Test", why: "Cut it" }) });
        return { status: r.status, refusal: (await r.json()).refusal as string };
      }, answer.saved);
      assert.equal(shop.status, 400);
      assert.match(shop.refusal, new RegExp(`"${stuck}"`));
    }
  } finally { await p.close(); }
});

test("a member moved past a plate is one unsaved change in Members and Sketch as on the timeline, and can be undone or saved there", async () => {
  const plate = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4 };
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await openSteps(p, "Moved member", [plate, stepRail("Rail A", 10)]);
    for (const tab of [/^Members/, /^Sketch/]) {
      await p.getByRole("tab", { name: tab }).click();
      await changeStep(p, "Rail A", "Move earlier");
      await p.locator(".timeline").getByText("1 unsaved change", { exact: true }).waitFor();
      assert.deepEqual(await stepNames(p), ["Rail A", "Base"]);
      const bar = p.locator(".savebar");
      await bar.getByLabel("Your name").fill("Test");
      await bar.getByLabel("Why").fill("Reorder");
      assert.equal(await bar.locator(".count").textContent(), "1 change", `the save bar of ${tab}`);
      assert.equal(await bar.getByRole("button", { name: /^Save as/ }).isEnabled(), true);
      await bar.getByRole("button", { name: "Undo changes" }).click();
      await p.locator(".timeline .draft").waitFor({ state: "detached" });
      assert.deepEqual(await stepNames(p), ["Base", "Rail A"]);
    }
  } finally { await p.close(); }
});

test("a moved, turned off or added step is one unsaved change each, and an added one goes in at the marker", async () => {
  const drawn = [stepRail("Rail A", 10), sizedBox("Profile", [0, 0, 0], 2, 3), { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Profile" },
    sizedBox("Late profile", [10, 0, 0], 1, 1)];
  const names = drawn.map((d) => d.name);
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const changed = async (order: string[]) => {
    await p.locator(".timeline").getByText("1 unsaved change", { exact: true }).waitFor();
    assert.deepEqual(await stepNames(p), order);
    await p.getByRole("tab", { name: /^Parameters/ }).click();
    await p.getByRole("button", { name: "Undo changes" }).click();
    await p.locator(".timeline .draft").waitFor({ state: "detached" });
    assert.deepEqual(await stepNames(p), names);
  };
  const rollBack = () => p.getByLabel("Roll back to").selectOption({ label: "step 2: Profile" });
  const added = (name: string) => ["Rail A", "Profile", name, "Base", "Late profile"];
  try {
    await openSteps(p, "Counted steps", drawn);
    await partCount(p, 2);

    // The rail is the only member and the sketches keep their order, so only the whole list shows this move.
    await changeStep(p, "Rail A", "Move later");
    await changed(["Profile", "Rail A", "Base", "Late profile"]);
    // A plate made from a sketch is in none of the plate, member or sketch lists.
    await changeStep(p, "Base", "Turn off");
    await stepRow(p, "Base", "off").waitFor();
    await changed(names);

    await rollBack();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await p.getByRole("region", { name: "Sketches" }).getByRole("button", { name: "New sketch" }).click();
    await changed(added("Sketch 1"));

    await rollBack();
    await p.locator("[data-draw-member]").click();
    await p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }).click();
    await p.waitForFunction(() => document.querySelectorAll(".timeline [data-step]").length === 5);
    const member = (await stepNames(p))[2]!;
    assert.match(member, /^Member/);
    await changed(added(member));

    // The extrude offers only what comes before the marker, not the last sketch in the design.
    await rollBack();
    await p.locator("[data-extrude]").click();
    const dialog = p.getByRole("dialog", { name: "Extrude" });
    assert.deepEqual(await dialog.getByLabel("Profile").locator("option").allTextContents(), ["Profile"]);
    await dialog.getByRole("button", { name: "OK" }).click();
    await stepRow(p, "Extrude 1", "built").waitFor();
    await changed(added("Extrude 1"));
  } finally { await p.close(); }
});

test("a saved flange version reopens on the timeline and makes its Shop flat pattern", async () => {
  const d = { schema: SCHEMA, customer: "Test", job: "Bends", item: "Flange Control", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
    { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 },
    { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" },
  ] };
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  fs.writeFileSync(path.join(data, "designs", "Flange Control.json"), JSON.stringify(d));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByLabel("Design").selectOption({ label: "Test: Flange Control v1 (saved)" });
    const lip = p.locator('.timeline [data-step="Lip"][data-state="built"]');
    await lip.waitFor();
    await lip.and(p.locator('[title*="Folded preview."]')).waitFor();
    await p.getByRole("button", { name: "Make shop files" }).click();
    const panel = p.getByRole("region", { name: "Shop files" });
    await panel.getByLabel("Your name").fill("Test");
    await panel.getByLabel("Why").fill("Test the developed blank");
    await panel.getByRole("button", { name: "Make them" }).click();
    await panel.getByText("No drawings or pictures of Flange Control: they cannot show a bent plate yet. Its STEP, GLB and STL have it folded, and the Forming folder has a STEP of each bent plate for the forming shop.", { exact: true }).waitFor({ timeout: 120000 });
    const files = (await panel.locator("pre").textContent())!;
    assert.match(files, /Tray 12 x 7\.89\d+ - 16ga - QTY 1\.dxf/);
    assert.match(files, /Forming[\\/]Tray 12 x 7\.89\d+ - 16ga - QTY 1\.step/);
    assert.match(files, /Exports[\\/].*\.step/);
    assert.doesNotMatch(files, /Drawings[\\/]/i);
  } finally { await p.close(); }
});

test("Shop laser DXF matches the edited flange width after Save and fresh reopen", async (t) => {
  const item = "Edited Flange Control", customer = "Synthetic", job = "Nominal Bend";
  const by = "Test", saveWhy = "Widen the tray", shopWhy = "Check the developed laser blank";
  const plate = { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 } as const;
  const lip = { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" } as const;
  const initial = { schema: SCHEMA, customer, job, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [plate, lip] };
  const original = Buffer.from(JSON.stringify(initial));
  const originalFile = path.join(data, "designs", `${item}.json`);
  fs.mkdirSync(path.dirname(originalFile), { recursive: true });
  fs.writeFileSync(originalFile, original);

  async function open<T>(version: string, width: number, check: (page: Page) => Promise<T>) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await page.goto(url);
      await page.getByLabel("Design").selectOption({ label: `${customer}: ${item} ${version} (saved)` });
      await page.locator(`.timeline [data-step="Tray"][data-state="built"][title*="${width} x 6"]`).waitFor();
      await page.locator('.timeline [data-step="Lip"][data-state="built"]').waitFor();
      return await check(page);
    } finally { await page.close(); }
  }

  const matches = (endpoint: string) => (response: { url(): string }) => new URL(response.url()).pathname === endpoint;
  const saved = await open("v1", 12, async (page) => {
    await page.locator('.timeline [data-step="Tray"]').press("Enter");
    const width = page.getByLabel("Width", { exact: true });
    assert.equal(await width.inputValue(), "12");
    await width.fill("13");
    await width.press("Enter");
    await page.getByRole("button", { name: "Update the part" }).press("Enter");
    await page.locator('.timeline [data-step="Tray"][data-state="built"][title*="13 x 6"]').waitFor();
    await page.getByLabel("Your name").fill(by);
    await page.getByLabel("Why").fill(saveWhy);
    const [response] = await Promise.all([
      page.waitForResponse(matches("/api/save")),
      page.getByRole("button", { name: "Save as next version" }).press("Enter"),
    ]);
    assert.equal(response.status(), 200, await response.text());
    const savedPath = (await response.json() as { saved: string }).saved;
    assert.match(savedPath, /^designs\//);
    await page.getByRole("status").filter({ hasText: /^Saved v2 / }).waitFor();
    return savedPath;
  });
  assert.deepEqual(fs.readFileSync(originalFile), original);

  await open("v2", 13, async (page) => {
    const catalogue = async () => {
      const response = await page.request.get(new URL("api/designs", url).href);
      assert.ok(response.ok());
      return (await response.json() as { saved?: string; design: Design }[]).filter(({ design }) => design.item === item);
    };
    const versions = await catalogue();
    assert.deepEqual(versions.map(({ design }) => design.version).sort(), ["v1", "v2"]);
    const successor = { ...initial, version: "v2", drawn: [{ ...plate, w: 13 }, lip] };
    assert.deepEqual(versions.find((entry) => entry.saved === saved)?.design.drawn, successor.drawn);
    const successorFile = path.join(data, saved);
    const successorBytes = fs.readFileSync(successorFile);

    await page.getByRole("button", { name: "Make shop files" }).click();
    const panel = page.getByRole("region", { name: "Shop files" });
    await panel.getByLabel("Your name").fill(by);
    await panel.getByLabel("Why").fill(shopWhy);
    const [response] = await Promise.all([
      page.waitForResponse(matches("/api/shop"), { timeout: 120000 }),
      panel.getByRole("button", { name: "Make them" }).click(),
    ]);
    assert.equal(response.status(), 200, await response.text());
    assert.deepEqual(shopAsk(response), { saved, print: await printOf(saved), by, why: shopWhy });
    const { dir, files } = await response.json() as { dir: string; files: string[] };
    const note = `No drawings or pictures of ${item}: they cannot show a bent plate yet. Its STEP, GLB and STL have it folded, and the Forming folder has a STEP of each bent plate for the forming shop.`;
    await panel.getByText(note, { exact: true }).waitFor();
    assert.equal(dir, `shop/${customer} ${job} - Run 1`);
    const run = path.join(data, dir);
    const diskFiles = fs.readdirSync(run, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
      .map((entry) => path.relative(run, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")).sort();
    assert.deepEqual(diskFiles, files.map((file) => file.replaceAll("\\", "/")).sort());
    const laser = "Laser/Tray 13 x 7.8923 - 16ga - QTY 1.dxf";
    assert.deepEqual(diskFiles.filter((file) => file.endsWith(".dxf")), [laser]);
    assert.ok(diskFiles.includes("Laser/ProNest_Part_List.csv"));
    assert.ok(diskFiles.some((file) => /^Laser\/.*Laser DXFs\.zip$/.test(file)));
    const snapshot = diskFiles.find((file) => /^Exports\/.*\.design\.json$/.test(file));
    assert.ok(snapshot);
    const exported = JSON.parse(fs.readFileSync(path.join(run, snapshot), "utf8")) as Design;
    assert.equal(exported.version, "v2");
    assert.deepEqual(exported.drawn, successor.drawn);
    assert.ok(diskFiles.every((file) => !/\.svg$|^Drawings\//i.test(file)));
    assert.deepEqual(diskFiles.filter((file) => /\.(step|glb|stl)$/.test(file)).map((file) => file.replace(/^Exports\/.*\./, "Exports ")), ["Exports glb", "Exports step", "Exports stl", "Forming/Tray 13 x 7.8923 - 16ga - QTY 1.step"]);

    const bytes = fs.readFileSync(path.join(run, laser));
    const dxf = bytes.toString("utf8");
    assert.match(dxf, /\r\n9\r\n\$INSUNITS\r\n70\r\n1\r\n/);
    assert.match(dxf, /Published bend defaults.*published numbers, not calibrated/);
    const records = dxf.split("0\r\nSECTION\r\n2\r\nENTITIES\r\n")[1]!
      .split("0\r\nENDSEC\r\n")[0]!.trimEnd().split("\r\n");
    const entities: { type: string; groups: Map<string, string> }[] = [];
    for (let i = 0; i < records.length; i += 2) {
      const [code, value] = [records[i]!, records[i + 1]!];
      if (code === "0") entities.push({ type: value, groups: new Map() });
      else entities.at(-1)!.groups.set(code, value);
    }
    const cut = entities.filter(({ groups }) => groups.get("8") === "0");
    const bend = entities.filter(({ groups }) => groups.get("8") === "BEND");
    assert.equal(entities.length, cut.length + bend.length);
    assert.ok(cut.length >= 4 && cut.every(({ type }) => type === "LINE"));
    assert.deepEqual(looseEnds(dxf, "0"), []);
    const endpoints = ({ groups }: (typeof entities)[number]) => ["10", "20", "11", "21"].map((code) => Number(groups.get(code)));
    const xs = cut.flatMap((line) => [endpoints(line)[0]!, endpoints(line)[2]!]);
    const ys = cut.flatMap((line) => [endpoints(line)[1]!, endpoints(line)[3]!]);
    const [left, bottom, right, top] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];

    // Published steel 16ga defaults, in inches. Physical shop calibration is still pending.
    // At 90 degrees, outside setback is R + T and allowance is the neutral-axis quarter arc.
    const thickness = 0.0598, radius = 0.0598, k = 0.4;
    const deduction = 2 * (radius + thickness) - Math.PI / 2 * (radius + k * thickness);
    const flatHeight = 6 + 2 - deduction;
    const bendY = 2 - deduction / 2; // From the outer flange edge to the neutral-axis midpoint.
    const near = (actual: number, expected: number) =>
      assert.ok(Math.abs(actual - expected) < 0.000002, `${actual} in vs ${expected} in`);
    near(left, -6.5);
    near(right, 6.5);
    near(bottom, -flatHeight / 2);
    near(top, flatHeight / 2);
    assert.deepEqual(bend.map(({ type }) => type).sort(), ["LINE", "TEXT"]);
    const [ax, ay, bx, byEnd] = endpoints(bend.find(({ type }) => type === "LINE")!);
    near(ax!, -6.5);
    near(bx!, 6.5);
    near(ay!, bendY - flatHeight / 2);
    near(byEnd!, bendY - flatHeight / 2);
    assert.equal(bend.find(({ type }) => type === "TEXT")!.groups.get("1"), "UP 90");

    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const journal = fs.readFileSync(path.join(data, recordOf(data, "Synthetic Nominal Bend")), "utf8").trim().split("\n")
      .map((line) => JSON.parse(line) as { kind: string; item: string; version: string; by: string; why: string;
        data: { from?: { version: string }; files?: { name: string; bytes: number; sha256: string }[] } });
    assert.deepEqual(journal.map(({ kind, item: recordedItem, version }) => [kind, recordedItem, version]), [
      ["design", item, "v1"], ["design", item, "v2"], ["check", item, "v2"],
      ["check", item, "v2"], ["output", item, "v2"],
    ]);
    assert.equal(journal[1]!.data.from?.version, "v1");
    assert.deepEqual([journal[1]!.by, journal[1]!.why], [by, saveWhy]);
    const output = journal.at(-1)!;
    assert.deepEqual([output.by, output.why], [by, shopWhy]);
    const recorded = output.data.files?.find(({ name }) => name === laser);
    assert.deepEqual([recorded?.bytes, recorded?.sha256], [bytes.length, sha256]);
    assert.deepEqual(await catalogue(), versions);
    assert.deepEqual(fs.readFileSync(originalFile), original);
    assert.deepEqual(fs.readFileSync(successorFile), successorBytes);
    t.diagnostic(JSON.stringify({ saved, dir, files: diskFiles, laser, sha256, envelope: [left, bottom, right, top], bend: [ax, ay, bx, byEnd] }));
  });
});

test("Shop artifacts follow an ordinary plate width edit across Save and catalogue reopen", async (t) => {
  const customer = "Synthetic", job = "Plate Parity", item = "Width Control";
  const by = "Test", saveWhy = "Widen the plate", shopWhy = "Verify shop dimensions";
  const plate = { kind: "plate", name: "Plate", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 } as const;
  const initial = { schema: SCHEMA, customer, job, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [plate] };
  const original = Buffer.from(JSON.stringify(initial));
  const originalPath = "designs/Width Control.json";
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  fs.writeFileSync(path.join(data, originalPath), original);

  async function open<T>(version: string, width: number, check: (page: Page) => Promise<T>) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await page.goto(url);
      await page.getByLabel("Design").selectOption({ label: `${customer}: ${item} ${version} (saved)` });
      await page.locator(`.timeline [data-step="Plate"][data-state="built"][title*="${width} x 6"]`).waitFor();
      return await check(page);
    } finally { await page.close(); }
  }
  const matches = (endpoint: string) => (response: { url(): string }) => new URL(response.url()).pathname === endpoint;
  const jobName = `${customer} ${job}`;
  const basename = (version: string) => `${customer} - ${item} ${version}`;
  const laserName = (width: number) => `Plate ${width} x 6 - 16ga - QTY 1.dxf`;
  const normalized = (f: string) => f.replaceAll("\\", "/");
  const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
  const inventory = (dir: string) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => normalized(path.relative(dir, path.join(entry.parentPath, entry.name)))).sort();

  async function shop(page: Page, saved: string, version: string, width: number, number: number) {
    await page.getByRole("button", { name: "Make shop files" }).click();
    const panel = page.getByRole("region", { name: "Shop files" });
    await panel.getByLabel("Your name").fill(by);
    await panel.getByLabel("Why").fill(shopWhy);
    const [response] = await Promise.all([
      page.waitForResponse(matches("/api/shop"), { timeout: 120000 }),
      panel.getByRole("button", { name: "Make them" }).click(),
    ]);
    assert.equal(response.status(), 200, await response.text());
    assert.deepEqual(shopAsk(response), { saved, print: await printOf(saved), by, why: shopWhy });
    const { dir, files, notes } = await response.json() as { dir: string; files: string[]; notes: string[] };
    assert.deepEqual(notes, []);
    assert.equal(dir, `shop/${jobName} - Run ${number}`);
    await panel.getByRole("region", { name: "Shop results" }).getByText(dir, { exact: true }).waitFor();
    const folder = path.join(data, dir), base = basename(version);
    const expected = [
      `Laser/${laserName(width)}`, "Laser/ProNest_Part_List.csv", `Laser/${jobName} - Laser DXFs.zip`,
      ...["html", "csv", "pdf"].map((ext) => `${jobName} - Saw Cut List.${ext}`),
      `${base} - Cut List.csv`, `${jobName} - Steel list (Kyle and Tone).csv`, `${jobName} - Buy list (Brandon).csv`,
      ...["step", "glb", "stl", "design.json"].map((ext) => `Exports/${base}.${ext}`),
      `Drawings/${base} - Shop Drawing (QTY 1).pdf`, `Drawings/${base} - Customer Approval.pdf`,
    ].sort();
    assert.deepEqual(files.map(normalized).sort(), expected);
    assert.deepEqual(inventory(folder), expected);
    const text = (name: string) => fs.readFileSync(path.join(folder, name), "utf8");
    const exported = JSON.parse(text(`Exports/${base}.design.json`)) as Design;
    assert.deepEqual([exported.customer, exported.job, exported.item, exported.version, exported.qty, exported.drawn],
      [customer, job, item, version, 1, [{ ...plate, w: width }]]);
    const pdfReader = path.resolve(import.meta.dirname, "../../../tools/pdf_text.py");
    const pdfFiles = expected.filter((f) => f.startsWith("Drawings/"));
    const [approval, drawing] = JSON.parse(execFileSync("python", [pdfReader, ...pdfFiles.map((f) => path.join(folder, f))],
      { encoding: "utf8" })) as { title: string; sizes: number[][]; pages: string[] }[];
    assert.ok(approval && drawing);
    const dxf = text(`Laser/${laserName(width)}`);
    const records = dxf.split("0\r\nSECTION\r\n2\r\nENTITIES\r\n")[1]!
      .split("0\r\nENDSEC\r\n")[0]!.trimEnd().split("\r\n");
    const entities: { type: string; groups: Map<string, string> }[] = [];
    for (let i = 0; i < records.length; i += 2) {
      const [code, value] = [records[i]!, records[i + 1]!];
      if (code === "0") entities.push({ type: value, groups: new Map() });
      else entities.at(-1)!.groups.set(code, value);
    }
    const contour = entities.map(({ type, groups }) => ({
      type, layer: groups.get("8"),
      ends: [["10", "20", "30"], ["11", "21", "31"]].map((codes) => codes.map((code) => Number(groups.get(code))).join(",")).sort().join(" -> "),
    })).sort((a, b) => a.ends.localeCompare(b.ends));
    const step = readStep(text(`Exports/${base}.step`));
    const cut = text(`${base} - Cut List.csv`).trim().split(/\r?\n/).filter((line) => line.startsWith("Laser,"));
    const parts = text("Laser/ProNest_Part_List.csv").trim().split(/\r?\n/);
    const bytes = new Map(expected.map((f) => [f, fs.readFileSync(path.join(folder, f))]));
    return { dir, folder, bytes, step, dxf, contour, cut, parts, approval, drawing };
  }

  const { v1, saved } = await open("v1", 12, async (page) => {
    const v1 = await shop(page, originalPath, "v1", 12, 1);
    await page.getByRole("region", { name: "Shop files" }).getByRole("button", { name: "Close" }).click();
    await page.locator('.timeline [data-step="Plate"]').press("Enter");
    const width = page.getByLabel("Width", { exact: true });
    assert.equal(await width.inputValue(), "12");
    await width.fill("13");
    await width.press("Enter");
    await page.getByRole("button", { name: "Update the part" }).press("Enter");
    await page.locator('.timeline [data-step="Plate"][data-state="built"][title*="13 x 6"]').waitFor();
    await page.getByLabel("Your name").fill(by);
    await page.getByLabel("Why").fill(saveWhy);
    const [response] = await Promise.all([
      page.waitForResponse(matches("/api/save")),
      page.getByRole("button", { name: "Save as next version" }).press("Enter"),
    ]);
    assert.equal(response.status(), 200, await response.text());
    await page.getByRole("status").filter({ hasText: /^Saved v2 / }).waitFor();
    const { saved } = await response.json() as { saved: string };
    assert.equal(saved, `designs/${customer}/${job}/${item} v2.json`);
    return { v1, saved };
  });
  const successor = fs.readFileSync(path.join(data, saved));
  const v2 = await open("v2", 13, (page) => shop(page, saved, "v2", 13, 2));
  assert.deepEqual(fs.readFileSync(path.join(data, originalPath)), original);
  assert.deepEqual(fs.readFileSync(path.join(data, saved)), successor);
  assert.deepEqual(inventory(v1.folder), [...v1.bytes.keys()]);
  for (const [name, bytes] of v1.bytes) assert.deepEqual(fs.readFileSync(path.join(v1.folder, name)), bytes, name);

  const journal = fs.readFileSync(path.join(data, recordOf(data, "Synthetic Plate Parity")), "utf8").trim().split("\n")
    .map((line) => JSON.parse(line) as { kind: string; item: string; version: string; by: string; why: string;
      data: { from?: { version: string }; result?: string; files?: { name: string; bytes: number; sha256: string }[] } });
  assert.deepEqual(journal.map((entry) => [entry.kind, entry.item, entry.version]), [
    ["design", item, "v1"], ["check", item, "v1"], ["output", item, "v1"],
    ["design", item, "v2"], ["check", item, "v2"], ["check", item, "v2"], ["output", item, "v2"],
  ]);
  assert.deepEqual([journal[3]!.data.from?.version, journal[3]!.by, journal[3]!.why], ["v1", by, saveWhy]);
  for (const [run, output] of [[v1, journal[2]!], [v2, journal[6]!]] as const) {
    assert.deepEqual([output.by, output.why], [by, shopWhy]);
    assert.deepEqual(output.data.files?.map(({ name, bytes, sha256 }) => [name, bytes, sha256]).sort(),
      [...run.bytes].map(([name, bytes]) => [name, bytes.length, sha256(bytes)]).sort());
  }

  // Read meaning from the produced files. The top plane starts at (0,0) with Z from 0 to the 16ga thickness.
  const stepBox = (run: typeof v1) => {
    assert.equal(run.step.transforms, 0);
    assert.equal(run.step.products.length, 1);
    const [solid] = run.step.products;
    assert.deepEqual(solid!.unit, { name: "INCH", mm: 25.4 });
    return solid!.box.map((n) => Number(n.toFixed(6)));
  };
  const contour = (width: number) => {
    const x = width / 2;
    const corners = [[-x, -3], [x, -3], [x, 3], [-x, 3]].map(([a, b]) => `${a},${b},0`);
    return corners.map((a, i) => ({ type: "LINE", layer: "0",
      ends: [a, corners[(i + 1) % 4]].sort().join(" -> ") })).sort((a, b) => a.ends.localeCompare(b.ends));
  };
  const fields = (run: typeof v1, version: string, width: number) => {
    const title = basename(version);
    return [
      ["STEP geometry", stepBox(run), [0, width, 0, 6, 0, 0.0598]],
      ["DXF contour", run.contour, contour(width)],
      ["cut list", run.cut, [`Laser,1,16 ga,${width} x 6,0 holes,Plate`]],
      ["ProNest parts list", run.parts.slice(1), [`Plate,${laserName(width)},1,Mild steel HRPO,0.0598,1.52,${customer},${job} ${version},,6.000,${width}.000`]],
      ["drawing width", run.drawing.pages[2]?.split("\n").map((s) => s.trim()).includes(String(width)), true],
      ["drawing note", run.drawing.pages[2]?.includes(`Plate ${width} x 6: 16ga, raw. QTY 1 PER PIECE, BUILD 1.`), true],
      ["approval dimensions", run.approval.pages[0]?.includes(`Overall ${width}" W x 6" D x 1/16 [0.0598]" H.`), true],
      ["drawing revision", run.drawing.title, `${title} - Shop Drawing`],
    ] as const;
  };
  for (const [run, version, width] of [[v1, "v1", 12], [v2, "v2", 13]] as const) {
    t.diagnostic(JSON.stringify({ version, dir: run.dir, files: [...run.bytes.keys()], step: run.step,
      dxf: run.contour, cut: run.cut, parts: run.parts, drawing: run.drawing.pages.slice(1), approval: run.approval.pages[0] }));
    assert.match(run.dxf, /\r\n9\r\n\$INSUNITS\r\n70\r\n1\r\n/);
    assert.deepEqual(looseEnds(run.dxf, "0"), []);
    assert.equal(run.step.products[0]?.name, `Drawn / Plate ${width} x 6`);
    assert.equal(run.parts[0], "Part Name,File,Quantity,Material,Thickness (in),Thickness (mm),Customer,Order,Etch Layer,Width (in),Length (in)");
    assert.deepEqual(run.drawing.sizes, [[1224, 792], [1224, 792], [1224, 792]]);
    assert.ok(run.drawing.pages.every((page) => page.includes(basename(version)) && page.includes(by)));
    assert.equal(run.approval.title, `${basename(version)} - Customer Approval`);
    for (const [name, actual, expected] of fields(run, version, width)) assert.deepEqual(actual, expected, `${version} ${name}`);
  }
  // Feed the actual first run to the same acceptance checks used for the successor.
  for (const [name, actual, expected] of fields(v1, "v2", 13)) {
    assert.throws(() => assert.deepEqual(actual, expected, name), { code: "ERR_ASSERTION" });
  }
});

test("a saved width edit turns the Shop laser outline and its asymmetric bend together", async (t) => {
  const customer = "Synthetic", job = "DXF Orientation", item = "Orientation Plate", by = "Test";
  // Top face at 2, so the 2 in down lip ends on Z 0, as R83 asks of the folded part.
  const plate = { kind: "plate", name: "Blank", stock: "sheet 16ga", plane: "top", at: [0, 0, 2], w: 9, h: 6 } as const;
  const lip = { kind: "flange", name: "Lip", plate: "Blank", edge: "bottom", from: 1, to: 2, height: 2, angle: 90, way: "down" } as const;
  const original = { schema: SCHEMA, customer, job, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [plate, lip] };
  const originalPath = "designs/Orientation Plate.json";
  const originalBytes = Buffer.from(JSON.stringify(original));
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  fs.writeFileSync(path.join(data, originalPath), originalBytes);

  const matches = (endpoint: string) => (response: { url(): string }) => new URL(response.url()).pathname === endpoint;
  async function open(version: string, width: number) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    t.after(() => page.close());
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(url);
    await page.getByLabel("Design").selectOption({ label: `${customer}: ${item} ${version} (saved)` });
    await page.locator(`.timeline [data-step="Blank"][data-state="built"][title*="${width} x 6"]`).waitFor();
    await page.locator('.timeline [data-step="Lip"][data-state="built"]').waitFor();
    return page;
  }
  async function runShop(page: Page, saved: string, version: string, width: number, runNumber: number) {
    const why = "Check the laser orientation";
    await page.getByRole("button", { name: "Make shop files" }).click();
    const panel = page.getByRole("region", { name: "Shop files" });
    await panel.getByLabel("Your name").fill(by);
    await panel.getByLabel("Why").fill(why);
    const [response] = await Promise.all([
      page.waitForResponse(matches("/api/shop"), { timeout: 120000 }),
      panel.getByRole("button", { name: "Make them" }).click(),
    ]);
    assert.equal(response.status(), 200, await response.text());
    assert.deepEqual(shopAsk(response), { saved, print: await printOf(saved), by, why });
    const { dir, files } = await response.json() as { dir: string; files: string[] };
    const run = path.join(data, dir);
    assert.equal(dir, `shop/${customer} ${job} - Run ${runNumber}`);
    await panel.getByRole("region", { name: "Shop results" }).getByText(dir, { exact: true }).waitFor();
    const dxfs = files.filter((file) => file.endsWith(".dxf"));
    assert.equal(dxfs.length, 1);
    const snapshot = files.find((file) => file.endsWith(".design.json"));
    assert.ok(snapshot);
    const exported = JSON.parse(fs.readFileSync(path.join(run, snapshot), "utf8")) as Design;
    assert.equal(exported.version, version);
    assert.deepEqual(exported.drawn, [{ ...plate, w: width }, lip]);
    return { run, dxf: dxfs[0]!, bytes: fs.readFileSync(path.join(run, dxfs[0]!)), files };
  }

  const first = await open("v1", 9);
  const before = await runShop(first, originalPath, "v1", 9, 1);
  const originalOutputs = before.files.map((file) => fs.readFileSync(path.join(before.run, file)));
  await first.getByRole("region", { name: "Shop files" }).getByRole("button", { name: "Close" }).click();
  await first.locator('.timeline [data-step="Blank"]').press("Enter");
  const width = first.getByLabel("Width", { exact: true });
  assert.equal(await width.inputValue(), "9");
  await width.fill("7");
  await width.press("Enter");
  await first.getByRole("button", { name: "Update the part" }).press("Enter");
  await first.locator('.timeline [data-step="Blank"][data-state="built"][title*="7 x 6"]').waitFor();
  await first.getByLabel("Your name").fill(by);
  await first.getByLabel("Why").fill("Narrow the blank across its developed height");
  const [save] = await Promise.all([
    first.waitForResponse(matches("/api/save")),
    first.getByRole("button", { name: "Save as next version" }).press("Enter"),
  ]);
  assert.equal(save.status(), 200, await save.text());
  const { saved } = await save.json() as { saved: string };
  await first.getByRole("status").filter({ hasText: /^Saved v2 / }).waitFor();
  await first.close();
  const successorBytes = fs.readFileSync(path.join(data, saved));
  const reopened = await open("v2", 7);
  const after = await runShop(reopened, saved, "v2", 7, 2);

  function read(bytes: Buffer) {
    const dxf = bytes.toString("utf8");
    assert.match(dxf, /\r\n9\r\n\$ACADVER\r\n1\r\nAC1009\r\n9\r\n\$INSUNITS\r\n70\r\n1\r\n/);
    assert.match(dxf, /Published bend defaults.*published numbers, not calibrated/);
    const records = dxf.split("0\r\nSECTION\r\n2\r\nENTITIES\r\n")[1]!
      .split("0\r\nENDSEC\r\n")[0]!.trimEnd().split("\r\n");
    const entities: { type: string; groups: Map<string, string> }[] = [];
    for (let i = 0; i < records.length; i += 2) {
      const [code, value] = [records[i]!, records[i + 1]!];
      if (code === "0") entities.push({ type: value, groups: new Map() });
      else entities.at(-1)!.groups.set(code, value);
    }
    const cut = entities.filter(({ groups }) => groups.get("8") === "0");
    const bend = entities.filter(({ groups }) => groups.get("8") === "BEND");
    const coordinates = ({ groups }: (typeof entities)[number]) =>
      ["10", "20", "11", "21"].map((code) => Number(groups.get(code)));
    assert.equal(entities.length, cut.length + bend.length);
    assert.ok(cut.every(({ type }) => type === "LINE"));
    assert.deepEqual(bend.map(({ type }) => type), ["LINE", "TEXT"]);
    assert.equal(bend[1]!.groups.get("1"), "DOWN 90");
    return { cut: cut.map(coordinates), bend: coordinates(bend[0]!) };
  }

  function expected(w: number, turn: boolean) {
    // From the 90-degree virtual sharp, the outside setback is R + T.
    // The neutral-axis quarter arc uses R + KT (published 16ga defaults).
    const thickness = 0.0598, radius = 0.0598, k = 0.4;
    const setback = radius + thickness;
    const allowance = Math.PI / 2 * (radius + k * thickness);
    const halfDeduction = setback - allowance / 2;
    const extension = lip.height - 2 * halfDeduction;
    const reliefDepth = setback + thickness;
    const a = lip.from, b = w - lip.to;
    // Use the drawn plate's lower left as datum. The edge extends away from
    // the plate, the two reliefs run inward, and the bend bisects its allowance.
    const perimeter = [
      [0, 0], [a - thickness, 0], [a - thickness, reliefDepth], [a, reliefDepth],
      [a, 0], [a, -extension], [b, -extension], [b, 0], [b, reliefDepth], [b + thickness, reliefDepth],
      [b + thickness, 0], [w, 0], [w, plate.h], [0, plate.h],
    ] as const;
    const midY = (plate.h - extension) / 2;
    const map = ([x, y]: readonly [number, number]) => turn ? [midY - y, x - w / 2] : [x - w / 2, y - midY];
    const vertices = perimeter.map(map);
    return {
      cut: vertices.map((point, i) => [...point, ...vertices[(i + 1) % vertices.length]!]),
      bend: [...map([a, halfDeduction]), ...map([b, halfDeduction])],
    };
  }
  const near = (actual: number[], target: number[], label: string) => {
    assert.equal(actual.length, target.length, label);
    target.forEach((value, i) => assert.ok(Math.abs(actual[i]! - value) < 1e-6, `${label} coordinate ${i}: ${actual[i]} vs ${value} in`));
  };
  const check = (actual: ReturnType<typeof read>, target: ReturnType<typeof expected>) => {
    near(actual.bend, target.bend, "Bend");
    assert.equal(actual.cut.length, target.cut.length);
    target.cut.forEach((line, i) => near(actual.cut[i]!, line, `Cut line ${i + 1}`));
  };
  const unturned = read(before.bytes);
  const turned = read(after.bytes);
  check(unturned, expected(9, false));
  check(turned, expected(7, true));
  assert.throws(() => check(unturned, expected(7, true)), /Bend coordinate/);
  assert.throws(() => check(turned, expected(7, false)), /Bend coordinate/);
  assert.deepEqual(fs.readFileSync(path.join(data, originalPath)), originalBytes);
  assert.deepEqual(fs.readFileSync(path.join(data, saved)), successorBytes);
  assert.deepEqual(before.files.map((file) => fs.readFileSync(path.join(before.run, file))), originalOutputs);
  t.diagnostic(JSON.stringify({
    saved, before: { dxf: before.dxf, ...unturned }, after: { dxf: after.dxf, ...turned },
    originalOutputHashes: originalOutputs.map((bytes) => createHash("sha256").update(bytes).digest("hex")),
  }));
});

test("editing a saved flanged plate keeps its dependencies in order across Save and reopen", async () => {
  const original = fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url));
  const savedDir = path.join(data, "designs");
  const originalPath = path.join(savedDir, "Flanges.json");
  fs.mkdirSync(savedDir, { recursive: true });
  fs.writeFileSync(originalPath, original);
  const initial = JSON.parse(original.toString("utf8")) as Design;
  assert.ok(initial.drawn);
  const [baseStep, ...bends] = initial.drawn;

  async function openVersion(version: string, width: number, check: (page: Page) => Promise<void>) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await page.goto(url);
      await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: Flanges ${version} (saved)` });
      const timeline = page.locator(".timeline");
      const base = timeline.locator('[data-step="Base"][data-state="built"]');
      await base.waitFor();
      await timeline.locator('[data-step="Lower bend"][data-state="built"]').waitFor();
      await timeline.locator('[data-step="Upper bend"][data-state="off"]').waitFor();
      assert.match((await base.getAttribute("title"))!, new RegExp(`\\b${width} x 6\\b`));
      assert.deepEqual(await timeline.locator("[data-step]").evaluateAll((steps) =>
        steps.map((step) => step.getAttribute("data-step"))), ["Base", "Lower bend", "Upper bend"]);
      await check(page);
    } finally {
      await page.close();
    }
  }

  await openVersion("v1", 12, async (page) => {
    await page.locator('.timeline [data-step="Base"]').press("Enter");
    const width = page.getByLabel("Width", { exact: true });
    assert.equal(await width.inputValue(), "12");
    await width.fill("13");
    await width.press("Enter");
    const update = page.getByRole("button", { name: "Update the part" });
    assert.equal(await update.isEnabled(), true, (await page.locator(".sketch .refusal").allTextContents()).join("\n"));
    await update.press("Enter");
    await page.getByLabel("Your name").fill("Test");
    await page.getByLabel("Why").fill("Widen the base");
    await page.getByRole("button", { name: "Save as next version" }).press("Enter");
    await page.locator(".sketch .saved").waitFor();
  });

  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  await openVersion("v2", 13, async (page) => {
    const result = await page.request.get(new URL("api/designs", url).href);
    assert.ok(result.ok());
    const rows: { design: Design }[] = await result.json();
    const saved = rows.find(({ design }) => design.item === "Flanges" && design.version === "v2")?.design;
    assert.ok(saved);
    assert.deepEqual(saved.drawn, [{ ...baseStep, w: 13 }, ...bends]);
    const part = buildAround(saved).parts.find(({ where }) => where === "Base");
    assert.ok(part?.shape === "sheet" && part.sheetMetal);
    assert.equal(part.sheetMetal.flat.w, 13);
    assert.deepEqual(part.sheetMetal.flat.bends.map(({ edge }) => edge), ["bottom"]);
  });
  assert.deepEqual(fs.readFileSync(originalPath), original);
});

test("a live bend angle keeps folded and developed previews in sync through rollback, Undo and Save", async (t) => {
  const source = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const [base, lower, upper] = source.drawn;
  const item = "Live bend angle";
  const drawn = [{ ...base, w: 13 }, { ...lower, angle: "bend_angle" }, upper];
  const v1 = Buffer.from(JSON.stringify({ ...source, item, drawn, sizes: [{ name: "bend_angle", value: 90 }] }));
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const original = path.join(folder, `${item}.json`);
  fs.writeFileSync(original, v1);

  const serverUrl = new URL("../../server/src/server.ts", import.meta.url).href;
  const withServerProcess = async (run: (origin: string, pid: number) => Promise<void>) => {
    const child = spawn(process.execPath, [...process.execArgv, "--input-type=module", "--eval", `
      const { start } = await import(${JSON.stringify(serverUrl)});
      const testServer = await start(0);
      process.send(testServer.address().port);
      process.once("message", () => testServer.close(() => process.disconnect()));
    `], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
    const exited = once(child, "exit");
    try {
      const port = await Promise.race([
        once(child, "message").then(([port]) => port),
        exited.then(([code]) => { throw new Error(`Bend test server stopped before listening (${code})`); }),
      ]);
      assert.ok(child.pid);
      await run(`http://127.0.0.1:${port}/`, child.pid);
    } finally {
      if (child.connected) child.send("stop");
      assert.equal((await exited)[0], 0);
    }
  };
  const foldedReply = (page: Page, angle: number) => page.waitForResponse((response) => {
    if (!response.url().endsWith("/api/solids") || response.status() !== 200) return false;
    const { design, marker } = response.request().postDataJSON();
    return design.item === item && (marker === undefined || marker >= 2) &&
      design.sizes?.some(({ name, value }: { name: string; value: number }) => name === "bend_angle" && value === angle);
  });
  const panel = (page: Page) => page.getByRole("region", { name: "Developed flat" });
  const showAngle = async (page: Page, response: Awaited<ReturnType<typeof foldedReply>>, angle: 60 | 90) => {
    const { solids } = await response.json() as SolidsAnswer;
    const mesh = solids.find(({ name }) => name === "Base")?.mesh;
    assert.ok(mesh);
    assert.equal(mesh.id, "d1");
    const box = meshBox(mesh);
    const expected = angle === 90 ? [0, 13, -1.4402, 0.0598, 0, 6] : [0, 13, -1.269138106, 0.0598, -0.75, 6];
    expected.forEach((value, i) => assert.ok(Math.abs(box[i]! - value) < 0.006, JSON.stringify(box)));
    const flat = panel(page);
    await flat.getByText(`Lower bend · up ${angle}°`, { exact: true }).waitFor();
    const [, , w, h] = (await flat.getByRole("img").getAttribute("viewBox"))!.split(" ").map(Number);
    assert.equal(w, 13);
    assert.ok(Math.abs(h! - (angle === 90 ? 7.392307068479269 : 7.4495691945960205)) < 1e-9);
    assert.equal(await flat.locator("[data-bend]").count(), 1);
    await page.locator('.timeline [data-step="Lower bend"][data-state="built"]').waitFor();
    await page.locator('.timeline [data-step="Upper bend"][data-state="off"]').waitFor();
    t.diagnostic(JSON.stringify({ angle, id: mesh.id, folded: box, flat: [w, h] }));
  };
  const open = async (page: Page, origin: string, version: "v1" | "v2") => {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(origin);
    const ready = foldedReply(page, version === "v1" ? 90 : 60);
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} ${version} (saved)` });
    await page.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
    return ready;
  };

  let originalPid: number | undefined;
  await withServerProcess(async (origin, pid) => {
    originalPid = pid;
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await showAngle(page, await open(page, origin, "v1"), 90);
      await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
      const angle = page.getByLabel("Value of bend_angle");
      const edit = async () => {
        const reply = foldedReply(page, 60);
        await angle.fill("60");
        await angle.press("Tab");
        return reply;
      };
      let release!: () => void;
      const hold = new Promise<void>((resolve) => { release = resolve; });
      await page.route("**/api/solids", async (route) => {
        await hold;
        await route.continue();
      }, { times: 1 });
      const edited = edit();
      try {
        await panel(page).getByText("Building comparison…", { exact: true }).waitFor();
        assert.equal(await panel(page).getByRole("img").count(), 0);
      } finally {
        release();
      }
      await showAngle(page, await edited, 60);
      const rollback = page.getByLabel("Roll back to");
      await rollback.selectOption({ label: "step 1: Base" });
      await page.locator('.timeline [data-step="Lower bend"][data-state="off"]').waitFor();
      await panel(page).getByText(/comparison unavailable/).waitFor();
      assert.equal(await panel(page).getByRole("img").count(), 0);
      const restored = foldedReply(page, 60);
      await rollback.selectOption({ label: "every step" });
      await showAngle(page, await restored, 60);

      const undone = foldedReply(page, 90);
      await page.getByRole("button", { name: "Undo changes", exact: true }).press("Enter");
      await showAngle(page, await undone, 90);
      assert.equal(await angle.inputValue(), "90");
      await showAngle(page, await edit(), 60);
      await page.getByLabel("Your name").fill("Test");
      await page.getByLabel("Why").fill("Edit the lower bend angle");
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith("/api/save")),
        page.getByRole("button", { name: "Save as next version" }).press("Enter"),
      ]);
      assert.equal(response.status(), 200);
      const saved = await response.json();
      assert.equal(saved.version, "v2");
      assert.deepEqual(saved.design.drawn, drawn);
      assert.deepEqual(saved.design.sizes, [{ name: "bend_angle", value: 60 }]);
      assert.deepEqual(fs.readFileSync(original), v1);
    } finally {
      await page.close();
    }
  });
  await withServerProcess(async (origin, pid) => {
    assert.notEqual(pid, originalPid);
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await showAngle(page, await open(page, origin, "v2"), 60);
      await panel(page).getByText(/not calibrated/).waitFor();
      assert.deepEqual(fs.readFileSync(original), v1);
      t.diagnostic(JSON.stringify({ originalPid, reopenedPid: pid, v1Bytes: v1.length }));
    } finally {
      await page.close();
    }
  });
});

test("a named flange width refuses zero, saves its formula and rebuilds after server restart", async (t) => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8")) as Design;
  assert.ok(fixture.drawn);
  const [base, ...bends] = fixture.drawn;
  assert.equal(base?.kind, "plate");
  const item = "Named flange width";
  const drawn = [{ ...base, w: "span" }, ...bends];
  const initial = { ...fixture, item, drawn, sizes: [{ name: "span", value: 12 }] };
  const original = Buffer.from(JSON.stringify(initial));
  const savedDir = path.join(data, "designs");
  const originalPath = path.join(savedDir, `${item}.json`);
  fs.mkdirSync(savedDir, { recursive: true });
  fs.writeFileSync(originalPath, original);

  const disk = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)).sort()
    .map((file) => [file, fs.readFileSync(file)] as const);
  const catalogue = async (page: Page) => {
    const response = await page.request.get(new URL("api/designs", page.url()).href);
    assert.ok(response.ok());
    return ((await response.json()) as { design: Design }[]).map(({ design }) => design).filter((d) => d.item === item);
  };
  const measure = (design: unknown, width: number) => {
    const part = buildDesign(design).parts.find(({ where }) => where === "Base");
    assert.ok(part?.shape === "sheet" && part.sheetMetal);
    const { geom, flat } = part.sheetMetal;
    const folded = foldedBox(geom).map((coordinate) => Math.abs(coordinate) < 1e-9 ? 0 : coordinate);
    assert.deepEqual(folded, [0, width, 0, 6, 0, 1.5]);
    assert.deepEqual([flat.w, Number(flat.h.toFixed(9))], [width, 7.392307068]);
    assert.deepEqual(flat.bends.map(({ edge, a, b, way, angle }) => [edge, a[0], b[0], way, angle]),
      [["bottom", 0, width, "up", 90]]);
    return { id: part.id, folded, flat: [flat.w, flat.h] };
  };
  const showWidth = async (page: Page, width: number) => {
    const timeline = page.locator(".timeline");
    await timeline.locator(`[data-step="Base"][data-state="built"][title*="${width} x 6"]`).waitFor();
    await timeline.locator('[data-step="Upper bend"][data-state="off"]').waitFor();
    assert.deepEqual(await timeline.locator("[data-step]").evaluateAll((steps) =>
      steps.map((step) => [step.getAttribute("data-step"), step.getAttribute("data-state")])),
    [["Base", "built"], ["Lower bend", "built"], ["Upper bend", "off"]]);
  };
  const open = async (page: Page, origin: string, version: string) => {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(origin);
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} ${version} (saved)` });
  };
  const resize = async (page: Page, value: string) => {
    const span = page.getByLabel("Value of span", { exact: true });
    await span.fill(value);
    await span.press("Tab");
  };

  const before = measure(initial, 12);
  const editing = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  try {
    await open(editing, url, "v1");
    await showWidth(editing, 12);
    await editing.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const save = editing.getByRole("button", { name: "Save as next version" });
    await editing.getByLabel("Your name").fill("Test");
    await editing.getByLabel("Why").fill("Widen the named flange base");
    const originalDisk = disk();
    await resize(editing, "0");
    await editing.locator('.timeline [data-step="Base"][data-state="broken"]').waitFor();
    const [rejected] = await Promise.all([
      editing.waitForResponse((response) => new URL(response.url()).pathname === "/api/save"),
      save.press("Enter"),
    ]);
    assert.equal(rejected.status(), 400);
    const refusal = editing.getByRole("alert").and(editing.getByText(
      'Save refused. "Base": the width and height must be sizes above 0. (Named sizes in use: span = 0.)', { exact: true },
    ));
    await refusal.waitFor();
    t.diagnostic((await refusal.innerText()).trim());
    assert.deepEqual((await catalogue(editing)).map(({ version }) => version), ["v1"]);
    assert.deepEqual(disk(), originalDisk);

    await resize(editing, "13");
    await showWidth(editing, 13);
    const [accepted] = await Promise.all([
      editing.waitForResponse((response) => new URL(response.url()).pathname === "/api/save"),
      save.press("Enter"),
    ]);
    assert.equal(accepted.status(), 200);
    await editing.getByRole("status").filter({ hasText: /^Saved v2 / }).waitFor();
  } finally {
    await editing.close();
  }
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));

  const serverUrl = new URL("../../server/src/server.ts", import.meta.url).href;
  const restarted = spawn(process.execPath, [...process.execArgv, "--input-type=module", "--eval", `
    const { start } = await import(${JSON.stringify(serverUrl)});
    const server = await start(0);
    process.send(server.address().port);
    process.once("message", () => server.close(() => process.disconnect()));
  `], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
  const exited = once(restarted, "exit");
  try {
    const port = await Promise.race([
      once(restarted, "message").then(([port]) => port),
      exited.then(([code]) => { throw new Error(`Restarted test server exited before listening (${code})`); }),
    ]);
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    try {
      await open(page, `http://127.0.0.1:${port}/`, "v2");
      await showWidth(page, 13);
      const saved = (await catalogue(page)).find(({ version }) => version === "v2");
      assert.ok(saved);
      assert.deepEqual(saved.drawn, drawn);
      assert.deepEqual(saved.sizes, [{ name: "span", value: 13 }]);
      const after = measure(saved, 13);
      assert.equal(after.id, before.id);
      t.diagnostic(JSON.stringify({ formula: "span", before, after }));

      await page.locator('.timeline [data-step="Base"]').press("Enter");
      assert.equal(await page.getByLabel("Width", { exact: true }).inputValue(), "span");
      await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
      await resize(page, "14");
      await showWidth(page, 14);
    } finally {
      await page.close();
    }
  } finally {
    if (restarted.connected) restarted.send("stop");
    await exited;
  }
  assert.deepEqual(fs.readFileSync(originalPath), original);
});
