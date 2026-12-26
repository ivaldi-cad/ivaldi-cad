// What the new screen holds besides the design itself (step S3): what it remembers (keep.ts), and what is open right now.
import { useEffect, useRef, useState } from "preact/hooks";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import type { Ctx } from "../state.tsx";
import type { At } from "@gerarden-cad/core/sketch-tools";
import type { Solved } from "../sketching.ts";
import { NOT_KEPT } from "../store.ts";
import type { FaceHit } from "../viewer.ts";
import type { Grab } from "./draw.tsx";
import type { P2 } from "./page.ts";
import { HOME, readKept, writeKept, type Kept, type Page, type PaneId, type Place } from "./keep.ts";
import type { Mid, Picks, Shape } from "./shapes.ts";
import type { Go } from "./switch.ts";
import type { Tool } from "./tools.tsx";

const SAID_MS = 6000; // CAD: how long a said line stays, in milliseconds

/**
 * What the hands are on, when it is more than picking: choosing where to draw, a sketch, the spot for a hole, or a solid's box
 * beside the part. A sketch says how many sizes are loose (dof, null until the solver has answered), what can still move, what of it is picked, whether the card of its locks is open, and which of them fight.
 */
export type Doing = { kind: "plane"; shape: Shape | null } | { kind: "sketch"; name: string; shape: Shape | null; dof: number | null; loose: string[]; fresh: boolean; locks?: boolean; fights?: Fights | undefined } & Picks
  | { kind: "spot"; face?: FaceHit; size?: string; deep?: string } | { kind: "solid"; was?: DrawnSketch | null | undefined };

/** Locks that fight, what they are on, and the sketch that is shown: with them on it, or without the last one, which was taken back. */
export interface Fights { ids: string[]; on: string[]; of: DrawnSketch; back: boolean }

/** Follows a question the page asks of the window ("is it dark", "is it wide"), and answers again when it changes. */
export function useMedia(query: string): boolean {
  const [yes, setYes] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query), on = () => setYes(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return yes;
}

/** A shape half drawn: where it began, its second place when it has three, what is typed, and where the pointer was. */
export interface Hand { from: At | null; mid: Mid | null; text: Record<string, string>; tip: { at: At; p: P2 } | null }
export const EMPTY: Hand = { from: null, mid: null, text: {}, tip: null };
/** A change of a sketch: how it is made on one, what it needs to be there, the size it is about, by its key and in words, and the boxes it was typed in: the next one from the same boxes takes its place. stays: taking a lock off, which holds whatever the solver says of the rest. */
export interface How { make: (k: DrawnSketch) => DrawnSketch; needs: string[]; of: string; what: string; typed?: string; stays?: boolean }
/**
 * What outlives this screen while the old one is open: the newest state of the app, for an answer or a click that comes later;
 * what the hands were on here; a box of the old screen that only it can draw, which waits for the way back; and, while the
 * Whole job is open, where the timeline's marker was, and the tool taken from the bar that waits for it. And of every
 * sketch that was changed: what it was, how it was changed, its one step of Undo, and what the solver made of it (done), or of
 * the change alone on another sketch (part); the one question out for each sketch, by its name; and the screen that hears the answer. pull: a point in the hand, and of a sketch that was changed by one, where the point was pulled, on which sketch, and the solver's last word on it. design: another object for each design or version that is opened; a save goes on with the same.
 */
export interface Live { owed: WeakMap<DrawnSketch, How & { was: DrawnSketch; group: object; done?: DrawnSketch; part?: { on: DrawnSketch; made: DrawnSketch }; pull?: { point: string; to: P2; on: DrawnSketch; rest: Promise<Solved | string | null>; said: (made: DrawnSketch) => void } }>; pull: Grab | null; design: object; out: Map<string, { k: DrawnSketch; on: DrawnSketch; stop: AbortController }>; s: Screen | null; c: Ctx; steps: Ctx["savedDrawn"]; doing: Doing | null; hand: Hand; aside: Ctx["preview"]; keep: { next?: (c: Ctx, s: Screen) => void } | null; back: { at: number; drawn: Ctx["drawn"] } | null; then: Tool | null }
/** Kept by the app itself, over both screens. Another design has nothing in the hand; the same one, saved, goes on. */
export function useLive(c: Ctx): Live {
  const live = useRef<Live>({ owed: new WeakMap(), out: new Map(), pull: null, design: {}, s: null, c, steps: c.savedDrawn, doing: null, hand: EMPTY, aside: null, keep: null, back: null, then: null }).current;
  live.c = c;
  if (live.steps !== c.savedDrawn) {
    live.steps = c.savedDrawn;
    if (!c.saving) Object.assign(live, { design: {}, doing: null, hand: EMPTY, aside: null, keep: null });
  }
  // On the old screen a suspended sketch still owns the half-drawn shape.
  c.waitingTool.current = waiting(live);
  return live;
}
const SHAPES = { line: "A line", rect: "A rectangle", circle: "A circle", arc: "An arc", slot: "A slot" } as const;
/** The shape that is half drawn, as a sentence begins with it. */
export const halfDrawn = ({ doing, hand }: Live) => (doing?.kind === "sketch" && doing.shape && (hand.from || Object.keys(hand.text).length) ? SHAPES[doing.shape] : null);
/** What the old screen says of it, in one line. */
export function waiting(live: Live): string {
  const { doing } = live, shape = halfDrawn(live);
  return shape ? `${shape} is half drawn in the new screen. It waits there.` : doing?.kind === "sketch" ? `${doing.name} is still open in the new screen.` : doing?.kind === "spot" ? "A hole is half placed in the new screen. It waits there." : "";
}

