import http from "node:http"; import { chromium } from "playwright"; import { EDGE, watch } from "../packages/desktop/smoke-app.mjs";
const page0 = `<canvas id=c width=1400 height=900></canvas><script>const g=c.getContext("webgl");let n=0;function f(){g.clearColor(n%2,0,0,1);g.clear(16384);g.readPixels(0,0,1,1,6408,5121,new Uint8Array(4));if(++n<30)requestAnimationFrame(f);else document.title="done"}f()</script>`;
const s = http.createServer((q, r) => { r.setHeader("Content-Type", "text/html"); r.end(page0); }).listen(0, "127.0.0.1"); await new Promise(r => s.once("listening", r));
const stop = await watch(process.argv[2] === "hold"), t = Date.now();
const b = await chromium.launch({ args: EDGE.args }); const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
try { await p.goto(`http://127.0.0.1:${s.address().port}/`, { timeout: 20000 }); await p.waitForFunction(() => document.title === "done", null, { timeout: 20000 }); console.log(process.argv[2], "drawn after", Date.now() - t); } catch (e) { console.log(process.argv[2], "FAILED", e.message.slice(0, 200)); }
const l = await stop(); console.log("processors", [...new Set(l.map(x => x.processors))].join(","), "looks", l.length); await b.close(); process.exit();
