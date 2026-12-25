// WORKLIST C1 slices 2 and 3: the Extrude button on the toolbar. A 2 x 3 sketch pushed 1.5 in is 9 cubic inches, which
// weighs 9 x 0.2836 = 2.55 lb in steel. The solid is in the 3D view while the dialog is open (the preview), stays after OK,
// is a step on the timeline, goes out of the view when the timeline is rolled back before it, and saves in the design file.
import { test, before, after, type TestContext } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type BrowserContext, type Page, type Request } from "playwright";
import { SCHEMA, checkDesign, sketchTools as T, worldBox, type Design } from "@gerarden-cad/core";
import type { SolidsAnswer } from "../../server/src/solids.ts";
import { draftScope, type Checkpoint } from "../src/rescue.ts";
import { recordOf } from "./job-record.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-solids-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { start } = server_;
const { buildApp } = await import("../build.mjs");
const { buildModel } = await import("../src/model.ts");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await start(0);
  // Keep the one-time WASM startup outside browser assertions about replay.
  const { initKernel } = await import("@gerarden-cad/brep");
  await initKernel();
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const shown = (p: Page) => p.locator(".view").getAttribute("data-shown").then(Number);
/** An end table under the solids, where a test moves the Explode slider: it is off on a piece that does not come apart. */
const table = server_.designs().find((d) => d.name.startsWith("End table"))!.design as Design;
const TABLE = { template: table.template, params: table.params }, TABLE_PARTS = buildModel(table).shown.length;

// Geometry interaction tests need the desktop CSS layout, but not a full-resolution
// framebuffer. Keep real WebGL and pointer hit testing while reducing SwiftShader work.
const geometryView = { viewport: { width: 1400, height: 900 }, deviceScaleFactor: 0.5, reducedMotion: "reduce" } as const;

type Control = "Sketch tab" | "Left" | "rollback marker" | "Fillet OK";
type ControlState = { exists: boolean; visible: boolean | null; enabled: boolean | null };
type ControlSample = {
  captured: number;
  timerGapMs: number;
  controls: Partial<Record<Control, ControlState>>;
  markerAtExtrusion: boolean | null;
  sketchSelected: boolean | null;
  leftMatches: "none" | "one" | "multiple" | null;
};

// Read only own data properties. Ignore extras without evaluating accessors or toJSON.
function own(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object") return undefined;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return undefined;
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}
const nonnegativeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function projectControlSample(payload: unknown, targets: readonly Control[]): ControlSample | undefined {
  const nullableBoolean = (value: unknown): value is boolean | null =>
    value === null || typeof value === "boolean";
  try {
    const captured = own(payload, "captured"), timerGapMs = own(payload, "timerGapMs");
    const markerAtExtrusion = own(payload, "markerAtExtrusion"), sketchSelected = own(payload, "sketchSelected");
    const leftMatches = own(payload, "leftMatches");
    if (!nonnegativeInteger(captured) || captured > Date.now() || !nonnegativeInteger(timerGapMs) ||
        !nullableBoolean(markerAtExtrusion) || !nullableBoolean(sketchSelected) ||
        (leftMatches !== null && leftMatches !== "none" && leftMatches !== "one" && leftMatches !== "multiple") ||
        targets.includes("Left") !== (leftMatches !== null)) return undefined;

    const input = own(payload, "controls");
    const controls: ControlSample["controls"] = {};
    for (const target of targets) {
      const state = own(input, target);
      const exists = own(state, "exists"), visible = own(state, "visible"), enabled = own(state, "enabled");
      if (target === "Left" && leftMatches === "multiple" && state === undefined) continue;
      if (exists === false && visible === null && enabled === null && (target !== "Left" || leftMatches === "none")) {
        controls[target] = { exists, visible, enabled };
      } else if (exists === true && typeof visible === "boolean" && typeof enabled === "boolean" &&
                 (target !== "Left" || leftMatches === "one")) {
        controls[target] = { exists, visible, enabled };
      } else {
        return undefined;
      }
    }
    return { captured, timerGapMs, controls, markerAtExtrusion, sketchSelected, leftMatches };
  } catch {
    // A malformed observation cannot affect the action or reach the trace.
    return undefined;
  }
}

function projectTraceInput(payload: unknown) {
  const kind = own(payload, "kind"), target = own(payload, "target"), trusted = own(payload, "trusted");
  const frameMs = own(payload, "frameMs"), captured = own(payload, "captured");
  if (typeof kind !== "string" || !["pointerdown", "click", "input", "change"].includes(kind) ||
      typeof target !== "string" || !["Left", "Sketch on face", "Roll back to", "Fillet", "Cancel",
        "Explode amount", "Combine", "OK", "Sketch tab", "Join tool", "Join target", "viewport"].includes(target) ||
      typeof trusted !== "boolean" || !nonnegativeInteger(frameMs) ||
      !nonnegativeInteger(captured) || captured > Date.now()) return undefined;
  return { kind, target, trusted, frameMs, captured };
}

function projectTraceReady(payload: unknown) {
  const frameMs = own(payload, "frameMs"), maxFrameGapMs = own(payload, "maxFrameGapMs"), captured = own(payload, "captured");
  if (!nonnegativeInteger(frameMs) || !nonnegativeInteger(maxFrameGapMs) ||
      !nonnegativeInteger(captured) || captured > Date.now()) return undefined;
  const number = (key: string) => {
    const value = own(payload, key);
    return nonnegativeInteger(value) && value <= 99999 ? value : null;
  };
  const flag = (key: string) => {
    const value = own(payload, key);
    return typeof value === "boolean" ? value : null;
  };
  const choice = (key: string, allowed: string[]) => {
    const value = own(payload, key);
    return typeof value === "string" && allowed.includes(value) ? value : null;
  };
  const states = ["built", "pending", "off", "failed", "broken", "waiting"];
  const volumes = Object.fromEntries(["Block", "Foot", "Pad", "Far"].map((part) => {
    const value = own(own(payload, "volumes"), part);
    return [part, typeof value === "string" && /^\d{1,8}\.\d{1,8}$/.test(value) ? value : null];
  }));
  return { frameMs, maxFrameGapMs, captured, volumes, shown: number("shown"), programs: number("programs"),
    marker: number("marker"), quickReady: flag("quickReady"), rounded: choice("rounded", states),
    extrude: choice("extrude", states), combine: choice("combine", states), dialog: choice("dialog", ["Fillet", "Combine"]),
    explode: flag("explode"), sketchOnFace: flag("sketchOnFace") };
}

function leftClickEvidence(error: unknown) {
  // Historical Playwright call-log lines describe particular attempts, not the final DOM.
  const message = error instanceof Error ? Object.getOwnPropertyDescriptor(error, "message")?.value : undefined;
  const header = "\nCall log:\n";
  const log = typeof message === "string" && message.length <= 32000 && message.includes(header)
    ? message.slice(message.indexOf(header) + header.length).split("\n").map((line: string) => line.trim()) : [];
  const ready = log.includes("- element is visible, enabled and stable");
  const waiting = log.includes("- waiting for element to be visible, enabled and stable");
  return {
    resolution: log.some((line: string) => line.startsWith("- locator resolved to ")) ? "observed" : "unknown",
    actionability: ready ? "visible, enabled and stable observed" : waiting ? "waiting observed" : "unknown",
    stability: ready ? "stable observed" : log.includes("- element is not stable") ? "unstable observed" : "unknown",
  };
}

function traceAge(captured: number | undefined) {
  if (captured === undefined) return { freshness: "missing", ageMs: null };
  const ageMs = Date.now() - captured;
  return ageMs < 0 ? { freshness: "unknown", ageMs: null } : { freshness: ageMs > 500 ? "stale" : "recent", ageMs };
}

