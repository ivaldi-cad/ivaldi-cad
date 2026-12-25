// Autosave (pain points row 2, 14 Dec 2026): unsaved changes are kept in the browser's own storage as they are made, including the legacy mirror.
import { test } from "node:test";
import assert from "node:assert/strict";
import { heardBackup, notRecorded, settle, stillOpen } from "../src/still-open.ts";
import { DraftStorage, damagedKept, draftKept, draftScope, dropDamaged, encodeWork, keepWork, findWork, dropWork, type Work } from "../src/rescue.ts";

const store = (room = { for: (_k: string) => true }): Storage => {
  const m = new Map<string, string>();
  return new Proxy({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (!room.for(k)) throw new Error("quota"); m.set(k, v); }, removeItem: (k: string) => void m.delete(k) }, {
    ownKeys: () => [...m.keys()],
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
  }) as unknown as Storage;
};
const key = "Coffee table v2|2026-12-14";

test("unsaved changes survive a crash and come back as they were", () => {
  const s = store();
  keepWork(s, key, { draft: { width: 48 }, drawn: null });
  assert.deepEqual(findWork(s, key), { draft: { width: 48 }, drawn: null });
});

test("nothing is kept for another design, or when there is nothing unsaved", () => {
  const s = store();
  keepWork(s, key, { draft: { width: 48 }, drawn: null });
  assert.equal(findWork(s, "End table|x"), null);
  keepWork(s, key, { draft: {}, drawn: null });
  assert.deepEqual(findWork(s, key), { draft: { width: 48 }, drawn: null }, "an empty state never wipes kept work: only Undo, Save or Discard does");
  dropWork(s, key);
  assert.equal(findWork(s, key), null);
});

const aside = (s: Storage) => Object.keys(s).filter((k) => k.startsWith("ivaldi.rescue-damaged.")).map((k) => s.getItem(k));

test("damaged work is said to be damaged and its text is kept; an unwritable store breaks nothing", () => {
  const s = store();
  s.setItem(`ivaldi.rescue.${key}`, "{not json");
  assert.deepEqual(findWork(s, key), { damaged: "{not json" });
  assert.deepEqual(findWork(s, key), { damaged: "{not json" });
  assert.deepEqual(aside(s), ["{not json"], "reading it twice keeps one copy");
  s.setItem(`ivaldi.rescue.${key}`, "{other");
  findWork(s, key);
  keepWork(s, key, { draft: { a: 1 }, drawn: null });
  assert.deepEqual(aside(s).sort(), ["{not json", "{other"], "a second damaged text never replaces the first, and new work replaces neither");
  const full = { ...s, setItem() { throw new Error("quota"); } } as Storage;
  assert.doesNotThrow(() => keepWork(full, key, { draft: { a: 1 }, drawn: null }));
});

test("changed named sizes are kept too, and alone they are enough to keep (D5)", () => {
  const s = store();
  keepWork(s, key, { draft: {}, drawn: null, sizes: [{ name: "leg", value: "2 + 1/2" }] });
  assert.deepEqual((findWork(s, key) as Work).sizes, [{ name: "leg", value: "2 + 1/2" }]);
});

test("unsupported checkpoint storage keeps legacy drafts without a durable acknowledgment", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const s = store();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: s });
  try {
    const storage = new DraftStorage();
    const work = { draft: { width: 48 }, drawn: null };
    const scope = await draftScope({ name: key, saved: "designs/test.json", design: { version: "v1" } });
    const record = { slot: scope.slot, id: "session:1", bytes: JSON.stringify(work) };
    assert.equal(await storage.write(record), false);
    assert.deepEqual((await storage.read(scope))?.work, work);
    const newer = { ...record, id: "session:2", bytes: JSON.stringify({ ...work, draft: { width: 50 } }) };
    assert.equal(await storage.write(newer), false);
    assert.equal(await storage.clear(record), false, "a stale clear must not drop a newer mirror");
    assert.equal(await storage.clear(newer), true);
    assert.equal(await storage.read(scope), null);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("a damaged draft is offered as damaged by the read the app uses, and its text outlives the next draft (E30)", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    const work = { draft: { width: 48 }, drawn: null };
    const scope = await draftScope({ name: key, saved: "designs/test.json", design: { version: "v1" } });
    const bytes = JSON.stringify(work), whole = JSON.stringify({ slot: scope.slot, id: "session:1", bytes });
    for (const [slot, raw, damaged] of [
      [scope.slot, whole.slice(0, whole.length / 2), whole.slice(0, whole.length / 2)],
      [scope.slot, JSON.stringify({ slot: scope.slot, id: "session:1", bytes: bytes.slice(0, 9) }), bytes.slice(0, 9)],
      [scope.unbound, bytes.slice(0, 9), bytes.slice(0, 9)],
    ] as const) {
      const s = store();
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: s });
      s.setItem("ivaldi.rescue." + slot, raw);
      const storage = new DraftStorage();
      const offer = await storage.read(scope);
      assert.deepEqual(offer, { kind: "damaged", work: { draft: {}, drawn: null }, text: damaged });
      assert.deepEqual(aside(s), [damaged]);
      await storage.write({ slot: scope.slot, id: "session:2", bytes });
      assert.deepEqual(aside(s), [damaged]);
    }
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

