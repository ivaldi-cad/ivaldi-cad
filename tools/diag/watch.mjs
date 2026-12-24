// What hangs when a key press does not come back: the page, the browser or the test tool. Every finding goes to a file at once.
// It looks from the outside in: first what needs nothing from the page, then a question to the page, and last what could set it free.
import fs from "node:fs";
const now = () => Math.round(performance.now());
const limit = (ms, work) => Promise.race([Promise.resolve().then(work).catch((e) => `FAILED: ${String(e.message).split("\n")[0]}`), new Promise((ok) => setTimeout(() => ok(`NO ANSWER in ${ms} ms`), ms))]);
export async function watcher({ on, who, p, debug, label }) {
  const file = `out/gpu/watch-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}-${label}.txt`, start = Date.now() - performance.now();
  const say = (what, x) => { const line = `${new Date(start + performance.now()).toISOString().slice(11, 23)} ${what}: ${typeof x === "string" ? x : JSON.stringify(x)}`; fs.appendFileSync(file, line + "\n"); console.log(line.slice(0, 1500)); };
  // The test tool's own calls to the browser: its server side runs in this program, so its line to the page can be listened to.
  const inner = p._connection.toImpl(p), client = inner.delegate._mainFrameSession._client, calls = [], send = client.send.bind(client);
  client.send = (method, params) => { const c = { method, type: params?.type, at: now(), took: null }; calls.push(c); if (calls.length > 400) calls.splice(0, 200); const r = send(method, params); r.then(() => { c.took = now() - c.at; }, (e) => { c.took = now() - c.at; c.error = String(e.message).slice(0, 80); }); return r; };
  // What went on around it: requests, moves of the address, dialogs, crashes.
  const open = new Map(), happened = [], note = (what, x) => { happened.push([now(), what, x]); if (happened.length > 200) happened.splice(0, 100); };
  p.on("request", (r) => { open.set(r, now()); note("request", `${r.method()} ${new URL(r.url()).pathname}`); });
  for (const e of ["requestfinished", "requestfailed"]) p.on(e, (r) => { open.delete(r); note(e, new URL(r.url()).pathname); });
  p.on("framenavigated", (f) => note("address", new URL(f.url()).search)); p.on("dialog", (d) => { note("dialog", d.message()); void d.dismiss(); }); p.on("crash", () => { note("crash", ""); say("PAGE CRASHED", ""); });
  const line = await who.newCDPSession(p), top = await on.browser.newBrowserCDPSession(); if (debug) await line.send("Debugger.enable");
  await p.evaluate(() => {
    window.__ev = []; const lab = (e) => e?.getAttribute?.("aria-label") ?? e?.tagName ?? String(e), put = (...x) => { __ev.push([Math.round(performance.now()), ...x]); if (__ev.length > 300) __ev.splice(0, 150); };
    for (const k of ["keydown", "keypress", "keyup", "focusin", "focusout", "blur", "focus", "visibilitychange", "popstate", "beforeunload", "submit", "change"]) addEventListener(k, (e) => put(k, e.key ?? "", lab(e.target)), true);
    new PerformanceObserver((l) => l.getEntries().forEach((e) => put("long task", Math.round(e.duration), Math.round(e.startTime)))).observe({ type: "longtask" });
    window.__beat = 0; const go = () => { __beat = performance.now(); requestAnimationFrame(go); }; go();
  });
  const ask = (ms = 2000) => limit(ms, async () => JSON.parse((await line.send("Runtime.evaluate", { returnByValue: true, expression: `JSON.stringify({ now: Math.round(performance.now()), lastFrame: Math.round(__beat), hasFocus: document.hasFocus(), visible: document.visibilityState, active: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName, stage: document.querySelector(".floats")?.dataset.stage, circles: document.querySelectorAll(".over .shape.closed").length, making: document.querySelectorAll(".building, [data-making]").length, word: document.querySelector(".nx .word")?.textContent, address: location.search, ev: __ev.slice(-25) })` })).result.value));
  const busy = async () => { const get = async () => new Map((await top.send("SystemInfo.getProcessInfo")).processInfo.map((x) => [`${x.type} ${x.id}`, x.cpuTime])); const a = await get(), t = now(); await new Promise((ok) => setTimeout(ok, 1000)); const b = await get(); return Object.fromEntries([...b].map(([k, v]) => [k, `${Math.round((v - (a.get(k) ?? 0)) / (now() - t) * 100000)}% of a processor`])); };
  const tool = () => ({ unanswered: calls.filter((c) => c.took === null).map((c) => `${c.method}${c.type ? ` ${c.type}` : ""}, ${now() - c.at} ms`), last: calls.slice(-14).map((c) => `${c.at} ${c.method}${c.type ? ` ${c.type}` : ""} ${c.took === null ? "NO ANSWER YET" : `${c.took} ms`}${c.error ? ` ${c.error}` : ""}`), waitsForNavigation: [...inner.frameManager._signalBarriers].map((b) => b._protectCount), pendingDocument: inner.mainFrame().pendingDocument() ? "yes" : "no" });
  /** A page that redraws without end: who asks Preact for each redraw, counted over a while (PLAIN=1 gives the names). */
  const redraws = async () => {
    const src = fs.readFileSync("packages/app/dist/app.js", "utf8"), m = /function \w+\((\w+)\) ?\{\s*(?=\(8 ?& ?\1\.__g)/.exec(src); if (!m) return "Preact's redraw was not found";
    const before = src.slice(0, m.index + m[0].length), lineNumber = before.split("\n").length - 1, columnNumber = before.length - before.lastIndexOf("\n") - 1, seen = new Map(); let n = 0;
    const each = (e) => { n++; const s = e.callFrames.slice(1, 9).map((f) => `${f.functionName || "?"}:${f.location.lineNumber + 1}`).join(" < "); seen.set(s, (seen.get(s) ?? 0) + 1); void line.send("Debugger.resume").catch(() => {}); };
    line.on("Debugger.paused", each); const { breakpointId } = await line.send("Debugger.setBreakpointByUrl", { urlRegex: "/app\\.js", lineNumber, columnNumber });
    await new Promise((ok) => setTimeout(ok, 4000)); await line.send("Debugger.removeBreakpoint", { breakpointId }); line.off("Debugger.paused", each);
    return { redraws: n, by: [...seen].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([s, k]) => `${k} x ${s}`) };
  };
  /** The press is late. `back` says whether it has come back meanwhile. */
  const look = async (where, back) => {
    say("LATE", `${where}, now ${now()}`); const still = (after) => say("still stuck", `${after}: ${!back()}`);
    say("the test tool", tool()); say("open requests", [...open].map(([r, t]) => `${r.method()} ${new URL(r.url()).pathname}, ${now() - t} ms`)); say("around it", happened.slice(-20));
    say("server", await limit(3000, async () => { const t = now(), r = await fetch(`${on.url}api/designs`); await r.text(); return `${r.status} in ${now() - t} ms`; }));
    say("processes", await limit(4000, busy)); still("after looking from outside");
    const one = await ask(); say("the page", one); still("after one question to the page"); await new Promise((ok) => setTimeout(ok, 2000)); say("the page 2 s later", await ask()); still("2 s later"); say("the test tool", tool());
    if (back()) return say("END", "it came back by itself, late");
    say("stack", await limit(3000, async () => { if (!debug) await line.send("Debugger.enable"); const got = new Promise((ok) => line.once("Debugger.paused", (e) => ok(e.callFrames.slice(0, 15).map((f) => `${f.functionName || "?"} ${f.url.split("/").pop()}:${f.location.lineNumber}:${f.location.columnNumber}`)))); void line.send("Debugger.pause").catch(() => {}); const s = await got; await line.send("Debugger.resume"); return s; }));
    say("who asks for the next redraw", await limit(15000, redraws)); still("after counting redraws");
    await limit(1000, () => line.send("Debugger.resume")); if (!debug) await limit(1000, () => line.send("Debugger.disable")); still("after asking for the stack");
    say("picture", await limit(5000, async () => { await p.screenshot({ path: file.replace(".txt", ".png"), timeout: 4500 }); return "taken"; })); still("after the picture");
    say("a second tab", await limit(8000, async () => { const t = now(), q = await who.newPage(); await q.goto(`${on.url}?screen=new`); const n = await q.evaluate(() => document.querySelectorAll("*").length); await q.close(); return `opens and answers, ${n} nodes, ${now() - t} ms`; })); still("after the second tab");
    say("the test tool", tool()); say("the page at the end", await ask()); say("END", back() ? "came back while it was looked at" : "still stuck");
  };
  return { say, look, note, file, clean: () => fs.rmSync(file, { force: true }) };
}
