// Autosave: unsaved changes are kept in this browser's own storage.
// shortcut: only the settings, drawn parts and named sizes are kept, not a part still open in its editor; one slot per design version.
import type { UnconfirmedSave } from "./save.ts";
export type Work = { draft: Record<string, unknown>; drawn: unknown[] | null; sizes?: unknown[] | null };
const at = (key: string) => `ivaldi.rescue.${key}`;

/** Writes the work down when there is any; an empty state keeps what is there (Undo, Save and Discard call dropWork). */
export function keepWork(s: Storage, key: string, w: Work): void {
  if (Object.keys(w.draft).length === 0 && w.drawn === null && !w.sizes) return;
  try { s.setItem(at(key), JSON.stringify(w)); } catch { /* storage full or off: the app works as before */ }
}

/** Half a record, as a power cut leaves it, is damaged work: never the same answer as no work. */
function unreadable(text: string): boolean {
  try { JSON.parse(text); return false; } catch { return true; }
}

const ASIDE = "ivaldi.rescue-damaged.";
/** Copies damaged text out of the way of the next draft, and says whether it is there. Its own prefix keeps it out of every search for drafts. */
function setAside(s: Storage, key: string, text: string): boolean {
  try {
    let copy = ASIDE + key;
    for (let kept = s.getItem(copy); kept !== null; kept = s.getItem(copy)) {
      if (kept === text) return true;
      copy += "+";
    }
    s.setItem(copy, text);
    return true;
  } catch { return false; } // storage full or off: the damaged text stays where it is
}

/** Damaged text that was set aside: it stays until the person discards it. */
export type Damaged = { copy: string; text: string };
/** The design a set aside text was for, by the name in its slot. */
export function damagedOf({ copy }: Damaged): string {
  const quoted = copy.match(/base:("(?:[^"\\]|\\.)*")/)?.[1];
  const name = quoted ? JSON.parse(quoted) as string : copy.slice(ASIDE.length).split("|")[0]!;
  return name.split("/").at(-1)!.replace(/\.json$/, "");
}
export function damagedKept(): Damaged[] {
  try { return Object.keys(localStorage).filter((k) => k.startsWith(ASIDE)).sort().map((copy) => ({ copy, text: localStorage.getItem(copy)! })); } catch { return []; }
}

/** Lets damaged text go: the copy, and the draft it came from where that still holds it. Newer work there stays. */
export async function dropDamaged({ copy, text }: Damaged): Promise<void> {
  const slot = copy.slice(ASIDE.length).replace(/\++$/, ""), gone: Checkpoint = { slot, id: "discarded", bytes: null };
  const raw = mirror(slot);
  if (raw !== null && (raw === text || mirrorRecord(raw, slot)?.bytes === text)) localStorage.setItem(at(slot), JSON.stringify(gone));
  localStorage.removeItem(copy);
  if (typeof indexedDB === "undefined") return;
  const db = await openDrafts();
  try { await access(db, slot, (r) => r !== undefined && (decodeRecord(r, slot)?.bytes === text || JSON.stringify(r) === text) ? gone : undefined); } finally { db.close(); }
}

export function findWork(s: Storage, key: string): Work | { damaged: string } | null {
  let raw: string | null;
  try { raw = s.getItem(at(key)); } catch { return null; }
  if (raw === null) return null;
  if (unreadable(raw)) { setAside(s, key, raw); return { damaged: raw }; }
  const w = JSON.parse(raw) as Work | null;
  return w && typeof w.draft === "object" && w.draft !== null ? w : null;
}

export function dropWork(s: Storage, key: string): void { try { s.removeItem(at(key)); } catch { /* nothing kept */ } }

// The legacy mirror is best effort. Only a completed strict transaction earns a receipt.
export type Checkpoint = { slot: string; id: string; bytes: string | null };
export type RescueOffer = { work: Work } & ({ kind: "verified"; checkpoint: Checkpoint } | { kind: "unbound" } | { kind: "damaged"; text: string });

/** Nothing in it can be restored, so the work it carries is empty; the text itself is set aside. */
function damagedOffer(slot: string, text: string): RescueOffer {
  setAside(localStorage, slot, text);
  return { work: { draft: {}, drawn: null }, kind: "damaged", text };
}
export const hasWork = (w: Work) => Object.keys(w.draft).length > 0 || w.drawn !== null || !!w.sizes;

