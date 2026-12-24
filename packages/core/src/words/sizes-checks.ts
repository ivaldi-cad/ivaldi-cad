// The setting, as returned by the template, already includes the limits of the shop that asked for it.
// A check result carries the actual measurements from that build. Never look up a later shop's limits for it.
import { activeRules } from "../rules/active.ts";
import type { PLACE_FORMATS } from "../rules/schema.ts";
import { asSize } from "../rules/words.ts";
import { decimal, IN_PER_FT } from "../units.ts";
import type { Words } from "./tools.ts";

export function settingWords(p: { label: string; about: string; kind: string }): Words {
  const what = p.label.toLowerCase();
  const line = p.kind === "inches" ? `Sets the ${what} in inches.`
    : p.kind === "count" ? `Sets the number of ${what}.`
    : p.kind === "yes/no" ? `Turns "${p.label}" on or off.` : `Sets the ${what}.`;
  return { name: p.label, line, more: p.about };
}

export function checkWords(row: { name: string; measured: string; expected: string; parts?: string[] }): Words {
  return { name: row.name, line: row.measured, more: [row.expected, ...(row.parts ?? [])].filter(Boolean).join("\n") };
}

// A rule before there is a part to measure. The loader checks every place in its name (rule-sets.md, section 3).
type Format = (typeof PLACE_FORMATS)[number];
const formats: Record<Format, (n: number) => string> = {
  frac: asSize, in: n => `${asSize(n)}"`, dec: decimal, n3: n => n.toFixed(3), // CAD: decimal places in a rule name
  ft: n => `${decimal(n / IN_PER_FT)} ft`, deg: n => `${decimal(n)} degrees`, n: String,
};
export function ruleWords(id: string) {
  const set = activeRules(), rule = set.rule(id);
  if (!rule) return undefined;
  const line = rule.name.replace(/\{([^:{}]+):([^{}]+)\}/g, (_, key: string, format: Format) => formats[format](set.num(key)));
  return { name: rule.code, line };
}

/** Sizes by the tool and the field it changes. A hole's centre and size come from its sketch. */
export const solidSizes = {
  extrude: {
    distance: { name: "Thick", line: "Sets how far the shape comes out of the sketch.", more: "For a sheet, you can type its gauge." },
    cut: { name: "Deep", line: "Sets how far the shape cuts into the part.", more: "Measure from the sketch face." },
  },
  revolve: {
    angle: { name: "Angle", line: "Sets how far the shape turns around the line.", more: "Give the angle in degrees. A full turn closes the part." },
  },
  hole: {
    x: { name: "X", line: "Sets how far across the face the hole centre sits.", more: "Measure from the zero point of the sketch." },
    y: { name: "Y", line: "Sets how far up the face the hole centre sits.", more: "Measure from the zero point of the sketch." },
    d: { name: "Size", line: "Sets the width of the hole.", more: "Measure straight across the centre." },
    depth: { name: "Deep", line: "Sets how far to drill into the part.", more: "Type through to drill all the way." },
    count: { name: "Count", line: "Sets the number of holes in the row.", more: "Count the first hole too." },
    spacing: { name: "Spacing", line: "Sets the distance between holes in the row.", more: "Measure from centre to centre." },
    offset: { name: "Offset", line: "Sets where to mirror the hole.", more: "Measure from the sketch zero to the line halfway between the holes." },
  },
  fillet: {
    r: { name: "Radius", line: "Sets the size of the round on the edge.", more: "Measure from the centre of the curve to the rim." },
  },
  chamfer: {
    d: { name: "Distance", line: "Sets how much of the corner to cut off.", more: "Measure along either face from the old edge." },
  },
  shell: {
    thickness: { name: "Wall thickness", line: "Sets how much material to leave around the hollow.", more: "Thicker walls leave less room inside. The outside stays the same size." },
  },
} satisfies Record<string, Record<string, Words>>;