function solidsTrace(t: TestContext, name: string) {
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  const events: object[] = [];
  const ready = new Map<string, NonNullable<ReturnType<typeof projectTraceReady>>>();
  const pending = new Map<Request, { page: string; endpoint: string; id: number; start: number }>();
  let stage = "fixture setup", since = 0, reported = false, requestId = 0;
  let control: Control | undefined, sample: ControlSample | undefined;
  let probeTimer: NodeJS.Timeout | undefined, nodeTicks = 0, lastNodeTick = 0, maxNodeGap = 0, controlStarted = 0;
  let okResult: boolean | undefined, sampleRejected = false, actionFailed = false;
  let leftEvidence: ReturnType<typeof leftClickEvidence> | undefined;
  let leftPointer = false, leftClick = false;
  const push = (event: object) => {
    events.push({ at: ms(), ...event });
    if (events.length > 40) events.shift();
  };
  // Reporting uses only already delivered observations. A stalled renderer cannot hold it up.
  const bestEffort = (run: () => void) => {
    try { run(); } catch { /* Diagnostics must not change the test result. */ }
  };
  const report = () => bestEffort(() => {
    if (reported) return;
    reported = true;
    const { freshness, ageMs } = traceAge(sample?.captured);
    const snapshot = control && sample ? sample.controls[control] : undefined;
    const frame = ready.get("v1");
    console.error("Solids trace " + JSON.stringify({
      name, stage, stageMs: ms() - since, ready: Object.fromEntries(ready), events,
      pending: [...pending.values()].slice(-12).map(({ start, ...r }) => ({ ...r, ms: ms() - start })),
      control: control && {
        target: control, okResult,
        observation: sampleRejected ? "rejected" : freshness,
        sampledDuringAction: sample ? sample.captured >= controlStarted : null,
        ageMs, snapshot, rendererTimerGapMs: sample?.timerGapMs,
        sketchSelected: sample?.sketchSelected, markerAtExtrusion: sample?.markerAtExtrusion,
        nodeTicks, maxNodeGapMs: Math.max(maxNodeGap, ms() - lastNodeTick),
        left: control === "Left" ? {
          resolution: leftEvidence?.resolution ?? "unknown",
          actionability: leftEvidence?.actionability ?? "unknown",
          stability: leftEvidence?.stability ?? "unknown",
          sampledMatches: freshness === "recent" && sample && sample.captured >= controlStarted ? sample.leftMatches : "unknown",
          trustedPointerDown: leftPointer ? "observed" : "unknown",
          trustedClick: leftClick ? "observed" : "unknown",
          rendererFrame: { ...traceAge(frame?.captured), frameMs: frame?.frameMs, maxGapMs: frame?.maxFrameGapMs },
        } : undefined,
      },
    }));
  });
  t.signal.addEventListener("abort", report, { once: true });
  t.after(() => {
    bestEffort(() => clearInterval(probeTimer));
    bestEffort(() => t.signal.removeEventListener("abort", report));
  });
  const watch = async (page: Page, label: string, controls?: "sketch" | "rollback") => {
    page.on("request", (request) => bestEffort(() => {
      const target = new URL(request.url());
      if (target.origin !== new URL(url).origin ||
          !["/api/designs", "/api/solve", "/api/solids", "/api/save"].includes(target.pathname)) return;
      if (pending.size >= 12) pending.delete(pending.keys().next().value!);
      const id = ++requestId;
      pending.set(request, { page: label, endpoint: target.pathname, id, start: ms() });
      push({ page: label, endpoint: target.pathname, id, result: "requested" });
    }));
    page.on("response", (response) => bestEffort(() => {
      const r = pending.get(response.request());
      if (r) push({ page: label, endpoint: r.endpoint, id: r.id, status: response.status(), responseMs: ms() - r.start });
    }));
    const finish = (request: Request, result: "finished" | "failed") => bestEffort(() => {
      const r = pending.get(request);
      if (!r) return;
      pending.delete(request);
      const timing = request.timing();
      push({ page: label, endpoint: r.endpoint, id: r.id, result, durationMs: ms() - r.start,
        browserResponseMs: timing.responseStart, browserEndMs: timing.responseEnd });
    });
    page.on("requestfinished", (r) => finish(r, "finished"));
    page.on("requestfailed", (r) => finish(r, "failed"));
    await page.exposeFunction("solidsTraceSample", (kind: unknown, payload: unknown) => bestEffort(() => {
      if (kind === "ready") {
        const frame = projectTraceReady(payload);
        if (!frame) return;
        ready.set(label, frame);
        if (frame.maxFrameGapMs >= 100) push({ page: label, frame });
      } else if (kind === "controls") {
        if (controls) {
          sample = projectControlSample(payload, controls === "sketch" ? ["Sketch tab", "Left"] : ["rollback marker", "Fillet OK"]);
          sampleRejected = sample === undefined;
        }
      } else if (kind === "input") {
        const input = projectTraceInput(payload);
        if (!input || (input.target === "Left" && controls !== "sketch")) return;
        if (control === "Left" && input.target === "Left" && input.trusted && input.captured >= controlStarted) {
          if (input.kind === "pointerdown") leftPointer = true;
          if (input.kind === "click") leftClick = true;
        }
        push({ page: label, input });
      }
    }));
    await page.addInitScript((controls) => {
      const { solidsTraceSample: send } = window as unknown as {
        solidsTraceSample(kind: "ready" | "input" | "controls", sample: object): Promise<void>;
      };
      if (controls && window === window.top) {
        const state = (element?: Element | null): ControlState => {
          if (!element) return { exists: false, visible: null, enabled: null };
          const { width, height } = element.getBoundingClientRect();
          return {
            exists: true,
            visible: width > 0 && height > 0 && getComputedStyle(element).visibility === "visible",
            enabled: !element.matches(":disabled") && !element.closest('[aria-disabled="true"]'),
          };
        };
        let previous = performance.now(), sending = false;
        // This heartbeat runs independently of frames and never queues a second delivery.
        setInterval(() => {
          const now = performance.now();
          const timerGapMs = Math.round(now - previous);
          previous = now;
          if (sending) return;
          const sketch = controls === "sketch" ? [...document.querySelectorAll('.tabs [role="tab"]')]
            .find((tab) => /^Sketch/.test(tab.textContent?.trim() ?? "")) : undefined;
          const marker = controls === "rollback" ? document.querySelector<HTMLSelectElement>('select[aria-label="Roll back to"]') : null;
          const ok = controls === "rollback" ? [...document.querySelectorAll('[role="dialog"][aria-label="Fillet"] button')]
            .find((button) => button.textContent?.trim() === "OK") : undefined;
          const left = controls === "sketch" ? [...document.querySelectorAll(".views .named button")]
            .filter((button) => button.textContent?.trim() === "Left") : [];
          sending = true;
          void send("controls", {
            captured: Date.now(), timerGapMs,
            controls: controls === "sketch" ? { "Sketch tab": state(sketch),
              ...(left.length <= 1 ? { Left: state(left[0]) } : {}) } :
              { "rollback marker": state(marker), "Fillet OK": state(ok) },
            markerAtExtrusion: marker ? marker.value === "2" : null,
            sketchSelected: sketch ? sketch.getAttribute("aria-selected") === "true" : null,
            leftMatches: controls !== "sketch" ? null : left.length === 0 ? "none" : left.length === 1 ? "one" : "multiple",
          } satisfies ControlSample).catch(() => {}).finally(() => { sending = false; });
        }, 250);
      }
      const namedTargets = ["Sketch on face", "Roll back to", "Fillet", "Cancel", "Explode amount", "Combine", "OK"];
      const allowed = (value: string | null | undefined, choices: string[]) => value && choices.includes(value) ? value : null;
      for (const kind of ["pointerdown", "click", "input", "change"]) {
        document.addEventListener(kind, (event) => {
          if (!(event.target instanceof Element)) return;
          const el = event.target.closest("button, input, select, canvas");
          if (!el) return;
          const label = el.getAttribute("aria-label") ?? el.closest("label")?.textContent?.trim();
          const target = (controls === "sketch" && el.matches(".views .named button") && el.textContent?.trim() === "Left" ? "Left" : null)
            ?? allowed(label ?? el.textContent?.trim(), namedTargets)
            ?? (el.matches('[role="tab"]') && /^Sketch\b/.test(el.textContent ?? "") ? "Sketch tab" : null)
            ?? (label?.startsWith("Tool (") ? "Join tool" : label?.startsWith("Target (") ? "Join target" : null)
            ?? (el.matches(".view canvas") ? "viewport" : null);
          if (target) void send("input", { kind, target, trusted: event.isTrusted, frameMs: Math.round(performance.now()), captured: Date.now() }).catch(() => {});
        }, true);
      }
      let previous = performance.now(), sampled = previous, maxGap = 0, sendingFrame = false;
      requestAnimationFrame(function frame() {
        const now = performance.now();
        maxGap = Math.max(maxGap, now - previous);
        previous = now;
        if (!sendingFrame && now - sampled >= 250) {
          const view = document.querySelector(".view");
          const number = (element: Element | null, attr: string) => {
            const raw = element?.getAttribute(attr);
            return raw && /^\d{1,5}$/.test(raw) ? Number(raw) : null;
          };
          const row = (step: string) => allowed(document.querySelector(`.timeline [data-step="${step}"]`)?.getAttribute("data-state"),
            ["built", "pending", "off", "failed", "broken", "waiting"]);
          const dialog = document.querySelector('[role="dialog"][aria-label="Fillet"], [role="dialog"][aria-label="Combine"]');
          const text = view?.querySelector("[data-modelled]")?.textContent ?? "";
          const volumes = Object.fromEntries(["Block", "Foot", "Pad", "Far"].map((part) => [
            part, text.match(new RegExp(`${part}: (\\d+\\.\\d+) cu in`))?.[1] ?? null,
          ]));
          sendingFrame = true;
          void send("ready", {
            frameMs: Math.round(now), maxFrameGapMs: Math.round(maxGap), captured: Date.now(),
            shown: number(view, "data-shown"), programs: number(view, "data-programs"),
            quickReady: view?.getAttribute("data-quick-ready") === "yes",
            rounded: row("Rounded"), extrude: row("Extrude 1"), combine: row("Combine 1"), volumes,
            marker: number(document.querySelector('select[aria-label="Roll back to"] option:checked'), "value"),
            dialog: dialog?.getAttribute("aria-label") ?? null,
            explode: !!document.querySelector('input[aria-label="Explode amount"]'),
            sketchOnFace: Array.from(document.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Sketch on face"),
          }).catch(() => {}).finally(() => { sendingFrame = false; });
          sampled = now;
          maxGap = 0;
        }
        requestAnimationFrame(frame);
      });
    }, controls);
  };
  return {
    watch: (page: Page, label: string, controls?: "sketch" | "rollback") =>
      watch(page, label, controls).catch(() => bestEffort(() => push({ page: label, trace: "setup unavailable" }))),
    report,
    async observeLeft(click: () => Promise<void>) {
      try {
        await click();
      } catch (error) {
        bestEffort(() => { leftEvidence = leftClickEvidence(error); });
        throw error;
      }
    },
    reportFailure() {
      actionFailed = true;
      report();
    },
    async close(page: Page) {
      try { await page.close(); } catch (error) {
        if (!actionFailed) throw error;
      }
    },
    step(next: string, target?: Control) {
      stage = next;
      since = ms();
      control = target;
      bestEffort(() => {
        clearInterval(probeTimer);
        if (target) {
          controlStarted = Date.now();
          nodeTicks = maxNodeGap = 0;
          lastNodeTick = since;
          okResult = undefined;
          probeTimer = setInterval(() => bestEffort(() => {
            const now = ms();
            nodeTicks++;
            maxNodeGap = Math.max(maxNodeGap, now - lastNodeTick);
            lastNodeTick = now;
          }), 250).unref();
        }
        push({ stage });
      });
    },
    okResolved(enabled: boolean) { okResult = enabled; },
    // These functional stages can span software-renderer stalls. Match the existing
    // 10-second solids action/preview waits without changing the page defaults.
    async functional<T>(formerTimeout: number, run: (options: { timeout: number }) => Promise<T>) {
      const result = await run({ timeout: 10000 });
      const durationMs = ms() - since;
      if (durationMs >= formerTimeout) console.info("Solids slow functional wait " + JSON.stringify({
        name, stage, durationMs, formerTimeout, ready: Object.fromEntries(ready), events,
      }));
      return result;
    },
  };
}

test("B7 a semicircle drawn on a picked left face extrudes outward and reopens", async (t) => {
  const trace = solidsTrace(t, "B7 left-face Arc");
  const item = "Left face arc";
  const fixture: Design = { schema: SCHEMA, customer: "Synthetic", job: "Faces", item, version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [
      { kind: "plate", name: "Support", stock: "sheet 16ga", plane: "side", at: [7, 11, 3], toward: true, w: 10, h: 8 },
    ] };
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${item}.json`);
  const original = Buffer.from(JSON.stringify(fixture));
  fs.writeFileSync(file, original);

  const open = async (p: Page, version: string) => {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
  };
  const card = (p: Page) => p.locator('[data-source-sketch="Sketch 1"]');
  const extruded = (p: Page) => p.locator('.timeline [data-step="Extrude 1"][data-state="built"]');
  const p = await browser.newPage(geometryView);
  p.setDefaultTimeout(6000);
  try {
    await trace.watch(p, "v1", "sketch");
    trace.step("open v1 and wait for support view");
    await open(p, "v1");
    await p.locator('.view[data-shown="1"]').waitFor();
    trace.step("open Sketch tab", "Sketch tab");
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    trace.step("select Left view", "Left");
    await trace.observeLeft(() => p.locator(".views .named").getByRole("button", { name: "Left", exact: true }).click());
    trace.step("enable Sketch on face");
    await trace.functional(6000, (options) => p.getByRole("button", { name: "Sketch on face", exact: true }).click(options));
    trace.step("pick left face on canvas");
    const box = await p.getByRole("img", { name: /^3D view/ }).boundingBox();
    assert.ok(box);
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    const sketch = card(p), drawing = sketch.getByRole("img");
    trace.step("draw three-point Arc");
    await sketch.getByRole("button", { name: "Arc", exact: true }).click();
    await drawing.scrollIntoViewIfNeeded();
    const points = await drawing.evaluate((el, local) => {
      const svg = el as SVGSVGElement, { width, height } = svg.viewBox.baseVal;
      // The blank sketch frame has its midpoint at local (3, 2).
      return local.map(([x, y]) => {
        const pt = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
        return [Math.round(pt.x), Math.round(pt.y)] as const;
      });
    }, [[4, 2], [2.5, 3.5], [1, 2]]);
    for (const point of points) await p.mouse.click(...point);
    await drawing.locator("path.item.arc").waitFor();
    trace.step("snap the closing Line");
    await sketch.getByRole("button", { name: "Line", exact: true }).click();
    await drawing.locator('[data-point="p2"]').click();
    await drawing.locator('[data-point="p1"]').click();
    await drawing.locator("line.item").waitFor({ state: "attached" });
    await sketch.getByRole("button", { name: "Line", exact: true }).click();
    for (const [kind, target, status] of [
      ["fixed", "p1", /^3 sizes to go/],
      ["fixed", "p3", /^1 size to go/],
      ["horizontal", "l1", /^Fully sized\.$/],
    ] as const) {
      trace.step(`apply ${kind} to ${target} and wait for ${status.source}`);
      await sketch.getByLabel("Lock kind").selectOption(kind);
      await sketch.getByLabel("Lock on").fill(target);
      await sketch.getByRole("button", { name: "Add lock" }).click();
      await sketch.locator(".solved").filter({ hasText: status }).waitFor();
      trace.step(`verified sketch readiness: ${status.source}`);
    }
    trace.step("build Away Extrude");
    await p.getByRole("button", { name: "Extrude", exact: true }).click();
    const dialog = p.getByRole("dialog", { name: "Extrude" });
    await dialog.getByLabel("Direction").selectOption("away");
    await dialog.getByRole("button", { name: "OK" }).click();
    await extruded(p).waitFor();
    trace.step("Save v2");
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Extrude the semicircle from the left face");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const saved = await response.json();
    assert.ok(response.ok() && saved.ok, saved.refusal);
    await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
  } catch (error) {
    trace.reportFailure();
    throw error;
  } finally {
    await trace.close(p);
  }

  trace.step("fresh browser page");
  const fresh = await browser.newPage(geometryView);
  fresh.setDefaultTimeout(6000);
  try {
    await trace.watch(fresh, "v2");
    trace.step("reopen v2 and wait for solid replay");
    const [built] = await Promise.all([
      fresh.waitForResponse((r) => r.url().endsWith("/api/solids")
        && r.ok() && r.request().postDataJSON().design?.version === "v2"
        && r.request().postDataJSON().design?.item === item),
      open(fresh, "v2"),
    ]);
    await extruded(fresh).waitFor();
    trace.step("verify replay geometry and saved catalogue entry");
    const answer: SolidsAnswer = await built.json();
    assert.equal(answer.solids.length, 1);
    const solid = answer.solids[0]!;
    assert.equal(solid.mesh.id, "solid:Extrude 1");
    const radius = 1.5;
    assert.ok(Math.abs(solid.volume - Math.PI * radius ** 2 / 2) < 1e-6, `volume: ${solid.volume}`);
    // From the left of the support, "Away" follows -X from 7 to 6. Sketch x and y follow world Y and Z.
    const expectedBounds = [6, 7, 12, 15, 5, 6.5];
    assert.equal(solid.box.length, expectedBounds.length);
    for (const [i, bound] of solid.box.entries()) assert.ok(Math.abs(bound - expectedBounds[i]!) < 1e-5, `bounds: ${solid.box}`);

    const catalogue = await fresh.request.get(new URL("api/designs", url).href);
    assert.ok(catalogue.ok());
    const entries: { design: Design; saved?: string }[] = await catalogue.json();
    const entry = entries.find(({ design }) => design.item === item && design.version === "v2");
    assert.ok(entry?.saved);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, entry.saved), "utf8")), entry.design);
    const [support, sketch, extrude] = entry.design.drawn!;
    assert.deepEqual(support, fixture.drawn?.[0]);
    const [source] = buildModel(fixture).parts;
    assert.ok(source?.shape === "sheet");
    const actualSupport = buildModel(entry.design).parts.find(({ id }) => id === source.id);
    assert.deepEqual(actualSupport, source);
    assert.equal(worldBox(source)[0], 7);
    assert.ok(sketch?.kind === "sketch");
    assert.deepEqual([sketch.plane, sketch.at, sketch.toward ?? false], ["side", [7, 11, 3], false]);
    assert.deepEqual(sketch.items, { a1: { arc: ["p3", "p1", "p2"] }, l1: { line: ["p2", "p1"] } });
    assert.deepEqual(sketch.locks, { k1: { fixed: "p1" }, k2: { fixed: "p3" }, k3: { horizontal: "l1" } });
    assert.deepEqual(sketch.points, { p1: [4, 2], p2: [1, 2], p3: [2.5, 2] });
    const centre = sketch.points.p3!;
    const cx = centre[0]!, cy = centre[1]!;
    const angle = (point: string) => Math.atan2(sketch.points[point]![1] - cy, sketch.points[point]![0] - cx);
    const start = angle("p1"), sweep = (angle("p2") - start + 2 * Math.PI) % (2 * Math.PI);
    assert.ok(Math.abs(sweep - Math.PI) < 1e-6);
    const mid = [cx + radius * Math.cos(start + sweep / 2), cy + radius * Math.sin(start + sweep / 2)];
    assert.ok(Math.hypot(mid[0]! - 2.5, mid[1]! - 3.5) < 1e-6, `through point: ${mid}`);
    assert.ok(extrude?.kind === "extrude");
    assert.deepEqual([extrude.sketch, extrude.distance, extrude.way], [sketch.name, 1, "away"]);
    trace.step("wait for reopened sketch to be fully sized");
    await fresh.getByRole("tab", { name: /^Sketch/ }).click();
    await card(fresh).locator(".solved").filter({ hasText: /^Fully sized\.$/ }).waitFor();

    trace.step("verify original bytes");
    assert.deepEqual(fs.readFileSync(file), original);
  } catch (error) {
    trace.reportFailure();
    throw error;
  } finally {
    await trace.close(fresh);
  }
});

for (const [width, height, deviceScaleFactor] of [[1536, 864, 1.25], [1280, 720, 1.5], [375, 640, 1]] as const) {
  test(`solid dialog keeps overflowing validation readable at ${width}×${height}, DPR ${deviceScaleFactor}`, async () => {
    const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [2, 3]).sketch;
    Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
    const item = `Dialog scroll ${width}`;
    const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item, version: "v1",
      qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
        profile, { kind: "extrude", name: "Block", sketch: profile.name, distance: 4 },
      ],
    };
    const savedDir = path.join(data, "designs");
    fs.mkdirSync(savedDir, { recursive: true });
    fs.writeFileSync(path.join(savedDir, `${item}.json`), JSON.stringify(design));
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, reducedMotion: "reduce" });
    const tool = page.getByRole("button", { name: "Fillet", exact: true });
    const dialog = page.getByRole("dialog", { name: "Fillet", exact: true });
    const radius = dialog.getByLabel("Radius");
    const ok = dialog.getByRole("button", { name: "OK" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const step = page.locator('.timeline [data-step="Fillet 1"][data-state="built"]');
    try {
      await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await page.goto(url);
      await page.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} v1 (saved)` });
      await page.locator('.timeline [data-step="Block"][data-state="built"]').waitFor();
      assert.equal(await page.evaluate(() => devicePixelRatio), deviceScaleFactor);
      await tool.press("Enter");
      await radius.fill("0");
      const alert = dialog.getByRole("alert").filter({ hasText: /^Enter a radius greater than 0/ });
      await alert.waitFor();
      assert.ok(await ok.isDisabled());

      // Exercise the real validation and controls with dialog content that exceeds each viewport.
      await radius.evaluate((input) => {
        const help = input.ownerDocument.getElementById(input.getAttribute("aria-describedby") ?? "");
        if (!help || !input.closest('[role="dialog"]')?.contains(help)) throw new Error("Radius input has no help in its dialog");
        help.textContent = `${help.textContent} `.repeat(9);
      });
      await dialog.getByLabel("Edge group").locator("option").first().evaluate((option) => {
        option.textContent = `${option.textContent} `.repeat(5);
      });
      const layout = await dialog.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return { bottom: box.bottom, clientHeight: element.clientHeight, scrollHeight: element.scrollHeight,
          clientWidth: element.clientWidth, scrollWidth: element.scrollWidth };
      });
      assert.ok(layout.bottom <= height && layout.scrollHeight > layout.clientHeight, JSON.stringify(layout));
      assert.equal(layout.scrollWidth, layout.clientWidth, JSON.stringify(layout));

      for (const [target, beginning] of [[radius.locator(".."), "Radius"], [alert, "Enter a radius"]] as const) {
        await target.evaluate((element) => element.scrollIntoView({ block: "center" }));
        const visible = await target.evaluate((element, expected) => {
          const text = element.firstChild;
          if (!text?.textContent?.startsWith(expected)) return false;
          const range = document.createRange();
          range.setStart(text, 0);
          range.setEnd(text, 4);
          const start = range.getBoundingClientRect();
          return start.width >= 15 && [1, 14].every((offset) =>
            element.contains(document.elementFromPoint(start.left + offset, start.top + start.height / 2)));
        }, beginning);
        assert.ok(visible, `${beginning} begins inside the scrolled dialog`);
      }
      assert.ok(await dialog.evaluate((element) => element.scrollTop > 0));
      await radius.focus();
      await page.keyboard.press("Tab");
      assert.equal(await cancel.evaluate((button) => button === document.activeElement), true);
      await page.keyboard.press("Enter");
      await dialog.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement?.matches("[data-fillet]"));
      assert.equal(await step.count(), 0);

      await tool.press("Enter");
      await radius.fill("1/4");
      await page.waitForFunction(() => !document.querySelector("[data-solid-ok]")?.matches(":disabled"));
      await radius.focus();
      await page.keyboard.press("Tab");
      assert.equal(await ok.evaluate((button) => button === document.activeElement), true);
      await page.keyboard.press("Enter");
      await step.waitFor();
      await page.getByRole("tab", { name: /^Sketch/ }).press("Enter");
      await page.getByLabel("Your name").fill("Test");
      await page.getByLabel("Why").fill("Save a valid edge finish");
      const [save] = await Promise.all([
        page.waitForResponse((response) => response.url().endsWith("/api/save")),
        page.getByRole("button", { name: /^Save as/ }).press("Enter"),
      ]);
      const answer = await save.json();
      assert.ok(save.ok() && answer.ok, answer.refusal);
      await page.locator(".sketch .saved").waitFor();
    } finally {
      await page.close();
    }
  });
}

