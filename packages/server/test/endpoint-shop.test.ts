// Step 2.12: the shop files over the local endpoint, on our side only. They are held against the folder "ivaldi shop" writes for
// the same design, file by file. While they are made nobody else waits, and a job nobody waits for is stopped (error row E35).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { glbBounds } from "@gerarden-cad/render";
import { design, KEY, PICKET, send, serve, SOLID } from "./endpoint-ask.ts";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-endpoint-shop-test-")));
process.env.IVALDI_DATA = path.join(root, "data");
process.env.IVALDI_BACKUP = "off";
const { run, shopFilesAsync } = await import("@gerarden-cad/cli");
let s: Awaited<ReturnType<typeof serve>>;
before(async () => { fs.mkdirSync(path.join(root, "data")); s = await serve(); });
after(() => { s.server.close(); fs.rmSync(root, { recursive: true, force: true }); });

/** Folders of other runs of this test on the same computer. */
const mine = new Set(fs.readdirSync(os.tmpdir()));
const file = (item: string, d: object) => { const f = path.join(root, `${item}.json`); fs.writeFileSync(f, JSON.stringify(d)); return f; };
const ON = { drawn: "Test", date: "12/25/2026" };
/** When a STEP, a PDF or a file in a zip was written, and a PDF's own number, which are the only words that may differ. */
const timeless = (b: Buffer) => b.toString("latin1").replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/g, "TIME").replace(/D:\d{14}/g, "TIME").replace(/\/ID \[[^\]]*\]/g, "ID")
  .replace(/(PK\x03\x04.{6}|PK\x01\x02.{8}).{4}/gs, "$1TIME");

/** What the shop tool starts itself to draw the cover picture (packages/drawings render.ts): fixed, and given shapes only, no word of the design. */
const COVER = /^\S*(esbuild|chrome[\w-]*|chromium\S*) /;
/** The programs this one has started and that still run, as Linux lists them, each by the name it was started with. One just starting still has our own. */
function started(): string[] {
  const own = fs.readFileSync("/proc/self/cmdline", "utf8").replaceAll("\0", " ");
  const all = (d: string) => { try { return fs.readdirSync(d); } catch { return []; } };
  return all("/proc/self/task").flatMap((t) => { try { return fs.readFileSync(`/proc/self/task/${t}/children`, "utf8").split(" ").filter(Boolean); } catch { return []; } })
    .map((pid) => { try { return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " "); } catch { return ""; } }).filter((p) => p && p !== own);
}

test("the shop files of a drawn part with solids and of a bed are the ones ivaldi shop writes; nobody waits for them, and no program is started but the one that draws the cover", { timeout: 240000 }, async (t) => {
  for (const [what, d] of [["Foot", SOLID], ["Bed", PICKET]] as const) {
    await s.ask("design", { design: PICKET });
    const seen = new Set<string>(), look = setInterval(() => started().forEach((p) => seen.add(p)), 20);
    let done = false;
    const asked = s.ask("shop-files", { design: d, ...ON }).finally(() => { done = true; });
    if (what === "Bed") {
      // A bed for a customer, a design of ours and a second set of shop files, all asked while the first set is made.
      await new Promise((ok) => setTimeout(ok, 300));
      const [bed, ours, second] = await Promise.all([
        send(s.port, "/api/bed", JSON.stringify({ bed: "picket", settings: { size: "king", finish: "black" } })), s.ask("design", { design: PICKET }), s.ask("shop-files", { design: d, ...ON })]);
      assert.equal(done, false, "all three were answered while the shop files were still being made");
      assert.deepEqual([bed.status, ours.status, second.status], [200, 200, 429]);
      assert.match(second.json.refusal, /already being made/);
    }
    const r = await asked;
    clearInterval(look);
    assert.equal(r.status, 200, r.json.refusal);
    if (process.platform === "linux") {
      assert.deepEqual([...seen].filter((p) => !COVER.test(p)), [], "no other program was started");
      if (what === "Bed") assert.ok(seen.size, "the look at what is started does see one");
    }
    const out = path.join(root, `out ${what}`), c = await shopFilesAsync([file(what, d), "--drawn", ON.drawn, "--date", ON.date, "--out", out]);
    const { dir, files, notes } = c.json as { dir: string; files: string[]; notes: string[] };
    const got = new Map<string, Buffer>(r.json.files.map((f: { name: string; base64: string }) => [f.name, Buffer.from(f.base64, "base64")]));
    assert.deepEqual([...got.keys()], files.map((f) => f.split(path.sep).join("/")));
    assert.deepEqual(r.json.notes, notes);
    for (const f of files) {
      const [ours, theirs] = [got.get(f.split(path.sep).join("/"))!, fs.readFileSync(path.join(dir, f))];
      assert.ok(ours.equals(theirs) || timeless(ours) === timeless(theirs), `${what}: ${f} is not the same`);
    }
    // The model a design gets is the shop files' own GLB.
    const model = Buffer.from((await s.ask("design", { design: d })).json.model, "base64"), glb = [...got].find(([f]) => f.endsWith(".glb"))![1];
    assert.ok(model.equals(glb), `${what}: the model is the GLB of the shop files`);
    assert.ok(glbBounds(model).max[0]! > 0);
    t.diagnostic(`${what}: ${files.length} files`);
  }
  assert.ok(!fs.existsSync(path.join(root, "data", "shop")));
});

