// The Parameters panel (UI step 2, 11 Dec 2026; QA 2026-12-09, H9): every setting of the design's template with its
// value, changed in place with the piece rebuilt at once; a change the template refuses is said in its words and the
// last good piece stays on screen. Save writes the next version with who and why, through the server, by the code
// "ivaldi set" runs (packages/cli saveVersion), so the app and the command can never save differently.
import { useHistoryHold } from "./next/history.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { editableInches, PrecisionRefusal, LIST_HINT, typedList, typedSize } from "@gerarden-cad/core/units";
import { invalidSize, SAVING } from "./boxes.tsx";
import type { SaveAnswer, SaveFor } from "./save.ts";
export type { SaveAnswer, SaveFor } from "./save.ts";

/** One setting as the server describes it (packages/cli/src/templates.ts, ParamInfo). */
export interface ParamInfo { name: string; label: string; kind: string; required: boolean; default?: unknown; defaultBySize?: Record<string, unknown>; sizeBy?: string; allowed?: string[]; about: string }
export interface TemplateInfo { id: string; title: string; params: ParamInfo[] }
export type Draft = Record<string, unknown>;
/**
 * What the save bars ask: who saves, why, and who a house template is for. Kept by the app, not by each bar, so what was
 * typed on one tab is on the others and survives a tab change (QA review R7); a save clears why and who it is for.
 */
export interface SaveForm { by: string; why: string; whom: SaveFor }
export type SetSaveForm = (f: (x: SaveForm) => SaveForm) => void;

const show = (p: ParamInfo, v: unknown): string =>
  v === undefined ? "" : p.kind === "inches" && typeof v === "number" ? editableInches(v) : typeof v === "string" ? v : JSON.stringify(v);

