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

test("a Save says when that version was there already, and a removal whose record failed gives the server's own words (E22)", async (t) => {
  const from = { customer: "Synthetic", job: "Tables", item: "Coffee", version: "v1", params: { H: 19 } };
  let status = 200, reply: object = { ok: true, saved: "designs/x.json", version: "v2", from: "v1", already: true };
  t.mock.method(globalThis, "fetch", async () => Response.json(reply, { status }));
  assert.deepEqual(await submitSave({ from, params: { H: 20 }, by: "QA", why: "Again" }), { ok: true, saved: "designs/x.json", version: "v2", from: "v1", already: true });
  const removal = { from, params: { H: undefined }, by: "QA", why: "Clear it" };
  status = 500;
  reply = { ok: false, refusal: "Coffee v2 was written, but the job record was not.", notRecorded: "Coffee v2" };
  assert.deepEqual(await submitSave(removal), { ok: false, refusal: "Coffee v2 was written, but the job record was not." });
  reply = { ok: false, refusal: "The server could not confirm that the design and job record were saved." };
  assert.equal(await submitSave(removal), null, "any other fault of a removal is still unconfirmed");
});

test("a removal saved under a long name is acknowledged where the server's disk puts it, a Windows one or not", async (t) => {
  let saved = "";
  const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");
  const says = async (name: string, at: (s: string) => string) => {
    const from = { customer: name, job: name, item: name.slice(0, -8), version: "v1", params: { H: 19 } };
    saved = `designs/${at(name)}/${at(name)}/${at(`${from.item} v2.json`)}`;
    t.mock.method(globalThis, "fetch", async (_: string, request: RequestInit) => Response.json({ ok: true, saved, from: "v1", version: "v2", design: { ...from, version: "v2", params: {} },
      changes: [{ param: "H", from: 19 }], receipt: { requestSha256: hash(String(request.body)), sourceSha256: hash(canonicalDesign(from)) } }));
    return submitSave({ from, params: { H: undefined }, by: "QA", why: "Clear it" });
  };
  assert.equal((await says("W".repeat(255), (s) => s))?.ok, true, "255 letters, as main stored them");
  assert.equal((await says("\u68da".repeat(250), (s) => s))?.ok, true, "250 Japanese letters, which a Windows disk holds");
  assert.equal(await says("W".repeat(255), (s) => s.slice(0, 200)), null, "cut another way is not this design");
});
