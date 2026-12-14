// What kind of piece a template makes (architecture review 13 Dec 2026, weak spot 2). A template's id names its kind
// first: "case.console@1" is a case, "bed.picket@1" a bed, "blank@1" a design drawn from scratch. The checks, the
// drawing sets, the covers and the renders ask here rather than each matching the start of the id.

export const TEMPLATE_KINDS = ["bed", "case", "table", "wall", "blank"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

/** The kind of piece a template makes, by its id ("case.console@1" is a case); none for an id of no known kind. */
export function templateKind(template: string): TemplateKind | undefined {
  const m = /^([a-z]+)[.@]/.exec(template);
  return m && (TEMPLATE_KINDS as readonly string[]).includes(m[1]!) ? (m[1] as TemplateKind) : undefined;
}
