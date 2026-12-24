import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { chromium } from "playwright";
export const ROOT = path.resolve(import.meta.dirname, "../..");
// DRAW=d3d11 is the real graphics card on Windows, DRAW=swiftshader is what the repo's own tests use on Linux.
const DRAW = process.env.DRAW ?? (process.platform === "win32" ? "d3d11" : "swiftshader");
// SMALL=1 is the small headless browser the repo's own tests use; without it the full one, hidden.
fs.mkdirSync(path.join(ROOT, "out/gpu"), { recursive: true }); // results and pictures, not in git
export async function begin() {
  const port = await new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });
  const data = path.join(ROOT, "data/measure"); fs.rmSync(data, { recursive: true, force: true }); /* only what these scripts saved: a long list makes every trip slower */ fs.mkdirSync(data, { recursive: true });
  const server = spawn(process.execPath, ["packages/server/src/server.ts"], { cwd: ROOT, windowsHide: true, stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, PORT: String(port), IVALDI_DATA: data, IVALDI_BACKUP: "off" } });
  await new Promise((ok, no) => { server.stdout.once("data", ok); server.once("exit", () => no(new Error("server stopped"))); });
  await (await import("../../packages/app/build.mjs")).buildApp({ minify: !process.env.PLAIN }); // the server gives out what was built last, so build what is here now; PLAIN=1 keeps the program's own names, for a stack that can be read
  const browser = await chromium.launch({ ...(process.env.SMALL ? {} : { channel: "chromium" }), headless: true, args: [`--use-angle=${DRAW}`, DRAW === "swiftshader" ? "--enable-unsafe-swiftshader" : "--ignore-gpu-blocklist"] });
  const watch = await browser.newBrowserCDPSession(); await watch.send("Target.setDiscoverTargets", { discover: true });
  watch.on("Target.targetCrashed", (e) => console.log("CRASH", new Date().toISOString().slice(11, 23), "status", e.status, "code", e.errorCode, "0x" + (e.errorCode >>> 0).toString(16), "| at:", globalThis.AT ?? "?"));
  const url = `http://127.0.0.1:${port}/`;
  const end = async () => { await browser.close(); server.kill(); };
  return { url, browser, end, server, data };
}
export const hook = () => {
  localStorage.setItem("ivaldi.explodeUsed", "yes");
  const m = (window.__m = { drawn: [], uploads: [], calls: 0, tris: 0, buffers: 0, bytes: 0, size: new Map(), raf: [] });
  let last = -1;
  const G = WebGL2RenderingContext.prototype;
  const mark = (n) => { const t = document.timeline.currentTime; if (t !== last) { last = t; m.drawn.push(t); m.calls = m.tris = 0; } m.calls++; m.tris += n / 3; };
  const { drawArrays, drawElements, bufferData, createBuffer, deleteBuffer } = G;
  G.drawArrays = function (mode, first, count) { mark(mode === 4 ? count : 0); return drawArrays.apply(this, arguments); };
  G.drawElements = function (mode, count) { mark(mode === 4 ? count : 0); return drawElements.apply(this, arguments); };
  G.bufferData = function (_, d) { m.uploads.push([performance.now(), d?.byteLength ?? d]); return bufferData.apply(this, arguments); };
  G.createBuffer = function () { m.buffers++; return createBuffer.apply(this, arguments); };
  G.deleteBuffer = function (b) { if (b) m.buffers--; return deleteBuffer.apply(this, arguments); };
};
export async function page(on, viewport, screen) {
  const who = await on.browser.newContext({ viewport, colorScheme: "light" });
  await who.addInitScript(hook);
  const p = await who.newPage(); p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => console.log("PAGE ERROR", String(e)));
  await p.goto(`${on.url}?screen=${screen}`); await built(p);
  return { who, p };
}
export const built = async (p) => { await p.waitForFunction(() => Number(document.querySelector(".view")?.dataset.shown) > 0 && !document.querySelector(".building")); await p.waitForTimeout(150); };
export async function pick(p, screen, name) {
  if (screen === "old") {
    const v = await p.getByLabel("Design", { exact: true }).evaluate((e, n) => [...e.options].find((o) => o.textContent.includes(n))?.value, name);
    await p.getByLabel("Design", { exact: true }).selectOption(v);
  } else {
    if (!await p.getByLabel("Find a design").count()) await p.locator(".doc").click();
    await p.getByLabel("Find a design").fill(name);
    await p.locator(".line .show").first().click();
    await p.waitForFunction((n) => document.querySelector(".line.on .show")?.textContent?.includes(n), name);
    await built(p);
    await p.getByRole("button", { name: "Close Open and save" }).click();
  }
  await built(p); await p.waitForTimeout(600);
}
export const device = (p) => p.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"), e = g.getExtension("WEBGL_debug_renderer_info"); return `${g.getParameter(e.UNMASKED_VENDOR_WEBGL)} | ${g.getParameter(e.UNMASKED_RENDERER_WEBGL)}`; });
export const middleOf = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