test("E47: shop files that cannot be made are refused in the command's words, and no file comes back", { timeout: 120000 }, async () => {
  const high = design("High", { drawn: [{ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 30], w: 18, h: 12 }] });
  const off = { ...SOLID, drawn: SOLID.drawn.map((d: any) => (d.name === "Bolt" ? { ...d, off: true } : d)) };
  for (const [what, d] of [["fails a check", high], ["nothing drawn", design("Empty", {})], ["not finished", off]] as const) {
    const r = await s.ask("shop-files", { design: d, ...ON }), c = await run(["shop", file("design", d), "--drawn", ON.drawn, "--date", ON.date, "--out", path.join(root, "none")]);
    assert.equal(c.exit, 2, what);
    assert.deepEqual([r.status, r.json], [422, { ok: false, refusal: c.json.refusal }], what);
  }
  const drawn = await s.ask("shop-files", { design: SOLID }), date = await s.ask("shop-files", { design: SOLID, drawn: "Test", date: "13/45/2026" });
  assert.match(drawn.json.refusal, /--drawn "Name"/);
  assert.match(date.json.refusal, /--date must be a date/);
});

test("an option's value cannot be read as another option, so no file goes anywhere but this question's own folder", async () => {
  const away = path.join(root, "away");
  for (const more of [{ name: "--out", subtitle: away }, { saw: "--out" }, { drawn: "--json" }, { name: 4 }, { out: away }, { why: "x" }, { pieces: [] }]) {
    const r = await s.ask("shop-files", { design: SOLID, ...ON, ...more });
    assert.equal(r.status, 400, JSON.stringify(more));
    assert.match(r.json.refusal, /must be a text that does not start with "--"|^Send only design, drawn, name, subtitle, date, saw\.$/);
  }
  assert.ok(!fs.existsSync(away));
  assert.equal((await send(s.port, "/api/shop-files", JSON.stringify({ design: SOLID, ...ON }), { authorization: `Bearer ${KEY}x` })).status, 401);
});

test("E35: when the asker leaves, the shop files stop, whatever they had started ends too, and the next set can be made", { timeout: 120000 }, async () => {
  const leaver = new AbortController(), asked = s.ask("shop-files", { design: PICKET, ...ON }, leaver.signal).then(() => "answered", () => "left");
  const until = async (what: string, is: () => boolean) => { for (let i = 0; !is(); i++) { assert.ok(i < 1200, what); await new Promise((ok) => setTimeout(ok, 25)); } };
  if (process.platform === "linux") await until("the browser of the cover starts", () => started().some((p) => /chrom/.test(p)));
  else await new Promise((ok) => setTimeout(ok, 3000));
  leaver.abort();
  assert.equal(await asked, "left");
  await until("the programs end", () => started().length === 0);
  await until("the folder goes", () => !fs.readdirSync(os.tmpdir()).some((f) => f.startsWith("ivaldi-endpoint-") && !f.startsWith("ivaldi-endpoint-shop-test-") && !mine.has(f)));
  assert.equal((await s.ask("shop-files", { design: design("Empty", {}), ...ON })).status, 422, "not 429: the turn was given back");
});