for (const transition of ["cancel after opening from rollback", "move rollback with an open dialog"] as const) {
  test(`C4 rollback: ${transition}`, async (t) => {
    const trace = solidsTrace(t, `C4 rollback: ${transition}`);
    const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [2, 3]).sketch;
    const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Rollback probe", version: "v1",
      qty: 1, ...TABLE, overrides: [], drawn: [
        profile, { kind: "extrude", name: "Block", sketch: profile.name, distance: 4 },
        { kind: "fillet", name: "Rounded", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 },
      ],
    };
    const p = await browser.newPage(geometryView);
    p.setDefaultTimeout(5000);
    const markers: (number | undefined)[] = [];
    try {
      await trace.watch(p, "rollback", transition === "move rollback with an open dialog" ? "rollback" : undefined);
      trace.step("open initial catalogue");
      await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      p.on("request", (r) => {
        if (r.url().endsWith("/api/solids")) markers.push(r.postDataJSON().marker);
      });
      await p.goto(url);
      // Wait for the initial design list so a late response cannot replace the uploaded fixture.
      const selectedDesign = p.locator('select[aria-label="Design"] option:checked');
      await selectedDesign.waitFor({ state: "attached" });
      trace.step("upload rollback probe and wait for initial replay");
      const [initialReplay] = await Promise.all([
        p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.request().postDataJSON().design.item === design.item),
        p.locator("input[type=file]").setInputFiles({
          name: "Rollback probe.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
        }),
      ]);
      const initial = await initialReplay.json();
      assert.ok(initialReplay.ok() && initial.ok, initial.refusal ?? `Initial replay HTTP ${initialReplay.status()}`);
      assert.deepEqual(initial.solids[0].steps.map(({ sourceName, status }: { sourceName: string; status: string }) =>
        [sourceName, status]), [["Block", "ok"], ["Rounded", "ok"]]);
      const row = p.locator('.timeline button[data-step="Rounded"]');
      const marker = p.getByLabel("Roll back to"), view = p.locator(".view");
      const volume = (value: string, stage?: "initial rollback") => {
        trace.step(`wait for Block: ${value} cu in`);
        // Observe the visible readout on rendering frames.
        const wait = (options?: { timeout: number }) => p.waitForFunction((expected) => {
          const readout = document.querySelector("[data-modelled]");
          if (!readout?.textContent?.replace(/\s+/g, " ").toLowerCase().includes(expected.toLowerCase()) ||
              !readout.checkVisibility() || getComputedStyle(readout).visibility !== "visible") return false;
          const { width, height } = readout.getBoundingClientRect();
          return width > 0 && height > 0;
        }, `Block: ${value} cu in`, options);
        return stage === "initial rollback" ? trace.functional(5000, wait) : wait();
      };
      const dialog = p.getByRole("dialog", { name: "Fillet" }), ok = dialog.getByRole("button", { name: "OK" });
      trace.step("wait for selected probe and built Timeline row");
      await selectedDesign.filter({ hasText: /^Rollback probe\.json \(opened\)$/ }).waitFor({ state: "attached" });
      await row.and(p.locator(".built")).waitFor();
      // A built Timeline row can arrive before its mesh and idle renderer warmup.
      await volume("23.14");
      trace.step("wait for shown probe and renderer warmup");
      await view.and(p.locator(`[data-shown="${TABLE_PARTS + 1}"][data-quick-ready="yes"]`)).waitFor();
      if (transition === "cancel after opening from rollback") {
        trace.step("move rollback marker to the extrusion");
        await marker.selectOption("2");
        await volume("24.00", "initial rollback");
        trace.step("open the Fillet dialog from Timeline");
        await row.click();
        await ok.waitFor();
        await volume("23.14");
      } else {
        trace.step("open the Fillet dialog from Timeline");
        await row.click();
      }
      const apart = p.getByLabel("Explode amount");
      trace.step("set Explode amount");
      await apart.fill("0.47");
      const losses = await view.evaluateHandle((el) => {
        const counts: (string | null)[] = [];
        new MutationObserver((records) => {
          counts.push(...records.map((r) => r.oldValue), el.getAttribute("data-shown"));
        }).observe(el, { attributes: true, attributeFilter: ["data-shown"], attributeOldValue: true });
        return counts;
      });
      if (transition === "move rollback with an open dialog") {
        trace.step("move rollback marker to the extrusion", "rollback marker");
        await marker.selectOption("2");
        // Let the worker apply rollback while the full-design dialog preview stays visible.
        trace.step("wait for Timeline Fillet off state");
        await row.and(p.locator(".off")).waitFor();
        await volume("23.14");
        trace.step("verify Fillet OK after marker move", "Fillet OK");
        const enabled = await ok.isEnabled();
        trace.okResolved(enabled);
        assert.ok(enabled, "Fillet OK should stay enabled after moving the rollback marker");
        trace.step("verify Explode amount after marker move");
        assert.equal(await trace.functional(5000, (options) => apart.inputValue(options)), "0.47");
        assert.deepEqual(markers, [undefined]);
      }
      trace.step("cancel Fillet and restore Timeline focus");
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await p.waitForFunction(() => document.activeElement?.matches('.timeline button[data-step="Rounded"]'));
      const startedRolled = transition === "cancel after opening from rollback";
      assert.equal(await row.getAttribute("data-state"), startedRolled ? "built" : "off");
      await volume(startedRolled ? "23.14" : "24.00");
      trace.step("verify settled rollback requests, viewport and Explode amount");
      await p.waitForTimeout(350); // Beyond the request debounce.
      assert.deepEqual(markers, startedRolled ? [undefined, 2, undefined] : [undefined, 2]);
      assert.equal(await shown(p), TABLE_PARTS + 1);
      assert.equal(await apart.inputValue(), "0.47");
      assert.ok((await losses.jsonValue()).every((count) => count === String(TABLE_PARTS + 1)));
      assert.equal(await selectedDesign.textContent(), "Rollback probe.json (opened)");
    } catch (error) {
      trace.reportFailure();
      throw error;
    } finally {
      await trace.close(p);
    }
  });
}

async function shellJoinPage(steps: object[], testBody: (p: Page) => Promise<void>, padX = 1) {
  const box = (name: string, x: number) => {
    const s = T.rectangle(T.newSketch(name + " sketch", "top", [x, 0, 0]), [0, 0], [2, 3]).sketch;
    Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
    return [s, { kind: "extrude", name, sketch: s.name, distance: 1.5 }];
  };
  const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Shell after Join", version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [...box("Foot", 0), ...box("Pad", padX), ...box("Tray", 10), ...steps] };
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(7000);
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator('select[aria-label="Design"] option:checked').waitFor({ state: "attached" });
    await p.locator("input[type=file]").setInputFiles({
      name: "Shell after Join.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
    });
    await p.locator('.timeline [data-step="Tray"][data-state="built"]').waitFor();
    await testBody(p);
  } finally { await p.close(); }
}

const union = { kind: "combine", name: "Union", op: "join", into: "Foot", tool: "Pad" };
const shellPart = (p: Page) => p.getByRole("dialog", { name: "Shell" }).getByLabel("Part");

test("Shell after Join excludes the consumed tool until Undo", () => shellJoinPage([], async p => {
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  await p.locator("[data-combine]").click();
  await p.locator("[data-solid-ok]").click();
  await p.locator('.timeline [data-step="Combine 1"][data-state="built"]').waitFor();
  await p.locator("[data-shell]").click();
  assert.deepEqual(await shellPart(p).locator("option").allTextContents(), ["Tray"]);
  await p.locator("[data-solid-cancel]").click();
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.locator('.view[data-shown="3"]').waitFor();
  await p.locator("[data-shell]").click();
  assert.deepEqual(await shellPart(p).locator("option").allTextContents(), ["Foot", "Pad", "Tray"]);
  await shellPart(p).selectOption("Pad");
  await p.locator("[data-solid-ok]").click();
  await p.locator('.timeline [data-step="Shell 1"][data-state="built"]').waitFor();
}));

for (const suppressed of [true, false]) {
  test(`Shell after Join offers the tool when Join is ${suppressed ? "suppressed" : "broken"}`, () =>
    shellJoinPage([{ ...union, off: suppressed }], async p => {
      await p.locator(`.timeline [data-step="Union"][data-state="${suppressed ? "off" : "broken"}"]`).waitFor();
      await p.locator("[data-shell]").click();
      await shellPart(p).selectOption("Pad");
      await p.locator("[data-solid-ok]").click();
      await p.locator('.timeline [data-step="Shell 1"][data-state="built"]').waitFor();
    }, suppressed ? 1 : 5));
}

const hollow = { kind: "shell", name: "Hollow", into: "Pad", open: { axis: "Z", side: "max" }, thickness: 0.25 };

test("Shell after Join keeps an unavailable saved target and its refusal until explicitly changed", () =>
  shellJoinPage([union, hollow], async p => {
    const row = p.locator('.timeline [data-step="Hollow"][data-state="broken"]');
    await row.click();
    const part = shellPart(p);
    assert.equal(await part.inputValue(), "Pad");
    assert.match(await part.locator("option:checked").innerText(), /Pad/);
    assert.ok(await part.locator("option:checked").isDisabled());
    await p.locator(".solid-dialog [role=alert]").filter({ hasText: /Pad.*consumed.*Foot/ }).waitFor();
    assert.ok(await p.locator("[data-solid-ok]").isDisabled());
    await p.locator("[data-solid-cancel]").click();
    await row.click();
    assert.equal(await part.inputValue(), "Pad");
    await part.selectOption("Tray");
    await p.locator("[data-solid-ok]").click();
    await p.locator('.timeline [data-step="Hollow"][data-state="built"]').waitFor();
  }));

test("Shell after Join checks only earlier joins when editing a step", () =>
  shellJoinPage([{ ...hollow, into: "Tray" }, union], async p => {
    await p.locator('.timeline [data-step="Union"][data-state="built"]').waitFor();
    await p.locator('.timeline [data-step="Hollow"]').click();
    assert.deepEqual(await shellPart(p).locator("option").allTextContents(), ["Foot", "Pad", "Tray"]);
  }));

test("Shell after Join does not reuse a stale or incomplete replay for a tool", { timeout: 30000 }, () =>
  shellJoinPage([union], async p => {
    const marker = p.getByLabel("Roll back to");
    const joinRow = p.locator('.timeline [data-step="Union"]');
    await joinRow.and(p.locator(".broken")).waitFor();
    // Deliver a superseded full replay even after the app aborts its request.
    await p.evaluate(() => {
      const send = window.fetch.bind(window);
      window.fetch = (input, init) => input === "/api/solids" ? send(input, { ...init, signal: undefined }) : send(input, init);
    });
    await marker.selectOption("6");
    await p.locator('.timeline [data-step="Pad"][data-state="built"]').waitFor();
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    let ready = () => {};
    const held = new Promise<void>(resolve => { ready = resolve; });
    let full = 0;
    await p.route("**/api/solids", async route => {
      if (route.request().postDataJSON().marker !== undefined || ++full > 2) return route.continue();
      const response = await route.fetch();
      if (full === 1) {
        ready();
        await gate;
        return route.fulfill({ response });
      }
      const answer = await response.json();
      const foot = answer.solids.find((s: { name: string }) => s.name === "Foot");
      foot.steps = foot.steps.filter((r: { sourceName: string }) => r.sourceName !== "Union");
      await route.fulfill({ response, json: answer });
    });
    const [old] = await Promise.all([p.waitForRequest("**/api/solids"), marker.selectOption({ label: "every step" })]);
    await held;
    await marker.selectOption("5");
    await p.locator('.timeline [data-step="Pad"][data-state="built"]').waitFor();
    // The current replay lacks the Join row. Neither the live Pad at rollback
    // nor the late broken Join proves that the tool is available now.
    await marker.selectOption({ label: "every step" });
    await joinRow.and(p.locator(".unavailable")).waitFor();
    const delivered = p.waitForEvent("requestfinished", r => r === old);
    release();
    await delivered;
    await p.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    assert.equal(await joinRow.getAttribute("data-state"), "unavailable");
    await p.locator("[data-shell]").click();
    await p.locator("[data-solid-ok]:enabled").waitFor();
    assert.deepEqual(await shellPart(p).locator("option").allTextContents(), ["Tray"]);
    await p.locator("[data-solid-cancel]").click();
    await marker.selectOption("6");
    await p.locator('.timeline [data-step="Pad"][data-state="built"]').waitFor();
    await marker.selectOption({ label: "every step" });
    await joinRow.and(p.locator(".broken")).waitFor();
    await p.locator("[data-shell]").click();
    assert.deepEqual(await shellPart(p).locator("option").allTextContents(), ["Pad", "Tray"]);
  }, 5));

test("Shell after Join is disabled when no independent box remains", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await openCombine(p);
    await p.locator('.timeline [data-step="Union"][data-state="built"]').waitFor();
    assert.ok(await p.locator("[data-shell]").isDisabled());
  } finally { await p.close(); }
});

test("C7 Shell limits targets to earlier untouched boxes and ignores late replies", async () => {
  const base = T.rectangle(T.newSketch("Base", "top", [0, 0, 0]), [0, 0], [8, 6]).sketch;
  const round = T.circle(T.newSketch("Round", "top", [10, 0, 0]), [0, 0], [1, 0]).sketch;
  const box = { kind: "extrude", sketch: base.name, distance: 4 };
  const drawn = [base, round, { ...box, name: "Tray" }, { ...box, name: "Bevelled" },
    { kind: "chamfer", name: "Bevel", into: "Bevelled", edges: { straightAxis: "X" }, d: 0.25 },
    { ...box, name: "Cylinder", sketch: round.name }, { ...box, name: "Hidden", off: true },
    { kind: "shell", name: "Hollow", into: "Tray", open: { axis: "Z", side: "max" }, thickness: 0.5 },
    { ...box, name: "Later" }];
  const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Shell targets", version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const dialog = p.getByRole("dialog", { name: "Shell" }), wall = dialog.getByLabel("Wall thickness");
  const ok = dialog.getByRole("button", { name: "OK" });
  const tray = p.locator("[data-modelled]").filter({ hasText: "Tray: 69.50 cu in" });
  const gate = () => {
    let resolve = () => {};
    const promise = new Promise<void>(r => { resolve = r; });
    return { promise, resolve };
  };
  const held = gate(), release = gate(), done = gate();
  try {
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles({
      name: "Targets.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
    });
    await tray.waitFor();
    await p.locator('.timeline [data-step="Hollow"]').click();
    assert.deepEqual(await dialog.getByLabel("Part").locator("option").allTextContents(), ["Tray"]);
    await p.route("**/api/solids", async route => {
      const response = await route.fetch();
      held.resolve();
      await release.promise;
      await route.fulfill({ response });
      done.resolve();
    }, { times: 1 });
    await wall.fill("0.25");
    await held.promise;
    assert.ok(await ok.isDisabled());
    assert.ok(await tray.isVisible());
    await wall.fill("3");
    await dialog.getByRole("alert").waitFor();
    release.resolve();
    await done.promise;
    assert.ok(await ok.isDisabled());
    assert.ok(await tray.isVisible());
    await wall.press("Escape");
    await p.locator('.timeline [data-step="Hollow"]').click();
    await dialog.getByLabel("Opening axis").selectOption("X");
    await ok.click();
    await p.locator("[data-modelled]").filter({ hasText: "Tray: 79.50 cu in" }).waitFor();
    assert.deepEqual(await p.locator(".timeline [data-step]").evaluateAll(rows => rows.map(r => r.getAttribute("data-step"))), drawn.map(d => d.name));
    await p.locator("[data-shell]").click();
    assert.deepEqual(await dialog.getByLabel("Part").locator("option").allTextContents(), ["Later"]);
  } finally { release.resolve(); await p.close(); }
});

test("C7 Shell previews, cancels, undoes and saves edits in place", async () => {
  const profile = T.rectangle(T.newSketch("Base", "top", [0, 0, 0]), [0, 0], [8, 6]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 8 }, k7: { size: "l2", value: 6 } });
  const drawn = [profile, { kind: "extrude", name: "Tray", sketch: profile.name, distance: 4 }];
  const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Open tray", version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const tool = p.locator("[data-shell]"), row = p.locator('.timeline [data-step="Shell 1"]');
  const dialog = p.getByRole("dialog", { name: "Shell" }), wall = dialog.getByLabel("Wall thickness");
  const ok = dialog.getByRole("button", { name: "OK" });
  const volume = (n: string) => p.locator("[data-modelled]").filter({ hasText: `Tray: ${n} cu in` }).waitFor();
  const save = async () => {
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Open the tray");
    const [response] = await Promise.all([p.waitForResponse(r => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click()]);
    const answer = await response.json();
    assert.ok(answer.ok, answer.refusal);
    await p.locator(".sketch .saved").waitFor();
    return path.join(data, answer.saved);
  };
  try {
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles({
      name: "Tray.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
    });
    await volume("192.00");
    assert.equal(await tool.count(), 1);
    await tool.click();
    await wall.fill("1/2");
    await volume("69.50");
    for (const invalid of ["0", "-1", "1/0", "3"]) {
      await wall.fill(invalid);
      assert.ok(await ok.isDisabled());
      await dialog.getByRole("alert").waitFor();
      await volume("192.00");
    }
    await wall.fill("0.5");
    await volume("69.50");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await volume("192.00");
    assert.equal(await row.count(), 0);
    for (const undo of [true, false]) {
      await tool.click();
      await wall.fill("0.5");
      await ok.click();
      await volume("69.50");
      assert.ok(await tool.isDisabled());
      if (undo) {
        await p.getByRole("tab", { name: /^Sketch/ }).click();
        await p.getByRole("button", { name: "Undo changes" }).click();
        await volume("192.00");
        assert.equal(await row.count(), 0);
      }
    }
    const marker = p.getByLabel("Roll back to");
    await marker.selectOption("2");
    await volume("192.00");
    await marker.selectOption({ label: "every step" });
    await volume("69.50");
    const prior = await save(), bytes = fs.readFileSync(prior);
    const shell = { kind: "shell", name: "Shell 1", into: "Tray", thickness: 0.5, open: { axis: "Z", side: "max" } };
    assert.deepEqual(JSON.parse(bytes.toString()).drawn, [...drawn, shell]);
    await row.click();
    await dialog.getByLabel("Opening axis").selectOption("X");
    await dialog.getByLabel("Opening side").selectOption("min");
    assert.ok(await ok.isDisabled());
    await volume("79.50");
    await ok.click();
    assert.equal(await row.count(), 1);
    const latest = await save();
    assert.deepEqual(fs.readFileSync(prior), bytes);
    assert.deepEqual(JSON.parse(fs.readFileSync(latest, "utf8")).drawn, [...drawn, { ...shell, open: { axis: "X", side: "min" } }]);
    const saved = (server_.designs() as { saved?: string; name: string }[]).find(d => d.saved && path.join(data, d.saved) === latest);
    assert.ok(saved);
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("79.50");
    await row.click();
    assert.equal(await dialog.getByLabel("Opening side").inputValue(), "min");
    assert.equal(await wall.inputValue(), "0.5");
  } finally { await p.close(); }
});

