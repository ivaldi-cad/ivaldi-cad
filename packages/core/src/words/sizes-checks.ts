// The setting, as returned by the template, already includes the limits of the shop that asked for it.
// A check result carries the actual measurements from that build. Never look up a later shop's limits for it.
import { activeRules } from "../rules/active.ts";
import type { RuleEntry, RuleSet } from "../rules/load.ts";
import type { PLACE_FORMATS } from "../rules/schema.ts";
import { asSize } from "../rules/words.ts";
import { decimal, IN_PER_FT } from "../units.ts";

export function settingWords(p: { label: string; about: string; kind: string }) {
  if (p.kind !== "inches" && p.kind !== "count") {
    const end = p.about.indexOf(". ");
    return end < 0 ? { name: p.label, line: p.about, more: "" }
      : { name: p.label, line: p.about.slice(0, end + 1), more: p.about.slice(end + 2) };
  }
  const what = p.label.toLowerCase();
  const line = p.kind === "inches" ? `Sets the ${what} in inches.`
    : `Sets the number of ${what}.`;
  return { name: p.label, line, more: p.about };
}

export function checkWords(row: { name: string; measured: string; expected: string; parts?: string[] }) {
  return { name: row.name, line: row.measured, more: [row.expected, ...(row.parts ?? [])].filter(Boolean).join("\n") };
}

// A rule before there is a part to measure. The loader checks every place in its name (rule-sets.md, section 3).
type Format = (typeof PLACE_FORMATS)[number];
const formats: Record<Format, (n: number) => string> = {
  frac: asSize, in: n => `${asSize(n)}"`, dec: decimal, n3: n => n.toFixed(3), // CAD: decimal places in a rule name
  ft: n => `${decimal(n / IN_PER_FT)} ft`, deg: n => `${decimal(n)} degrees`, n: String,
};
/** A rule's name with the shop's numbers in their places; a number the shop has not given yet says so. */
export const ruleName = (rule: RuleEntry, set: RuleSet): string => rule.name.replace(/\{([^:{}]+):([^{}]+)\}/g, (_, key: string, format: Format) => set.entry(key).status === "waiting" ? "(waiting)" : formats[format](set.num(key)));
export function ruleWords(id: string) {
  const set = activeRules(), rule = set.rule(id);
  if (!rule) return undefined;
  const name = ruleName(rule, set);
  // The same overhang and gusset rules cover both case tops and tables on legs.
  const shared = (id === "legtable.overhang" || id === "legtable.gussets") && set.rule(id.replace("legtable.", "top."))?.name === rule.name;
  return { name: shared ? `${name} (leg table)` : name, more: rule.code };
}
