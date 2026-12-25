// How the local endpoint (beds.ts, endpoint.ts) reads a request, and how it says no. Moved out of beds.ts in step 2.12, so both do it one way.
import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";

/** An answer that is not a piece: the status and the words, and what else a page can use. */
export class Said extends Error {
  status: number; more: object;
  constructor(status: number, words: string, more: object = {}) { super(words); this.status = status; this.more = more; }
}
export const BAD = 400, NO_KEY = 401, NOT_LOCAL = 403, NOT_FOUND = 404, WRONG_WAY = 405, TOO_SLOW = 408, TOO_BIG = 413, NOT_JSON = 415, HOUSE_RULES = 422, BUSY = 429, LONG_HEADERS = 431, FAULT = 500, STOPPED = 503; // CAD: HTTP status

/** This computer, as a Host names it. */
export const LOCAL = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
export const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** The whole of a request that says it is JSON, up to so many bytes. */
export async function bytesOf(req: http.IncomingMessage, readMs: number, noun: string, most: number): Promise<Buffer> {
  if (!/^application\/json\s*(;\s*charset=("?)[\w-]+\2\s*)?$/i.test(req.headers["content-type"] ?? "")) throw new Said(NOT_JSON, `Send the ${noun} as JSON.`);
  const got: Buffer[] = [], big = () => new Said(TOO_BIG, `That is too big to be a ${noun}.`);
  if (Number(req.headers["content-length"]) > most) throw big();
  let n = 0, late: NodeJS.Timeout | undefined;
  await new Promise<void>((ok, no) => {
    late = setTimeout(() => no(new Said(TOO_SLOW, "That took too long to arrive.")), readMs);
    req.on("data", (c: Buffer) => { n += c.length; if (n <= most) got.push(c); else no(big()); }); // the rest is read and dropped, so the answer arrives
    req.on("end", ok).on("error", no);
  }).finally(() => clearTimeout(late));
  return Buffer.concat(got);
}

/** What the bytes say. deepest: the nesting an honest request can have. */
export function parsed(bytes: Uint8Array, noun: string, deepest: number): unknown {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("utf8");
  let asked: unknown;
  try { asked = JSON.parse(text); } catch { throw new Said(BAD, "That cannot be read: it is not JSON."); }
  const wrong = unclear(text, noun, deepest);
  if (wrong) throw new Said(BAD, wrong);
  return asked;
}

/**
 * What JSON.parse lets through and a request may not do: hold one name twice (it quietly reads the last) or nest past any
 * honest request. The text is JSON that parsed.
 */
function unclear(text: string, noun: string, deepest: number): string | undefined {
  const open: Set<string>[] = []; // the names of each object or list we are inside
  // Every string is taken whole, so a brace inside one is not counted; a name is a string with a colon after it.
  for (const [t, quoted, colon] of text.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}[\]]/g)) {
    if (t === "{" || t === "[") { if (open.push(new Set()) > deepest) return `That is nested too deep to be a ${noun}.`; }
    else if (t === "}" || t === "]") open.pop();
    else if (colon) {
      const name = JSON.parse(quoted!) as string;
      if (open.at(-1)!.has(name)) return `${JSON.stringify(name)} was given twice. Send each name once.`;
      open.at(-1)!.add(name);
    }
  }
  return undefined;
}