test("C4 edge finishes preview, edit, roll back and reopen through Save", async () => {
  const profile = T.rectangle(T.newSketch("Box Profile", "top", [0, 0, 0]), [0, 0], [2, 3]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const round = T.circle(T.newSketch("Round Profile", "top", [8, 0, 0]), [0, 0], [1, 0]).sketch;
  round.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 2 } };
  const drawn = [
    profile, { kind: "extrude", name: "Block", sketch: profile.name, distance: 4 },
    { kind: "extrude", name: "Other Block", sketch: profile.name, distance: 2 },
    round, { kind: "extrude", name: "Cylinder", sketch: round.name, distance: 2 },
    { kind: "chamfer", name: "Suppressed bevel", into: "Block", edges: { straightAxis: "Y" }, d: 0.125, off: true },
  ];
  const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Edge finishes", version: "v1",
    qty: 1, ...TABLE, overrides: [], drawn };
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const row = (name: string, state?: string) => p.locator(`.timeline [data-step="${name}"]${state ? `[data-state="${state}"]` : ""}`);
  const volume = (part: string, n: string) => p.locator("[data-modelled]").filter({ hasText: `${part}: ${n} cu in` }).waitFor();
  const tool = (kind: string) => p.getByRole("button", { name: kind, exact: true });
  const dialog = (kind: string) => p.getByRole("dialog", { name: kind, exact: true });
  const ok = (kind: string) => dialog(kind).getByRole("button", { name: "OK" });
  const posts: string[] = [];
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    p.on("request", (request) => {
      if (request.url().endsWith("/api/solids")) posts.push(request.postData()!);
    });
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles({
      name: "Edge finishes.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
    });
    await row("Block", "built").waitFor();
    await volume("Block", "24.00");
    assert.ok(await row("Suppressed bevel", "off").isDisabled());
    await tool("Fillet").click();
    const fillet = dialog("Fillet");
    const part = fillet.getByLabel("Part"), group = fillet.getByLabel("Edge group"), radius = fillet.getByLabel("Radius");
    await fillet.getByRole("alert").filter({ hasText: "rectangular box solid" }).waitFor();
    assert.ok(await ok("Fillet").isDisabled());
    await part.selectOption("Block");
    await group.selectOption({ label: "All straight edges parallel to Z" });
    await radius.fill("1/0");
    await fillet.getByRole("alert").filter({ hasText: "Enter a radius greater than 0" }).waitFor();
    assert.ok(await ok("Fillet").isDisabled());
    await radius.fill("1.01");
    await fillet.getByRole("alert").filter({ hasText: "half the shortest transverse edge" }).waitFor();
    assert.ok(await ok("Fillet").isDisabled());
    await volume("Block", "24.00");

    // The mesh and the source's successful extrude cannot substitute for the finish's own result.
    await p.route("**/api/solids", async (route) => {
      const response = await route.fetch();
      const answer = await response.json();
      answer.solids.find((solid: { name: string }) => solid.name === "Block").steps[1].sourceName = "Other Block";
      await route.fulfill({ response, json: answer });
    }, { times: 1 });
    await radius.fill("1/2");
    assert.ok(await ok("Fillet").isDisabled());
    await fillet.getByRole("alert").filter({ hasText: "build result for this edge finish is unavailable" }).waitFor();
    assert.ok(await ok("Fillet").isDisabled());
    await radius.fill("1/4");
    await volume("Block", "23.79");
    assert.equal(await row("Fillet 1").count(), 0);
    await fillet.getByRole("button", { name: "Cancel" }).click();
    await volume("Block", "24.00");
    assert.equal(await row("Fillet 1").count(), 0);

    await tool("Fillet").click();
    await part.selectOption("Block");
    await group.selectOption("Z");
    await radius.fill("1/2");
    await volume("Block", "23.14");
    const apart = p.getByLabel("Explode amount");
    await apart.fill("0.47");
    const beforeOK = posts.length;
    await ok("Fillet").click();
    await row("Fillet 1", "built").waitFor();
    await p.waitForFunction(() => document.activeElement?.matches("[data-fillet]"));
    await p.waitForTimeout(300); // Beyond the solids request debounce.
    assert.equal(posts.length, beforeOK);
    assert.equal(await apart.inputValue(), "0.47");
    assert.equal(await shown(p), TABLE_PARTS + 3);
    await row("Fillet 1", "built").click();
    await ok("Fillet").click();
    await fillet.waitFor({ state: "hidden" });
    assert.equal(posts.length, beforeOK);

    await tool("Chamfer").click();
    const chamfer = dialog("Chamfer"), distance = chamfer.getByLabel("Distance");
    await chamfer.getByLabel("Part").selectOption("Other Block");
    await chamfer.getByLabel("Edge group").selectOption("Z");
    await distance.fill("1/4");
    await volume("Other Block", "11.75");
    await ok("Chamfer").click();
    await row("Chamfer 1", "built").click();
    await distance.fill("1/2");
    await volume("Other Block", "11.00");
    assert.match((await row("Chamfer 1", "built").getAttribute("title"))!, /0.25 in distance/);
    await distance.press("Escape");
    await volume("Other Block", "11.75");
    await p.waitForFunction(() => document.activeElement?.matches('.timeline button[data-step="Chamfer 1"]'));
    await row("Chamfer 1", "built").click();
    assert.equal(await distance.inputValue(), "0.25");
    await distance.fill("1/2");
    await ok("Chamfer").click();
    await row("Chamfer 1", "built").waitFor();
    assert.equal(await row("Chamfer 1").count(), 1);

    const marker = p.getByLabel("Roll back to");
    await marker.selectOption(String(drawn.length));
    await row("Fillet 1", "off").waitFor();
    await row("Chamfer 1", "off").waitFor();
    await volume("Block", "24.00");
    await volume("Other Block", "12.00");
    await marker.selectOption({ label: "every step" });
    await volume("Block", "23.14");
    await volume("Other Block", "11.00");

    await p.getByText("1 unsaved change", { exact: true }).waitFor();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Finish the box edges");
    const [save] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const saveAnswer = await save.json();
    assert.ok(saveAnswer.ok, saveAnswer.refusal);
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn: unknown[] } }[])
      .find((entry) => entry.saved && entry.design.item === design.item);
    assert.ok(saved?.saved);
    assert.deepEqual(saved.design.drawn, [...drawn,
      { kind: "fillet", name: "Fillet 1", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 },
      { kind: "chamfer", name: "Chamfer 1", into: "Other Block", edges: { straightAxis: "Z" }, d: 0.5 },
    ]);
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("Block", "23.14");
    await volume("Other Block", "11.00");
    await row("Fillet 1", "built").waitFor();
    await row("Chamfer 1", "built").click();
    assert.equal(await distance.inputValue(), "0.5");
    assert.equal(await chamfer.getByLabel("Edge group").inputValue(), "Z");
    assert.equal(await chamfer.getByLabel("Part").inputValue(), "Other Block");
  } finally {
    await p.close();
  }
});

function timelineProbe(width: number) {
  const rectangle = (name: string, at: [number, number, number], w: number, h: number) => {
    const sketch = T.rectangle(T.newSketch(name, "front", at), [0, 0], [w, h]).sketch;
    Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
    return sketch;
  };
  const circles = T.circle(T.newSketch("Hole Sketch", "front", [0, 0, 0]), [3, 2], [3.5, 2]).sketch;
  circles.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  return [
    rectangle("Base Profile", [0, 0, 0], width, 4),
    { kind: "extrude", name: "Primary Block", sketch: "Base Profile", distance: 1 },
    rectangle("Aux Profile", [10, 0, 0], 2, 3),
    { kind: "extrude", name: "Independent Block", sketch: "Aux Profile", distance: 2 },
    { kind: "fillet", name: "Rounded Edges", into: "Primary Block", edges: { straightAxis: "Y" }, r: 0.25 },
    circles,
    { kind: "hole", name: "Active Hole", sketch: circles.name, into: "Primary Block", depth: "through" },
    rectangle("Cut Sketch", [0.25, 0, 0.25], 0.5, 0.5),
    { kind: "extrude", name: "Later Cut", sketch: "Cut Sketch", into: "Primary Block", op: "cut", distance: 0.5 },
    { kind: "extrude", name: "Suppressed Join", sketch: "Cut Sketch", into: "Primary Block", op: "join", distance: 0.25, off: true },
  ];
}

test("Timeline keys a working fillet, a failed Hole and its skipped cut to their own rows", async () => {
  const drawn = timelineProbe(2);
  const file = path.join(data, "Timeline probe.json");
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Timeline probe", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));

  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.goto(url);
    const replay = p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.ok()
      && r.request().postDataJSON().design.item === "Timeline probe");
    await p.locator("input[type=file]").setInputFiles(file);
    const { solids } = await (await replay).json();
    assert.deepEqual(solids.map((part: { name: string; steps: { sourceName: string; status: string }[] }) =>
      [part.name, part.steps.map(({ sourceName, status }) => [sourceName, status])]), [
      ["Primary Block", [["Primary Block", "ok"], ["Rounded Edges", "ok"], ["Active Hole", "broken"], ["Later Cut", "skipped"]]],
      ["Independent Block", [["Independent Block", "ok"]]],
    ]);
    const row = (name: string) => p.locator(`.timeline [data-step="${name}"]`);
    await p.locator("[data-modelled]").filter({ hasText: "Primary Block: 7.95 cu in" }).waitFor();
    await p.locator("[data-modelled]").filter({ hasText: "Independent Block: 12.00 cu in" }).waitFor();
    await row("Active Hole").and(p.locator(".broken")).waitFor();
    assert.equal(await row("Rounded Edges").getAttribute("data-state"), "built");
    assert.ok(await row("Rounded Edges").isEnabled());
    assert.match((await row("Rounded Edges").getAttribute("title"))!, /straight edges parallel to Y on Primary Block, 0.25 in radius/);
    assert.match((await row("Active Hole").getAttribute("title"))!, /circle o1 does not cut the target part/);
    assert.equal(await row("Later Cut").getAttribute("data-state"), "waits");
    assert.match((await row("Later Cut").getAttribute("title"))!, /^waits on Active Hole, which is broken: Step 3 \(drill\): circle o1 does not cut the target part\. Check its centre, sketch plane, and depth\./);
    assert.equal(await row("Independent Block").getAttribute("data-state"), "built");
    assert.doesNotMatch((await row("Independent Block").getAttribute("title"))!, /failed|does not cut/);
    assert.equal(await row("Suppressed Join").getAttribute("data-state"), "off");
    assert.match((await row("Suppressed Join").getAttribute("title"))!, /^Turned off\./);
    assert.ok(await row("Suppressed Join").isDisabled());

    const marker = p.getByLabel("Roll back to");
    await marker.selectOption("4");
    await p.locator('.timeline [data-step="Later Cut"].later.off').waitFor();
    assert.ok(await row("Later Cut").isEnabled());
    assert.doesNotMatch((await row("Later Cut").getAttribute("title"))!, /waits on/);
    assert.ok(await row("Suppressed Join").isDisabled());
    await marker.selectOption(String(drawn.length));
    await p.locator('.timeline [data-step="Later Cut"].waits').waitFor();
    assert.match((await row("Later Cut").getAttribute("title"))!, /^waits on Active Hole, which is broken: Step 3 \(drill\): circle o1 does not cut the target part\. Check its centre, sketch plane, and depth\./);

    // Change the marker while keeping all the active operations in range.
    // Each request gets the same parts, with a different set of source keys.
    const variants = [
      solids[0].steps.slice(0, -1),
      solids[0].steps.map((s: object, i: number) => i === 1 ? { ...s, sourceName: "Primary Block" } : s),
      solids[0].steps.map((s: object, i: number) => i === 1 ? { ...s, sourceName: "Independent Block" } : s),
      solids[0].steps.map((s: object, i: number) => i === 1 ? { ...s, sourceName: undefined } : s),
      [...solids[0].steps].reverse(),
    ];
    let variant = 0;
    await p.route("**/api/solids", async (route) => {
      const steps = variants[variant];
      assert.ok(steps);
      await route.fulfill({ json: { ok: true, solids: [{ ...solids[0], steps }, solids[1]] } });
    });
    for (; variant < variants.length; variant++) {
      await marker.selectOption(String(drawn.length - (variant % 2 === 0 ? 1 : 0)));
      if (variant < variants.length - 1) {
        await row("Active Hole").and(p.locator(".unavailable")).waitFor();
        assert.doesNotMatch((await row("Active Hole").getAttribute("title"))!, /does not cut/);
        assert.equal(await row("Later Cut").getAttribute("data-state"), "unavailable");
      } else {
        await row("Active Hole").and(p.locator(".broken")).waitFor();
        assert.equal(await row("Rounded Edges").getAttribute("data-state"), "built");
        assert.equal(await row("Later Cut").getAttribute("data-state"), "waits");
      }
      assert.equal(await row("Independent Block").getAttribute("data-state"), "built");
    }
  } finally {
    await p.close();
  }
});

