// The Parameters panel (UI step 2, 11 Dec 2026; QA 2026-12-09, H9): every setting of the design's template with its
// value, changed in place with the piece rebuilt at once; a change the template refuses is said in its words and the
// last good piece stays on screen. Save writes the next version with who and why, through the server, by the code
// "ivaldi set" runs (packages/cli saveVersion), so the app and the command can never save differently.
import { useHistoryHold } from "./next/history.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { invalidSize, SAVING } from "./boxes.tsx";
import type { SaveAnswer, SaveFor } from "./save.ts";
import type { Ctx } from "./state.tsx";
import { emptyBox, fallback, foldHelp, inUse, noChoice, oldSaveWaits, SAY, settingNow, shownSetting as show, typedSetting, wasWords, withSetting, type Draft, type ParamInfo, type TemplateInfo } from "./settings.ts";
export type { SaveAnswer, SaveFor } from "./save.ts";
export type { Draft, ParamInfo, TemplateInfo } from "./settings.ts";

/**
 * What the save bars ask: who saves, why, and who a house template is for. Kept by the app, not by each bar, so what was
 * typed on one tab is on the others and survives a tab change (QA review R7); a save clears why and who it is for.
 */
export interface SaveForm { by: string; why: string; whom: SaveFor }
export type SetSaveForm = (f: (x: SaveForm) => SaveForm) => void;

/**
 * Undo, the count of unsaved changes, who and why, and Save as next version: one bar, shown under the Parameters and
 * under the sketch (END-RESULT step 1), so a setting changed and a plate drawn save together as one version.
 */
export function SaveBar({ count, held, onUndo, onSave, saving, saveFor, first, form, setForm }: {
  count: number; held: boolean; onUndo: () => void; onSave: (by: string, why: string, as?: SaveFor) => Promise<SaveAnswer>; saving: boolean;
  form: SaveForm; setForm: SetSaveForm;
  /**
   * A house template: it is never changed by a save, so who it is for (customer, job and item, the item to start from) is
   * asked, and it is saved as that job's v1 (QA 12 Dec 2026, BUG-10, Dave the same day).
   */
  saveFor?: { item: string } | undefined;
  /** A design started from scratch and not saved yet: its first save is its v1. */
  first?: boolean | undefined;
}) {
  const { by, why, whom } = form;
  const [answer, setAnswer] = useState<SaveAnswer | null>(null);
  useEffect(() => { if (count) setAnswer(null); }, [count]);
  const whole = !saveFor || (!!whom.customer.trim() && !!whom.job.trim() && !!whom.item.trim());
  const save = async () => {
    try { localStorage.setItem("ivaldi.by", by.trim()); } catch { /* this computer keeps nothing */ }
    const a = await onSave(by.trim(), why.trim(), saveFor ? { customer: whom.customer.trim(), job: whom.job.trim(), item: whom.item.trim() } : undefined);
    setAnswer(a);
    if (a?.ok) setForm((f) => ({ ...f, why: a.already ? f.why : "", whom: { customer: "", job: "", item: "" } }));
  };
  // Why Save waits, in words, on the button (QA UX-04): a disabled button with no hint is a dead end.
  const missing = [!by.trim() && "your name", !why.trim() && "why"].filter(Boolean).join(" and ");
  const waits = saving ? SAVING : count === 0 ? "Change something first" : held ? "Fix the problem above first" : !whole ? "Fill in who it is for to save"
    : missing ? `Type ${missing} to save` : undefined;
  return (
    <>
      <div class="savebar">
        {saveFor && <div class="save-for" role="group" aria-label="Who it is for">
          <span class="hint">A house template is never changed: say who this one is for, and it is saved as their v1.</span>
          {(["customer", "job", "item"] as const).map((k) => {
            const label = k[0]!.toUpperCase() + k.slice(1);
            return <label>{label} <input aria-label={label} value={whom[k]} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setForm((f) => ({ ...f, whom: { ...f.whom, [k]: v } })); }} /></label>;
          })}
        </div>}
        <button disabled={count === 0 || saving} onClick={() => { onUndo(); setAnswer(null); }}>Undo changes</button>
        <span class="count">{count ? `${count} change${count === 1 ? "" : "s"}` : "No changes"}</span>
        <label>Your name <input aria-label="Your name" value={by} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setForm((f) => ({ ...f, by: v })); }} /></label>
        <label class="why">Why <input aria-label="Why" value={why} placeholder="the reason, in a few words" onInput={(e) => { const v = (e.target as HTMLInputElement).value; setForm((f) => ({ ...f, why: v })); }} /></label>
        <button class="primary" disabled={!!waits} title={waits} onClick={save}>{saving ? "Saving" : saveFor || first ? "Save as v1" : "Save as next version"}</button>
      </div>
      {answer && (answer.ok
        ? <p class="saved" role="status">{answer.already
          ? <>{answer.version} was saved already, as {answer.saved}. The name and reason on it are the first ones, not the ones typed now.</>
          : <>Saved {answer.version} as {answer.saved}, with who and why in the job record.</>}
          {answer.intervening && answer.from && <> This version is based on {answer.from}. Changes from {answer.intervening} were not merged.</>}
          {answer.arcs?.map((words) => <> {words}</>)}
        </p>
        : <p class="refusal" role="alert">Save refused. {answer.refusal}</p>)}
    </>
  );
}

