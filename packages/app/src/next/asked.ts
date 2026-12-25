// What was asked for a saved version and takes its time: its shop files and its pictures (step S4, B3). Each question is kept by
// the version it is about, over both screens, until the page closes: so its answer is never shown for another design (E48), and
// it is still there when the panel was closed or something else was looked at.
import { useEffect, useState } from "preact/hooks";
import type { Rendered } from "../pictures.ts";
import type { Made } from "../shop-files.ts";
import type { AsOpened } from "../words.ts";
import type { Screen } from "./screen.ts";

interface Answers { shop: Made; pictures: Rendered }
export type Kind = keyof Answers;
/** answer: none while it is out. seen: it was on the screen; told: the line of words said it. */
export interface Asked<K extends Kind = Kind> { kind: K; saved: string; name: string; answer?: Answers[K]; seen?: boolean; told?: boolean }

const all = new Map<string, Asked>(), CHANGED = "ivaldi-asked";
const key = (kind: Kind, saved: string) => `${kind} ${saved}`;
const changed = () => dispatchEvent(new Event(CHANGED));
/** The version a question is about: its file and what that held, so that an answer never stands under what the file became since. */
export const about = (d: AsOpened | undefined) => (d?.saved ? `${d.saved} ${d.print}` : undefined);
/** The reason typed for a version's shop files, the same wherever it is asked. */
const reasons = new Map<string, string>();
export const reason = (saved: string | undefined) => reasons.get(saved ?? "") ?? "";
export const giveReason = (saved: string, why: string) => { reasons.set(saved, why); changed(); };

export const asked = <K extends Kind>(kind: K, saved: string | undefined) => (saved === undefined ? undefined : all.get(key(kind, saved)) as Asked<K> | undefined);
/** Those about other versions that still have something to say: they are not done, or nobody has seen the answer. */
export const others = (kind: Kind, saved: string | undefined) => [...all.values()].filter((a) => a.kind === kind && a.saved !== saved && !a.seen);

export async function askFor<K extends Kind>(kind: K, saved: string, name: string, ask: () => Promise<Answers[K]>): Promise<void> {
  const was = asked(kind, saved);
  if (was && !was.answer) return;
  const mine: Asked<K> = { kind, saved, name };
  all.set(key(kind, saved), mine as Asked);
  changed();
  mine.answer = await ask();
  changed();
}

/** Draws again whenever something was asked or answered. */
export function useAsked(): void {
  const [, again] = useState(0);
  useEffect(() => {
    const on = () => again((n) => n + 1);
    on(); // an answer may have come between the drawing and this
    addEventListener(CHANGED, on);
    return () => removeEventListener(CHANGED, on);
  }, []);
}
/** What is on the screen has been seen. */
export function useSeen(a: Asked | undefined): void { useEffect(() => { if (a?.answer) a.seen = true; }); }

const WHAT = { shop: ["shop files", "Shop files"], pictures: ["pictures", "Renders"] } as const;
/** How one stands, said away from its own page. */
export function news(a: Asked, open: string | undefined): string {
  const [what, tool] = WHAT[a.kind], made = a.answer as Made | undefined, where = `${a.saved === open ? "Press" : "Open it and press"} ${tool} to`;
  if (!made) return `The ${what} of ${a.name} are being made.`;
  if (made.recordingFailedIn) return `The ${what} of ${a.name} were written, but their job record is not certain. ${where} read more.`;
  if (made.unsure) return `Ivaldi does not know whether the ${what} of ${a.name} were made. ${where} read more.`;
  return made.ok ? `The ${what} of ${a.name} are made. ${where} see them.` : `The ${what} of ${a.name} were not made. ${where} read why.`;
}
const NEWS = "asked ";
/** Whether words of the bottom line are such news: they are about a version by name, so they outlive opening another one. */
export const isNews = (of: string | undefined) => !!of?.startsWith(NEWS);
/** Says once what came back while nobody was looking at it, and takes the words away once it was read. */
export function useNews(open: string | undefined, s: Pick<Screen, "say" | "hush">): void {
  useAsked();
  useEffect(() => {
    for (const [k, a] of all) {
      if (a.answer && !a.seen && !a.told) { a.told = true; s.say(news(a, open), !a.answer.ok, NEWS + k); }
      else if (a.seen && a.told) { a.told = false; s.hush((of) => of !== NEWS + k); }
    }
  });
}