/** Runs fn with a browser's storage of its own. room says whether a write to that key goes through. */
async function inBrowser(fn: (s: Storage, room: { for: (k: string) => boolean }) => Promise<void>) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const room = { for: (_k: string) => true }, s = store(room);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: s });
  try { await fn(s, room); } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
}
const work = { draft: { width: 48 }, drawn: null }, newer = { draft: { width: 50 }, drawn: null };
/** What a stopped write leaves: the whole record cut short, or a whole record with its work cut short. */
const cut = (slot: string) => [
  JSON.stringify({ slot, id: "session:1", bytes: JSON.stringify(work) }).slice(0, 60),
  JSON.stringify({ slot, id: "session:1", bytes: JSON.stringify(work).slice(0, 9) }),
];

test("work made after a damaged draft is kept and offered, and the damaged text stays to be had until it is let go (E30)", async () => {
  const scope = await draftScope({ name: key, design: { version: "v1" } });
  for (const raw of cut(scope.slot)) await inBrowser(async (s) => {
    s.setItem("ivaldi.rescue." + scope.slot, raw);
    const damaged = (await new DraftStorage().read(scope) as { text: string }).text;
    await new DraftStorage().write({ slot: scope.slot, id: "session:2", bytes: JSON.stringify(newer) }, false);
    const after = new DraftStorage();
    assert.deepEqual((await after.read(scope))?.work, newer, "the newer work never reached the browser's storage");
    assert.equal(draftKept, true);
    const [one, ...more] = damagedKept();
    assert.deepEqual([one?.text, more.length], [damaged, 0]);
    await dropDamaged(one!);
    assert.deepEqual(damagedKept(), []);
    assert.deepEqual((await after.read(scope))?.work, newer, "letting the damaged text go takes nothing else");
  });
});

test("a damaged text let go before any newer work does not come back (E30)", async () => {
  const scope = await draftScope({ name: key, design: { version: "v1" } });
  for (const [at, raw] of [...cut(scope.slot).map((x) => [scope.slot, x]), [scope.unbound, JSON.stringify(work).slice(0, 9)]] as [string, string][]) await inBrowser(async (s) => {
    s.setItem("ivaldi.rescue." + at, raw);
    await new DraftStorage().read(scope);
    await dropDamaged(damagedKept()[0]!);
    assert.equal(await new DraftStorage().read(scope), null);
    assert.deepEqual(damagedKept(), []);
  });
});

test("with no room to set damaged text aside, newer work does not take its place, and that is said (E30)", async () => {
  const scope = await draftScope({ name: key, design: { version: "v1" } });
  for (const raw of cut(scope.slot)) await inBrowser(async (s, room) => {
    s.setItem("ivaldi.rescue." + scope.slot, raw);
    room.for = (k) => !k.includes("damaged");
    const storage = new DraftStorage();
    await storage.read(scope);
    assert.equal(await storage.write({ slot: scope.slot, id: "session:2", bytes: JSON.stringify(newer) }, false), false);
    assert.equal(s.getItem("ivaldi.rescue." + scope.slot), raw, "the only copy was written over");
    assert.equal(draftKept, false);
    room.for = () => true;
    await storage.write({ slot: scope.slot, id: "session:3", bytes: JSON.stringify(newer) }, false);
    assert.equal(draftKept, true);
  });
});

