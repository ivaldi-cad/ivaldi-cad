// H0 search (Ctrl+K, the header button, or the spacebar in the 3D view): finds a tool by its word. The tools are read from
// the ribbon as it stands, so a tool added there is found here with no second list to keep.
import { useLayoutEffect, useRef, useState } from "preact/hooks";

/** The ribbon buttons that can be pressed now, with the key their tooltip names, if any. */
function tools(): { name: string; key: string; run: () => void }[] {
  return [...document.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button:not(:disabled)')]
    .map((b) => ({ name: (b.textContent ?? "").trim(), key: /\(([A-Z])\)/.exec(b.title)?.[1] ?? "", run: () => b.click() }))
    .filter((t) => t.name);
}

export function Search({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [all] = useState(tools);
  const box = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { box.current?.focus(); }, []); // before the first paint: keys typed at once after Ctrl+K reach the box
  const hits = all.filter((t) => t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const run = (i: number) => { const t = hits[i]; if (!t) return; onClose(); t.run(); };
  return (
    <div class="finder" role="dialog" aria-label="Find a tool">
      <input ref={box} aria-label="Find a tool" placeholder="Find a tool" value={q} autocomplete="off"
        onInput={(e) => { setQ(e.currentTarget.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
          else if (e.key === "Enter") { e.preventDefault(); run(at); }
          else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((a) => hits.length ? (a + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length : 0); }
        }} />
      {hits.length ? <ul role="listbox" aria-label="Tools">{hits.map((t, i) =>
        <li role="option" aria-selected={i === at} class={i === at ? "on" : ""} onMouseEnter={() => setAt(i)} onClick={() => run(i)}>
          <span>{t.name}</span>{t.key && <kbd>{t.key}</kbd>}</li>)}</ul>
        : <p class="note">No tool called "{q.trim()}".</p>}
    </div>
  );
}
