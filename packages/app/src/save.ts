import { storedName } from "@gerarden-cad/core/design";
import { canonicalDesign } from "./rescue.ts";
import type { BackupAnswer } from "./still-open.ts";

/** The customer, job and item selected for this Save. */
export interface SaveFor { customer: string; job: string; item: string }

interface SaveRequest {
  from: (Partial<SaveFor> & { version?: string; params?: Record<string, unknown> }) | undefined;
  params: Record<string, unknown>;
  by: string;
  why: string;
  drawn?: unknown;
  sizes?: unknown;
  first?: boolean;
  as?: SaveFor;
}

export type SaveAnswer =
  | { ok: true; saved: string; version: string; from?: string; intervening?: string; arcs?: string[]; already?: true; backup?: BackupAnswer }
  | { ok: false; refusal: string }
  | null;

const text = (value: unknown): value is string => typeof value === "string" && !!value.trim();

async function digest(bytes: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(bytes));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join(""); // CAD: two hexadecimal digits per digest byte
}

interface RemovalReply {
  from?: unknown;
  version: string;
  saved: string;
  design?: SaveRequest["from"];
  changes?: unknown;
  receipt?: { requestSha256?: unknown; sourceSha256?: unknown };
}

async function confirmsRemoval(request: SaveRequest, raw: string, keys: string[], reply: RemovalReply): Promise<boolean> {
  const { from } = request;
  const target = saveTarget(from);
  const { design, version, saved, changes, receipt } = reply;
  if (!target || !from?.params || !text(from.version) || request.first || request.as || reply.from !== from.version ||
      version === from.version || design?.version !== version ||
      design.customer !== target.customer || design.job !== target.job || design.item !== target.item ||
      !design.params || typeof design.params !== "object" || Array.isArray(design.params) || !Array.isArray(changes)) return false;
  // The page does not know whether the server's disk is a Windows one, which holds longer names: either path is this design's.
  if (![false, true].some((windows) => saved === `designs/${storedName(target.customer, "", windows)}/${storedName(target.job, "", windows)}/${storedName(`${target.item} ${version}`, ".json", windows)}`)) return false;
  const expected = { ...from.params, ...request.params };
  for (const key of keys) {
    delete expected[key];
    const edits = changes.filter((change) => change?.param === key);
    if (!Object.hasOwn(from.params, key) || Object.hasOwn(design.params, key) || edits.length !== 1 || Object.hasOwn(edits[0], "to") ||
        !Object.hasOwn(edits[0], "from") || canonicalDesign(edits[0].from) !== canonicalDesign(from.params[key])) return false;
  }
  if (canonicalDesign(design.params) !== canonicalDesign(expected)) return false;
  const [requestSha256, sourceSha256] = await Promise.all([digest(raw), digest(canonicalDesign(from))]);
  return receipt?.requestSha256 === requestSha256 && receipt?.sourceSha256 === sourceSha256;
}

const NO_ANSWER_MS = 30_000; // CAD: 30 seconds without an answer, and the Save is said to be unconfirmed

/** A Save can reach disk before its reply reaches this page. Only the Save reply can acknowledge it. */
export async function submitSave(body: SaveRequest): Promise<SaveAnswer> {
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), NO_ANSWER_MS);
  try {
    const entries = Object.entries(body.params);
    const removeParams = entries.filter(([, value]) => value === undefined).map(([key]) => key).sort();
    const removing = removeParams.length > 0;
    const raw = JSON.stringify(removing
      ? { ...body, params: Object.fromEntries(entries.filter(([, value]) => value !== undefined)), removeParams }
      : body);
    const response = await fetch(removing ? "/api/save/v2" : "/api/save", {
      method: "POST", redirect: "error", headers: { "content-type": "application/json" }, body: raw,
      signal: wait.signal, // stops the wait for the answer, its body included; the server may still finish the Save
    });
    const reply = await response.json();
    if (response.status === 200 && reply?.ok === true && text(reply.saved) && text(reply.version)) { // CAD: HTTP 200 is the exact Save acknowledgement status for a validated success body
      if (removing && !await confirmsRemoval(body, raw, removeParams, reply)) return null;
      return {
        ok: true, saved: reply.saved, version: reply.version,
        ...(text(reply.from) ? { from: reply.from } : {}),
        ...(text(reply.intervening) ? { intervening: reply.intervening } : {}),
        ...(Array.isArray(reply.arcs) ? { arcs: reply.arcs.filter(text) } : {}),
        ...(reply.already === true ? { already: true as const } : {}),
        ...(typeof reply.backup?.ok === "boolean" && text(reply.backup.message) ? { backup: { ok: reply.backup.ok, message: reply.backup.message } } : {}),
      };
    }
    // A removal can reach disk before a later journal error, so a server fault is unconfirmed, unless it says that is what happened.
    if ((response.status === 400 || response.status === 403 || ((!removing || text(reply?.notRecorded)) && response.status === 500)) && // CAD: Save refusal status codes
        reply?.ok === false && text(reply.refusal)) {
      return { ok: false, refusal: reply.refusal.trim() };
    }
  } catch { /* No readable Save reply. */ } finally { clearTimeout(timer); }
  return null;
}

export const RETRY_WARNING = "Saving again may create a duplicate version if the earlier Save went through.";

export function saveTarget(design: Partial<SaveFor> | undefined): SaveFor | undefined {
  const { customer, job, item } = design ?? {};
  if (text(customer) && text(job) && text(item)) return { customer, job, item };
}

export function sameTarget(a: SaveFor | undefined, b: SaveFor | undefined): boolean {
  const normal = (name: string) => name.trim().toLowerCase();
  return !!a && !!b && normal(a.customer) === normal(b.customer) && normal(a.job) === normal(b.job) && normal(a.item) === normal(b.item);
}

export interface CatalogueVersion { version: string; saved: string }
export interface UnconfirmedSave {
  id: string;
  target: SaveFor | undefined;
  sourceVersion: CatalogueVersion | undefined;
}

export function catalogueVersions(rows: unknown, target: SaveFor): CatalogueVersion[] {
  if (!Array.isArray(rows)) throw new Error("Unreadable catalogue");
  const versions: CatalogueVersion[] = [];
  for (const row of rows) {
    if (row?.cannotOpen) continue; // listed by its file name only: what it is cannot be read here
    if (row && typeof row.name === "string" && row.design && typeof row.design === "object") {
      if (row.saved === undefined) continue;
      const identity = saveTarget(row.design);
      if (identity && text(row.saved) && text(row.design.version)) {
        if (sameTarget(identity, target)) versions.push({ version: row.design.version, saved: row.saved });
        continue;
      }
    }
    throw new Error("Unreadable catalogue entry");
  }
  return versions;
}