/** Keep ordinary checkpoints byte-identical and carry explicit clears separately from JSON values. */
export function encodeWork({ draft, drawn, sizes }: Work): string {
  const clearedParams = Object.keys(draft).filter((key) => draft[key] === undefined);
  return JSON.stringify({ draft, drawn, sizes, ...(clearedParams.length ? { clearedParams } : {}) });
}

export function canonicalDesign(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonicalDesign).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const fields = value as Record<string, unknown>;
    return "{" + Object.keys(fields).sort().filter((key) => fields[key] !== undefined)
      .map((key) => JSON.stringify(key) + ":" + canonicalDesign(fields[key])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

/** Identical saved content at the same origin and catalogue path shares recovery, even in a different data folder. */
export async function draftScope(entry: { name: string; saved?: string; design: unknown }): Promise<DraftScope> {
  const saved = !!entry.saved;
  const prefix = (saved ? "saved-base:" : "working-base:") + JSON.stringify(entry.saved ?? entry.name) + ":";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalDesign(entry.design)));
  const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""); // CAD: hexadecimal encoding of digest bytes
  return { slot: prefix + fingerprint, prefix, unbound: entry.name + "|" + (entry.saved ?? ""), saved };
}

export type DraftScope = { slot: string; prefix: string; unbound: string; saved: boolean };
function safeParamKey(key: string): boolean {
  return key !== "" && key !== "prototype" && !Object.hasOwn(Object.prototype, key);
}

function decode(bytes: string, clearable?: ReadonlySet<string>): Work | null {
  try {
    const w = JSON.parse(bytes) as (Work & { clearedParams?: unknown }) | null;
    if (!w || !w.draft || typeof w.draft !== "object" || Array.isArray(w.draft) ||
        (w.drawn !== null && !Array.isArray(w.drawn)) ||
        (w.sizes != null && !Array.isArray(w.sizes))) return null;
    if (!Object.hasOwn(w, "clearedParams")) return hasWork(w) ? w : null;
    const { clearedParams, ...work } = w;
    if (!clearable || !Array.isArray(clearedParams) || !clearedParams.length ||
        Object.keys(work.draft).some((key) => !safeParamKey(key))) return null;
    const seen = new Set<string>();
    for (const key of clearedParams) {
      if (typeof key !== "string" || !safeParamKey(key) || !clearable.has(key) ||
          seen.has(key) || Object.hasOwn(work.draft, key)) return null;
      seen.add(key);
    }
    for (const key of seen) work.draft[key] = undefined;
    return hasWork(work) ? work : null;
  } catch { return null; }
}


function mirror(slot: string): string | null {
  return localStorage.getItem(at(slot));
}

function decodeRecord(value: unknown, slot: string): Checkpoint | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Checkpoint;
  return record.slot === slot && typeof record.id === "string" &&
    (typeof record.bytes === "string" || record.bytes === null) ? record : null;
}

function mirrorRecord(raw: string | null, slot: string): Checkpoint | null {
  if (raw === null) return null;
  try { return decodeRecord(JSON.parse(raw), slot); } catch { return null; }
}

const sameRecord = (a: Checkpoint | null | undefined, b: Checkpoint) => !!a &&
  a.slot === b.slot && a.id === b.id && a.bytes === b.bytes;

export function sameOffer(current: RescueOffer | null, offered: RescueOffer): boolean {
  if (offered.kind === "verified") {
    return current?.kind === "verified" && sameRecord(current.checkpoint, offered.checkpoint);
  }
  return current?.kind === offered.kind && JSON.stringify(current.work) === JSON.stringify(offered.work);
}

function readFamily(db: IDBDatabase, scope: DraftScope) {
  return new Promise<{ known: boolean; unbound: unknown }>((resolve, reject) => {
    const tx = db.transaction("drafts");
    const store = tx.objectStore("drafts");
    const family = store.getKey(IDBKeyRange.bound(scope.prefix, scope.prefix + "\uffff"));
    const old = store.get(scope.unbound);
    tx.oncomplete = () => resolve({ known: family.result !== undefined, unbound: old.result });
    tx.onabort = () => reject(tx.error ?? new Error("The draft read was aborted"));
  });
}
function openDrafts(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("ivaldi-rescue", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("The draft database is blocked"));
    request.onsuccess = () => resolve(request.result);
  });
}