async function withRestartedServer(child: ChildProcess, use: (port: number) => Promise<void>, timeoutMs = 10_000) {
  const closed = new Promise<number | null>((resolve) => child.once("close", resolve));
  try {
    const waiting = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Restarted test server did not announce a port within ${timeoutMs} ms`)), timeoutMs);
    });
    let port: unknown;
    try {
      port = await Promise.race([
        once(child, "message", { signal: waiting.signal }).then(([message]) => message),
        closed.then((code) => { throw new Error(`Restarted test server closed before listening (${code})`); }),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
      waiting.abort();
    }
    assert.ok(typeof port === "number" && Number.isInteger(port) && port > 0 && port <= 65535,
      "Restarted test server sent an invalid port");
    await use(port);
  } finally {
    if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await closed;
  }
}

test("C8 upstream sketch edit breaks Hole, then repair survives Save and server restart", async (t) => {
  const item = "Hole repair";
  const original = Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Synthetic", job: "Solids", item, version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [], drawn: timelineProbe(5),
  }));
  const savedDir = path.join(data, "designs");
  fs.mkdirSync(savedDir, { recursive: true });
  const originalPath = path.join(savedDir, `${item}.json`);
  fs.writeFileSync(originalPath, original);

  const open = async (p: Page, origin: string, version: string) => {
    await p.goto(origin);
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
  };
  const row = (p: Page, name: string, state: string) =>
    p.locator(`.timeline [data-step="${name}"][data-state="${state}"]`);
  const replay = (p: Page, width: number) => p.waitForResponse((response) => {
    if (!response.url().endsWith("/api/solids")) return false;
    const { design } = response.request().postDataJSON();
    return design.item === item && design.drawn[0].locks &&
      Object.values(design.drawn[0].locks).some((lock) => {
        const size = lock as { size?: string; value?: number };
        return size.size === "l1" && size.value === width;
      });
  }).then(async (response) => {
    const answer = await response.json();
    assert.ok(response.ok() && answer.ok, answer.refusal);
    return answer.solids as import("../../server/src/solids.ts").SolidOut[];
  });
  const check = async (p: Page, volume: string, hole: string, cut: string) => {
    await row(p, "Active Hole", hole).waitFor();
    await row(p, "Later Cut", cut).waitFor();
    await row(p, "Rounded Edges", "built").waitFor();
    await row(p, "Independent Block", "built").waitFor();
    await p.locator("[data-modelled]").filter({ hasText: `Primary Block: ${volume} cu in` }).waitFor();
    await p.locator("[data-modelled]").filter({ hasText: "Independent Block: 12.00 cu in" }).waitFor();
  };

  const editingServer = await start(0);
  const editingUrl = `http://127.0.0.1:${(editingServer.address() as AddressInfo).port}/`;
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  let repaired: Awaited<ReturnType<typeof replay>>;
  try {
    const [baseline] = await Promise.all([replay(p, 5), open(p, editingUrl, "v1")]);
    await check(p, "19.04", "built", "built");
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    const sketch = p.locator('[data-source-sketch="Base Profile"]');
    const resize = async (from: number, to: number) => {
      await sketch.getByRole("listitem").filter({ hasText: `l1 is ${from}` })
        .getByRole("button", { name: /Remove lock/ }).click();
      await sketch.getByLabel("Lock kind").selectOption("size");
      await sketch.getByLabel("Lock on").fill("l1");
      await sketch.getByLabel("Lock value").fill(String(to));
      await sketch.getByRole("button", { name: "Add lock" }).click();
    };
    const [broken] = await Promise.all([replay(p, 2), resize(5, 2)]);
    await check(p, "7.95", "broken", "waits");
    assert.match((await row(p, "Active Hole", "broken").getAttribute("title"))!, /circle o1 does not cut the target part/);
    assert.match((await row(p, "Later Cut", "waits").getAttribute("title"))!, /^waits on Active Hole, which is broken: Step 3 \(drill\): circle o1 does not cut the target part\. Check its centre, sketch plane, and depth\./);
    assert.deepEqual(broken[1], baseline[1]);

    [repaired] = await Promise.all([replay(p, 6), resize(2, 6)]);
    await check(p, "23.04", "built", "built");
    assert.deepEqual(repaired[1], baseline[1]);
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Restore material around the hole");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const answer = await response.json();
    assert.ok(response.ok() && answer.ok, answer.refusal);
    await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
  } finally {
    await p.close();
    await new Promise<void>((resolve, reject) => editingServer.close((error) => error ? reject(error) : resolve()));
  }

  const serverUrl = new URL("../../server/src/server.ts", import.meta.url).href;
  const restarted = spawn(process.execPath, [...process.execArgv, "--input-type=module", "--eval", `
    const { start } = await import(${JSON.stringify(serverUrl)});
    const server = await start(0);
    process.send(server.address().port);
  `], { windowsHide: true, stdio: ["ignore", "ignore", "inherit", "ipc"] });
  await withRestartedServer(restarted, async (port) => {
    const fresh = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      const [reopened] = await Promise.all([replay(fresh, 6), open(fresh, `http://127.0.0.1:${port}/`, "v2")]);
      await check(fresh, "23.04", "built", "built");
      assert.deepEqual(reopened, repaired);
      assert.deepEqual(fs.readFileSync(originalPath), original);
    } finally {
      await fresh.close();
    }
  });

  await t.test("a non-ready restart times out and reaps its child", { timeout: 5_000 }, async (t) => {
    const nonReady = spawn(process.execPath, ["--eval", "setInterval(() => {}, 1000)"], {
      windowsHide: true, stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
    const pid = nonReady.pid;
    const started = performance.now();
    const events = ["message", "error", "close"] as const;
    const listeners = events.map((event) => nonReady.listenerCount(event));
    await assert.rejects(withRestartedServer(nonReady, async () => {
      assert.fail("A non-ready child cannot serve the browser");
    }, 250), /did not announce a port within 250 ms/);
    assert.ok(pid);
    assert.equal(nonReady.signalCode, "SIGKILL");
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
    assert.deepEqual(events.map((event) => nonReady.listenerCount(event)), listeners);
    t.diagnostic(`Readiness timeout and cleanup took ${Math.round(performance.now() - started)} ms (PID ${pid})`);
  });
});

test("Part of E56: a hole off its part is marked broken on the timeline, and putting its sketch right clears the mark at once (not the tree or Checks marks, not a size line, not a 1/2 to 3/8 hole): C8 restores the repair of a saved broken Hole revision and reopens its successor", async (t) => {
  const customer = "Synthetic", job = "Saved Hole", item = "Saved Hole repair";
  const by = "Test operator", why = "Restore clearance around the existing Hole";
  const digest = (text: string) => createHash("sha256").update(text).digest("hex");
  const sortedJSON = (value: unknown): string => {
    if (Array.isArray(value)) return "[" + value.map(sortedJSON).join(",") + "]";
    if (value !== null && typeof value === "object") {
      const fields = value as Record<string, unknown>;
      return "{" + Object.keys(fields).sort()
        .map((key) => JSON.stringify(key) + ":" + sortedJSON(fields[key])).join(",") + "}";
    }
    return JSON.stringify(value);
  };
  const hash = (design: unknown) => digest(sortedJSON(JSON.parse(JSON.stringify(design))));
  const fixture = (version: string, width: number) => checkDesign({
    schema: SCHEMA, customer, job, item, version, qty: 1, template: "blank@1",
    params: {}, overrides: [], drawn: timelineProbe(width),
  });
  const v1 = fixture("v1", 5), v2 = fixture("v2", 2);
  const folder = path.join("designs", customer, job);
  const file = (version: string) => path.join(folder, `${item} ${version}.json`);
  const log = path.normalize("journal/Synthetic Saved Hole.jsonl");
  const saved = path.join(data, log);
  fs.mkdirSync(path.join(data, folder), { recursive: true });
  fs.mkdirSync(path.dirname(saved), { recursive: true });
  for (const design of [v1, v2]) fs.writeFileSync(path.join(data, file(design.version)), JSON.stringify(design));
  // Preexisting disk history for the synthetic fixture, with the same JSONL chain the app reads.
  const historyBase = { kind: "design", job: `${customer} ${job}`, item, by: "Fixture",
    why: "Synthetic history", at: "2026-01-01T00:00:00.000Z" };
  const v1Line = JSON.stringify({ ...historyBase, version: "v1", prev: digest(""), data: { design: v1, sha256: hash(v1) } });
  const v2Line = JSON.stringify({ ...historyBase, version: "v2", prev: digest(v1Line),
    data: { design: v2, sha256: hash(v2), from: { version: "v1", sha256: hash(v1) } } });
  const prefix = v1Line + "\n" + v2Line + "\n";
  fs.writeFileSync(saved, prefix);
  const snapshot = () => new Map(fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const full = path.join(entry.parentPath, entry.name);
      return [path.relative(data, full), fs.readFileSync(full)] as const;
    }));
  const before = snapshot();
  const started = performance.now();
  const phase = (message: string) => t.diagnostic(`${Math.round(performance.now() - started)} ms ${message}`);

  let replayedDrawn: unknown;
  const replay = async (p: Page, version: string, width: number, action: () => Promise<unknown>) => {
    const [response] = await Promise.all([p.waitForResponse((r) => {
      if (!r.url().endsWith("/api/solids")) return false;
      const { design } = r.request().postDataJSON();
      return design.item === item && design.version === version &&
        Object.values(design.drawn[0].locks ?? {}).some((lock) => {
          const size = lock as { size?: string; value?: number };
          return size.size === "l1" && size.value === width;
        });
    }), action()]);
    assert.ok(response.ok());
    replayedDrawn = response.request().postDataJSON().design.drawn;
    return (await response.json() as SolidsAnswer).solids;
  };
  const open = async (p: Page, origin: string, version: string) => {
    await p.goto(origin);
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
  };
  const check = async (p: Page, solids: SolidsAnswer["solids"], width: number, broken: boolean) => {
    const states = [
      ["Primary Block", "built"], ["Independent Block", "built"], ["Rounded Edges", "built"],
      ["Active Hole", broken ? "broken" : "built"], ["Later Cut", broken ? "waits" : "built"], ["Suppressed Join", "off"],
    ];
    for (const [name, state] of states) {
      const row = p.locator(`.timeline [data-step="${name}"][data-state="${state}"]`);
      await row.waitFor();
      if (broken && name === "Active Hole") assert.match((await row.getAttribute("title"))!, /circle o1 does not cut the target part/);
      if (broken && name === "Later Cut") assert.match((await row.getAttribute("title"))!, /^waits on Active Hole, which is broken: Step 3 \(drill\): circle o1 does not cut the target part\. Check its centre, sketch plane, and depth\./);
    }
    assert.deepEqual(solids.map((solid) => solid.name).sort(), ["Independent Block", "Primary Block"]);
    const primary = solids.find((solid) => solid.name === "Primary Block")!;
    const independent = solids.find((solid) => solid.name === "Independent Block")!;
    // One-inch extrusion, four rounded corners, one through circle, and a half-inch-deep square cut.
    const roundedLoss = 4 * 0.25 ** 2 * (1 - Math.PI / 4);
    const volume = width * 4 - roundedLoss - (broken ? 0 : Math.PI * 0.5 ** 2 + 0.5 ** 3);
    const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} vs ${expected}`);
    near(primary.volume, volume);
    near(independent.volume, 2 * 3 * 2);
    assert.deepEqual(primary.steps.map(({ sourceName, status }) => [sourceName, status]), [
      ["Primary Block", "ok"], ["Rounded Edges", "ok"], ["Active Hole", broken ? "broken" : "ok"],
      ["Later Cut", broken ? "skipped" : "ok"],
    ]);
    const readout = p.locator("[data-modelled]");
    await readout.getByText(`Primary Block: ${volume.toFixed(2)} cu in`, { exact: false }).waitFor();
    await readout.getByText("Independent Block: 12.00 cu in", { exact: false }).waitFor();
    phase(`${broken ? "broken" : "built"} width ${width}, volumes ${primary.volume}, ${independent.volume}`);
    return independent;
  };

  const entry = server_.designs().find((row) => row.saved?.split("/").join(path.sep) === file("v2"));
  assert.ok(entry);
  const { slot } = await draftScope(entry);
  const editingServer = await start(0);
  const writes: string[] = [];
  editingServer.on("request", (req) => {
    if (req.method === "POST" && /^\/api\/(save|create)$/.test(req.url ?? "")) writes.push(req.url!);
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-hole-repair-profile-"));
  const launch = () => chromium.launchPersistentContext(profile, {
    ...geometryView, args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  const readCheckpoint = (p: Page) => p.evaluate(async (slot) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ivaldi-rescue");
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
  let context: BrowserContext | undefined;
  let repaired: SolidsAnswer["solids"];
  let expected: ReturnType<typeof snapshot>;
  try {
    context = await launch();
    let p = context.pages()[0] ?? await context.newPage();
    try {
      const editingUrl = `http://127.0.0.1:${(editingServer.address() as AddressInfo).port}/`;
      const broken = await replay(p, "v2", 2, () => open(p, editingUrl, "v2"));
      const independent = await check(p, broken, 2, true);
      await p.getByRole("tab", { name: /^Sketch/ }).click();
      const sketch = p.locator('[data-source-sketch="Base Profile"]');
      await sketch.getByRole("listitem").filter({ hasText: "l1 is 2" }).getByRole("button", { name: /Remove lock/ }).click();
      await sketch.getByLabel("Lock kind").selectOption("size");
      await sketch.getByLabel("Lock on").fill("l1");
      await sketch.getByLabel("Lock value").fill("6");
      repaired = await replay(p, "v2", 6, () => sketch.getByRole("button", { name: "Add lock" }).click());
      assert.deepEqual(await check(p, repaired, 6, false), independent);
      const repairedDrawn = replayedDrawn;
      const receipt = (page: Page) => page.locator("[data-draft-checkpoint]");
      const bytes = JSON.stringify({ draft: {}, drawn: repairedDrawn, sizes: null });
      await p.waitForFunction(({ slot, bytes }) => JSON.parse(localStorage.getItem("ivaldi.rescue." + slot) ?? "null")?.bytes === bytes, { slot, bytes });
      const id = await receipt(p).getAttribute("data-draft-checkpoint");
      assert.ok(id);
      const checkpoint = { slot, id, bytes };
      const stored = { records: [checkpoint], mirror: JSON.stringify(checkpoint) };
      assert.deepEqual(await readCheckpoint(p), stored);
      assert.deepEqual(snapshot(), before);
      await context.close();
      context = undefined;
      context = await launch();
      p = context.pages()[0] ?? await context.newPage();
      const stale = await replay(p, "v2", 2, () => open(p, editingUrl, "v2"));
      assert.deepEqual(await check(p, stale, 2, true), independent);
      assert.deepEqual(await readCheckpoint(p), stored);
      const restored = await replay(p, "v2", 6, () => p.getByRole("button", { name: "Restore", exact: true }).click());
      assert.deepEqual(await check(p, restored, 6, false), independent);
      assert.deepEqual(restored, repaired);
      assert.equal(await receipt(p).getAttribute("data-draft-checkpoint"), id);
      assert.deepEqual(await readCheckpoint(p), stored);
      assert.deepEqual(snapshot(), before);
      await p.getByRole("tab", { name: /^Sketch/ }).click();
      await p.getByLabel("Your name").fill(by);
      await p.getByLabel("Why").fill(why);
      const [response] = await Promise.all([
        p.waitForResponse((r) => r.url().endsWith("/api/save")),
        p.getByRole("button", { name: /^Save as/ }).click(),
      ]);
      const answer = await response.json();
      assert.ok(response.ok() && answer.ok, answer.refusal);
      assert.deepEqual(response.request().postDataJSON(), { from: v2, params: {}, drawn: repairedDrawn, by, why });
      assert.deepEqual([answer.from, answer.design.version, path.normalize(answer.saved)], ["v2", "v3", file("v3")]);
      await p.locator(".sketch .saved").filter({ hasText: /Saved v3/ }).waitFor();
      const tombstone = { slot, id, bytes: null };
      const mirror = JSON.stringify(tombstone);
      await p.waitForFunction(({ slot, mirror }) => localStorage.getItem("ivaldi.rescue." + slot) === mirror, { slot, mirror });
      assert.deepEqual(await readCheckpoint(p), { records: [tombstone], mirror });

      const savedBytes = fs.readFileSync(path.join(data, file("v3")));
      assert.deepEqual(JSON.parse(savedBytes.toString()), answer.design);
      // The history from before stays as it is: snapshot() below. This computer's entries go in its own file.
      const own = recordOf(data, historyBase.job), logBytes = fs.readFileSync(path.join(data, own));
      const added = logBytes.toString().trimEnd().split("\n");
      assert.equal(added.length, 2);
      const [revision, checked] = added.map((line) => JSON.parse(line));
      assert.deepEqual([revision.kind, revision.job, revision.item, revision.version, revision.by, revision.why, revision.prev],
        ["design", historyBase.job, item, "v3", by, why, digest("")]);
      assert.deepEqual(revision.data.from, { version: "v2", sha256: hash(v2) });
      assert.deepEqual(revision.data.design, answer.design);
      assert.equal(revision.data.sha256, hash(answer.design));
      assert.deepEqual([checked.kind, checked.job, checked.item, checked.version, checked.prev, checked.data.sha256],
        ["check", historyBase.job, item, "v3", digest(added[0]!), revision.data.sha256]);
      expected = new Map(before).set(file("v3"), savedBytes).set(own, logBytes);
      assert.deepEqual(snapshot(), expected);
      assert.deepEqual(writes, ["/api/save"]);
      phase(`saved v3 from v2 ${revision.data.from.sha256}; successor ${revision.data.sha256}`);
    } finally {
      await context?.close();
    }
  } finally {
    await new Promise<void>((resolve, reject) => editingServer.close((error) => error ? reject(error) : resolve()));
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
  assert.equal(editingServer.listening, false);
  phase("editing listener closed");

  const serverUrl = new URL("../../server/src/server.ts", import.meta.url).href;
  const restarted = spawn(process.execPath, [...process.execArgv, "--input-type=module", "--eval", `
    const { start } = await import(${JSON.stringify(serverUrl)});
    const server = await start(0);
    process.send(server.address().port);
  `], { windowsHide: true, stdio: ["ignore", "ignore", "inherit", "ipc"] });
  await withRestartedServer(restarted, async (port) => {
    phase("restart listening");
    const p = await browser.newPage(geometryView);
    try {
      const reopened = await replay(p, "v3", 6, () => open(p, `http://127.0.0.1:${port}/`, "v3"));
      await check(p, reopened, 6, false);
      assert.deepEqual(reopened, repaired);
    } finally {
      await p.close();
    }
  });
  assert.deepEqual(snapshot(), expected);
  phase("restart reaped; complete file snapshot verified");
});

