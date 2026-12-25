// The part being drawn and what was typed for it (QA 12 Dec 2026, BUG-04 and CODE-02). The plate, member or frame being
// drawn lives in the app's own state, not in its panel, so a tab change, a pick in the 3D view, a menu jump or a timeline
// step never drops it; each size box keeps its own text until it is read, and its own refusal until it is fixed.
// What is not drawn on the screen is in editing.ts, which the new screen reads too (step S4).
import { editableInches } from "@gerarden-cad/core/units";
import { boxWords, drop, readBox, without, type Boxes, type Update } from "./editing.ts";
export * from "./editing.ts";

/** Use the same refusal colours in editors outside the plate panel. */
export const invalidSize = (bad: boolean) => bad
  ? { "aria-invalid": "true" as const, style: { borderColor: "var(--bad)", background: "var(--badbg)" } }
  : {};

/**
 * One size box. It shows the size to the sixteenth, with the exact decimal when it is off the sixteenths ("12-1/16
 * [12.0313]"), so retyping what is shown keeps the size (QA BUG-08). Text that is not inches is refused in plain words and
 * stays in the box, red, until it is fixed; while it does, the part cannot be made (QA CODE-02). Typing in a red box takes
 * its refusal away until the box is read again (on Enter, or when it is left), so the button it held is free for the
 * click that reads it (QA review R10: the first click on a held button was lost).
 */
export function sizeBox<T extends Boxes>(b: T, update: Update<T>, key: string, now: number | string, set: (x: number) => void, label: string, formula?: (text: string) => void) {
  const bad = b.bad[key];
  const shown = typeof now === "string" ? now : editableInches(now);
  return (
    <input aria-label={label} class={bad ? "num bad" : "num"} {...invalidSize(!!bad)} value={b.typed[key] ?? shown}
      onInput={(e) => { const t = (e.target as HTMLInputElement).value; update((x) => ({ ...x, typed: { ...x.typed, [key]: t }, bad: without(x.bad, (k) => k === key) })); }}
      onChange={(e) => {
        const t = (e.target as HTMLInputElement).value;
        if (t === shown && (typeof now === "string" || b.typed[key] === undefined)) {
          update((x) => drop(x, (k) => k === key));
          return;
        }
        try {
          const v = readBox(key, t, !!formula);
          if (typeof v === "string") formula!(v);
          else set(v);
        } catch (error) {
          update((x) => ({ ...x, typed: { ...x.typed, [key]: t }, bad: { ...x.bad, [key]: boxWords(label, t, error) } }));
          return;
        }
        update((x) => drop(x, (k) => k === key));
      }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).dispatchEvent(new Event("change", { bubbles: true })); }} />
  );
}

/**
 * On the button that makes a part: the box still being typed in is read before the click lands (QA review R10), also
 * where a click does not take the focus off it (Safari on a Mac), so a part is never made from the size before.
 */
export const readTyped = (): void => { const a = document.activeElement; if (a instanceof HTMLInputElement) a.blur(); };