/** A setting's help as one short line and the rest: the line ends at the first semicolon, sentence end or bracket (UX-05). */
export function foldHelp(about: string): { short: string; rest: string } {
  const m = /;\s|\.\s|\s\(/.exec(about);
  if (!m) return { short: about, rest: "" };
  const cut = about[m.index] === "." ? m.index + 1 : m.index;
  return { short: about.slice(0, cut), rest: about.slice(cut).replace(/^[;\s]+/, "") };
}

/** Reads what was typed the way the setting's kind says; throws words when it cannot. */
function read(p: ParamInfo, text: string): unknown {
  const t = text.trim();
  if (p.kind === "inches") {
    try {
      const value = typedSize(t, `${p.name}=`);
      if (typeof value === "number" || /^[\w\s.+\-*/()'"]+$/.test(value)) return value;
      throw new Error();
    } catch (error) {
      if (error instanceof PrecisionRefusal) throw error;
      throw new Error(`${p.label}: "${t}" is not inches. Write 50, 50.5, 50-1/2 or a formula such as width - 2 * leg.`);
    }
  }
  if (p.kind === "count") {
    if (!/^\d+$/.test(t)) throw new Error(`${p.label}: "${t}" is not a whole number.`);
    return Number(t);
  }
  if (p.kind === "text" || p.kind === "choice") return t;
  let v: unknown;
  if (p.kind === "list" || p.kind === "settings") v = typedList(t, p.name);
  else try { v = JSON.parse(t); } catch { v = undefined; }
  if (v === undefined) throw new Error(`${p.label}: that is not readable. Write it as the design file does (JSON), for example [{"w": 12}]. ${LIST_HINT}`);
  return v;
}

/** Compare parsed parameter values without collapsing undefined, null or distinct numbers into the same JSON. */
function sameParamValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const entries = Object.entries(a);
  const other = Object.entries(b);
  return entries.length === other.length && entries.every(([key, value], i) =>
    key === other[i]![0] && sameParamValue(value, other[i]![1]));
}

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
  if (!info) return <p class="hint">Reading the template's settings.</p>;
  const changed = Object.keys(draft);
  const value = (p: ParamInfo) => (p.name in draft ? draft[p.name] : params[p.name]);
  // The default in use: one for every size, or the one for this design's size (or its kind, for the leg tables: sizeBy).
  const sizeKey = (p: ParamInfo) => { const k = p.sizeBy ?? "size"; const v = k in draft ? draft[k] : params[k]; return typeof v === "string" ? v : undefined; };
  const fallback = (p: ParamInfo) => p.default ?? (p.defaultBySize && sizeKey(p) !== undefined ? p.defaultBySize[sizeKey(p)!] : undefined);
  const inUse = (p: ParamInfo) => `${show(p, fallback(p))} (${p.default === undefined && sizeKey(p) ? `${sizeKey(p)} ` : ""}default)`;
  const set = (p: ParamInfo, v: unknown) => {
    const next = { ...draft };
    if (JSON.stringify(v) === JSON.stringify(params[p.name]) || (v === "" && params[p.name] === undefined)) delete next[p.name];
    else next[p.name] = v;
    const had = Object.hasOwn(draft, p.name);
    if (had === Object.hasOwn(next, p.name) && (!had || sameParamValue(draft[p.name], next[p.name]))) return;
    setDraft(next);
  };
  const clearTyped = (name: string) => setTyped((t) => { const n = { ...t }; delete n[name]; return n; });
  const commit = (p: ParamInfo, text: string) => {
    if (typed[p.name] === undefined && text === show(p, value(p))) return;
    try {
      setErrors((x) => ({ ...x, [p.name]: "" }));
      set(p, text.trim() === "" && !p.required ? undefined : read(p, text));
      clearTyped(p.name);
    } catch (e) { setErrors((x) => ({ ...x, [p.name]: (e as Error).message })); }
  };
  // While a version is being saved the settings are held: a change made then would be dropped when the saved version
  // opens (QA review R3).
  return (
    <div class="params">
      <p class="hint">{info.title}: change a setting and the piece is rebuilt at once. Inches take 50, 50.5 or 50-1/2.</p>
      {(refused || bad) && <p class="refusal" role="alert">{bad || refused}</p>}
      <table class="props"><tbody>
        {info.params.map((p) => {
          const v = value(p), id = `param-${p.name}`, was = params[p.name];
          const input = p.kind === "choice" && p.allowed
            ? <select id={id} aria-label={p.label} disabled={saving} value={String(v ?? "")} onChange={(e) => set(p, (e.target as HTMLSelectElement).value || undefined)}>
                {(v === undefined || !p.required) && <option value="">{fallback(p) !== undefined ? `default (${show(p, fallback(p))})` : p.allowed.includes("none") ? "default" : "none"}</option>}
                {p.allowed.map((a) => <option value={a}>{a}</option>)}
              </select>
            : p.kind === "yes/no"
              ? <input id={id} aria-label={p.label} type="checkbox" disabled={saving} checked={v === true} onChange={(e) => set(p, (e.target as HTMLInputElement).checked ? true : undefined)} />
              : <input id={id} aria-label={p.label} disabled={saving} class={p.kind === "list" || p.kind === "settings" || p.kind === "yes/no/list" ? "json" : ""}
                  {...invalidSize(!!errors[p.name])} value={typed[p.name] ?? show(p, v)} placeholder={fallback(p) !== undefined ? inUse(p) : p.required ? "required" : "default"}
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
              <td>{input}{v === undefined && fallback(p) !== undefined && <div class="in-use">{inUse(p)}</div>}{p.name in draft && <div class="was">was {was === undefined ? "the default" : show(p, was)}</div>}</td>
            </tr>
          );
        })}
      </tbody></table>
      <SaveBar count={changed.length + others} held={!!refused || !!bad} onUndo={() => { setTyped({}); setErrors({}); onUndo(); }} onSave={onSave} saving={saving} saveFor={saveFor} first={first}
        form={form} setForm={setForm} />
    </div>
  );
}
