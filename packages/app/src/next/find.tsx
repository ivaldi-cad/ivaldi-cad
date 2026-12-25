// Find a tool by name, and Help (step S3). Both are read from the one list of tools.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Ctx } from "../state.tsx";
import { store } from "../store.ts";
import { Icon } from "./icons.tsx";
import { Pane } from "./panes.tsx";
import type { Screen } from "./screen.ts";
import { found, mark, pressTool, TOOLS } from "./tools.tsx";

export function Find({ c, s }: { c: Ctx; s: Screen }) {
  const [text, setText] = useState(""), [at, setAt] = useState(0), ref = useRef<HTMLDivElement>(null);
  const hits = found(text), i = Math.min(at, hits.length - 1);
  useLayoutEffect(() => { // before the next key: the first letters are for the box (step S13)
    const back = document.activeElement as HTMLElement | null, el = ref.current!;
    el.querySelector("input")!.focus();
    const away = (e: Event) => { if (!el.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('[data-tool="find"]')) s.setFinding(false); };
    document.addEventListener("pointerdown", away, true);
    return () => { document.removeEventListener("pointerdown", away, true); if (back?.isConnected) back.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => { ref.current?.querySelector(".hit.on")?.scrollIntoView({ block: "nearest" }); }, [i, text]);
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") setAt((i + 1) % hits.length);
    else if (e.key === "ArrowUp") setAt((i + hits.length - 1) % hits.length);
    else if (e.key === "Enter" && hits[i]) pressTool(hits[i], c, s);
    else if (e.key === "Escape") s.setFinding(false);
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  return (
    <div class="ui search" role="dialog" aria-label="Find a tool" ref={ref}>
      <input placeholder="Find a tool" aria-label="Find a tool" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="nx-hits" aria-activedescendant={hits[i] && `nx-hit-${hits[i].id}`} value={text} onInput={(e) => { setText(e.currentTarget.value); setAt(0); }} onKeyDown={key} />
      <div class="hits" id="nx-hits" role="listbox" aria-label="Tools">
        {hits.map((t, n) => <button id={`nx-hit-${t.id}`} role="option" tabIndex={-1} aria-selected={n === i} class={n === i ? "hit on" : "hit"} onClick={() => pressTool(t, c, s)}><Icon name={t.icon} /><span>{t.name}</span><em>{mark(t) || t.group}</em><kbd>{t.key?.split(" ")[0] ?? ""}</kbd></button>)}
        {!hits.length && <p class="fine">No tool by that name.</p>}
      </div>
    </div>
  );
}

const MOUSE: [string, string][] = [["Left button", "Picks a part"], ["Middle button, dragged", "Slides the view"], ["Shift and middle, dragged", "Turns the view"], ["Drag the cube", "Turns the view"], ["Arrow keys", "Turn the view, once it is clicked"], ["Wheel", "Zooms at the pointer"], ["Two fingers on a pad", "Slide the view"], ["Pinch on a pad", "Zooms"], ["Right button", "What you can do with that part"]];

export function Help({ c, s }: { c: Ctx; s: Screen }) {
  return (
    <Pane s={s} id="help" name="Help" onClose={() => s.set({ help: false })}>
      <div class="body">
        <h3>The mouse</h3>
        <dl class="facts words">{MOUSE.map(([k, w]) => <><dt>{k}</dt><dd>{w}</dd></>)}</dl>
        <h3>The keys</h3>
        <dl class="facts words">{TOOLS.filter((t) => t.key).map((t) => <><dt>{t.key!.split(" ").map((k) => <kbd>{k}</kbd>)}</dt><dd>{t.name}{mark(t) && <small>{mark(t)}</small>}</dd></>)}<dt><kbd>Esc</kbd></dt><dd>Lets go of one thing at a time</dd></dl>
        <label class="tick"><input type="checkbox" checked={c.letters} onChange={(e) => { const on = e.currentTarget.checked ? "on" : "off"; c.setLetters(on === "on"); if (store("ivaldi.letterKeys", on) !== on) s.say("This browser did not keep that setting. It holds until you close the page.", true); }} /> Single-letter keys</label>
      </div>
    </Pane>
  );
}
