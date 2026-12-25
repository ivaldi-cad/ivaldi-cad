// What the new screen remembers on this computer (step S3): the look, the folded bar, and which panels are open and where.
// Another version may have written it, so each value is checked as it is read; one that does not fit goes back to its start.
import { store } from "../store.ts";

export const LOOKS = { light: "Light", dark: "Dark", auto: "Follow the computer" } as const;
export type Look = keyof typeof LOOKS;
/** The tabs of the window on the right. */
export const TABS = { cut: "Cut list", rules: "Shop rules", checks: "Checks", sizes: "Sizes", parts: "Parts" } as const;
/** The pages of that window that stand alone, without the tabs. */
export const PAGES = { files: "Open and save", shop: "Shop files", pictures: "Approval pictures", changed: "What changed", flat: "Flat pattern" } as const;
/** What that window can show: a tab, or a page of its own. */
export type Page = keyof typeof TABS | keyof typeof PAGES;
export const ROWS = ["Sketch", "Solid", "Sheet metal", "Surface", "Mesh", "Plastic", "Assembly", "Inspect"] as const;
export type Row = (typeof ROWS)[number];
export type PaneId = "tree" | "panel" | "glance" | "help" | "plate";
export interface Place { x: number; y: number }

export interface Kept {
  look: Look; folded: boolean; row: Row;
  tree: boolean; glance: boolean; help: boolean; page: Page | null;
  /** The width the window on the right was dragged to, and the panels moved off their own place. */
  wide: number | null; at: Partial<Record<PaneId, Place>>;
}
/** Where every panel starts, and what "Put panels back" returns to. */
export const HOME = { folded: false, tree: true, glance: true, wide: null, at: {} } as const;
export const START: Kept = { ...HOME, look: "auto", row: "Solid", help: false, page: null };

const isPlace = (p: unknown): p is Place => Number.isFinite((p as Place)?.x) && Number.isFinite((p as Place)?.y);
/** The word itself when it is one of these, letter for letter; a list, a number or a word of the browser's own is not. */
const oneOf = <T extends string>(words: readonly T[], was: unknown): T | undefined => words.find((w) => w === was);

export function readKept(): Kept {
  let was: Partial<Record<keyof Kept, unknown>> = {};
  try { was = (JSON.parse(store("ivaldi.next") || "{}") as typeof was) ?? {}; } catch { /* not ours to read: start afresh */ }
  const yes = (k: "folded" | "tree" | "glance" | "help") => (typeof was[k] === "boolean" ? was[k] as boolean : START[k]);
  const at = Object.fromEntries((["tree", "panel", "glance", "help", "plate"] as const).flatMap((id) => { const p = (was.at as Kept["at"] | undefined)?.[id]; return isPlace(p) ? [[id, { x: p.x, y: p.y }]] : []; }));
  return {
    look: oneOf(Object.keys(LOOKS) as Look[], was.look) ?? START.look,
    row: oneOf(ROWS, was.row) ?? START.row,
    folded: yes("folded"), tree: yes("tree"), glance: yes("glance"), help: yes("help"),
    page: oneOf([...Object.keys(TABS), ...Object.keys(PAGES)] as Page[], was.page) ?? START.page,
    wide: Number.isFinite(was.wide) && was.wide as number > 0 ? was.wide as number : START.wide, at,
  };
}

/** False the first time the browser did not keep a setting, so the screen says so, once (E58, store.ts). */
export function writeKept(k: Kept): boolean {
  const text = JSON.stringify(k);
  return store("ivaldi.next", text) === text;
}