function access(db: IDBDatabase, slot: string, update?: (record: Checkpoint | undefined) => Checkpoint | null | undefined) {
  return new Promise<{ record: Checkpoint | undefined; strict: boolean }>((resolve, reject) => {
    let tx: IDBTransaction;
    try { tx = update ? db.transaction("drafts", "readwrite", { durability: "strict" }) : db.transaction("drafts"); }
    catch (error) {
      if (update && error instanceof TypeError) { resolve({ record: undefined, strict: false }); return; }
      reject(error); return;
    }
    let record: Checkpoint | undefined;
    const strict = tx.durability === "strict";
    tx.oncomplete = () => resolve({ record, strict });
    tx.onabort = () => reject(tx.error ?? new Error("The draft transaction was aborted"));
    const store = tx.objectStore("drafts");
    const read = store.get(slot);
    read.onsuccess = () => {
      record = read.result as Checkpoint | undefined;
      if (update && strict) {
        const next = update(record);
        if (next) store.put(next, slot); else if (next === null) store.delete(slot);
      }
    };
  });
}

/** Whether new work may take the place of what a draft's slot holds. Damaged text is set aside first, and where it cannot be it is the only copy. */
function mayReplace(slot: string, held: Checkpoint | null, whole: string): boolean {
  const damaged = !held ? whole : held.bytes !== null && unreadable(held.bytes) ? held.bytes : undefined;
  return damaged === undefined || setAside(localStorage, slot, damaged);
}

/** The attempt a record holds. Half a record still says that a save was not answered, only not which. */
function heldAttempt(value: unknown): UnconfirmedSave | null {
  if (value === undefined) return null;
  try { const a = JSON.parse((value as Checkpoint).bytes!) as UnconfirmedSave; if (typeof a.id === "string") return a; } catch { /* damaged */ }
  return { id: "damaged", target: undefined, sourceVersion: undefined };
}

/** False when the newest work could not be kept in this browser at all: the screen then says that Save is the way to keep it. */
export let draftKept = true;

export class DraftStorage {
  private tail: Promise<unknown> = Promise.resolve();
  private db?: Promise<IDBDatabase>;
  private latest = new Map<string, string>();

  private ordered<T>(run: () => Promise<T>): Promise<T> {
    const result = this.tail.then(run);
    this.tail = result.catch(() => {});
    return result;
  }

  private database() {
    return this.db ??= openDrafts();
  }


  read(scope: DraftScope, clearable?: ReadonlySet<string>): Promise<RescueOffer | null> {
    return this.ordered(async () => {
      const { slot, prefix, unbound, saved } = scope;
      const db = saved && typeof indexedDB !== "undefined" ? await this.database() : undefined;
      const exact = db ? (await access(db, slot)).record : undefined;
      const raw = exact === undefined ? mirror(slot) : null;
      if (exact !== undefined || raw !== null) {
        const record = exact === undefined ? mirrorRecord(raw, slot) : decodeRecord(exact, slot);
        if (!record) return damagedOffer(slot, raw ?? JSON.stringify(exact));
        if (record.bytes === null) return null;
        const work = decode(record.bytes, clearable);
        if (work) return { work, kind: "verified", checkpoint: record };
        return unreadable(record.bytes) ? damagedOffer(slot, record.bytes) : null;
      }
      if (Object.keys(localStorage).some((key) => key.startsWith(at(prefix)))) return null;
      const family = db ? await readFamily(db, scope) : undefined;
      if (family?.known) return null;
      const old = family?.unbound;
      const bytes = old === undefined ? mirror(unbound) : decodeRecord(old, unbound)?.bytes;
      if (typeof bytes !== "string") return null;
      const work = decode(bytes);
      if (work) return { work, kind: "unbound" };
      return unreadable(bytes) ? damagedOffer(unbound, bytes) : null;
    });
  }
  write(checkpoint: Checkpoint, saved = true): Promise<boolean> {
    this.latest.set(checkpoint.slot, checkpoint.id);
    return this.ordered(async () => {
      const { slot, bytes } = checkpoint;
      if (bytes === null) return false;
      const writeMirror = () => {
        try {
          const raw = mirror(slot);
          if (raw !== null && !mayReplace(slot, mirrorRecord(raw, slot), raw)) return false;
          localStorage.setItem(at(slot), JSON.stringify(checkpoint));
          return true;
        } catch { return false; } // best effort
      };
      if (!saved || typeof indexedDB === "undefined") { draftKept = writeMirror(); return false; }
      draftKept = false;
      let incompatible = false, strictHere = true;
      try {
        const result = await access(await this.database(), slot, (raw) => {
          incompatible = raw !== undefined && !mayReplace(slot, decodeRecord(raw, slot), JSON.stringify(raw));
          return incompatible ? undefined : checkpoint;
        });
        strictHere = result.strict;
        draftKept = strictHere && !incompatible;
        return draftKept;
      } finally {
        // A browser without strict writes reads the mirror. After a failed write the older draft may be read instead, so that is not called kept.
        if (!incompatible) { const kept = writeMirror(); if (!strictHere) draftKept = kept; }
      }
    });
  }

