// The new screen opened and closed twenty times by its switch: the time to open, the page's memory, its nodes, listeners and steel buffers, and the programs' own memory.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { begin, page, pick } from "./lib.mjs";
const on = await begin(), out = [];
try {
  const { who, p } = await page(on, { width: 1366, height: 768 }, "old");
  await pick(p, "old", "Bed King");
  const cdp = await who.newCDPSession(p), top = await on.browser.newBrowserCDPSession();
  await cdp.send("Performance.enable"); await cdp.send("HeapProfiler.enable");
  const state = async (n) => {
    await cdp.send("HeapProfiler.collectGarbage"); await p.waitForTimeout(100); await cdp.send("HeapProfiler.collectGarbage");
    const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    const { processInfo } = await top.send("SystemInfo.getProcessInfo"), ids = processInfo.filter((x) => /GPU|renderer/i.test(x.type));
    const mb = JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", `@(Get-Process -Id ${ids.map((x) => x.id).join(",")} | Select-Object Id,@{n='mb';e={[math]::Round($_.PrivateMemorySize64/1MB)}}) | ConvertTo-Json -Compress`], { windowsHide: true }).toString());
    const of = (t) => [mb].flat().filter((x) => ids.find((i) => i.id === x.Id && RegExp(t, "i").test(i.type))).reduce((a, x) => a + x.mb, 0);
    out.push({ after: n, heapMB: +(m.JSHeapUsedSize / 1e6).toFixed(2), nodes: m.Nodes, listeners: m.JSEventListeners, buffers: await p.evaluate(() => __m.buffers), pageMB: of("renderer"), gpuMB: of("gpu") });
  };
  // Click to the first two frames with the screen in the page.
  const go = (sel, want) => p.evaluate(([sel, want]) => new Promise((ok) => {
    const b = sel.startsWith("text:") ? [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === sel.slice(5) || x.getAttribute("aria-label") === sel.slice(5)) : document.querySelector(sel);
    const t = performance.now(); b.click();
    const look = () => (!!document.querySelector(".app.next") === want ? requestAnimationFrame(() => requestAnimationFrame(() => ok(performance.now() - t))) : requestAnimationFrame(look)); requestAnimationFrame(look);
  }), [sel, want]);
  const opens = [], closes = [];
  await state(0);
  for (let i = 1; i <= 20; i++) {
    opens.push(await go("text:Try the new screen", true)); await p.waitForTimeout(500);
    closes.push(await go('.bar [data-tool="oldscreen"]', false)); await p.waitForTimeout(500);
    if ([1, 5, 10, 15, 20].includes(i)) await state(i);
  }
  console.log("open ms ", opens.map((x) => Math.round(x)).join(" ")); console.log("close ms", closes.map((x) => Math.round(x)).join(" "));
  console.table(out); fs.writeFileSync("out/gpu/switch.json", JSON.stringify({ opens, closes, out }));
} finally { await on.end(); }