export function useScreen(live: Live, go: Go, lost: boolean) {
  const [kept, setKept] = useState(readKept);
  const [pop, setPop] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [said, setSaid] = useState<{ text: string; bad: boolean; of?: string | undefined }[]>(() => (lost ? [{ text: NOT_KEPT, bad: true }] : []));
  const word = said.length ? { text: said.map((w) => w.text).join(" "), bad: said.some((w) => w.bad), of: said.at(-1)!.of } : null;
  const [doing, setDoing] = useState(live.doing);
  live.doing = doing;
  /** The face or the step that is picked; a part alone is the app's own (c.selected). */
  const [picked, pick] = useState<{ face?: FaceHit; step?: string }>({});
  /** The menu of a step of the timeline, and where it opens. */
  const [menu, setMenu] = useState<{ step: string; x: number; y: number } | null>(null);
  /** The whole job side by side, instead of the model alone. */
  const [job, setJob] = useState(false);
  /** A new design was just asked for: the empty plate the old screen would open on it is closed here. */
  const began = useRef(false);
  /** The newest press of "Fix sizes"; and the sketch whose loose sizes are counted (draw.tsx). */
  const asked = useRef(0), good = useRef<DrawnSketch | null>(null);
  /** A panel in the hand, or the right window being widened: moved without drawing the screen again at every step. */
  const held = useRef<{ id: PaneId; place: Place } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** One line of plain words at the bottom of the view; a problem stays until something else is said. of: the size it is about. That takes the place of what was said of the same size, and stands behind the last problem with another one. */
  const say = (text: string | null, bad = false, of?: string) => {
    clearTimeout(timer.current);
    setSaid((was) => [...(text && of ? was.filter((w) => w.bad && w.of !== of) : []), ...(text ? [{ text, bad, of }] : [])].slice(-2));
    if (text && !bad) timer.current = setTimeout(() => setSaid((was) => was.filter((w) => w.bad)), SAID_MS);
  };
  /** Takes the words away, but for those that stay, each asked by the size it is about. */
  const hush = (stays: (of: string | undefined) => boolean) => setSaid((was) => was.filter((w) => stays(w.of)));
  useEffect(() => () => clearTimeout(timer.current), []);
  const latest = useRef(kept);
  latest.current = kept;
  const set = (part: Partial<Kept>) => {
    const now = { ...latest.current, ...part };
    latest.current = now;
    setKept(now);
    if (!writeKept(now)) say(NOT_KEPT, true);
  };
  /** One window at a time against the right edge: Help stands before the lists there, unless one of the two was moved off it. */
  const over = kept.help && !kept.at.help && !kept.at.panel;
  const page = over ? null : kept.page;
  /** Opens a page of the window on the right, in front of Help; the page that is open closes. */
  const toggle = (id: Page) => set(page === id ? { page: null } : { page: id, help: kept.help && !over });
  const putBack = () => { set(HOME); say("Every panel is back in its place."); };
  const dark = useMedia("(prefers-color-scheme: dark)");
  const look = kept.look === "auto" ? (dark ? "dark" : "light") : kept.look;
  /** Room for the short rules panel beside the part. */
  const roomy = useMedia("(min-width: 1500px) and (min-height: 820px)");
  return { menu, setMenu, doing, setDoing, face: picked.face, step: picked.step, pick, job, setJob, began, asked, good, kept, set, page, toggle, putBack, pop, setPop, finding, setFinding, word, say, hush, held, live, go, dark, look, roomy };
}
export type Screen = ReturnType<typeof useScreen>;