  /**
   * The save nobody answered from this base, kept beside its draft in the same two places, and what it is after change. What either
   * place still holds counts, so a write that failed never takes the warning away.
   */
  attempt(scope: DraftScope, change: (held: UnconfirmedSave | null) => UnconfirmedSave | null = (held) => held): Promise<UnconfirmedSave | null> {
    return this.ordered(async () => {
      const slot = "unanswered:" + scope.slot, raw = mirror(slot);
      const inMirror = heldAttempt(raw === null ? undefined : mirrorRecord(raw, slot) ?? raw);
      const next = (held: UnconfirmedSave | null) => { const to = change(held); return to === held ? undefined : to && { slot, id: "attempt", bytes: JSON.stringify(to) }; };
      const write = next(inMirror);
      try { if (write) localStorage.setItem(at(slot), JSON.stringify(write)); else if (write === null) localStorage.removeItem(at(slot)); } catch { /* the database may still keep it */ }
      if (!scope.saved || typeof indexedDB === "undefined") return change(inMirror);
      const { record } = await access(await this.database(), slot, (r) => next(heldAttempt(r)));
      return change(inMirror ?? heldAttempt(record));
    });
  }

  /** A matching native draft can earn a receipt without publishing inherited work as a new generation. */
  reaffirm(expected: Checkpoint, scope: DraftScope): Promise<boolean> {
    return this.ordered(async () => {
      if (!scope.saved || expected.slot !== scope.slot || typeof indexedDB === "undefined") return false;
      try {
        const { record, strict } = await access(await this.database(), scope.slot, (raw) => {
          const current = decodeRecord(raw, scope.slot);
          return current && sameRecord(current, expected) ? current : undefined;
        });
        return strict && sameRecord(record, expected);
      } catch {
        // A failed reaffirmation earns no receipt. The caller must re-read before applying.
        return false;
      }
    });
  }


  clear(expected: Checkpoint, restored?: Checkpoint, saved = true): Promise<boolean> {
    return this.ordered(async () => {
      const { slot, id } = expected;
      const [writer, generation] = id.split(":");
      const [latestWriter, latestGeneration] = this.latest.get(slot)?.split(":") ?? [];
      if (writer === latestWriter && Number(latestGeneration) > Number(generation)) return false;
      const tombstone = { slot, id, bytes: null };
      const matchesMirror = () => {
        try { return sameRecord(mirrorRecord(mirror(slot), slot), expected); } catch { return false; }
      };
      const clearMirror = () => {
        try {
          const current = mirrorRecord(mirror(slot), slot);
          if (!sameRecord(current, expected) && !(restored && sameRecord(current, restored))) return false;
          localStorage.setItem(at(slot), JSON.stringify(tombstone));
          return true;
        } catch { return false; }
      };
      if (!saved || typeof indexedDB === "undefined") return clearMirror();
      let matched = false;
      const result = await access(await this.database(), slot, (raw) => {
        const current = decodeRecord(raw, slot);
        const [priorWriter, priorGeneration] = current?.id.split(":") ?? [];
        // A failed latest write can leave an earlier snapshot from this same editing session.
        const earlier = !!generation && writer === priorWriter && Number(priorGeneration) < Number(generation);
        const acceptedRestore = restored && sameRecord(current, restored);
        matched = raw === undefined ? matchesMirror() :
          sameRecord(current, expected) || earlier || !!acceptedRestore;
        return matched ? tombstone : undefined;
      });
      if (!result.strict) {
        const { record } = await access(await this.database(), slot);
        return record === undefined && clearMirror();
      }
      if (matched) clearMirror(); // The strict tombstone is authoritative if the mirror cannot be changed.
      return matched;
    });
  }
}
