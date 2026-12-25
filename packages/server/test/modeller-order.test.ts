// Step 2.37: of two looks at the same design, the one that looked last is remembered. In one program nothing waited between a
// look and remembering it. Beside the server that is not so: there the modeller is given one question at a time, in the order
// asked, and each answer is remembered as it comes. So a slow older look cannot end after a quick newer one and overwrite it.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildAround, GERARDEN, loadRuleSet, rememberSolids, SCHEMA, sketchTools as T, solidsWith, type Design } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };
import { start } from "../src/server.ts";
import { inLine, MODELLER } from "../src/modeller.ts";
import { solidsOf } from "../src/solids.ts";

MODELLER.thread = new URL("./modeller-stand-in.ts", import.meta.url);
let server: http.Server;
before(async () => { server = await start(0); });
after(() => server.close());

const { sketch } = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]);
// The same steps and parts twice over, so both looks are of the same design; only the version tells the stand-in them apart.
const design = (version: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Modeller", item: "Twice", version, qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" }] }) as unknown as Design;
const found = () => solidsWith(buildAround(design("v1")).parts)[0]!.volume;

test("two looks asked at once, the older one the slower: they are answered in the order asked, and the newer one is remembered", async () => {
  const ended: string[] = [];
  await Promise.all(["v1", "v2"].map((v) => solidsOf({ design: design(v) }).then(() => ended.push(v))));
  assert.deepEqual(ended, ["v1", "v2"]);
  assert.equal(found(), 2);
});

test("an older look that nobody waits for any more ends first, and its late answer is not remembered", async () => {
  const gone = new AbortController();
  const older = solidsOf({ design: design("v1") }, gone.signal), newer = solidsOf({ design: design("v2") });
  gone.abort();
  await assert.rejects(older);
  await newer; // after the older one's late answer, which the queue waits for before it sends this one
  assert.equal(found(), 2);
});

test("shop rules that change while a question is under way: what was found under the old ones is not remembered", async () => {
  rememberSolids(buildAround(design("v1")).parts); // nothing is known of it
  const asked = solidsOf({ design: design("v1") });
  try {
    useRules(loadRuleSet({ ...structuredClone(gerarden), id: "test-shop" }));
    await asked;
  } finally { useRules(GERARDEN); }
  assert.equal(found(), null);
});

/** A page's question, over the wire as the screen asks it. */
const page = (version: string, signal?: AbortSignal) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/solids`,
  { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design: design(version) }), ...(signal ? { signal } : {}) })
  .then(async (r) => ({ status: r.status, ...(await r.json() as { refusal?: string }) }));
async function until(so: () => boolean) {
  for (let i = 0; !so(); i++) { assert.ok(i < 1000, `still ${JSON.stringify(inLine())}`); await new Promise((done) => setTimeout(done, 10)); }
}

test("past 20 questions waiting the next is refused in today's words, and a page that hangs up takes its question with it", { timeout: 60_000 }, async () => {
  const pages = Array.from({ length: 22 }, () => new AbortController());
  const asked = pages.map((p) => page("held", p.signal).then((a) => a.status, () => "hung up"));
  try {
    await until(() => inLine().waiting === 21); // one the modeller is on, and 21 behind it: the 22nd came with 20 waiting
    const next = await page("v2");
    assert.deepEqual([next.status, next.refusal], [429, "The solids are already being built on this computer: wait for them to finish, then try again."]);
  } finally { pages.forEach((p) => p.abort()); }
  assert.deepEqual(await Promise.all(asked), Array(22).fill("hung up"));
  await until(() => !inLine().going); // the one the modeller was on was told, and ended
  assert.equal((await page("v2")).status, 200);
});
