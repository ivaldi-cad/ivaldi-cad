// The kinds of furniture the endpoint answers (PLAN.md, P7): each is a template and a short list of its settings, with
// their customer words, choices and units. A new kind is an entry here: beds.ts answers it with no change. What a list
// cannot say is left out of it (docs/steps/P7.md). Nothing here reads a shop rule or a stock as the file loads.
import { bedPicket, bedPlatform, caseGoods, consoleCase, FINISH_WORDS, stock, TOPS_FOR_PANEL, v } from "@gerarden-cad/core";

export type Params = Record<string, unknown>;
/** value: the customer's word for it; engine: the template's; with: what else choosing it sets. */
export interface Choice { value: string; label: string; engine: string; with?: Params }
/** A setting chosen from a list. With no default the customer must choose. echo: the answer says which was taken. */
export interface Pick { setting: string; param: string; label: string; choices: () => Choice[]; default?: string; echo?: boolean }
/** A number. low and high: why a value under or over the range is refused. roomy: the end of the range that leaves the others most room, if one does. */
export interface Amount { setting: string; param: string; label: string; unit: "inches" | "count"; low: string; high: string; roomy?: "least" | "most" }

export interface Kind {
  name: string; label: string; about: string; template: string;
  /** The word for one in a sentence: "A bed made that way...". */
  noun: string;
  picks: Pick[]; amounts: Amount[];
  /** The pick whose every choice has ranges of its own. */
  by?: string;
  /** Each amount's value when none is asked for, by the template's name for it. */
  start: (p: Params) => object;
  /** What the customer does not set, worked out from what they do. */
  fixed?: (p: Params) => object;
  /** The word for front to back in the size: "long", "deep". */
  long: string;
  /** What the weight covers. */
  covers: string;
  /** The parts, by role, that the preview draws: what is not named is joinery or out of sight. */
  seen: RegExp;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const noThickness = (s: string) => s.replace(/ [\d/.]+$/, "");
const FINISH_VALUES: Record<string, string> = { "gold-satin": "gold", "black-matte": "black", "raw-permalac": "clear" };
const finish: Pick = {
  setting: "finish", param: "finish", label: "Steel finish", echo: true,
  choices: () => bedPicket.FINISHES.map((f) => ({ value: FINISH_VALUES[f] ?? f, label: capital(FINISH_WORDS[f].replace("Gerarden ", "")), engine: f })), // CAD: takes our name off a colour
};

// ---- beds

const size: Pick = {
  setting: "size", param: "size", label: "Mattress size", echo: true,
  choices: () => Object.entries(bedPicket.SIZES).map(([value, s]) => ({ value, label: s.mattress.replace(/ \d.*$/, ""), engine: value })),
};
const wood: Pick = {
  setting: "wood", param: "panel_wood", label: "Panel wood", default: "walnut",
  choices: () => bedPlatform.PANEL_WOODS.map((w) => ({ value: noThickness(w).replace(" ", "-"), label: noThickness(stock(w).label), engine: w })),
};
const pattern: Pick = {
  setting: "pattern", param: "grain", label: "Panel pattern", default: "chevron",
  choices: () => bedPlatform.GRAINS.map((g) => ({ value: g, label: capital(g), engine: g })),
};
const heights = (filling: string): Amount[] => (["headboard", "footboard"] as const).map((b) => ({
  setting: `${b}_height`, param: b === "headboard" ? "head_h" : "foot_h", label: `${capital(b)} height`, unit: "inches",
  low: `That leaves no room for its ${filling}.`, high: `That is taller than we can make a ${b}.`, roomy: "most",
}));
const under: Amount = {
  setting: "space_under_bed", param: "rail_z", label: "Clear space under the bed", unit: "inches",
  low: "That puts the frame too close to the floor.", high: "That leaves no room for the headboard and footboard above it.", roomy: "least",
};
const slats: Amount = { setting: "slats", param: "slats", label: "Number of slats", unit: "count", low: "The mattress needs at least that many.", high: "That many do not fit along the bed." };

/** What is seen of a bed. */
export const BED_SEEN = /^((headboard|footboard)\.(post|leg|top-rail|bottom-rail|rail|cap|end-cap|center-post|picket|panel|frame)|side-rail|spine|slat)(\.|$)/;
const bed = {
  noun: "bed", by: "size", long: "long", seen: BED_SEEN,
  covers: "The steel and the wood. The mattress and small hardware are not counted.",
};

// ---- the console

/** A top wood sets the side panels' wood too: a top is only made with its own (R17). */
const topWood: Pick = {
  setting: "top_wood", param: "top_wood", label: "Top wood", default: "walnut-slab",
  choices: () => caseGoods.TOP_WOODS.map((top) => ({
    value: noThickness(top).replaceAll(" ", "-"), label: stock(top).label, engine: top,
    with: { panel_wood: Object.entries(TOPS_FOR_PANEL).find(([, t]) => t.slab === top || t.block === top)![0] },
  })),
};
const sides: Pick = {
  setting: "side_panels", param: "side_panels", label: "Side panels", default: "wood",
  choices: () => [{ value: "wood", label: "Wood", engine: "wood" }, { value: "mesh", label: "Steel mesh", engine: "mesh" }, { value: "steel", label: "Solid steel", engine: "hrpo" }],
};
const measure = (setting: string, param: string, label: string, low: string, high: string, roomy?: "most"): Amount => ({
  setting, param, label, unit: "inches", low, high, ...(roomy ? { roomy } : {}),
});

/** The opening a bay is aimed at (R40's centre bay, the house figure for a client who gives no layout), and the most bays tried. */
const BAY = 22, MOST_BAYS = 12; // CAD: a page's starting layout, not a shop limit
/** Open bays, all one width, as near BAY as a whole number of them comes. A width no console has gets a count that is still small: the template refuses it. */
function equalBays(p: Params): { w: number }[] {
  const f = caseGoods.frameMath(p.W as number, p.D as number, p.H as number), stile = v("STILE_W"), span = f.ix1 - f.ix0;
  const n = Math.max(1, Math.min(MOST_BAYS, Math.round((span - stile) / (BAY + stile))));
  return Array.from({ length: n }, () => ({ w: (span - stile * (n + 1)) / n }));
}

export const KINDS: Kind[] = [
  {
    ...bed, name: "picket", label: "Picket bed", about: "An all steel bed with upright bars in the headboard and footboard.", template: bedPicket.ID,
    start: (p) => bedPicket.defaults(p.size as bedPicket.Size),
    picks: [size, finish],
    amounts: [...heights("bars"), under, { setting: "bars", param: "pickets", label: "Number of bars", unit: "count", low: "Each board needs at least that many.", high: "That many do not fit across the bed." }, slats],
  },
  {
    ...bed, name: "platform", label: "Platform bed", about: "A steel bed with wood panels in the headboard and footboard.", template: bedPlatform.ID,
    start: (p) => bedPlatform.defaults(p.size as bedPicket.Size),
    picks: [size, finish, pattern, wood],
    amounts: [...heights("panel"), under, { setting: "panel_start", param: "head_mid_z", label: "Height of the rail under the headboard panel", unit: "inches", low: "It has to sit above the side rails.", high: "That leaves no room for the headboard panel above it." }, slats],
  },
  {
    name: "console", label: "Console", noun: "console", about: "A low steel console with a wood top and open shelving bays. The side panels, when wood, match the top.",
    template: consoleCase.ID, long: "deep", covers: "The steel and the wood. Small hardware is not counted.",
    seen: /^(frame\.leg|face\.(rail|stile)|back\.(rail|stile|backer)|side\.rail|sidepanel\.[LR]\.(frame|plank|mesh|hrpo)|top\.slab|floor)(\.|$)/,
    start: () => ({ W: 60, D: 18, H: 24 }), // CAD: the size a page starts at, not a shop limit
    fixed: (p) => ({ back: "closed", dividers: false, bays: equalBays(p) }),
    picks: [finish, topWood, sides],
    amounts: [
      measure("width", "W", "Width", "That is too narrow for its frame.", "That is wider than we can make a console.", "most"),
      measure("depth", "D", "Depth", "That is too shallow for its frame.", "That is deeper than we can make a console with those sides."),
      measure("height", "H", "Height", "That is too low for its frame.", "That is taller than we can make a console.", "most"),
    ],
  },
];