test("Timeline waits for current committed replay and recovers after unavailable results", async () => {
  const profile = T.rectangle(T.newSketch("Profile", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch;
  const spare = T.newSketch("Spare", "front", [0, 0, 0]);
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Replay probe", version: "v1", qty: 1,
    ...TABLE, overrides: [], drawn: [
      profile, { kind: "extrude", name: "Block", sketch: profile.name, distance: 1 }, spare,
    ] };
  const result = (volume: number) => ({ ok: true, solids: [{ name: "Block", volume, weightLb: 3,
    mesh: { id: "solid:Block", positions: [0, 0, 0, 2, 0, 0, 0, 0, 3], indices: [0, 1, 2] },
    steps: [{ sourceName: "Block", words: "Extrude the profile", status: "ok" }] }] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const hold = () => {
    let release = () => {};
    const promise = new Promise<void>((resolve) => { release = resolve; });
    return { promise, release };
  };
  const network = hold(), missing = hold(), stale = hold();
  const posts: string[] = [];
  try {
    await page.addInitScript(() => {
      localStorage.setItem("ivaldi.explodeUsed", "yes");
      const fetchWithSignal = window.fetch.bind(window);
      // Let the obsolete response actually arrive after the newer preview,
      // even though the app aborts obsolete requests.
      window.fetch = (input, init) => input === "/api/solids"
        ? fetchWithSignal(input, { ...init, signal: undefined }) : fetchWithSignal(input, init);
    });
    await page.route("**/api/solids", async (route) => {
      const request = route.request();
      posts.push(request.postData()!);
      const payload = request.postDataJSON();
      const distance = payload.design.drawn[1].distance;
      if (payload.marker === 2) {
        await missing.promise;
        await route.fulfill({ json: { ok: true, solids: [] } });
      } else if (posts.length === 1) {
        await network.promise;
        await route.abort();
      } else if (distance === 2) {
        await stale.promise;
        await route.fulfill({ json: result(12) });
      } else await route.fulfill({ json: result(6 * distance) });
    });
    await page.goto(url);
    const post = () => page.waitForRequest((r) => r.url().endsWith("/api/solids") && r.method() === "POST");
    const row = page.locator('.timeline [data-step="Block"]');
    const readout = page.locator("[data-modelled]");
    const view = page.locator(".view");
    await Promise.all([post(), page.locator("input[type=file]").setInputFiles({
      name: "Replay probe.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
    })]);
    assert.equal(await row.getAttribute("data-state"), "pending");
    network.release();
    await row.and(page.locator(".unavailable")).waitFor();
    assert.match((await row.getAttribute("title"))!, /server did not answer/);

    const marker = page.getByLabel("Roll back to");
    const [marked] = await Promise.all([post(), marker.selectOption("2")]);
    assert.equal(marked.postDataJSON().marker, 2);
    assert.equal(await row.getAttribute("data-state"), "pending");
    missing.release();
    await row.and(page.locator(".unavailable")).waitFor();
    assert.match((await row.getAttribute("title"))!, /No build result/);

    await Promise.all([post(), marker.selectOption("3")]);
    await row.and(page.locator(".built")).waitFor();
    await row.click();
    const dialog = page.getByRole("dialog", { name: "Extrude" });
    const distance = dialog.getByLabel("Distance");
    const ok = dialog.getByRole("button", { name: "OK" });
    const [obsolete] = await Promise.all([post(), distance.fill("2")]);
    const [preview] = await Promise.all([post(), distance.fill("3")]);
    assert.equal(preview.postDataJSON().design.drawn[1].distance, 3);
    await readout.filter({ hasText: "18.00 cu in" }).waitFor();
    assert.equal(await row.getAttribute("data-state"), "built"); // still the committed 1-inch step
    assert.match((await row.getAttribute("title"))!, /Profile 1 away/);
    assert.equal(await shown(page), TABLE_PARTS + 1);

    const losses = await view.evaluateHandle((el, count) => {
      const changes: string[] = [];
      new MutationObserver((records) => {
        if (records.some((r) => r.type === "attributes" && r.oldValue !== count) || el.getAttribute("data-shown") !== count) changes.push("mesh");
        if (records.some((r) => [...r.removedNodes].some((n) => n instanceof Element && n.matches("[data-modelled]")))) changes.push("readout");
      }).observe(el, { attributes: true, attributeFilter: ["data-shown"], attributeOldValue: true, childList: true });
      return changes;
    }, String(TABLE_PARTS + 1));
    const beforeOK = posts.length;
    await ok.click();
    await row.and(page.locator(".built")).waitFor();
    assert.match((await row.getAttribute("title"))!, /Profile 3 away/);

    const late = page.waitForResponse((r) => r.request() === obsolete);
    stale.release();
    await (await late).finished();
    await row.click();
    const apart = page.getByLabel("Explode amount");
    await apart.fill("0.47");
    await ok.click(); // byte-identical edit of the already committed step
    await page.waitForFunction(() => document.activeElement?.matches('.timeline button[data-step="Block"]'));
    // Leave the route armed past the app's 200 ms debounce to detect an extra POST.
    await page.waitForTimeout(450);
    assert.equal(posts.length, beforeOK);
    assert.equal(await apart.inputValue(), "0.47");
    assert.equal(await shown(page), TABLE_PARTS + 1);
    assert.deepEqual(await losses.jsonValue(), []);
    assert.match((await readout.textContent())!, /18.00 cu in/);
    assert.equal(await row.getAttribute("data-state"), "built");

    // An already-opened, byte-identical file is a new source revision.
    // Switch twice so the pending request's bytes stay identical on the
    // second switch, then finish the first file's request.
    page.once("dialog", (d) => void d.accept());
    let releaseReopen = () => {};
    const reopened = new Promise<void>((resolve) => { releaseReopen = resolve; });
    let reopenPosts = 0;
    await page.route("**/api/solids", async (route) => {
      reopenPosts++;
      await reopened;
      await route.fulfill({ json: result(6) });
    });
    const file = (name: string) => ({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)) });
    const upload = page.locator("input[type=file]");
    try {
      const [first] = await Promise.all([post(), upload.setInputFiles(file("First copy.json"))]);
      await upload.setInputFiles(file("Second copy.json"));
      await page.locator("select[aria-label=Design] option:checked").filter({ hasText: "Second copy.json" }).waitFor({ state: "attached" });
      assert.equal(await row.getAttribute("data-state"), "pending");
      const staleReopen = page.waitForResponse((r) => r.request() === first);
      releaseReopen();
      await (await staleReopen).finished();
      await row.and(page.locator(".unavailable")).waitFor();
      await row.click();
      await ok.click();
      await dialog.waitFor({ state: "hidden" });
      await row.and(page.locator(".unavailable")).waitFor();
      await page.waitForTimeout(450);
      assert.equal(reopenPosts, 1);
    } finally {
      releaseReopen();
    }
  } finally {
    network.release();
    missing.release();
    stale.release();
    await page.close();
  }
});

test("size a plate from scratch, recover a busy extrusion preview, and edit it from the timeline", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  let releaseOlder = () => {};
  const olderInFlight = new Promise<void>((resolve) => { releaseOlder = resolve; });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByRole("button", { name: "New from scratch" }).click();
    const form = p.getByRole("form", { name: "New design from scratch" });
    await form.getByLabel("Customer").fill("Shop Stock");
    await form.getByLabel("Job").fill("Solids");
    await form.getByLabel("Item").fill("Test Plate");
    await form.getByRole("button", { name: "Start drawing" }).click();
    await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
    const sketches = p.getByRole("region", { name: "Sketches" });
    await sketches.getByRole("button", { name: "New sketch" }).click();
    for (const [kind, target, value] of [["fixed", "p1", ""], ["size", "l1", "2"], ["size", "l2", "3"]] as const) {
      await sketches.getByLabel("Lock kind").selectOption(kind);
      await sketches.getByLabel("Lock on").fill(target);
      await sketches.getByLabel("Lock value").fill(value);
      await sketches.getByRole("button", { name: "Add lock" }).click();
    }
    await sketches.getByText(/fully sized/i).waitFor();

    const volume = (n: string, timeout?: number) => p.locator("[data-modelled]").filter({ hasText: `Extrude 1: ${n} cu in` }).waitFor({ timeout });
    const feature = p.locator(".timeline").getByRole("button", { name: "Extrude: Extrude 1" });
    // Hold the first preview in flight and refuse the newer one once, as a server still building the old request would.
    const busy = "The solids are already being built on this computer: wait for them to finish, then try again.";
    let holdOlder = true, refuseNewer = true;
    await p.route("**/api/solids", async (route) => {
      const distance = route.request().postDataJSON().design.drawn.at(-1)?.distance;
      if (distance === 1.5 && holdOlder) {
        holdOlder = false;
        await olderInFlight;
        await route.abort();
      } else if (distance === 2 && refuseNewer) {
        refuseNewer = false;
        await route.fulfill({ status: 429, json: { ok: false, refusal: busy } });
        releaseOlder();
      } else await route.continue();
    });
    await p.getByRole("button", { name: "Extrude", exact: true }).click();
    const dialog = p.getByRole("dialog", { name: "Extrude" });
    const distance = dialog.getByLabel("Distance");
    await Promise.all([
      p.waitForRequest((r) => r.url().endsWith("/api/solids") && r.postDataJSON().design.drawn.at(-1)?.distance === 1.5),
      distance.fill("1.5"),
    ]);
    await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.status() === 429),
      distance.fill("2"),
    ]);
    await volume("12.00", 10000);
    assert.ok(await dialog.getByRole("button", { name: "OK" }).isEnabled());
    await distance.fill("1.5");
    await volume("9.00");
    await dialog.getByRole("button", { name: "OK" }).click();
    await feature.click({ timeout: 5000 });
    assert.equal(await dialog.getByLabel("Distance").inputValue(), "1.5");
    await dialog.getByLabel("Distance").fill("2");
    await volume("12.00");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await volume("9.00");
    await feature.click();
    await dialog.getByLabel("Distance").fill("2");
    await dialog.getByRole("button", { name: "OK" }).click();
    await volume("12.00");
    assert.equal(await feature.count(), 1);
    await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");
    await sketches.getByRole("listitem").filter({ hasText: "l1 is 2" }).getByRole("button", { name: /Remove lock/ }).click();
    await sketches.getByLabel("Lock on").fill("l1");
    await sketches.getByLabel("Lock value").fill("4");
    await sketches.getByRole("button", { name: "Add lock" }).click();
    await volume("24.00");

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Size the extrusion");
    await p.getByRole("button", { name: "Save as v1" }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { saved?: string; design: { item: string; drawn?: { kind: string; distance?: number }[] } }[])
      .find((d) => d.saved && d.design.item === "Test Plate");
    assert.deepEqual(saved?.design.drawn?.filter((d) => d.kind === "extrude").map((d) => d.distance), [2]);
  } finally {
    releaseOlder();
    await p.close();
  }
});

test("B4 a drawn Slot sizes, extrudes, saves, and reopens from the catalogue", async () => {
  const item = "Sized Slot";
  const original = Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Synthetic", job: "Solids", item, version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [T.newSketch("Slot Profile", "front", [0, 0, 0])],
  }));
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const originalPath = path.join(dir, `${item}.json`);
  fs.writeFileSync(originalPath, original);

  const open = async (p: Page, version: string) => {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
    await p.getByRole("tab", { name: /^Sketch/ }).click();
  };
  const sketch = (p: Page) => p.locator('[data-source-sketch="Slot Profile"]');
  const volume = (p: Page) => p.locator("[data-modelled]").filter({ hasText: "Extrude 1: 42.90 cu in" });
  const extrude = (p: Page) => p.locator('.timeline [data-step="Extrude 1"][data-state="built"]');
  const viewport = { width: 1400, height: 900 };
  const p = await browser.newPage({ viewport, reducedMotion: "reduce" });
  try {
    await open(p, "v1");
    const card = sketch(p);
    const canvas = card.getByRole("img");
    await card.getByRole("button", { name: "Slot", exact: true }).click();
    await canvas.scrollIntoViewIfNeeded();
    for (const local of [[1, 2], [5, 2], [3, 2.5]]) {
      const screen = await canvas.evaluate((el, [x, y]) => {
        const svg = el as SVGSVGElement;
        const { width, height } = svg.viewBox.baseVal;
        // The empty drawing is centred at local (3, 2).
        const point = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
        return [point.x, point.y] as const;
      }, local);
      await p.mouse.click(...screen);
    }
    await card.locator(".solved").filter({ hasText: /^5 sizes to go/ }).waitFor();
    assert.equal(await canvas.locator("line.item").count(), 2);
    assert.equal(await canvas.locator("path.item.arc").count(), 2);
    await card.getByRole("button", { name: "Slot", exact: true }).click();
    for (const [kind, targets, value, status] of [
      ["fixed", "p1", "", /^3 sizes to go/],
      ["horizontal", "l1", "", /^2 sizes to go/],
      ["size", "l1", "6", /^1 size to go/],
      ["distance", "p1 p3", "2.25", /^Fully sized\.$/],
    ] as const) {
      await card.getByLabel("Lock kind").selectOption(kind);
      await card.getByLabel("Lock on").fill(targets);
      await card.getByLabel("Lock value").fill(value);
      await card.getByRole("button", { name: "Add lock" }).click();
      await card.locator(".solved").filter({ hasText: status }).waitFor();
    }
    await p.getByRole("button", { name: "Extrude", exact: true }).click();
    await p.getByRole("dialog", { name: "Extrude" }).getByRole("button", { name: "OK" }).click();
    await extrude(p).waitFor();
    await volume(p).waitFor();
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Size and extrude the Slot");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const answer = await response.json();
    assert.ok(response.ok() && answer.ok, answer.refusal);
    await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
  } finally { await p.close(); }

  const fresh = await browser.newPage({ viewport, reducedMotion: "reduce" });
  try {
    await open(fresh, "v2");
    await sketch(fresh).locator(".solved").filter({ hasText: /^Fully sized\.$/ }).waitFor();
    assert.equal(await sketch(fresh).locator("path.item.arc").count(), 2);
    await extrude(fresh).waitFor();
    await volume(fresh).waitFor();
    assert.deepEqual(fs.readFileSync(originalPath), original);
  } finally { await fresh.close(); }
});

test("extrude a sketch: preview, OK, the step on the timeline, roll back, and save", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch);
  // Saved only when fully sized (a loose sketch never reaches the shop): pin the corner and size both sides.
  Object.assign(sk.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const f = path.join(data, "Foot.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Foot\.json/.test(document.querySelector("select[aria-label=Design] option:checked")?.textContent ?? ""));
  await p.waitForFunction(() => /^0 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "0");

  await p.locator("[data-extrude]").click();
  await p.getByLabel("Distance").fill("1.5");
  await p.locator("[data-modelled]").filter({ hasText: "Extrude 1: 9.00 cu in, 2.55 lb steel" }).waitFor();
  assert.equal(await shown(p), 1); // the preview is in the view before OK
  await p.getByLabel("Distance").fill("0");
  await p.getByText("more than 0").waitFor();
  await p.getByLabel("Distance").fill('1.5"');
  await p.locator("[data-solid-ok]").click();
  await p.locator('.timeline [data-step="Extrude 1"][data-state="built"]').waitFor();
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1"); // the timeline settles (its marker resets on an edit) before it is rolled back
  await p.getByText("1 unsaved change").waitFor();

  await p.getByLabel("Roll back to").selectOption({ label: "step 1: S1" });
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "0");
  await p.getByLabel("Roll back to").selectOption({ label: "every step" });
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");

  await p.getByText("1 unsaved change").waitFor(); // the extrude counts as a change, so Save writes it
  await p.getByRole("tab", { name: /Sketch/ }).click();
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a foot");
  await p.getByRole("button", { name: /^Save as/ }).click();
  await p.locator(".saved, [role=alert]").first().waitFor();
  assert.match((await p.locator(".saved, [role=alert]").first().textContent())!, /Saved/);
  const saved = (server_.designs() as { saved?: string; design: { drawn?: unknown[] } }[]).find((d) => d.saved && JSON.stringify(d.design.drawn ?? []).includes('"Extrude 1"'));
  assert.ok(saved, "the extrude step is in a saved design file");
  await p.close();
});

test("a revolve step without an angle opens as a full ring of 24 pi cubic inches", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [1, 0], [3, 3]).sketch);
  const f = path.join(data, "Ring.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Ring", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk, { kind: "revolve", name: "Revolve 1", sketch: "S1", axis: "y" }] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Revolve 1: 75\.40 cu in, 21\.38 lb steel/.test(document.querySelector("[data-modelled]")?.textContent ?? "")); // 24 pi x 0.2836
  await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");
  await p.close();
});

test("Revolve creates and edits a solid, restores it after cancel and rollback, and reopens the saved step", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("Profile", "front", [0, 0, 0]), [1, 1], [3, 4]).sketch);
  Object.assign(sk.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const f = path.join(data, "Turn blank.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Turn blank", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles(f);
    const tool = p.getByRole("button", { name: "Revolve", exact: true });
    const dialog = p.getByRole("dialog", { name: "Revolve" });
    const axis = dialog.getByLabel("Axis");
    const angle = dialog.getByLabel("Angle");
    const ok = dialog.getByRole("button", { name: "OK" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const feature = p.locator(".timeline").getByRole("button", { name: "Revolve: Revolve 1" });
    const volume = (n: string) => p.locator("[data-modelled]").filter({ hasText: `Revolve 1: ${n} cu in` }).waitFor({ timeout: 15000 });
    const focused = (target: string) => p.waitForFunction((selector) => document.activeElement?.matches(selector), target);
    const visibleParts = (count: string) => p.waitForFunction((n) => document.querySelector(".view")?.getAttribute("data-shown") === n, count);

    await tool.click({ timeout: 10000 });
    assert.equal(await dialog.getByLabel("Profile").inputValue(), "Profile");
    assert.equal(await axis.inputValue(), "y");
    assert.equal(await angle.inputValue(), "360");
    await volume("75.40"); // 24 pi about y
    await visibleParts("1");
    await cancel.click();
    await focused("[data-revolve]");
    await visibleParts("0");
    assert.equal(await feature.count(), 0);

    await tool.click();
    await angle.fill("90");
    await volume("18.85"); // a quarter turn about y
    await tool.click();
    await volume("75.40");
    assert.equal(await angle.inputValue(), "360", "reopening the tool resets both the displayed angle and the preview");
    await angle.fill('90"');
    await dialog.getByRole("alert").filter({ hasText: "degrees" }).waitFor({ timeout: 5000 });
    assert.ok(await ok.isDisabled());
    await tool.click();
    assert.equal(await angle.inputValue(), "360");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /360 degrees/);
    await feature.click();
    await axis.selectOption("x");
    await angle.fill("361");
    await dialog.getByRole("alert").filter({ hasText: "at most 360" }).waitFor();
    assert.ok(await ok.isDisabled());
    await angle.fill("180");
    await volume("47.12"); // 15 pi about x
    await ok.click();
    await feature.click();
    assert.equal(await axis.inputValue(), "x");
    assert.equal(await angle.inputValue(), "180");
    await angle.fill("90");
    await volume("23.56");
    await angle.press("Escape");
    await focused('.timeline button[data-step="Revolve 1"]');
    await volume("47.12");
    await feature.click();
    await angle.fill("90");
    await volume("23.56");
    await feature.click();
    await volume("47.12");
    assert.equal(await angle.inputValue(), "180", "reopening the timeline step resets the draft to its saved angle");
    await angle.fill("90");
    await volume("23.56");
    await ok.click();
    await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
    assert.equal(await feature.count(), 1);

    await p.getByLabel("Roll back to").selectOption({ label: "step 1: Profile" });
    await visibleParts("0");
    await p.getByLabel("Roll back to").selectOption({ label: "every step" });
    await volume("23.56");
    await visibleParts("1");

    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Set the arc of the solid");
    await p.getByRole("button", { name: /^Save as/ }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn?: { kind: string; angle?: number }[] } }[])
      .find((d) => d.saved && d.design.item === "Turn blank");
    assert.ok(saved?.saved);
    assert.equal(saved.design.drawn?.find((d) => d.kind === "revolve")?.angle, 90);
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("23.56");
    await visibleParts("1");
    await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
    await feature.click();
    assert.equal(await axis.inputValue(), "x");
    assert.equal(await angle.inputValue(), "90");
  } finally {
    await p.close();
  }
});

