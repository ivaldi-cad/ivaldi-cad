// Whose rules this page and its worker build with (step AI3): the server's, asked for before the first build. Without them
// nothing is built: the built-in rules are never used in place of a set that did not arrive.
import { GERARDEN } from "@gerarden-cad/core/rules/gerarden";
import { loadRuleSet, type RuleSet } from "@gerarden-cad/core/rules/load";
import { activeRules, useRules } from "@gerarden-cad/core/rules/active";
import { serverWords } from "./words.ts";

/** A set as it travels: the file, and the key it must have when it is read again. */
export interface SentRules { key: string; rules: unknown }

/** Puts on the set that was sent. Refuses one that is not whole, or not the one its key names. */
export function takeRules(sent: SentRules): RuleSet {
  const set = loadRuleSet(sent.rules);
  if (set.key !== sent.key) throw new Error("The shop's rules did not arrive whole.");
  const on = set.key === GERARDEN.key ? GERARDEN : set;
  useRules(on);
  return on;
}

let sent: SentRules | undefined, changed = () => {};
/** The key of the rules this page has now. */
export const rulesKey = (): string => activeRules().key;
/** Calls back when the page has taken other rules. */
export function onRules(then: () => void): () => void { changed = then; return () => { changed = () => {}; }; }

/** Gets the rules from the server and puts them on. */
export async function loadRules(): Promise<void> {
  const r = await fetch("/api/rules", { cache: "no-store" });
  if (!r.ok) throw new Error(await serverWords(r));
  const got = await r.json().catch(() => { throw new Error("The shop's rules did not arrive whole. Reload the page to try again."); }) as SentRules;
  takeRules(got);
  sent = got;
  changed();
}

/** Every question to the server says which rules the page builds with. When others are on, the server refuses in words, and the page takes the new ones. */
export async function askServer(url: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(url, { ...init, headers: { ...init.headers, "x-ivaldi-rules": rulesKey() } });
  const now = r.headers.get("x-ivaldi-rules");
  // Should the new ones not arrive, the page keeps its old key, and the server goes on refusing it in words.
  if (now && now !== rulesKey()) loadRules().catch((e: unknown) => console.error(e));
  return r;
}

const told = new WeakMap<Worker, string>();
/** Asks the worker, with the key of the rules to build by. The set itself goes once, before the first question that needs it. */
export function askWorker(w: Worker, question: object): void {
  const key = rulesKey();
  if (sent && told.get(w) !== key) { w.postMessage({ rules: sent }); told.set(w, key); }
  w.postMessage({ ...question, key });
}
