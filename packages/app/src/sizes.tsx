// The Sizes table (WORKLIST D5, 14 Dec 2026): every named size of the design with what was typed, what it comes to,
// a note and what uses it. Any size box takes a name or a formula; change a size and everything using it rebuilds,
// because the app builds from the design with the sizes in it (core sizes.ts resolveSizes). A refusal shows in the table.
import { useHistoryHold } from "./next/history.ts";
import { useState } from "preact/hooks";
import { type Design, Refusal } from "@gerarden-cad/core/design";
import { deleteSize, renameSize, sizeRows, type NamedSize } from "@gerarden-cad/core/sizes";
import { invalidSize } from "./boxes.tsx";
import { editableInches, fractionWithDecimal, typedSize } from "@gerarden-cad/core/units";

export type BadSizes = Record<string, { text: string; message: string }>;

export function SizesTable({ design, onChange, bad, setBad }: {
  design: Design; onChange: (next: Design) => void; bad: BadSizes; setBad: (next: BadSizes) => void;
}) {
  const [said, setSaid] = useState("");
  const { rows, error } = sizeRows(design);
  const [unread, setUnread] = useState<Record<string, boolean>>({});
  useHistoryHold(rows.some((r) => unread[r.name] === true));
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
  const clear = (name: string) => {
    const next = { ...bad };
    delete next[name];
    setBad(next);
  };
  const add = () => {
    let n = rows.length + 1;
    while (rows.some((r) => r.name.toLowerCase() === `size${n}`)) n++;
    run(() => ({ ...design, sizes: [...(design.sizes ?? []), { name: `size${n}`, value: 0 }] }));
  };

  return (
    <section class="sizes-table" aria-label="Sizes">
      <p class="hint">Named sizes: type a number, a fraction or a formula such as width - 2 * leg. Change one and everything that uses it rebuilds.</p>
      {(said || error) && <p class="refusal" role="alert">{said || error}</p>}
      <table class="props"><thead><tr><th>Name</th><th>Value or formula</th><th>Comes to</th><th>Note</th><th>Used by</th><th /></tr></thead><tbody>
        {settings.map(([k, v]) => <tr class="from-template"><th title="From the template">{k}</th><td class="hint">From the template</td><td>{fractionWithDecimal(v as number)}</td><td /><td /><td /></tr>)}
        {rows.map((r) => (
          <tr key={r.name} data-name={r.name}>
            <th><input disabled={!!bad[r.name]} aria-label={`Name of ${r.name}`} defaultValue={r.name} onChange={(e) => { const to = (e.target as HTMLInputElement).value.trim(); run(() => to === r.name ? design : renameSize(design, r.name, to), r.name); }} /></th>
            <td><input key={r.value} aria-label={`Value of ${r.name}`} {...invalidSize(!!bad[r.name])}
              defaultValue={bad[r.name]?.text ?? show(r.value)} onChange={(e) => {
                const input = e.currentTarget;
                try {
                  const text = input.value.trim();
                  const value = text ? typedSize(text) : r.value;
                  clear(r.name);
                  input.value = show(value);
                  // Retyping even an equivalent size after Save needs its own draft checkpoint.
                  if (text) setAt(r.name, { value });
                } catch (error) {
                  setBad({ ...bad, [r.name]: { text: input.value, message: (error as Error).message } });
                }
              }} />
              {bad[r.name] && <p class="refusal" role="alert">{bad[r.name]!.message}</p>}
            </td>
            <td title={r.comes === undefined ? "" : `${r.comes} in`}>{r.comes === undefined ? "" : fractionWithDecimal(r.comes)}</td>
            <td><input key={r.note} aria-label={`Note on ${r.name}`} defaultValue={r.note ?? ""} onChange={(e) => setAt(r.name, { note: (e.target as HTMLInputElement).value })} /></td>
            <td title={r.usedBy.join(", ")}>{r.usedBy.length}</td>
            <td><button type="button" aria-label={`Delete ${r.name}`} onClick={() => run(() => { const next = deleteSize(design, r.name); clear(r.name); return next; })}>Delete</button></td>
          </tr>
        ))}
      </tbody></table>
      <button type="button" onClick={add}>Add a size</button>
    </section>
  );
}

const show = (v: number | string) => typeof v === "number" ? editableInches(v) : v;