test("Hole switches operations, rebuilds from its circle diameter and reopens the saved depth", async () => {
  const profile = T.rectangle(T.newSketch("Blank profile", "front", [0, 0, 0]), [0, 0], [4, 4]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 4 } });
  const placement = T.circle(T.newSketch("Hole centres", "front", [0, 0, 0]), [1, 2], [1.5, 2]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const blank = { kind: "extrude", name: "Blank", sketch: profile.name, distance: 1 };
  const f = path.join(data, "Drill blank.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Drill blank", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [profile, blank, placement] }));

  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles(f);
    const tool = p.getByRole("button", { name: "Hole", exact: true });
    const dialog = p.getByRole("dialog", { name: "Hole" });
    const depth = dialog.getByLabel("Depth");
    const ok = dialog.getByRole("button", { name: "OK" });
    const feature = p.locator('.timeline button[data-step="Hole 1"]');
    const volume = (n: string) => p.locator("[data-modelled]").filter({ hasText: `Blank: ${n} cu in` }).waitFor();

    await volume("16.00");
    await tool.click();
    assert.equal(await dialog.getByLabel("Circle sketch").inputValue(), placement.name);
    assert.equal(await dialog.getByLabel("Part").inputValue(), blank.name);
    assert.equal(await depth.inputValue(), "through");
    assert.match((await dialog.locator("#hole-depth-help").textContent())!, /starts at the sketch plane and drills away from you/);
    await volume("15.21");
    await depth.fill("0");
    await dialog.getByRole("alert").filter({ hasText: "greater than 0" }).waitFor();
    assert.ok(await ok.isDisabled());
    await depth.fill("1/2");
    await volume("15.61");

    await p.getByRole("button", { name: "Extrude", exact: true }).click();
    await p.getByRole("dialog", { name: "Extrude" }).getByLabel("Distance").fill("2");
    await tool.click();
    assert.equal(await depth.inputValue(), "through");
    await volume("15.21");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /through/);

    await feature.click();
    await depth.fill("1/2");
    await volume("15.61");
    await feature.click();
    assert.equal(await depth.inputValue(), "through");
    await volume("15.21");
    await depth.fill("1/2");
    await volume("15.61");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /0.5 in deep/);
    await p.getByLabel("Roll back to").selectOption({ label: "step 3: Hole centres" });
    await volume("16.00");
    await p.getByLabel("Roll back to").selectOption({ label: "every step" });
    await volume("15.61");

    await p.getByRole("tab", { name: /^Sketch/ }).click();
    const sketches = p.getByRole("region", { name: "Sketches" });
    const circle = sketches.locator(".sketch-card").filter({ hasText: "Hole centres" });
    await circle.getByRole("listitem").filter({ hasText: "o1 is 1" }).getByRole("button", { name: /Remove lock/ }).click();
    await circle.getByLabel("Lock kind").selectOption("size");
    await circle.getByLabel("Lock on").fill("o1");
    await circle.getByLabel("Lock value").fill("2");
    await circle.getByRole("button", { name: "Add lock" }).click();
    await volume("14.43");

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Drill the blank");
    await p.getByRole("button", { name: /^Save as/ }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn?: unknown[] } }[])
      .find((d) => d.saved && d.design.item === "Drill blank");
    assert.ok(saved?.saved);
    assert.deepEqual(saved.design.drawn?.at(-1), { kind: "hole", name: "Hole 1", sketch: placement.name, into: blank.name, depth: 0.5 });
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("14.43");
    await feature.click();
    assert.equal(await depth.inputValue(), "0.5");
    assert.equal(await dialog.getByLabel("Circle sketch").inputValue(), placement.name);
    assert.equal(await dialog.getByLabel("Part").inputValue(), blank.name);
    await volume("14.43");
  } finally {
    await p.close();
  }
});

// C5: two 9 cu in boxes with 4.5 cu in in common. The consumed Pad keeps its own Timeline button.
async function openCombine(p: Page, changes: Record<string, unknown> | null = {}) {
  const box = (name: string, x: number) => [
    T.rectangle(T.newSketch(name + " sketch", "front", [x, 0, 0]), [0, 0], [2, 3]).sketch,
    { kind: "extrude", name, sketch: name + " sketch", distance: 1.5 },
  ];
  const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Combine probe", version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
      ...box("Foot", 0), ...box("Pad", 1),
      ...(changes ? [{ kind: "combine", name: "Union", op: "join", into: "Foot", tool: "Pad", ...changes }] : []),
    ],
  };
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.locator('select[aria-label="Design"] option:checked').waitFor({ state: "attached" });
  await p.locator("input[type=file]").setInputFiles({
    name: "Combine probe.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
  });
}

test("Combine consumes Pad once, restores both boxes on rollback and rejoins on forward replay", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const timeline = p.getByRole("contentinfo", { name: "Timeline" });
  const marker = timeline.getByRole("combobox", { name: "Roll back to" });
  const check = async (joined: boolean) => {
    const row = timeline.locator(`button[data-step="Union"][data-state="${joined ? "built" : "off"}"]`);
    await row.waitFor();
    assert.equal(await row.getAttribute("title"), `${joined ? "" : "Turned off. "}Join Pad into Foot; click to edit`);
    assert.equal(await row.textContent(), "Combine: Union");
    for (const part of ["Foot", "Pad"]) {
      const button = timeline.getByRole("button", { name: "Extrude: " + part, exact: true });
      await button.and(p.locator('[data-state="built"]')).waitFor();
      assert.equal(await button.getAttribute("data-step"), part);
    }
    await p.locator(joined ? '.view[data-shown="1"]' : '.view[data-shown="2"]').waitFor();
    assert.deepEqual(await p.locator("[data-modelled] > div").allTextContents(), joined
      ? ["Foot: 13.50 cu in, 3.83 lb steel"]
      : ["Foot: 9.00 cu in, 2.55 lb steel", "Pad: 9.00 cu in, 2.55 lb steel"]);
  };
  try {
    await openCombine(p);
    await check(true);
    await marker.selectOption({ label: "step 4: Pad" });
    await check(false);
    await marker.selectOption({ label: "every step" });
    await check(true);
  } finally { await p.close(); }
});

for (const state of ["off", "broken"]) {
  test(`Combine tolerantly opens malformed tool and target references (${state})`, async () => {
    const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    try {
      // A JSON object with a shadowed toString throws if the title coerces it to text.
      const off = state === "off";
      const [response] = await Promise.all([
        p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.request().postDataJSON().design.item === "Combine probe"),
        openCombine(p, { into: null, tool: { toString: null }, off }),
      ]);
      assert.equal(response.status(), off ? 200 : 400);
      const title = off ? /^Turned off\. Join \(missing part\) into \(missing part\); click to edit$/
        : /"Union": choose an earlier active new extrude or revolve for "into".*Join \(missing part\) into \(missing part\); click to edit$/;
      const row = p.locator(`.timeline button[data-step="Union"][data-state="${state}"]`);
      await row.waitFor();
      assert.match((await row.getAttribute("title"))!, title);
      assert.equal(await row.textContent(), "Combine: Union");
      assert.equal(await row.getAttribute("data-state"), state);
      if (off) await p.locator('.view[data-shown="2"]').waitFor();
      else await p.getByRole("button", { name: "Extrude: Pad (result unavailable)", exact: true }).waitFor();
      if (!off) {
        await row.click();
        const dialog = p.getByRole("dialog", { name: "Combine" });
        assert.equal(await dialog.getByLabel(/Target.*keep/).locator("option:checked").textContent(), "(missing part) (unavailable)");
        assert.ok(await dialog.getByRole("button", { name: "OK" }).isDisabled());
        // The step can be put right from its own dialog.
        await dialog.getByLabel(/Target.*keep/).selectOption("Foot");
        await dialog.getByLabel(/Tool.*consume/).selectOption("Pad");
        await dialog.getByRole("button", { name: "OK" }).click();
        await p.locator('.timeline button[data-step="Union"][data-state="built"]').waitFor();
        assert.deepEqual(await p.locator("[data-modelled] > div").allTextContents(), ["Foot: 13.50 cu in, 3.83 lb steel"]);
      }
      assert.deepEqual(errors, []);
    } finally { await p.close(); }
  });
}

async function saveHole(p: Page, reason: string) {
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  await p.getByLabel("Your name").fill("Test operator");
  await p.getByLabel("Why").fill(reason);
  const [response] = await Promise.all([p.waitForResponse(r => r.url().endsWith("/api/save")), p.getByRole("button", { name: /^Save as/ }).click()]);
  const answer = await response.json();
  assert.ok(answer.ok, answer.refusal);
  await p.locator(".sketch .saved").waitFor();
  const entry = server_.designs().find(d => d.saved === answer.saved);
  assert.ok(entry?.saved);
  return entry;
}

test("Hole row previews only valid copies, edits in place and survives Save and Undo", async () => {
  const profile = T.rectangle(T.newSketch("Row profile", "top", [0, 0, 0]), [0, 0], [8, 4]).sketch;
  const blank = { kind: "extrude", name: "Block", sketch: profile.name, distance: 2 };
  const seed = T.circle(T.newSketch("Seed", "top", [0, 0, 0]), [2, 2], [2.5, 2]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 8 }, k7: { size: "l2", value: 4 } });
  seed.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const drawn = [profile, blank, seed];
  const file = path.join(data, "Row blank.json");
  const source = JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Row blank", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });
  fs.writeFileSync(file, source);
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(8000);
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles(file);
    const dialog = p.getByRole("dialog", { name: "Hole" });
    const row = dialog.getByLabel("Row", { exact: true });
    const count = dialog.getByLabel("Count");
    const spacing = dialog.getByLabel("Spacing");
    const direction = dialog.getByLabel("Direction");
    const ok = dialog.getByRole("button", { name: "OK" });
    const feature = p.locator('.timeline button[data-step="Hole 1"]');
    const volume = (n: number) => p.locator("[data-modelled]").filter({ hasText: `Block: ${(64 - n * Math.PI / 2).toFixed(2)} cu in` }).waitFor();
    const exact = async (n: number) => {
      const response = await p.waitForResponse(r => r.url().endsWith("/api/solids") && r.ok() && r.request().postDataJSON().design.drawn.at(-1)?.copies?.row.n === n);
      const { solids } = await response.json();
      assert.equal(solids.length, 1);
      assert.ok(Math.abs(solids[0].volume - (64 - n * Math.PI / 2)) < 1e-7);
      await volume(n);
    };
    const save = () => saveHole(p, "Drill row");
    await volume(0);
    await p.locator("[data-hole]").click();
    await volume(1);
    await dialog.getByLabel("Depth").fill("1");
    assert.ok(await row.isDisabled());
    await dialog.getByLabel("Depth").fill("through");
    await row.check();
    assert.deepEqual(await direction.locator("option").allTextContents(), ["+X", "-X", "+Y", "-Y"]);
    await spacing.fill("2");
    await count.fill("32");
    await dialog.getByRole("alert").filter({ hasText: /clips/i }).waitFor();
    assert.ok(await ok.isDisabled());
    await volume(0);
    await Promise.all([exact(3), count.fill("3")]);
    await ok.click();
    await feature.waitFor();
    const first = await save();
    const previous = path.join(data, first.saved!);
    const bytes = fs.readFileSync(previous);
    const hole = { kind: "hole", name: "Hole 1", sketch: seed.name, into: blank.name, depth: "through" };
    assert.deepEqual(JSON.parse(bytes.toString()).drawn, [...drawn, { ...hole, copies: { row: { n: 3, step: [2, 0, 0] } } }]);
    await p.reload();
    await Promise.all([exact(3), p.getByLabel("Design", { exact: true }).selectOption({ label: first.name })]);
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    const undo = p.getByRole("button", { name: "Undo changes" });
    await feature.click();
    assert.ok(await row.isChecked());
    assert.equal(await count.inputValue(), "3");
    assert.equal(await spacing.inputValue(), "2");
    for (const [value, reason] of [["", /spacing/i], ["0", /spacing/i], ["1", /overlap/i], ["3", /clips/i]] as const) {
      await spacing.fill(value);
      assert.ok(await ok.isDisabled());
      await dialog.getByRole("alert").filter({ hasText: reason }).waitFor();
      await volume(3);
    }
    await spacing.fill("1.5");
    for (const value of ["1", "2.5", "33"]) {
      await count.fill(value);
      await dialog.getByRole("alert").filter({ hasText: /count/i }).waitFor();
      assert.ok(await ok.isDisabled());
    }
    await count.fill("2");
    await volume(2);
    await feature.click();
    assert.equal(await count.inputValue(), "3");
    assert.equal(await spacing.inputValue(), "2");
    await count.fill("2");
    await volume(2);
    await spacing.fill("bad");
    await volume(3);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    assert.ok(await undo.isDisabled());
    const edit = async () => {
      await feature.click();
      assert.equal(await count.inputValue(), "3");
      await count.fill("2");
      await spacing.fill("1 1/4");
      await direction.selectOption("-Y");
      await volume(2);
      await ok.click();
      assert.equal(await feature.count(), 1);
    };
    await edit();
    await undo.click();
    await volume(3);
    await edit();
    const second = await save();
    assert.deepEqual((second.design as { drawn: unknown[] }).drawn, [...drawn, { ...hole, copies: { row: { n: 2, step: [0, -1.25, 0] } } }]);
    assert.deepEqual(fs.readFileSync(previous), bytes);
    assert.equal(fs.readFileSync(file, "utf8"), source);
    await p.reload();
    await Promise.all([exact(2), p.getByLabel("Design", { exact: true }).selectOption({ label: second.name })]);
    await p.getByLabel("Roll back to").selectOption("3");
    await volume(0);
    await p.getByLabel("Roll back to").selectOption({ label: "every step" });
    await volume(2);
    await feature.click();
    assert.equal(await count.inputValue(), "2");
    assert.equal(await spacing.inputValue(), "1.25");
    assert.equal(await direction.inputValue(), "-Y");
    await row.uncheck();
    await volume(1);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await volume(2);
  } finally {
    await p.close();
  }
});
async function openRowBox(p: Page, plane: "top" | "front" | "side", step?: number[] | { axis: "x"; at: number }) {
  const profile = T.rectangle(T.newSketch("Profile", plane, [0, 0, 0]), [0, 0], [8, 8]).sketch;
  const blank = { kind: "extrude", name: "Block", sketch: profile.name, distance: 2 };
  const seed = T.circle(T.newSketch("Seed", plane, [0, 0, 0]), [4, 4], [4.5, 4]).sketch;
  const hole = { kind: "hole", name: "Hole 1", sketch: seed.name, into: blank.name, depth: "through", ...(Array.isArray(step) ? { copies: { row: { n: 2, step } } } : { mirror: step }) };
  const alternate = T.circle(T.newSketch("Alternate", plane, [0, 0, 0]), [3, 2], [3.5, 2]).sketch;
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Row probe", version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: step ? [profile, blank, seed, ...(Array.isArray(step) ? [] : [alternate]), hole] : [profile, blank, seed] };
  p.setDefaultTimeout(10000);
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.locator("input[type=file]").setInputFiles({
    name: "Row probe.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
  });
  const volume = (n: number) => p.locator("[data-modelled]").filter({ hasText: `Block: ${(128 - n * Math.PI / 2).toFixed(2)} cu in` }).waitFor();
  await volume(step ? 2 : 0);
  const feature = p.locator('.timeline button[data-step="Hole 1"]');
  if (step) await feature.click();
  else await p.locator("[data-hole]").click();
  const dialog = p.getByRole("dialog", { name: "Hole" });
  const row = dialog.getByLabel("Row", { exact: true });
  const ok = dialog.locator("[data-solid-ok]");
  const post = () => p.waitForRequest(r => r.url().endsWith("/api/solids") && r.method() === "POST");
  return { volume, feature, dialog, row, ok, post };
}

test("Hole row restores a saved diagonal exactly after toggling Row off and on", async () => {
  const p = await browser.newPage();
  try {
    const step = [-1.5, 2, 0];
    const { volume, dialog, row, ok } = await openRowBox(p, "top", step);
    await row.uncheck();
    await volume(1);
    const requests: unknown[] = [];
    p.on("request", r => { if (r.url().endsWith("/api/solids")) requests.push(r.postDataJSON().design.drawn.at(-1).copies?.row); });
    await row.check();
    assert.deepEqual(await dialog.getByRole("alert").allTextContents(), []);
    assert.equal(await dialog.getByLabel("Spacing").inputValue(), "2.5");
    // The committed mesh has the same volume while the restored preview is pending.
    await dialog.locator("[data-solid-ok]:enabled").waitFor();
    await volume(2);
    assert.deepEqual(requests, [{ n: 2, step }]);
    assert.deepEqual(await dialog.getByRole("alert").allTextContents(), []);
    await ok.click();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    assert.ok(await p.getByRole("button", { name: "Undo changes" }).isDisabled());
  } finally { await p.close(); }
});

for (const plane of ["front", "side"] as const) {
  test(`Hole row maps ${plane} directions to signed in-plane world steps`, async () => {
    const p = await browser.newPage();
    try {
      const { volume, dialog, row, ok, post, feature } = await openRowBox(p, plane);
      await volume(1);
      const [first] = await Promise.all([post(), row.check()]);
      const axis = plane === "front" ? "X" : "Y";
      const direction = dialog.getByLabel("Direction");
      assert.deepEqual(await direction.locator("option").allTextContents(), ["+" + axis, "-" + axis, "+Z", "-Z"]);
      assert.deepEqual(first.postDataJSON().design.drawn.at(-1).copies.row.step, plane === "front" ? [2, 0, 0] : [0, 2, 0]);
      await volume(2);
      const [changed] = await Promise.all([post(), direction.selectOption("-Z")]);
      assert.deepEqual(changed.postDataJSON().design.drawn.at(-1).copies.row.step, [0, 0, -2]);
      await ok.click();
      await feature.click();
      assert.equal(await direction.inputValue(), "-Z");
    } finally { await p.close(); }
  });
}

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

test("Hole row ignores a late valid preview after spacing clips the box", { timeout: 30000 }, async () => {
  const p = await browser.newPage();
  const release = deferred();
  try {
    await p.addInitScript(() => {
      const send = window.fetch.bind(window);
      window.fetch = (input, init) => input === "/api/solids" ? send(input, { ...init, signal: undefined }) : send(input, init);
    });
    const { volume, dialog, row, ok, feature } = await openRowBox(p, "top");
    await volume(1);
    const held = deferred();
    await p.route("**/api/solids", async route => {
      if (route.request().postDataJSON().design.drawn.at(-1)?.copies?.row.step[0] !== 2) return route.continue();
      const response = await route.fetch();
      assert.equal((await response.json()).solids[0].steps.at(-1).status, "ok");
      held.resolve();
      await release.promise;
      await route.fulfill({ response });
    });
    await row.check();
    await held.promise;
    await dialog.getByLabel("Spacing").fill("4");
    assert.ok(await ok.isDisabled());
    await dialog.getByRole("alert").filter({ hasText: /clips/i }).waitFor();
    await volume(0);
    const delivered = p.waitForEvent("requestfinished", r => r.url().endsWith("/api/solids") && r.postDataJSON().design.drawn.at(-1)?.copies?.row.step[0] === 2);
    release.resolve();
    await delivered;
    await p.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    assert.ok(await ok.isDisabled());
    await ok.dispatchEvent("click");
    assert.equal(await feature.count(), 0);
    assert.match(await dialog.getByRole("alert").innerText(), /clips/i);
    await volume(0);
  } finally { release.resolve(); await p.close(); }
});

