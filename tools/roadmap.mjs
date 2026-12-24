// Reads the tree in PLAN.md and the Fusion jobs in docs/fusion-parity.md, and writes docs/roadmap.html from them, so they cannot disagree.
// node tools/roadmap.mjs          write the page
// node tools/roadmap.mjs --check  fail if the page is not what PLAN.md makes
// node tools/roadmap.mjs --ready  print the ready steps of each lane and what waits for Dave
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NO_LIGATURES } from "./fonts.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const PLAN = path.join(ROOT, "PLAN.md"), JOBS = path.join(ROOT, "docs", "fusion-parity.md"), PAGE = path.join(ROOT, "docs", "roadmap.html");
export const STATES = ["done", "in progress", "to do", "needs Dave", "parked", "cut"];
const FIELDS = { State: "state", "When done": "gives", Proof: "proof", Size: "size", "Waits for": "waits", Lane: "lane", Files: "files", Builds: "builds", Checks: "checks", From: "from" };

/** PLAN.md as { goal, start, rules, stages, lanes }. Throws, naming the line, on anything it cannot read. */
export function readPlan(text) {
  const plan = { goal: "", start: [], rules: [], stages: [], lanes: [] };
  let stage, milestone, step, list, part = "";
  for (const [i, line] of text.split("\n").entries()) {
    const bad = (why) => { throw new Error(`PLAN.md line ${i + 1}: ${why}`); };
    let m;
    if (/^# Reference/.test(line)) break;
    if ((m = line.match(/^## Stage: (.+)/))) { plan.stages.push(stage = { name: m[1], goal: "", gate: [], notes: [], milestones: [] }); milestone = step = undefined; part = "tree"; }
    else if ((m = line.match(/^## (.+)/))) { part = m[1]; }
    else if ((m = line.match(/^### Milestone (\S+): (.+)/))) { if (!stage) bad("a milestone outside a stage"); stage.milestones.push(milestone = { n: m[1], name: m[2], goal: "", gate: [], notes: [], steps: [] }); step = undefined; }
    else if ((m = line.match(/^#### (\S+) (.+)/))) { if (!milestone) bad("a step outside a milestone"); milestone.steps.push(step = { n: m[1], name: m[2], jobs: [], open: [] }); }
    else if (part === "Goal" && line.trim()) plan.goal = line;
    else if (part === "How to start a step" && (m = line.match(/^\d+\. (.+)/))) plan.start.push(m[1]);
    else if (part === "Rules for every step" && (m = line.match(/^- (.+)/))) plan.rules.push(m[1]);
    else if (part === "Lanes" && (m = line.match(/^\| (\w+) \| ([^|]+) \| ([^|]+) \|$/)) && m[1] !== "Lane") plan.lanes.push({ name: m[1], steps: m[2].split(",").map((s) => s.trim()), who: m[3].trim() });
    else if (part === "tree" && line.trim()) {
      const at = milestone ?? stage;
      if (step) {
        if ((m = line.match(/^ {2}- \[([ x])\] (.+)/))) step.jobs.push({ done: m[1] === "x", text: m[2] });
        else if ((m = line.match(/^- \*\*Open question:\*\* (.+)/))) step.open.push(m[1]);
        else if (line === "- **Jobs:**") continue;
        else if ((m = line.match(/^- \*\*([^*]+):\*\* (.+)/)) && FIELDS[m[1]]) {
          const f = FIELDS[m[1]];
          if (f in step) bad(`step ${step.n} says ${m[1]} twice`);
          step[f] = f === "waits" ? (m[2] === "nothing" ? [] : m[2].split(/, (?=[\dA-Z][\w.+]*(?:,|:|$))/)) : m[2];
        } else bad(`step ${step.n}: cannot read "${line}"`);
      }
      else if ((m = line.match(/^\*\*Goal:\*\* (.+)/))) at.goal = m[1];
      else if (line === "**Exit gate:**") list = at.gate;
      else if (line === "**Notes:**") list = at.notes;
      else if ((m = line.match(/^- (?:\[[ x]\] )?(.+)/))) list.push(m[1]);
      else bad(`cannot read "${line}"`);
    }
  }
  return plan;
}

export const stepsOf = (plan) => plan.stages.flatMap((s) => s.milestones.flatMap((m) => m.steps));

/** What a step is right now: a "to do" step is ready, waiting, or needs Dave. The page uses this same function. */
export function now(step, byNumber) {
  if (step.state !== "to do") return step.state;
  const open = step.waits.filter((w) => w.includes(":") || byNumber[w].state !== "done");
  if (!open.length) return "ready";
  return open.every((w) => w.startsWith("Dave:")) ? "needs Dave" : "waiting";
}

/** The jobs in docs/fusion-parity.md, counted by the stage of the step that brings each. Throws on a row that names no real step. */
export function countJobs(text, plan) {
  const count = { today: 0, ...Object.fromEntries(plan.stages.map((s) => [s.name, 0])), parked: 0, "not needed": 0 };
  const at = Object.fromEntries(plan.stages.flatMap((s) => s.milestones.flatMap((m) => m.steps.map((t) => [t.n, { ...t, stage: s.name }]))));
  for (const [, job, where] of text.matchAll(/^\| (.+?) \| .+ \| (.+?) \|$/gm)) {
    if (job === "Job" || job === "---") continue;
    if (where === "today") count.today++;
    else if (/^not needed: \S/.test(where)) count["not needed"]++;
    else if (!at[where] || at[where].state === "cut") throw new Error(`docs/fusion-parity.md: "${job}" waits for ${where}, which is not a step`);
    else count[at[where].state === "parked" ? "parked" : at[where].stage]++;
  }
  return count;
}

const pathsOf = (step) => [...(step.files ?? "").matchAll(/`([^`]+)`/g)].map((m) => m[1].replace(/\/$/, ""));

/** Everything wrong with the tree, in words. */
export function problems(plan) {
  const out = [], steps = stepsOf(plan), by = Object.fromEntries(steps.map((s) => [s.n, s]));
  if (steps.length !== Object.keys(by).length) out.push("two steps have the same number");
  for (const x of [...plan.stages, ...plan.stages.flatMap((s) => s.milestones)]) if (!x.goal || !x.gate.length) out.push(`${x.name}: no goal or no exit gate`);
  for (const s of steps) {
    for (const [word, f] of Object.entries(FIELDS)) if (!(f in s)) out.push(`${s.n}: no ${word}`);
    if (!STATES.includes(s.state)) out.push(`${s.n}: "${s.state}" is not a state`);
    if (s.state === "done" && s.jobs.some((j) => !j.done)) out.push(`${s.n}: done, with a job still open`);
    for (const w of s.waits ?? []) if (!w.includes(":") && !by[w]) out.push(`${s.n} waits for ${w}, which is not a step`);
    if (s.state === "in progress") for (const w of s.waits) if (by[w] && by[w].state !== "done") out.push(`${s.n} is in progress but ${w} is not done`);
  }
  if (out.length) return out;
  const seen = {};
  const walk = (n, trail) => {
    if (trail.includes(n)) { out.push(`steps wait for each other: ${[...trail, n].join(", ")}`); return; }
    if (seen[n]) return;
    for (const w of by[n].waits) if (by[w]) walk(w, [...trail, n]);
    seen[n] = true;
  };
  for (const s of steps) walk(s.n, []);
  for (const l of plan.lanes) for (const [i, n] of l.steps.entries()) {
    if (!by[n]) { out.push(`lane ${l.name} lists ${n}, which is not a step`); continue; }
    if (by[n].lane !== l.name) out.push(`${n} says lane ${by[n].lane}, but is listed under ${l.name}`);
    for (const w of by[n].waits) if (l.steps.indexOf(w) > i) out.push(`lane ${l.name}: ${n} comes before ${w}, which it waits for`);
  }
  const listed = new Set(plan.lanes.flatMap((l) => l.steps));
  // Up to and including the first beta every open step has a place in a lane.
  const early = [...plan.stages[0].milestones, plan.stages[1].milestones[0]].flatMap((m) => m.steps);
  for (const s of early) if (!["done", "cut", "parked"].includes(s.state) && !listed.has(s.n)) out.push(`${s.n} is in no lane`);
  const live = steps.filter((s) => s.state === "in progress");
  for (const a of live) for (const b of live) if (a.n < b.n && a.lane !== b.lane)
    for (const p of pathsOf(a)) for (const q of pathsOf(b)) if (p === q || p.startsWith(`${q}/`) || q.startsWith(`${p}/`)) out.push(`${a.n} and ${b.n} are both in progress and both own ${p.length > q.length ? p : q}`);
  return out;
}

/** One step a line, so two pull requests that finish different steps merge without a clash. */
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
export function pageOf(plan, jobs) {
  const rows = [];
  for (const s of plan.stages) {
    rows.push({ stage: s.name, goal: s.goal, gate: s.gate });
    for (const m of s.milestones) {
      rows.push({ milestone: m.n, name: m.name, goal: m.goal, gate: m.gate, notes: m.notes });
      rows.push(...m.steps);
    }
  }
  return fs.readFileSync(path.join(import.meta.dirname, "roadmap-page.html"), "utf8")
    .replace("/*NO_LIGATURES*/", () => NO_LIGATURES)
    .replace("/*NOW*/", () => now.toString())
    .replace("/*ABOUT*/", () => json({ goal: plan.goal, start: plan.start, rules: plan.rules, jobs }))
    .replace("/*LANES*/", () => plan.lanes.map(json).join(",\n"))
    .replace("/*ROWS*/", () => rows.map(json).join(",\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plan = readPlan(fs.readFileSync(PLAN, "utf8")), wrong = problems(plan);
  if (wrong.length) { console.error(wrong.join("\n")); process.exit(1); }
  const steps = stepsOf(plan), by = Object.fromEntries(steps.map((s) => [s.n, s])), jobs = countJobs(fs.readFileSync(JOBS, "utf8"), plan), page = pageOf(plan, jobs);
  if (process.argv.includes("--check")) {
    if (fs.readFileSync(PAGE, "utf8") !== page) { console.error("docs/roadmap.html is not what PLAN.md makes. Run: node tools/roadmap.mjs"); process.exit(1); }
  } else if (process.argv.includes("--ready")) {
    for (const l of plan.lanes) {
      const say = (st) => l.steps.filter((n) => now(by[n], by) === st).join(", ") || "none";
      console.log(`${l.name}: in progress ${say("in progress")}; ready ${say("ready")}; needs Dave ${say("needs Dave")}`);
    }
    for (const s of plan.stages) {
      const count = {};
      for (const m of s.milestones) for (const t of m.steps) { const k = now(t, by); count[k] = (count[k] ?? 0) + 1; }
      console.log(`${s.name}: ${Object.values(count).reduce((a, b) => a + b, 0)} steps, ${Object.entries(count).map(([k, v]) => `${v} ${k}`).join(", ")}`);
    }
    console.log(`Fusion jobs: ${Object.entries(jobs).map(([k, v]) => `${v} ${k}`).join(", ")}`);
  } else { fs.writeFileSync(PAGE, page); console.log(`docs/roadmap.html: ${steps.length} steps`); }
}
