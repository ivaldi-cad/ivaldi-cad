// The Sizes table (WORKLIST D5, 14 Dec 2026): every named size of the design with what was typed, what it comes to,
// a note and what uses it. Any size box takes a name or a formula; change a size and everything using it rebuilds,
// because the app builds from the design with the sizes in it (core sizes.ts resolveSizes). A refusal shows in the table.
import { useHistoryHold } from "./next/history.ts";
import { useState } from "preact/hooks";
import { type Design, Refusal } from "@gerarden-cad/core/design";
import { deleteSize, readSizeText, renameSize, sizeRows, type NamedSize } from "@gerarden-cad/core/sizes";
import { fraction } from "@gerarden-cad/core/units";

export function SizesTable({ design, onChange }: { design: Design; onChange: (next: Design) => void }) {
  const [said, setSaid] = useState("");
  const { rows, error } = sizeRows(design);
  const [unread, setUnread] = useState<Record<string, boolean>>({});
  useHistoryHold(rows.some((r) => unread["name:" + r.name] || unread["value:" + r.name]));
  const settings = Object.entries(design.params).filter(([, v]) => typeof v === "number");
  const run = (f: () => Design, field?: string) => {
    try {
      const next = f(); sizeRows(next); setSaid("");
      if (next !== design) onChange(next);
      if (field) setUnread((u) => ({ ...u, [field]: false }));
    } catch (e) {
      if (field) setUnread((u) => ({ ...u, [field]: true }));
      setSaid(e instanceof Refusal ? e.message : `Not changed: ${(e as Error).message}`);
    }
  };
  const setAt = (name: string, patch: Partial<NamedSize>) => run(() => ({ ...design, sizes: (design.sizes ?? []).map((s) => (s.name === name ? { ...s, ...patch } : s)) }));
  const add = () => {
    let n = rows.length + 1;
    while (rows.some((r) => r.name.toLowerCase() === `size${n}`)) n++;
    run(() => ({ ...design, sizes: [...(design.sizes ?? []), { name: `size${n}`, value: 0 }] }));
  };
  const typed = (v: number | string) => (typeof v === "number" ? fraction(v) : v);
  return (
    <section class="sizes-table" aria-label="Sizes">
      <p class="hint">Named sizes: type a number, a fraction or a formula such as width - 2 * leg. Change one and everything that uses it rebuilds.</p>
      {(said || error) && <p class="refusal" role="alert">{said || error}</p>}
      <table class="props"><thead><tr><th>Name</th><th>Value or formula</th><th>Comes to</th><th>Note</th><th>Used by</th><th /></tr></thead><tbody>
        {settings.map(([k, v]) => <tr class="from-template"><th title="From the template">{k}</th><td class="hint">From the template</td><td>{fraction(v as number)}</td><td /><td /><td /></tr>)}
        {rows.map((r) => (
          <tr key={r.name} data-name={r.name}>
            <th><input aria-label={`Name of ${r.name}`} defaultValue={r.name} onChange={(e) => { const to = (e.target as HTMLInputElement).value.trim(); run(() => to === r.name ? design : renameSize(design, r.name, to), "name:" + r.name); }} /></th>
            {/* Reset the uncontrolled box when Undo or another model update changes the stored value. */}
            <td><input key={r.value} aria-label={`Value of ${r.name}`} defaultValue={typed(r.value)} onChange={(e) => run(() => ({ ...design, sizes: design.sizes!.map((s) => (s.name === r.name ? { ...s, value: readSizeText((e.target as HTMLInputElement).value) } : s)) }), "value:" + r.name)} /></td>
            <td title={r.comes === undefined ? "" : `${r.comes} in`}>{r.comes === undefined ? "" : fraction(r.comes)}</td>
            <td><input key={r.note} aria-label={`Note on ${r.name}`} defaultValue={r.note ?? ""} onChange={(e) => setAt(r.name, { note: (e.target as HTMLInputElement).value })} /></td>
            <td title={r.usedBy.join(", ")}>{r.usedBy.length}</td>
            <td><button type="button" aria-label={`Delete ${r.name}`} onClick={() => run(() => deleteSize(design, r.name))}>Delete</button></td>
          </tr>
        ))}
      </tbody></table>
      <button type="button" onClick={add}>Add a size</button>
    </section>
  );
}
