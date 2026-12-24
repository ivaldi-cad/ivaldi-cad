// Open and save (step S3): the designs this computer has, a file from anywhere on it, and what is not saved yet.
import { useState } from "preact/hooks";
import type { Ctx } from "../state.tsx";
import type { Screen } from "./screen.ts";
import { pressTool, tool } from "./tools.ts";

export function Files({ c, s }: { c: Ctx; s: Screen }) {
  const [find, setFind] = useState("");
  const list = c.designs.map((d, i) => ({ name: d.name, i, broken: "cannotOpen" in d })).filter((d) => d.name.toLowerCase().includes(find.trim().toLowerCase()));
  return <>
    <p>{c.changes ? `${c.changes} change${c.changes === 1 ? "" : "s"} not saved. This browser keeps ${c.changes === 1 ? "it" : "them"} until you save.` : c.designs[c.pick]?.saved ? "Saved." : "This one is not saved as a job yet."}</p>
    <div class="btns">
      <button onClick={() => s.go("old", { tab: "params" })}>Save, in the old screen</button>
      <button onClick={() => pressTool(tool("new"), c, s)}>New, in the old screen</button>
      <label class="btn">Open a file<input type="file" accept=".json,application/json" onChange={(e) => { const i = e.currentTarget; void c.openFile(i.files?.[0]); i.value = ""; }} /></label>
    </div>
    <label class="fld">Find a design<input value={find} onInput={(e) => setFind(e.currentTarget.value)} /></label>
    <ul class="rules">{list.map((d) => (
      <li class={d.i === c.pick ? "line on" : "line"}><button class="show" disabled={d.broken || c.saving} aria-current={d.i === c.pick ? "true" : undefined} onClick={() => { if (d.i !== c.pick && c.mayLeave()) c.setPick(d.i); }}><b>{d.name}</b></button>{d.broken && <span class="st fail">Cannot open</span>}</li>))}</ul>
    {!list.length && <p class="fine">{c.listed ? "No design by that name." : "Reading the designs."}</p>}
  </>;
}
