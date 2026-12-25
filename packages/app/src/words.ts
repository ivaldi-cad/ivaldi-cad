// What the app says in place of a code word (QA Round B, M19 and UX-04; the final review, 13 Dec 2026): the server that
// cannot be reached or answers with something the app cannot read, in plain sentences, for every panel that asks it
// (save, the design list, the Render and Shop panels); and a refusal's code names for settings ("top_t", L, "customer")
// turned into the words on the boxes.

/** The server cannot be reached at all (it is off, or the network is down): what to do, and that nothing typed is lost. */
export const UNREACHABLE = "Ivaldi CAD cannot reach its server. Start it again; your unsaved changes are still on this page.";
/** The server answered, but with nothing the app can say: no reason, a page of markup, an empty body. */
const NO_REASON = "Ivaldi CAD's server had a problem and gave no reason. Try again; if it keeps happening, tell Dave.";

/**
 * The server's own words for an answer that is not OK: a refusal or message in its JSON, or its plain text. A page of
 * markup, a JSON object with no words in it or an empty body says only that the server had a problem, never a code name.
 */
export async function serverWords(r: Response): Promise<string> {
  let t = "";
  try { t = (await r.text()).trim(); } catch { /* no body */ }
  return wordsOf(t);
}
/** The same, from a body already read. */
export function wordsOf(t: string): string {
  try {
    const j = JSON.parse(t) as { refusal?: unknown; message?: unknown; error?: unknown } | null;
    const w = j && typeof j === "object" ? [j.refusal, j.message, j.error].find((x) => typeof x === "string" && x.trim()) : undefined;
    return typeof w === "string" ? w.trim() : NO_REASON;
  } catch { /* not JSON: plain text */ }
  if (t && t.length <= 300 && !t.startsWith("<")) return t;
  return NO_REASON;
}

/** A refusal, as every answer that is not the one asked for reads. */
export interface Refused { ok: false; refusal: string; lost?: true; changed?: true }
/** What a page says of a saved version it asks about: its place in the data folder, and the fingerprint the list gave with it. */
export interface AsOpened { saved?: string | undefined; print?: string | undefined }
/**
 * The server's answer to an ask: the answer itself when it is one (JSON with ok), whatever its status; otherwise a
 * refusal in the server's own words, or that it gave no reason. Never a SyntaxError from a page of markup. lost: no answer came, so
 * what was asked for may have been done all the same.
 */
export async function answerOf<T extends { ok: boolean }>(r: Response): Promise<T | Refused> {
  let t = "";
  try { t = (await r.text()).trim(); } catch { /* no body */ }
  try {
    const j = JSON.parse(t) as unknown;
    if (j && typeof j === "object" && typeof (j as { ok?: unknown }).ok === "boolean") return j as T;
  } catch { /* not JSON */ }
  return { ok: false, refusal: wordsOf(t), lost: true };
}
/** Send JSON to the server and read its answer (answerOf); a server that cannot be reached is UNREACHABLE. */
export async function ask<T extends { ok: boolean }>(url: string, body: unknown): Promise<T | Refused> {
  let r: Response;
  try {
    r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch { return { ok: false, refusal: UNREACHABLE, lost: true }; }
  return answerOf<T>(r);
}

/** A name as a pattern that matches only itself. */
const literal = (s: string): string => s.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");

/** A setting or box: its code name, and the words on its box. */
export interface Named { name: string; label: string }
/** Who a design is for, as the New from scratch and Who it is for boxes name them. */
export const WHO: readonly Named[] = [{ name: "customer", label: "Customer" }, { name: "job", label: "Job" }, { name: "item", label: "Item" }];

/**
 * A refusal with each setting named as its box is (UX-04): a quoted code name ("top_t") becomes its quoted label ("Top
 * thickness"); a one-letter setting starting a sentence ("L is the long side") becomes its label; a template's list of
 * its settings ("Its settings: kind, L, ...") is said in labels. A name that is no setting of these stays as written.
 */
export function plainNames(text: string, names: readonly Named[]): string {
  if (!names.length) return text;
  const label = new Map(names.map((n) => [n.name, n.label]));
  // Each name in its quotes, not any text between two quotes: an inch mark (40") would pair with the wrong one.
  const either = [...label.keys()].sort((a, b) => b.length - a.length).map(literal).join("|");
  const quoted = new RegExp(`"(${either})"`, "g");
  return text
    .replace(quoted, (_all, n: string) => `"${label.get(n)}"`)
    .replace(/(^|[.!?]\s+)([A-Z])(?= )/g, (all, before: string, n: string) => (label.has(n) ? `${before}${label.get(n)}` : all))
    .replace(/(Its settings: )([^.]+)\./g, (_all, head: string, list: string) => `${head}${list.split(", ").map((n) => label.get(n) ?? n).join(", ")}.`);
}

/** A check as far as the Checks tab needs it (UI critique 13 Dec 2026, finding 6). A skipped check counts as failing (HANDOFF 8.3). */
interface Row { rule: string; state: string }
const bad = (c: Row) => c.state === "FAIL" || c.state === "SKIP";
/** One plain line for the top of the Checks tab. */
export function checkLine(checks: readonly Row[]): string {
  if (!checks.length) return "Nothing to check yet";
  const failing = checks.filter(bad), passing = checks.filter((c) => c.state === "PASS").length, na = checks.filter((c) => c.state === "N/A").length;
  if (failing.length) return `${failing.length} rule${failing.length === 1 ? " fails" : "s fail"}: ${failing.map((c) => c.rule).join(", ")}${checks.length > failing.length ? `. ${passing} of ${checks.length} passes` : ""}`;
  return `${passing} of ${checks.length} rules pass${na ? `; ${na} do${na === 1 ? "es" : ""} not apply` : ""}`;
}
/** Failing rules first; the rest keep their order. */
export function failingFirst<T extends Row>(checks: readonly T[]): T[] {
  return [...checks.filter(bad), ...checks.filter((c) => !bad(c))];
}
