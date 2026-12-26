// Step 2.9g, third piece: a page hangs up while its question with faces is under way. The question is stopped, nothing of it is
// remembered, and the next ones, with the field and without, get what they asked for. No test here goes by how long anything takes:
// the question is held in the middle of its work (modeller-held.ts) until nobody waits for it.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildAround, solidsWith, type Design } from "@gerarden-cad/core";
import { block, drill } from "../../brep/test/skin.ts";
import { design, look, post } from "./ask-faces.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-faces-dropped-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { inLine, MODELLER } = await import("../src/modeller.ts");
MODELLER.thread = new URL("./modeller-held.ts", import.meta.url);
MODELLER.patience = 1e6; // CAD: seconds; one thread, so the next question goes to the one that was stopped
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });
async function until(so: () => boolean) {
  for (let i = 0; !so(); i++) { assert.ok(i < 3000, `still ${JSON.stringify(inLine())}`); await new Promise((done) => setTimeout(done, 10)); }
}

test("a question with faces dropped half way: it stops, nothing of it is remembered or forgotten, and the next ones get what they asked for", { timeout: 60_000 }, async () => {
  const d = (item: string, w: number) => design([...block(w), ...drill], { item }), known = (w: number) => solidsWith(buildAround(d("Any", w) as unknown as Design).parts)[0]!.volume;
  /** How often the thread has looked whether anyone still waits, for the last question it got. */
  const looks = () => { const f = path.join(data, "asked"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("Held").at(-1)!.split("look").length - 1 : 0; };
  const near = (got: number | null, want: number) => assert.ok(got !== null && Math.abs(got - want) < 1e-6, `${got}, not ${want}`), hole = Math.PI / 16;
  assert.equal((await post(base, { design: d("First", 7) })).status, 200);
  near(known(7), 28 - hole);
  for (const [n, w] of [[1, 7], [2, 5]] as const) { // one that is known, and one that is not
    const page = new AbortController();
    const held = fetch(`${base}/api/solids`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design: d(`Held ${n}`, w), faces: true }), signal: page.signal }).then(() => "answered", () => "hung up");
    await until(() => fs.readFileSync(path.join(data, "asked"), "utf8").includes(`Held ${n}`) && looks() === 2);
    page.abort();
    assert.equal(await held, "hung up");
    const plain = await post(base, { design: d("Next", 6) }), asked = await post(base, { design: d("Next", 6), faces: true });
    assert.deepEqual([plain.status, plain.json.solids[0]!.faces, plain.json.solids[0]!.noFaces], [200, undefined, undefined]);
    assert.equal(Object.keys(look(asked.json.solids[0]!)).length, 7);
    assert.equal(inLine().threads, 1);
  }
  near(known(7), 28 - hole);
  assert.equal(known(5), null);
  near(known(6), 24 - hole);
});
