// Step 2.37: of two looks at the same design, the one that looked last is remembered. In one program nothing waited between a
// look and remembering it. Beside the server that is not so: there the modeller is given one question at a time, in the order
// asked, and each answer is remembered as it comes. So a slow older look cannot end after a quick newer one and overwrite it.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import { buildAround, GERARDEN, loadRuleSet, rememberSolids, SCHEMA, sketchTools as T, solidsWith, type Design } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };
import { start } from "../src/server.ts";
import { MODELLER } from "../src/modeller.ts";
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
