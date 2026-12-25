// Which screen is open (step S3). The old one, until "Try the new screen" is turned on or the address ends in ?screen=new.
// Both draw the same app state and the same 3D view, so nothing is loaded again and unsaved work stays as it is.
import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { store } from "../store.ts";
import type { Ctx, Tab } from "../state.tsx";

const ASK = "screen";
/** Where a tool still lives in the old screen: the side panel's tab to open, and the button to press, by selector or by its word there. */
export interface OldPlace { tab?: Tab; press?: string; word?: string }

/** The address decides for the page it is typed in; with nothing there, what this page showed before (Back and Forward), then what was chosen last; new only when it says so. */
const isNew = () => (new URLSearchParams(location.search).get(ASK) ?? (history.state as { screen?: string } | null)?.screen ?? store("ivaldi.screen")) === "new";

export function useSwitch(c: Ctx) {
  const [next, setNext] = useState(isNew);
  // The old screen's parts are made the first time it opens, then kept behind the new one, so a sketch half drawn there stays.
  const [madeOld, setMadeOld] = useState(!next);
  const [place, setPlace] = useState<OldPlace | null>(null);
  const [lost, setLost] = useState(false);
  const show = (to: boolean) => { setNext(to); if (!to) setMadeOld(true); };
  /** Change screens: kept for next time, and the browser's Back button goes back to the other one. */
  const go = (to: "new" | "old", at?: OldPlace) => {
    setLost(store("ivaldi.screen", to) !== to);
    const url = new URL(location.href);
    url.searchParams.set(ASK, to);
    history.pushState({ screen: to }, "", url);
    if (at?.tab) c.setTab(at.tab);
    setPlace(at ?? null);
    show(to === "new");
  };
  useEffect(() => {
    history.replaceState({ screen: next ? "new" : "old" }, "");
    const onBack = () => { setLost(false); show(isNew()); }; // Back and Forward keep nothing, so nothing is lost by them (E58)
    addEventListener("popstate", onBack);
    return () => removeEventListener("popstate", onBack);
  }, []);
  useEffect(() => {
    if (next || !place) return;
    setPlace(null);
    const button = place.press ? document.querySelector<HTMLElement>(place.press)
      : [...document.querySelectorAll<HTMLElement>("aside button")].find((b) => b.textContent === place.word);
    button?.focus();
    button?.click();
  }, [next, place]);
  // The old screen's rules name plain elements (button, header, main), so they are off while the new one is open.
  useLayoutEffect(() => {
    const old = [...document.styleSheets].find((s) => s.href?.endsWith("/style.css"));
    if (old) old.disabled = next;
  }, [next]);
  return { next, old: madeOld, go, lost };
}
export type Go = ReturnType<typeof useSwitch>["go"];
