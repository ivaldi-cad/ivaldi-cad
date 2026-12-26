// The rules that are on (step AI3): the one place every shop number is read from. One data folder is one shop, so one
// set is on at a time: the built-in one until useRules() puts a shop's own on. Safe in a browser. In Node a command or
// a request holds its set from start to end with withRules (scope.ts), so a change never reaches a build under way.
//
// Nothing may keep a value worked out from the rules when its file loads: it would go on saying the old shop's number.
// Work it out when asked, or once for each set with perRules (packages/core/test/rules-active.test.ts finds any other).
import { GERARDEN } from "./gerarden.ts";
import type { RuleSet } from "./load.ts";

let on: RuleSet = GERARDEN;
let held: () => RuleSet | undefined = () => undefined;

/** The set that is on here and now. */
export const activeRules = (): RuleSet => held() ?? on;

/** Puts a set on for this program or page, for every build that starts after it. */
export function useRules(set: RuleSet): void { on = set; }

/** Does this set bend by the published table (bends.json)? Only the built-in one does: a shop's own set bends by its own rows, or not at all. */
export const bendsAsPublished = (set: RuleSet): boolean => set.id === GERARDEN.id && !set.bends.rows.length;

/** scope.ts alone calls this: how a command or a request finds the set it holds. */
export function holdRulesWith(find: () => RuleSet | undefined): void { held = find; }

/** A value worked out from the rules, once for each set. */
export function perRules<T>(make: () => T): () => T {
  const kept = new WeakMap<RuleSet, { value: T }>();
  return () => {
    const set = activeRules();
    let k = kept.get(set);
    if (!k) kept.set(set, k = { value: make() });
    return k.value;
  };
}

/** A table worked out from the rules that reads as a plain object or Map, and always as the set that is on says. */
export function live<T extends object>(make: () => T): T {
  const now = perRules(make);
  return new Proxy({} as T, {
    get(_, key) { const t = now(), x: unknown = Reflect.get(t, key, t); return typeof x === "function" ? x.bind(t) : x; },
    has: (_, key) => Reflect.has(now(), key),
    ownKeys: () => Reflect.ownKeys(now()),
    getOwnPropertyDescriptor: (_, key) => { const d = Reflect.getOwnPropertyDescriptor(now(), key); return d && { ...d, configurable: true }; },
    set: () => false, defineProperty: () => false, deleteProperty: () => false,
  });
}