test("canonical saved content scopes verified fallback and isolates legacy and tombstones", async () => {
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const s = store();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: s });
  try {
    const storage = new DraftStorage();
    const entry = { name: "A v1 (saved)", saved: "designs/A v1.json", design: { version: "v1", params: { width: 2, height: 3 } } };
    const first = await draftScope(entry);
    assert.deepEqual(await draftScope({ ...entry, design: { params: { height: 3, width: 2 }, version: "v1" } }), first);
    const changed = await draftScope({ ...entry, design: { ...entry.design, params: { width: 4, height: 3 } } });
    assert.notEqual(first.slot, changed.slot);
    assert.equal(first.prefix, changed.prefix);
    const work = { draft: { width: 48 }, drawn: null };
    keepWork(s, first.unbound, work);
    const old = s.getItem("ivaldi.rescue." + first.unbound);
    assert.deepEqual(await storage.read(first), { kind: "unbound", work });
    const checkpoint = { slot: first.slot, id: "writer:1", bytes: JSON.stringify(work) };
    assert.equal(await storage.write(checkpoint), false);
    assert.deepEqual(await storage.read(first), { kind: "verified", work, checkpoint });
    assert.equal(await storage.read(changed), null, "a known sibling base blocks the unbound offer");
    const sibling = { ...checkpoint, slot: changed.slot, id: "sibling:1" };
    await storage.write(sibling);
    assert.equal(await storage.clear(checkpoint), true);
    assert.equal(await storage.read(first), null, "a tombstone blocks the unbound offer");
    assert.deepEqual(await storage.read(changed), { kind: "verified", work, checkpoint: sibling });
    assert.equal(s.getItem("ivaldi.rescue." + first.unbound), old);
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, "localStorage", oldStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("the scoped mirror distinguishes a clear from an absent key and a null value", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const s = store();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: s });
  try {
    const storage = new DraftStorage();
    const entry = { name: key, saved: "designs/test.json", design: { params: { H: 19, L: 48 } } };
    const scope = await draftScope(entry);
    const sibling = await draftScope({ ...entry, design: { params: { H: 20, L: 48 } } });
    const clearable = new Set(["H"]);
    const ordinary = { draft: { L: null }, drawn: null };
    assert.equal(encodeWork(ordinary), JSON.stringify(ordinary));
    const work = { ...ordinary, draft: { ...ordinary.draft, H: undefined } };
    const bytes = encodeWork(work);
    assert.equal(bytes, '{"draft":{"L":null},"drawn":null,"clearedParams":["H"]}');
    const checkpoint = { slot: scope.slot, id: "writer:1", bytes };
    s.setItem("ivaldi.rescue." + scope.unbound, bytes);
    assert.equal(await storage.read(scope, clearable), null, "a legacy slot cannot supply explicit clears");
    keepWork(s, scope.unbound, ordinary);
    assert.deepEqual(await storage.read(scope, clearable), { kind: "unbound", work: ordinary });

    assert.equal(await storage.write(checkpoint), false);
    assert.equal(await storage.reaffirm(checkpoint, scope), false);
    assert.equal(await storage.read(scope), null, "metadata is required for a clear");
    assert.equal(await storage.read(sibling, clearable), null);
    assert.deepEqual(await storage.read(scope, clearable), { kind: "verified", checkpoint, work });
    for (const clearedParams of [null, "H", [], [0], ["H", "H"], ["H", "D"], ["required"], ["__proto__"], ["constructor"], ["prototype"], ["toString"]]) {
      const invalid = { ...checkpoint, bytes: JSON.stringify({ ...ordinary, clearedParams }) };
      assert.equal(await storage.write(invalid), false);
      assert.equal(await storage.read(scope, clearable), null, invalid.bytes);
    }
    for (const bytes of [
      '{"draft":{"H":null},"drawn":null,"clearedParams":["H"]}',
      '{"draft":{"H":18},"drawn":null,"clearedParams":["H"]}',
      '{"draft":{"__proto__":{}},"drawn":null,"clearedParams":["H"]}',
    ]) {
      await storage.write({ ...checkpoint, bytes });
      assert.equal(await storage.read(scope, clearable), null, bytes);
    }
    await storage.write(checkpoint);
    assert.equal(await storage.clear(checkpoint), true);
    assert.equal(await storage.read(scope, clearable), null, "Discard still blocks the legacy offer");
    assert.equal(s.getItem("ivaldi.rescue." + scope.slot), JSON.stringify({ ...checkpoint, bytes: null }));
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

/** Runs it with this as the browser's storage. */
async function within(s: Storage, run: () => unknown): Promise<void> {
  const was = Object.getOwnPropertyDescriptor(globalThis, "localStorage"), send = Object.getOwnPropertyDescriptor(globalThis, "dispatchEvent");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: s });
  Object.defineProperty(globalThis, "dispatchEvent", { configurable: true, value: () => true });
  try { await run(); } finally {
    for (const [name, old] of [["localStorage", was], ["dispatchEvent", send]] as const) if (old) Object.defineProperty(globalThis, name, old); else Reflect.deleteProperty(globalThis, name);
  }
}

