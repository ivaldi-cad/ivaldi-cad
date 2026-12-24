import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { canonicalDesign } from "../src/rescue.ts";
import { catalogueVersions, submitSave } from "../src/save.ts";

test("a saved file that cannot be opened here does not hide the versions that can (E18)", () => {
  const target = { customer: "Synthetic", job: "Tables", item: "Coffee" };
  const rows = [{ name: "Coffee v1", saved: "designs/Coffee v1.json", design: { ...target, version: "v1" } },
    { name: "Coffee v2 (cannot be opened here)", saved: "designs/Coffee v2.json", design: {}, cannotOpen: true }];
  assert.deepEqual(catalogueVersions(rows, target), [{ version: "v1", saved: "designs/Coffee v1.json" }]);
});

test("an override removal is acknowledged only by a matching versioned Save reply", async (t) => {
  const from = { customer: "Synthetic", job: "Tables", item: "Coffee", version: "v1", params: { H: 19, D: 25, L: 48 } };
  // The inherited property and untouched source settings never become changes.
  const params = Object.assign(Object.create({ inherited: undefined }), { L: 52, H: undefined, D: undefined });
  const sent = { from, params, by: "QA", why: "Clear two overrides", sizes: [{ name: "span", value: 52 }] };
  const saved = "designs/Synthetic/Tables/Coffee v2.json";
  const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");
  let patch: Record<string, unknown> = {};
  const post = t.mock.method(globalThis, "fetch", async (_input: string, request: RequestInit) => {
    const raw = String(request.body);
    const matching = {
      ok: true, saved, from: "v1", version: "v2", design: { ...from, version: "v2", params: { L: 52 } },
      changes: [{ param: "H", from: 19 }, { param: "D", from: 25 }, { param: "L", from: 48, to: 52 }],
      receipt: { requestSha256: hash(raw), sourceSha256: hash(canonicalDesign(from)) },
    };
    return Response.json({ ...matching, ...patch });
  });
  assert.deepEqual(await submitSave(sent), { ok: true, saved, version: "v2", from: "v1" });
  assert.equal(post.mock.calls[0]?.arguments[0], "/api/save/v2");
  assert.deepEqual(JSON.parse(String(post.mock.calls[0]?.arguments[1]?.body)),
    { ...sent, params: { L: 52 }, removeParams: ["D", "H"] });

  const exact = hash(String(post.mock.calls[0]?.arguments[1]?.body));
  for (const invalid of [
    { receipt: undefined }, { receipt: { requestSha256: hash("different submitted edits"), sourceSha256: hash(canonicalDesign(from)) } },
    { receipt: { requestSha256: exact, sourceSha256: hash("different source") } }, { from: "v0" }, { version: "v3" },
    { saved: "designs/Synthetic/Tables/Writing desk v2.json" },
    { design: { ...from, version: "v2", params: { L: 52, H: 18 } } },
    { design: { ...from, version: "v2", params: { L: 48 } } },
    { changes: [{ param: "H", from: 19, to: null }, { param: "D", from: 25 }] },
    { changes: [{ param: "H", from: 18 }, { param: "D", from: 25 }] },
  ]) {
    patch = invalid;
    post.mock.resetCalls();
    assert.equal(await submitSave(sent), null, JSON.stringify(invalid));
    assert.deepEqual(post.mock.calls.map(({ arguments: [url] }) => url), ["/api/save/v2"]);
  }
});
