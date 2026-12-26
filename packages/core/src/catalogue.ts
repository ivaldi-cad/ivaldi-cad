// What each template is sold as (Dave, 9 Dec 2026: the app shows the website and Etsy product names as the
// shown name; the template ids stay as they are). Read from gerardenfabrication.com/shop and the Etsy shop
// GerardenFABRICATION on 9 Dec 2026; the full list, with what builds each, is docs/catalogue/catalogue-2026-12-09.md.
// Names only: money stays on the server, never in a browser bundle (CLAUDE.md).
import { templateKind } from "./kind.ts";

export interface CatalogueEntry {
  /** The name the app shows for the template. */
  shown: string;
  /** The listings it builds, as they are named for sale. Empty: not sold under its own listing. */
  listings: string[];
}

export const CATALOGUE: Readonly<Record<string, CatalogueEntry>> = {
  // END-RESULT B7: not a product; a design whose parts are all drawn.
  "blank@1": { shown: "From scratch", listings: [] },
  "bed.platform@1": {
    shown: "Modern Industrial Platform Bed",
    listings: ["Platform bed, modern industrial headboard, foot board, and bed frame"],
  },
  "bed.picket@1": { shown: "All-Steel Picket Bed", listings: [] },
  "case.console@1": {
    shown: "Media Console, Credenza or Coffee Bar",
    listings: [
      "Modern Industrial Media Console, Wood and Steel TV Stand", "8ft Media Console, Modern Industrial Credenza",
      "Modern Industrial Steel and Wood Credenza", "Vinyl Record Storage Cabinet, Buffet, Credenza",
      "Modern Industrial Bar, Coffee Bar, Liquor Cabinet", "Modern Industrial Black Walnut Coffee Station, Large Buffet",
      "Large Modern Industrial Bar Cabinet", "Modern Industrial Console Table, Bar Cabinet, and Media Console",
    ],
  },
  "case.cabinet@1": {
    shown: "Curio Cabinet, Hutch or Display Case",
    listings: ["Modern curio cabinet, Industrial hutch, display case", "Large Modern Industrial Steel and Wood Armoire, Hutch"],
  },
  "case.bar@1": {
    shown: "Wine Fridge Bar",
    listings: ["Modern Industrial Wine Fridge Bar, 8ft Liquor Cabinet", "Modern Industrial Wine Fridge Bar, Coffee Bar"],
  },
  "table.conference@1": {
    shown: "Executive Conference Table",
    listings: ["Modern Industrial Executive Conference Table"],
  },
  "wall.panel@1": { shown: "Framed Wall Panel", listings: [] },
  // Coffee, end and sofa tables on legs (DECISIONS 2026-12-11, Leg tables 1): no listing of its own in the catalogue of 9 Dec.
  "table.leg@1": { shown: "Coffee, End or Sofa Table", listings: [] },
};
/** A leg table is shown as the kind it is (its "kind" setting, coffee when left out). */
const LEG_KINDS: Readonly<Record<string, string>> = { coffee: "Coffee Table", end: "End Table", sofa: "Sofa Table" };

/**
 * The name the app shows for a design: its template's catalogue name, or its id when it has none. A case says what its bays
 * make it (Dave's pick 6, provisional, 9 Dec night): a sink in any bay makes it a "Vanity"; drawers in every bay make it a
 * "Nightstand" with one or two drawers in all (the house nightstands and bedside cabinets, dressers-and-nightstands.md) and
 * a "Dresser" with more, as the website and Etsy sell them.
 */
export function shownName(template: string, params?: Record<string, unknown>): string {
  if (template === "table.leg@1") {
    const kind = typeof params?.kind === "string" ? params.kind : "coffee";
    return Object.hasOwn(LEG_KINDS, kind) ? LEG_KINDS[kind]! : CATALOGUE[template]!.shown;
  }
  const bays = templateKind(template) === "case" && Array.isArray(params?.bays) ? (params.bays as Record<string, unknown>[]) : [];
  if (bays.some((b) => b && typeof b === "object" && b.sink)) return "Vanity";
  const faces = bays.map((b) => (b?.drawers as { faces?: unknown } | undefined)?.faces);
  if (bays.length && faces.every((f) => Array.isArray(f) && f.length)) {
    const n = faces.reduce<number>((k, f) => k + (f as unknown[]).length, 0);
    return n <= 2 ? "Nightstand" : "Dresser";
  }
  return CATALOGUE[template]?.shown ?? template;
}