test("a save nobody answered is kept beside the draft, the older one stays, only itself is settled, and half a record still warns", () => within(store(), async () => {
  const storage = new DraftStorage(), scope = await draftScope({ name: key, saved: "designs/test.json", design: { version: "v1" } });
  const first = { id: "a", target: { customer: "Synthetic", job: "J", item: "I" }, sourceVersion: { version: "v1", saved: "designs/test.json" } };
  assert.equal(await storage.attempt(scope), null);
  await storage.attempt(scope, (held) => held ?? first);
  await storage.attempt(scope, (held) => held ?? { ...first, id: "b" });
  await storage.attempt(scope, (held) => (held?.id === "b" ? null : held));
  assert.deepEqual(await new DraftStorage().attempt(scope), first);
  assert.equal(await storage.read(scope), null, "it is never taken for a draft");
  const other = await draftScope({ name: key, saved: "designs/test.json", design: { version: "v2" } });
  assert.equal(await storage.attempt(other), null);
  const slot = Object.keys(localStorage).find((k) => localStorage.getItem(k)!.includes("Synthetic"))!, whole = localStorage.getItem(slot)!;
  localStorage.setItem(slot, whole.slice(0, whole.length / 2));
  assert.deepEqual(await storage.attempt(scope), { id: "damaged", target: undefined, sourceVersion: undefined });
  localStorage.setItem(slot, whole);
  await storage.attempt(scope, (held) => (held?.id === "a" ? null : held));
  assert.equal(await storage.attempt(scope), null);
}));

test("what is still open is told by job and by run, only a copy that was made settles a missed backup, and with no room it is said to be not kept", async () => {
  const job = { customer: "Synthetic", job: "J" }, missed = { ok: false, message: "Could not reach the backup folder." };
  await within(store(), () => {
    heardBackup(job, missed);
    notRecorded("designs/a v1.json", "shop/Run 1");
    notRecorded("designs/a v1.json", "shop/Run 2");
    const kinds = (j: typeof job, saved?: string) => stillOpen(j, saved).map((o) => (o.kind === "record" ? o.dir : o.why));
    assert.deepEqual(kinds({ customer: "SYNTHETIC", job: "j" }, "designs/a v1.json"), [missed.message, "shop/Run 1", "shop/Run 2"]);
    assert.deepEqual(kinds(job, "designs/a v2.json"), [missed.message]);
    assert.deepEqual(kinds({ customer: "Synthetic", job: "K" }, "designs/k v1.json"), []);
    assert.deepEqual(kinds(job), [], "a design that was never saved has no record");
    for (const message of ["No backup folder for this data folder, so nothing was copied.", "Nothing new was written, so nothing needed backing up."]) heardBackup(job, { ok: true, message });
    heardBackup(job, undefined);
    assert.equal(kinds(job, "designs/a v2.json").length, 1, "nothing was copied");
    heardBackup(job, { ok: true, message: "Backed up to X and read back: it matches." });
    settle(stillOpen(job, "designs/a v1.json")[0]!.key);
    assert.deepEqual(kinds(job, "designs/a v1.json"), ["shop/Run 2"]);
  });
  await within(store({ for: () => false }), () => {
    heardBackup(job, missed);
    assert.deepEqual(stillOpen(job, "designs/a v1.json").map((o) => o.kept), [false]);
    settle(stillOpen(job, "designs/a v1.json")[0]!.key);
    assert.deepEqual(stillOpen(job, "designs/a v1.json"), []);
  });
});
