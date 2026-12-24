// What the new screen holds besides the design itself (step S3): what it remembers (keep.ts), and what is open right now.
import { useEffect, useRef, useState } from "preact/hooks";
import { HOME, readKept, writeKept, type Kept, type Page, type PaneId, type Place } from "./keep.ts";
import type { Go } from "./switch.ts";

const NOT_KEPT = "This browser did not keep that setting. It holds until you close the page.";
const SAID_MS = 6000; // CAD: how long a said line stays, in milliseconds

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

export function useScreen(go: Go, lost: boolean) {
  const [kept, setKept] = useState(readKept);
  const [pop, setPop] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [word, setWord] = useState<{ text: string; bad?: boolean } | null>(() => (lost ? { text: NOT_KEPT, bad: true } : null));
  /** A panel in the hand, or the right window being widened: moved without drawing the screen again at every step. */
  const held = useRef<{ id: PaneId; place: Place } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** One line of plain words at the bottom of the view; a problem stays until something else is said. */
  const say = (text: string | null, bad = false) => {
    clearTimeout(timer.current);
    setWord(text ? { text, bad } : null);
    if (text && !bad) timer.current = setTimeout(() => setWord(null), SAID_MS);
  };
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
  return { kept, set, page, toggle, putBack, pop, setPop, finding, setFinding, word, say, held, go, dark, look, roomy };
}
export type Screen = ReturnType<typeof useScreen>;