test("Combine controls preview only a verified Join, undo and reopen the saved target", async (t) => {
  const trace = solidsTrace(t, "Combine Join");
  const box = (name: string, x: number) => {
    const s = T.rectangle(T.newSketch(name + " sketch", "front", [x, 0, 0]), [0, 0], [2, 3]).sketch;
    Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
    return [s, { kind: "extrude", name, sketch: s.name, distance: 1.5 }];
  };
  const drawn = [...box("Foot", 0), ...box("Pad", 1), ...box("Far", 8)];
  const design = { schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Join controls", version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [], drawn };
  const p = await browser.newPage(geometryView);
  p.setDefaultTimeout(6000);
  const combine = p.getByRole("button", { name: "Combine", exact: true });
  const dialog = p.getByRole("dialog", { name: "Combine" });
  const target = dialog.getByLabel(/Target.*keep/i), tool = dialog.getByLabel(/Tool.*consume/i);
  const ok = dialog.getByRole("button", { name: "OK" });
  const row = p.locator('.timeline [data-step="Combine 1"]');
  const bodies = async (joined = false, stage?: "reopen") => {
    trace.step(joined ? "wait for two joined bodies" : "wait for three original bodies");
    const view = p.locator(joined ? '.view[data-shown="2"]' : '.view[data-shown="3"]');
    if (stage === "reopen") await trace.functional(6000, (options) => view.waitFor(options));
    else await view.waitFor();
    const box = (name: string) => name + ": 9.00 cu in, 2.55 lb steel";
    assert.deepEqual(await p.locator("[data-modelled] > div").allTextContents(),
      joined ? ["Pad: 13.50 cu in, 3.83 lb steel", box("Far")] : [box("Foot"), box("Pad"), box("Far")]);
  };
  const join = async () => {
    trace.step("open Combine dialog");
    await combine.click();
    await target.selectOption("Pad");
    trace.step("select Foot as Join tool");
    await tool.selectOption("Foot");
    trace.step("accept Join and wait for built Timeline row");
    await ok.click();
    await row.and(p.locator('[data-state="built"]')).waitFor();
    await bodies(true);
  };
  try {
    await trace.watch(p, "combine");
    trace.step("load and upload Join fixture");
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator('select[aria-label="Design"] option:checked').waitFor({ state: "attached" });
    await p.locator("input[type=file]").setInputFiles({
      name: "Join controls.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(design)),
    });
    await bodies();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    trace.step("open Combine dialog");
    await combine.click();
    await dialog.getByText(/Join/).first().waitFor();
    await target.selectOption("Pad");
    trace.step("select Foot as Join tool");
    await tool.selectOption("Foot");
    await bodies(true);
    assert.ok(await ok.isEnabled());
    assert.equal(await row.count(), 0);
    trace.step("verify duplicate target refusal");
    await tool.selectOption("Pad");
    assert.ok(await ok.isDisabled());
    await dialog.getByRole("alert").filter({ hasText: /distinct/ }).waitFor();
    await bodies();
    trace.step("verify nonoverlap refusal");
    await tool.selectOption("Far");
    await dialog.getByRole("alert").filter({ hasText: /overlap/ }).waitFor();
    assert.ok(await ok.isDisabled());
    await bodies();
    trace.step("select Foot as Join tool");
    await tool.selectOption("Foot");
    await bodies(true);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await bodies();
    assert.equal(await row.count(), 0);
    await join();
    await p.getByRole("button", { name: "Undo changes" }).click();
    await bodies();
    assert.equal(await row.count(), 0);
    await join();
    const marker = p.getByLabel("Roll back to");
    trace.step("change Join rollback marker");
    await marker.selectOption("6");
    await bodies();
    trace.step("change Join rollback marker");
    await marker.selectOption({ label: "every step" });
    await bodies(true);
    trace.step("open Combine dialog");
    await combine.click();
    assert.deepEqual(await tool.locator("option").allTextContents(), ["Pad", "Far"]);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    trace.step("save and verify Join history");
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Join boxes");
    await p.getByRole("button", { name: /^Save as/ }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn: unknown[] } }[])
      .find((entry) => entry.saved && entry.design.item === design.item);
    assert.ok(saved?.saved);
    assert.deepEqual(saved.design.drawn, [...drawn, { kind: "combine", name: "Combine 1", into: "Pad", tool: "Foot", op: "join" }]);
    trace.step("reopen saved Join");
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await bodies(true, "reopen");
    await row.and(p.locator('[data-state="built"]')).waitFor();
    assert.equal(await row.getAttribute("title"), "Join Foot into Pad; click to edit");
    for (const name of ["Foot", "Pad"]) await p.locator(`.timeline [data-step="${name}"][data-state="built"]`).waitFor();
  } catch (error) {
    trace.report();
    throw error;
  } finally { await p.close(); }
});

test("Combine controls ignore a late success and reject missing consumed history", { timeout: 30000 }, async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(6000);
  let release = () => {}, ready = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const built = new Promise<void>((resolve) => { ready = resolve; });
  try {
    await p.addInitScript(() => {
      const send = window.fetch.bind(window);
      window.fetch = (input, init) => input === "/api/solids"
        ? send(input, { ...init, signal: undefined }) : send(input, init);
    });
    await openCombine(p, null);
    await p.locator('.view[data-shown="2"]').waitFor();
    let first = true;
    await p.route("**/api/solids", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (first) {
        first = false;
        ready();
        await held;
      } else if (body.ok) delete body.solids[0].consumed;
      await route.fulfill({ response, json: body });
    });
    await p.getByRole("button", { name: "Combine", exact: true }).click();
    const dialog = p.getByRole("dialog", { name: "Combine" });
    const tool = dialog.getByLabel(/Tool.*consume/i);
    const ok = dialog.getByRole("button", { name: "OK" });
    await built;
    assert.ok(await ok.isDisabled());
    await tool.selectOption("Foot");
    await dialog.getByRole("alert").filter({ hasText: /distinct/ }).waitFor();
    const late = p.waitForResponse((r) => r.url().endsWith("/api/solids"));
    release();
    await (await late).finished();
    assert.ok(await ok.isDisabled());
    assert.equal(await shown(p), 2);
    await tool.selectOption("Pad");
    await dialog.getByRole("alert").filter({ hasText: /could not be checked/ }).waitFor();
    assert.ok(await ok.isDisabled());
    assert.equal(await shown(p), 2);
    assert.equal(await p.locator('.timeline [data-step="Combine 1"]').count(), 0);
    await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await shown(p), 2);
  } finally { release(); await p.close(); }
});

test("Saved Mirror stays through on Cancel and unchanged OK and cannot switch to Row", async () => {
  const p = await browser.newPage();
  try {
    const mirror = { axis: "x", at: 5 } as const;
    const requests: { sketch: string }[] = [];
    p.on("request", r => { if (r.url().endsWith("/api/solids")) requests.push(r.postDataJSON().design.drawn.at(-1)); });
    const { volume, feature, dialog, row, ok } = await openRowBox(p, "top", mirror);
    for (const cancel of [true, false]) {
      await dialog.locator("[data-solid-ok]:enabled").waitFor();
      assert.ok(await row.isDisabled());
      assert.ok(await dialog.getByLabel("Depth").isDisabled());
      if (cancel) {
        await dialog.getByLabel("Circle sketch").selectOption("Alternate");
        await dialog.locator("[data-solid-ok]:enabled").waitFor();
        await dialog.locator("[data-solid-cancel]").click();
      }
      else await ok.click();
      await volume(2);
      await feature.click();
    }
    await dialog.locator("[data-solid-ok]:enabled").waitFor();
    const sketch = dialog.getByLabel("Circle sketch");
    assert.equal(await sketch.inputValue(), "Seed");
    await sketch.selectOption("Alternate");
    await ok.click();
    await volume(2);
    await feature.click();
    await dialog.locator("[data-solid-ok]:enabled").waitFor();
    assert.equal(await sketch.inputValue(), "Alternate");
    assert.equal(requests.at(-1)?.sketch, "Alternate");
    for (const step of requests) assert.deepEqual(step, { kind: "hole", name: "Hole 1", sketch: step.sketch, into: "Block", depth: "through", mirror });
  } finally { await p.close(); }
});

test("Hole Mirror UI Save, catalogue reopen, edit, Undo and rollback preserve local centres", async () => {
  const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [8, 8]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 8 }, k7: { size: "l2", value: 8 } });
  const blank = { kind: "extrude", name: "Block", sketch: profile.name, distance: 2 };
  const seed = T.circle(T.newSketch("Seed", "top", [4, 4, 0]), [-2, -2], [-1.5, -2]).sketch;
  seed.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const pair = T.circle(T.circle(T.newSketch("Pair", "top", [0, 0, 0]), [1, 1], [1.5, 1]).sketch, [3, 3], [3.5, 3]).sketch;
  pair.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 }, k3: { fixed: "p2" }, k4: { size: "o2", value: 1 } };
  const drawn = [profile, blank, pair, seed];
  const file = path.join(data, "Mirror blank.json");
  const source = JSON.stringify({ schema: SCHEMA, customer: "Synthetic", job: "Solids", item: "Mirror blank", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });
  fs.writeFileSync(file, source);
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(10000);
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles(file);
    const dialog = p.getByRole("dialog", { name: "Hole" });
    const mirror = dialog.getByLabel("Mirror", { exact: true });
    const row = dialog.getByLabel("Row", { exact: true });
    const axis = dialog.getByLabel("Sketch axis");
    const offset = dialog.getByLabel("Offset (in)");
    const ok = dialog.locator("[data-solid-ok]");
    const feature = p.locator('.timeline button[data-step="Hole 1"]');
    const volume = (n: number) => p.locator("[data-modelled]").filter({ hasText: `Block: ${(128 - n * Math.PI / 2).toFixed(2)} cu in` }).waitFor();
    const hole = (axis: string, at: number) => ({ kind: "hole", name: "Hole 1", sketch: seed.name, into: blank.name, depth: "through", mirror: { axis, at } });
    // Both edits remove the same volume. Check every bore vertex in the actual preview and reopened mesh.
    const exact = async (axis: string, at: number, x: number, y: number) => {
      const response = await p.waitForResponse(r => {
        if (!r.url().endsWith("/api/solids") || !r.ok()) return false;
        const req = r.request().postDataJSON();
        const m = req.design.drawn.at(-1)?.mirror;
        return req.marker === undefined && m?.axis === axis && m.at === at;
      });
      assert.deepEqual(response.request().postDataJSON().design.drawn.at(-1), hole(axis, at));
      const { solids } = await response.json();
      assert.equal(solids.length, 1);
      const [solid] = solids;
      assert.equal(solid.name, blank.name);
      assert.deepEqual(solid.steps.map((s: { sourceName: string; status: string }) => [s.sourceName, s.status]), [["Block", "ok"], ["Hole 1", "ok"]]);
      assert.ok(Math.abs(solid.volume - (128 - Math.PI)) < 1e-7);
      const hits = [0, 0];
      const positions: number[] = solid.mesh.positions;
      for (let i = 0; i < positions.length; i += 3) {
        const a = positions[i]!, b = positions[i + 1]!;
        if (a === 0 || b === 0 || a === 8 || b === 8) continue;
        const bore = [[2, 2], [x, y]].findIndex(([cx, cy]) => Math.abs(Math.hypot(a - cx!, b - cy!) - 0.5) < 1e-6);
        assert.ok(bore >= 0, `Unexpected bore vertex at ${a}, ${b}`);
        hits[bore] = hits[bore]! + 1;
      }
      assert.ok(hits.every(n => n > 3));
      await volume(2);
    };
    const reopen = async (name: string, edited: boolean) => {
      await p.reload();
      await Promise.all([edited ? exact("y", -0.5, 2, 5) : exact("x", 0, 6, 2), p.getByLabel("Design", { exact: true }).selectOption({ label: name })]);
      assert.equal(await feature.count(), 1);
    };
    await volume(0);
    await p.locator("[data-hole]").click();
    await volume(1);
    assert.equal(await mirror.count(), 1);
    await dialog.getByLabel("Circle sketch").selectOption(pair.name);
    assert.ok(await mirror.isDisabled());
    await dialog.getByLabel("Circle sketch").selectOption(seed.name);
    await dialog.getByLabel("Depth").fill("1");
    assert.ok(await mirror.isDisabled());
    await dialog.getByLabel("Depth").fill("through");
    await row.check();
    assert.ok(await mirror.isDisabled());
    await row.uncheck();
    await mirror.check();
    assert.ok(await row.isDisabled());
    assert.ok(await dialog.getByLabel("Depth").isDisabled());
    assert.ok(await ok.isDisabled());
    await Promise.all([exact("x", 0, 6, 2), offset.fill("0")]);
    await ok.click();
    await feature.waitFor();
    const first = await saveHole(p, "Mirror pair");
    const previous = path.join(data, first.saved!);
    const bytes = fs.readFileSync(previous);
    assert.deepEqual(JSON.parse(bytes.toString()).drawn, [...drawn, hole("x", 0)]);
    await reopen(first.name, false);
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    const undo = p.getByRole("button", { name: "Undo changes" });
    const edit = async () => {
      await feature.click();
      assert.ok(await mirror.isChecked());
      assert.equal(await axis.inputValue(), "x");
      assert.equal(await offset.inputValue(), "0");
      await axis.selectOption("y");
      await Promise.all([exact("y", -0.5, 2, 5), offset.fill("-1/2")]);
    };
    await edit();
    await dialog.locator("[data-solid-cancel]").click();
    assert.ok(await undo.isDisabled());
    await edit();
    await ok.click();
    await Promise.all([exact("x", 0, 6, 2), undo.click()]);
    await edit();
    await ok.click();
    const second = await saveHole(p, "Move mirror");
    assert.deepEqual((second.design as { drawn: unknown[] }).drawn, [...drawn, hole("y", -0.5)]);
    assert.deepEqual(fs.readFileSync(previous), bytes);
    assert.equal(fs.readFileSync(file, "utf8"), source);
    await reopen(second.name, true);
    await p.getByLabel("Roll back to").selectOption(String(drawn.length));
    await volume(0);
    await Promise.all([exact("y", -0.5, 2, 5), p.getByLabel("Roll back to").selectOption({ label: "every step" })]);
    await feature.click();
    await mirror.uncheck();
    await volume(1);
    await mirror.check();
    assert.equal(await axis.inputValue(), "y");
    assert.equal(await offset.inputValue(), "-0.5");
    await volume(2);
    await dialog.locator("[data-solid-cancel]").click();
  } finally { await p.close(); }
});

test("Hole Mirror UI refusal ignores a late valid preview", { timeout: 30000 }, async () => {
  const p = await browser.newPage();
  const release = deferred();
  try {
    await p.addInitScript(() => {
      const send = window.fetch.bind(window);
      window.fetch = (input, init) => input === "/api/solids" ? send(input, { ...init, signal: undefined }) : send(input, init);
    });
    const { volume, dialog, row, ok, feature } = await openRowBox(p, "top");
    await volume(1);
    const held = deferred();
    await p.route("**/api/solids", async route => {
      const at = route.request().postDataJSON().design.drawn.at(-1)?.mirror?.at;
      if (at === 3 || at === 3.25) {
        const response = await route.fetch();
        const json = await response.json();
        if (at === 3) json.solids[0].name = "Wrong target";
        else json.solids[0].steps.at(-1).sourceName = "Wrong source";
        return route.fulfill({ response, json });
      }
      if (at !== 5) return route.continue();
      const response = await route.fetch();
      assert.equal((await response.json()).solids[0].steps.at(-1).status, "ok");
      held.resolve();
      await release.promise;
      await route.fulfill({ response });
    });
    const mirror = dialog.getByLabel("Mirror", { exact: true });
    assert.equal(await mirror.count(), 1);
    await mirror.check();
    assert.ok(await row.isDisabled());
    const offset = dialog.getByLabel("Offset (in)");
    for (const invalid of ["bad", "1/0", ""]) {
      await offset.fill(invalid);
      await dialog.getByRole("alert").filter({ hasText: /offset/i }).waitFor();
      assert.ok(await ok.isDisabled());
      await volume(0);
    }
    for (const value of ["3", "3.25"]) {
      await offset.fill(value);
      await dialog.getByRole("alert").filter({ hasText: /unavailable/i }).waitFor();
      assert.ok(await ok.isDisabled());
      await volume(0);
    }
    await offset.fill("4");
    await dialog.getByRole("alert").filter({ hasText: /overlap/i }).waitFor();
    assert.ok(await ok.isDisabled());
    await offset.fill("5");
    await held.promise;
    assert.ok(await ok.isDisabled());
    await volume(0);
    await offset.fill("6");
    assert.ok(await ok.isDisabled());
    await dialog.getByRole("alert").filter({ hasText: /inside/i }).waitFor();
    await volume(0);
    const delivered = p.waitForEvent("requestfinished", r => r.url().endsWith("/api/solids") && r.postDataJSON().design.drawn.at(-1)?.mirror?.at === 5);
    release.resolve();
    await delivered;
    await p.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    assert.ok(await ok.isDisabled());
    await ok.dispatchEvent("click");
    assert.equal(await feature.count(), 0);
    assert.match(await dialog.getByRole("alert").innerText(), /inside/i);
    await volume(0);
  } finally { release.resolve(); await p.close(); }
});
