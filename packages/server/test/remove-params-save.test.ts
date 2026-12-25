import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { SCHEMA, type Design } from "@gerarden-cad/core";

test("explicit removal saves one successor and invalid mixed requests write nothing", async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-remove-"));
  process.env.IVALDI_DATA = data;
  process.env.IVALDI_BACKUP = "off";
  const { start } = await import("../src/server.ts");
  const { hashOf, jobName, journalFile, readJournal, recordDesign } = await import("../src/journal.ts");
  const server = await start(0);
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const source: Design = { schema: SCHEMA, customer: "Synthetic", job: "Removals", item: "Coffee", version: "v1",
      qty: 1, template: "table.leg@1", params: { kind: "coffee", L: 48, H: 19 }, overrides: [] };
    const file = path.join(data, "designs", "Synthetic", "Removals", "Coffee v1.json");
    const original = JSON.stringify(source, null, 2) + "\n";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, original);
    recordDesign(source, { by: "QA", why: "Source" });
    const job = jobName(source);
    const journal = journalFile(job);
    const prefix = fs.readFileSync(journal);
    const inventory = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)).sort()
      .map((file) => [path.relative(data, file), fs.readFileSync(file)]);
    const before = inventory();
    const body = { from: source, params: { L: 52 }, by: "QA", why: "Remove the override", removeParams: ["H"] };
    const post = async (api: string, input: unknown) => {
      const raw = JSON.stringify(input);
      const r = await fetch(base + api, { method: "POST", headers: { "content-type": "application/json" }, body: raw });
      return { status: r.status, answer: await r.json(), raw };
    };

    for (const field of ["by", "why"]) {
      const invalid = await post("/api/save/v2", { ...body, [field]: `  Text ${String.fromCharCode(0x2014)} text  ` });
      assert.equal(invalid.status, 400, field);
      assert.match(invalid.answer.refusal, /no em dash/);
      assert.deepEqual(inventory(), before, field);
    }
    const unrecorded = { ...source, item: "Unrecorded coffee" };
    for (const field of ["clearedParams", "removeParams"]) {
      for (const value of [["H"], null]) {
        for (const from of [{ ...unrecorded, [field]: value }, { ...unrecorded, params: { ...source.params, [field]: value } }]) {
          const invalid = await post("/api/save/v2", { ...body, from });
          assert.equal(invalid.status, 400, field);
          assert.match(invalid.answer.refusal, new RegExp(`"${field}" is reserved`));
          assert.deepEqual(inventory(), before, field);
        }
      }
    }
    const journalInvalid = await post("/api/save/v2", { ...body, from: { ...unrecorded, cost: 1 } });
    assert.equal(journalInvalid.status, 400);
    assert.match(journalInvalid.answer.refusal, /the journal never keeps money/i);
    assert.deepEqual(inventory(), before);

    for (const [label, patch] of Object.entries({
      missing: { removeParams: undefined }, empty: { removeParams: [] }, malformed: { removeParams: "H" },
      null: { removeParams: null }, nonString: { removeParams: ["H", 2] }, duplicate: { removeParams: ["H", "H"] },
      inherited: { removeParams: ["toString"] }, unsafe: { removeParams: ["__proto__"] },
      unknown: { removeParams: ["Z"] }, absent: { removeParams: ["D"] },
      required: { from: { ...source, template: "case.console@1", params: { W: 60, D: 24, H: 30 } }, params: {}, removeParams: ["H"] },
      overlap: { params: { L: 52, H: 18 } },
      invalidBuild: { params: { L: -1 } },
      invalidSource: { from: { ...source, qty: 0 } }, first: { first: true },
      as: { as: { customer: "Other", job: "Other", item: "Other" } }, checkpoint: { clearedParams: ["H"] },
    })) {
      const invalid = await post("/api/save/v2", { ...body, ...patch });
      assert.equal(invalid.status, 400, `${label}: ${JSON.stringify(invalid.answer)}`);
      assert.deepEqual(inventory(), before, label);
    }
    for (const invalid of [body, { ...body, removeParams: undefined, clearedParams: ["H"] }]) {
      assert.equal((await post("/api/save", invalid)).status, 400);
      assert.deepEqual(inventory(), before);
    }

    const { status, answer, raw } = await post("/api/save/v2", body);
    assert.equal(status, 200, answer.refusal);
    assert.equal(answer.saved, "designs/Synthetic/Removals/Coffee v2.json");
    assert.equal(answer.from, "v1");
    assert.equal(answer.version, "v2");
    assert.deepEqual(answer.receipt, { requestSha256: createHash("sha256").update(raw).digest("hex"), sourceSha256: hashOf(source) });
    const saved = JSON.parse(fs.readFileSync(path.join(data, answer.saved), "utf8"));
    assert.deepEqual(saved, { ...source, version: "v2", params: { kind: "coffee", L: 52 } });
    assert.deepEqual(answer.design, saved);
    assert.deepEqual(answer.changes, [{ param: "L", from: 48, to: 52 }, { param: "H", from: 19 }]);
    assert.equal(fs.readFileSync(file, "utf8"), original);
    assert.deepEqual(fs.readFileSync(journal).subarray(0, prefix.length), prefix);
    assert.deepEqual(inventory().map(([name]) => name).filter((name) => !before.some(([prior]) => prior === name)), [path.normalize(answer.saved)]);
    const recorded = readJournal(job);
    assert.equal(recorded.chain.ok, true);
    assert.deepEqual(recorded.bad, []);
    assert.deepEqual(recorded.entries.map(({ kind, version }) => [kind, version]), [["design", "v1"], ["design", "v2"], ["check", "v2"]]);
    const revision = recorded.entries[1]?.data as { from: unknown; changes: unknown };
    assert.deepEqual(revision.from, { version: "v1", sha256: hashOf(source) });
    assert.deepEqual(revision.changes, [
      { path: "params.H", from: 19 }, { path: "params.L", from: 48, to: 52 }, { path: "version", from: "v1", to: "v2" },
    ]);

    const ordinary = await post("/api/save", { ...body, removeParams: undefined });
    assert.equal(ordinary.status, 200, ordinary.answer.refusal);
    assert.equal(ordinary.answer.version, "v3");
    assert.equal(ordinary.answer.design.params.H, 19);
    assert.equal(Object.hasOwn(ordinary.answer, "receipt"), false);

    const drawn = [{ kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: "span + 1", h: 4 }];
    const sizes = [{ name: "span", value: 5 }];
    const combined = await post("/api/save/v2", {
      ...body, from: ordinary.answer.design, params: { D: 25 }, drawn, sizes,
    });
    assert.equal(combined.status, 200, combined.answer.refusal);
    assert.deepEqual(combined.answer.design.params, { kind: "coffee", L: 52, D: 25 });
    assert.deepEqual(combined.answer.design.drawn, drawn);
    assert.deepEqual(combined.answer.design.sizes, sizes);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, combined.answer.saved), "utf8")), combined.answer.design);

    const fromUnrecorded = await post("/api/save/v2", { ...body, from: unrecorded, why: "Use the standard H / keep L52: approved." });
    assert.equal(fromUnrecorded.status, 200, fromUnrecorded.answer.refusal);
    assert.equal(fromUnrecorded.answer.receipt.sourceSha256, hashOf(unrecorded));
    assert.deepEqual(readJournal(job).entries.filter((entry) => entry.item === unrecorded.item)
      .map(({ kind, version }) => [kind, version]), [["design", "v1"], ["design", "v2"], ["check", "v2"]]);

    // Another design that is v1 too is kept beside the first, as by command and in the library (step L2b).
    const other = { ...source, params: { ...source.params, H: 20 } }, fromOther = await post("/api/save/v2", { ...body, from: other });
    assert.equal(fromOther.status, 200, fromOther.answer.refusal);
    assert.match(fromOther.answer.sameVersion, /^The job record has 2 different designs called Coffee v1: /);
    assert.equal(fromOther.answer.receipt.sourceSha256, hashOf(other));
    assert.equal(fs.readFileSync(file, "utf8"), original);
    assert.deepEqual(readJournal(job).entries.filter((e) => e.kind === "design" && e.item === source.item && e.version === "v1").map((e) => (e.data as { sha256: string }).sha256), [hashOf(source), hashOf(other)]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test("L2b: two designs that are both v1, changed to the same sizes, are two saves by /api/save and /api/save/v2, one after the other and at once", async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-same-"));
  process.env.IVALDI_DATA = data;
  const { start } = await import("../src/server.ts");
  const { hashOf, history } = await import("../src/journal.ts");
  const server = await start(0);
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const api of ["/api/save", "/api/save/v2"]) for (const atOnce of [false, true]) {
      const what = `${api}${atOnce ? " at once" : ""}`, item = `Coffee ${api.length} ${atOnce ? "b" : "a"}`;
      const v1 = (H: number): Design => ({ schema: SCHEMA, customer: "Synthetic", job: "Same", item, version: "v1", qty: 1, template: "table.leg@1", params: { kind: "coffee", L: 48, H }, overrides: [] });
      const save = async (from: Design, by: string) => {
        const change = api === "/api/save" ? { params: { H: 22 } } : { params: { L: 52 }, removeParams: ["H"] };
        const r = await fetch(base + api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, by, why: `by ${by}`, ...change }) });
        return { from, by, status: r.status, answer: await r.json() };
      };
      const red = () => save(v1(18), "Alice"), blue = () => save(v1(20), "Bob");
      const both = atOnce ? await Promise.all([red(), blue()]) : [await red(), await blue()];
      assert.deepEqual(both.map((x) => x.status), [200, 200], what);
      assert.deepEqual(both.map((x) => x.answer.version).sort(), ["v2", "v3"], what);
      for (const { from, by, answer } of both) {
        const e = history("Synthetic Same").find((e) => e.kind === "design" && e.item === item && e.version === answer.version)!;
        assert.deepEqual([e.by, e.why, (e.data as { from: { sha256: string } }).from.sha256], [by, `by ${by}`, hashOf(from)], what);
        if (answer.sameVersion) assert.ok(answer.sameVersion.endsWith(`(${hashOf(from).slice(0, 16)}).`), what);
      }
      assert.ok(both.some((x) => x.answer.sameVersion), what);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(data, { recursive: true, force: true });
  }
});