/** What was typed in the new screen and not taken holds Save here too. Its box shows the design's own size here, so this line is the way out. */
export function HeldText({ c }: { c: Ctx }) {
  const held = oldSaveWaits(c);
  if (!held) return null;
  const drop = () => {
    held.drop();
    c.setForm((f) => ({ ...f })); // every save bar asks again
    if (!oldSaveWaits(c)) c.focusLater(() => document.querySelector<HTMLElement>('aside [role="tab"][aria-selected="true"]'));
  };
  return <p class="error" role="alert">{held.words} Put it right in the new screen under Sizes, or <button disabled={c.saving} aria-label={`Drop it: ${held.first}`} onClick={drop}>Drop it</button></p>;
}

export function Params({ info, params, draft, setDraft, refused, onSave, saving, others = 0, onUndo = () => setDraft({}), saveFor, first, form, setForm }: {
  info: TemplateInfo | undefined; params: Record<string, unknown>; draft: Draft; setDraft: (d: Draft) => void; refused: string;
  onSave: (by: string, why: string, as?: SaveFor) => Promise<SaveAnswer>; saving: boolean; saveFor?: { item: string } | undefined; first?: boolean | undefined;
  form: SaveForm; setForm: SetSaveForm;
  /** Unsaved changes made elsewhere (drawn plates), saved by the same bar; onUndo takes them back too. */
  others?: number; onUndo?: () => void;
}) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const bad = Object.values(errors).find(Boolean);
  useHistoryHold(!!bad || Object.keys(typed).length > 0);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // A new design or an undo clears what was being typed. Not on opening: this runs after the first frame, which on a busy
  // PC comes late, and it wiped a size typed in that moment (found on Dave's PC, 13 Dec 2026).
  const seen = useRef({ id: info?.id, params });
  useEffect(() => {
    if (seen.current.id === info?.id && seen.current.params === params) return;
    seen.current = { id: info?.id, params };
    setTyped({}); setErrors({});
  }, [info?.id, params]);
  if (!info) return <p class="hint">{SAY.reading}</p>;
  const changed = Object.keys(draft);
  const now = { params, draft }, value = (p: ParamInfo) => settingNow(p, now);
  const set = (p: ParamInfo, v: unknown) => { const next = withSetting(p, v, now); if (next) setDraft(next); };
  const clearTyped = (name: string) => setTyped((t) => { const n = { ...t }; delete n[name]; return n; });
  const commit = (p: ParamInfo, text: string) => {
    if (typed[p.name] === undefined && text === show(p, value(p))) return;
    try {
      setErrors((x) => ({ ...x, [p.name]: "" }));
      set(p, typedSetting(p, text));
      clearTyped(p.name);
    } catch (e) { setErrors((x) => ({ ...x, [p.name]: (e as Error).message })); }
  };
  // While a version is being saved the settings are held: a change made then would be dropped when the saved version
  // opens (QA review R3).
  return (
    <div class="params">
      <p class="hint">{info.title}: change a setting and the piece is rebuilt at once. {SAY.inches}</p>
      {(refused || bad) && <p class="refusal" role="alert">{bad || refused}</p>}
      <table class="props"><tbody>
        {info.params.map((p) => {
          const v = value(p), id = `param-${p.name}`, none = p.kind === "choice" && p.allowed ? noChoice(p, now) : undefined;
          const input = p.kind === "choice" && p.allowed
            ? <select id={id} aria-label={p.label} disabled={saving} value={String(v ?? "")} onChange={(e) => set(p, (e.target as HTMLSelectElement).value || undefined)}>
                {none !== undefined && <option value="">{none}</option>}
                {p.allowed.map((a) => <option value={a}>{a}</option>)}
              </select>
            : p.kind === "yes/no"
              ? <input id={id} aria-label={p.label} type="checkbox" disabled={saving} checked={v === true} onChange={(e) => set(p, (e.target as HTMLInputElement).checked ? true : undefined)} />
              : <input id={id} aria-label={p.label} disabled={saving} class={p.kind === "list" || p.kind === "settings" || p.kind === "yes/no/list" ? "json" : ""}
                  {...invalidSize(!!errors[p.name])} value={typed[p.name] ?? show(p, v)} placeholder={emptyBox(p, now)}
                  onInput={(e) => { const t = (e.target as HTMLInputElement).value; setTyped((x) => ({ ...x, [p.name]: t })); }}
                  onChange={(e) => commit(p, (e.target as HTMLInputElement).value)}
                  // The browser sends no change if the user types the original text back before leaving.
                  onBlur={() => { if (!errors[p.name] && typed[p.name] === show(p, v)) clearTyped(p.name); }}
                  onKeyDown={(e) => { if (e.key === "Enter") commit(p, (e.target as HTMLInputElement).value); if (e.key === "Escape") { setErrors((x) => ({ ...x, [p.name]: "" })); clearTyped(p.name); } }} />;
          const { short, rest } = foldHelp(p.about), more = !!open[p.name];
          return (
            <tr class={`param${p.name in draft ? " changed" : ""}`} data-name={p.name}>
              <th><label for={id} title={p.name}>{p.label}</label><div class="about">{short}</div>
                {rest && <button type="button" class="more" aria-expanded={more} onClick={() => setOpen((o) => ({ ...o, [p.name]: !more }))}>{more ? "Less" : "More"}</button>}
                {rest && more && <div class="about about-more">{rest}</div>}</th>
              <td>{input}{v === undefined && fallback(p, now) !== undefined && <div class="in-use">{inUse(p, now)}</div>}{p.name in draft && <div class="was">{wasWords(p, params)}</div>}</td>
            </tr>
          );
        })}
      </tbody></table>
      <SaveBar count={changed.length + others} held={!!refused || !!bad} onUndo={() => { setTyped({}); setErrors({}); onUndo(); }} onSave={onSave} saving={saving} saveFor={saveFor} first={first}
        form={form} setForm={setForm} />
    </div>
  );
}
