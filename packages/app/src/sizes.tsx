// The Sizes table (WORKLIST D5, 14 Dec 2026): every named size of the design with what was typed, what it comes to,
// a note and what uses it. Any size box takes a name or a formula; change a size and everything using it rebuilds,
// because the app builds from the design with the sizes in it (core sizes.ts resolveSizes). A refusal shows in the table.
import { useHistoryHold } from "./next/history.ts";
import { useState } from "preact/hooks";
import type { Design } from "@gerarden-cad/core/design";
import { sizeRows, type NamedSize } from "@gerarden-cad/core/sizes";
import { invalidSize } from "./boxes.tsx";
import { comesTo, exactly, renamed, SAY, shownSize as show, sizeRefusal, templateSizes, typedValue, withNewSize, withoutSize, withSize } from "./settings.ts";

export type BadSizes = Record<string, { text: string; message: string }>;

export function SizesTable({ design, onChange, bad, setBad }: {
  design: Design; onChange: (next: Design) => void; bad: BadSizes; setBad: (next: BadSizes) => void;
}) {
  const [said, setSaid] = useState("");
  const { rows, error } = sizeRows(design);
  const [unread, setUnread] = useState<Record<string, boolean>>({});
  useHistoryHold(rows.some((r) => unread[r.name] === true));
  const run = (f: () => Design, field?: string) => {
    try {
      const next = f(); sizeRows(next); setSaid("");
      if (next !== design) onChange(next);
      if (field) setUnread((u) => ({ ...u, [field]: false }));
    } catch (e) {
      if (field) setUnread((u) => ({ ...u, [field]: true }));
      setSaid(sizeRefusal(e));
    }
  };
  const setAt = (name: string, patch: Partial<NamedSize>) => run(() => withSize(design, name, patch));
  const wrong = (name: string) => (Object.hasOwn(bad, name) ? bad[name] : undefined); // a size may be called "constructor"
  const clear = (name: string) => {
    const next = { ...bad };
    delete next[name];
    setBad(next);
  };
  return (
    <section class="sizes-table" aria-label="Sizes">
      <p class="hint">{SAY.sizes}</p>
      {(said || error) && <p class="refusal" role="alert">{said || error}</p>}
      <table class="props"><thead><tr><th>Name</th><th>Value or formula</th><th>Comes to</th><th>Note</th><th>Used by</th><th /></tr></thead><tbody>
        {templateSizes(design).map(([k, v]) => <tr class="from-template"><th title={SAY.template}>{k}</th><td class="hint">{SAY.template}</td><td>{v}</td><td /><td /><td /></tr>)}
        {rows.map((r) => (
          <tr key={r.name} data-name={r.name}>
            <th><input disabled={!!wrong(r.name)} aria-label={`Name of ${r.name}`} defaultValue={r.name} onChange={(e) => { const to = (e.target as HTMLInputElement).value; run(() => renamed(design, r.name, to), r.name); }} /></th>
            <td><input key={r.value} aria-label={`Value of ${r.name}`} {...invalidSize(!!wrong(r.name))}
              defaultValue={wrong(r.name)?.text ?? show(r.value)} onChange={(e) => {
                const input = e.currentTarget;
                try {
                  const text = input.value.trim();
                  const value = typedValue(text, r.value);
                  withSize(design, r.name, { value }); // one it refuses stays in its box
                  clear(r.name);
                  input.value = show(value);
                  // Retyping even an equivalent size after Save needs its own draft checkpoint.
                  if (text) setAt(r.name, { value });
                } catch (error) {
                  setBad({ ...bad, [r.name]: { text: input.value, message: (error as Error).message } });
                }
              }} />
              {wrong(r.name) && <p class="refusal" role="alert">{wrong(r.name)!.message}</p>}
            </td>
            <td title={exactly(r.comes)}>{comesTo(r.comes)}</td>
            <td><input key={r.note} aria-label={`Note on ${r.name}`} defaultValue={r.note ?? ""} onChange={(e) => setAt(r.name, { note: (e.target as HTMLInputElement).value })} /></td>
            <td title={r.usedBy.join(", ")}>{r.usedBy.length}</td>
            <td><button type="button" aria-label={`Delete ${r.name}`} onClick={() => run(() => { const next = withoutSize(design, r.name); clear(r.name); return next; })}>Delete</button></td>
          </tr>
        ))}
      </tbody></table>
      <button type="button" onClick={() => run(() => withNewSize(design))}>{SAY.add}</button>
    </section>
  );
}
