// Builds the roadmap page from PLAN.md (goal, stages, milestones, lanes, order), docs/steps/ (one small file per step) and
// docs/errors/ (one file per kind of error others already fixed) and docs/fusion-parity.md (the Fusion jobs). The page is never committed: two pull requests would clash on it.
// node tools/roadmap.mjs --out <folder>  build the page there, as index.html with its fonts; open pull requests and test results are read with gh
// node tools/roadmap.mjs --ready         print the ready steps of each lane and the progress of each milestone
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NO_LIGATURES } from "./fonts.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const FONTS = path.join(ROOT, "tools", "fonts");
const REPO = "ivaldi-cad/ivaldi-cad";
export const STATES = ["done", "in progress", "to do", "needs Dave", "parked", "aspirational", "cut"];
const FIELDS = { State: "state", Parent: "parent", Added: "added", "When done": "gives", Proof: "proof", Size: "size", "Waits for": "waits", Lane: "lane", Files: "files", Builds: "builds", Checks: "checks", From: "from" };
const EXTRA = { Finished: "finished", "Test heavy": "heavy", Hard: "hard" };

/** One step file. Throws, naming the file and line, on anything it cannot read. */
export function readStep(name, text) {
  const step = { jobs: [], open: [] };
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    const bad = (why) => { throw new Error(`docs/steps/${name}.md line ${i + 1}: ${why}`); };
    let m;
    if (i === 0) {
      if (!(m = line.match(/^# (\S+) (.+)/))) bad("the first line is # <number> <title>");
      if (m[1] !== name) bad(`the title says ${m[1]}, the file says ${name}`);
      step.n = m[1]; step.name = m[2];
    }
    else if (!line.trim() || line === "- **Jobs:**") continue;
    else if ((m = line.match(/^ {2}- \[([ x])\] (.+)/))) step.jobs.push({ done: m[1] === "x", text: m[2] });
    else if ((m = line.match(/^- \*\*Open question:\*\* (.+)/))) step.open.push(m[1]);
    else if ((m = line.match(/^- \*\*([^*]+):\*\* (.+)/)) && (FIELDS[m[1]] ?? EXTRA[m[1]])) {
      const f = FIELDS[m[1]] ?? EXTRA[m[1]];
      if (f in step) bad(`says ${m[1]} twice`);
      step[f] = f === "waits" ? (m[2] === "nothing" ? [] : m[2].split(/, (?=[\dA-Z][\w.+]*(?:,|:|$))/)) : m[2];
    } else bad(`cannot read "${line}"`);
  }
  return step;
}

/** The whole tree: { goal, start, rules, stages, lanes, lost }. files is { "2.8b": text }. lost holds steps whose parent is unknown. */
export function readPlan(text, files) {
  const plan = { goal: "", start: [], rules: [], stages: [], lanes: [], lost: [] };
  let stage, milestone, list, part = "";
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    const bad = (why) => { throw new Error(`PLAN.md line ${i + 1}: ${why}`); };
    let m;
    if (/^# Reference/.test(line)) break;
    if ((m = line.match(/^## Stage: (.+)/))) { plan.stages.push(stage = { name: m[1], goal: "", must: [], gate: [], notes: [], milestones: [] }); milestone = undefined; part = "tree"; }
    else if ((m = line.match(/^## (.+)/))) part = m[1];
    else if ((m = line.match(/^### Milestone (\S+): (.+)/))) { if (!stage) bad("a milestone outside a stage"); stage.milestones.push(milestone = { n: m[1], name: m[2], goal: "", gate: [], notes: [], order: [], steps: [] }); }
    else if (part === "Goal" && line.trim()) plan.goal = line;
    else if (part === "How to start a step" && (m = line.match(/^\d+\. (.+)/))) plan.start.push(m[1]);
    else if (part === "Rules for every step" && (m = line.match(/^- (.+)/))) plan.rules.push(m[1]);
    else if (part === "Lanes" && (m = line.match(/^\| (\w+) \| ([^|]+) \| ([^|]+) \|$/)) && m[1] !== "Lane") plan.lanes.push({ name: m[1], steps: m[2].split(",").map((s) => s.trim()), who: m[3].trim() });
    else if (part === "tree" && line.trim()) {
      const at = milestone ?? stage;
      if (milestone && (m = line.match(/^\*\*Steps:\*\* (.+)/))) milestone.order = m[1].split(", ");
      else if ((m = line.match(/^\*\*Goal:\*\* (.+)/))) at.goal = m[1];
      else if (!milestone && (m = line.match(/^\*\*Must have:\*\* ([^:]+): (.+)/))) stage.must.push({ name: m[1], steps: m[2].split(", ") });
      else if (line === "**Exit gate:**") list = at.gate;
      else if (line === "**Notes:**") list = at.notes;
      else if ((m = line.match(/^- (?:\[[ x]\] )?(.+)/)) && list) list.push(m[1]);
      else bad(`cannot read "${line}"`);
    }
  }
  const steps = Object.fromEntries(Object.entries(files).map(([n, t]) => [n, readStep(n, t)]));
  const miles = Object.fromEntries(plan.stages.flatMap((s) => s.milestones).map((m) => [m.n, m]));
  for (const s of Object.values(steps)) {
    // Where the lead placed it; until then, with the step it was found under.
    let at = Object.values(miles).find((m) => m.order.includes(s.n));
    s.placed = !!at;
    for (let up = s.parent, seen = new Set(); !at && up && !seen.has(up); up = steps[up]?.parent) { seen.add(up); at = miles[up]; }
    if (at) at.steps.push(s); else plan.lost.push(s);
  }
  // The lead's order; a step a builder just added comes last until the lead places it.
  const by = (m) => (a, b) => (a.placed ? m.order.indexOf(a.n) : 1e6) - (b.placed ? m.order.indexOf(b.n) : 1e6) || a.n.localeCompare(b.n, "en", { numeric: true });
  for (const m of Object.values(miles)) m.steps.sort(by(m));
  return plan;
}

export const readFiles = (dir) => !fs.existsSync(dir) ? {} : Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => [f.slice(0, -3), fs.readFileSync(path.join(dir, f), "utf8")]));

export const stepsOf = (plan) => plan.stages.flatMap((s) => s.milestones.flatMap((m) => m.steps));

/** What a step is right now: an open pull request makes it in progress; else a "to do" step is ready, waiting, or needs Dave. The page uses this same function. */
export function now(step, byNumber) {
  if (step.pr && ["to do", "needs Dave"].includes(step.state)) return "in progress";
  if (step.state !== "to do") return step.state;
  const open = step.waits.filter((w) => w.includes(":") || byNumber[w].state !== "done");
  if (!open.length) return "ready";
  return open.every((w) => w.startsWith("Dave:")) ? "needs Dave" : "waiting";
}

/** Marks each step an open pull request names in its title, "(step 2.8b)" or "(steps 2.8b, 2.8c)". Returns the titles that name no real step. */
export function markOpen(plan, prs) {
  const by = Object.fromEntries(stepsOf(plan).map((s) => [s.n, s])), stray = [];
  for (const p of prs) {
    const names = p.title.match(/\(steps? ([^)]+)\)/)?.[1].split(/, | and /) ?? [];
    if (!names.length || names.some((n) => !by[n])) stray.push(`${p.number} ${p.title}`);
    for (const n of names) if (by[n]) by[n].pr = { number: p.number, url: p.url, draft: p.isDraft };
  }
  return stray;
}

/** Done, total (cut and aspirational steps left out) and added in the last 7 days. day is today as YYYY-MM-DD. The page uses this same function. */
export function progress(steps, day) {
  const week = new Date(Date.parse(day) - 6 * 864e5).toISOString().slice(0, 10), live = steps.filter((s) => s.state !== "cut" && s.state !== "aspirational");
  return { done: live.filter((s) => s.state === "done").length, total: live.length, added: steps.filter((s) => s.state !== "aspirational" && s.added >= week).length, finished: steps.filter((s) => s.finished >= week).length };
}

/** The jobs in docs/fusion-parity.md, counted by the stage of the step that brings each. Throws on a row that names no real step. */
export function countJobs(text, plan) {
  const count = { today: 0, ...Object.fromEntries(plan.stages.map((s) => [s.name, 0])), parked: 0, aspirational: 0, "not needed": 0 };
  const at = Object.fromEntries(plan.stages.flatMap((s) => s.milestones.flatMap((m) => m.steps.map((t) => [t.n, { ...t, stage: s.name }]))));
  for (const [, job, where] of text.replaceAll("\r\n", "\n").matchAll(/^\| (.+?) \| .+ \| (.+?) \|$/gm)) {
    if (job === "Job" || job === "---") continue;
    if (where === "today") count.today++;
    else if (/^not needed: \S/.test(where)) count["not needed"]++;
    else if (!at[where] || at[where].state === "cut") throw new Error(`docs/fusion-parity.md: "${job}" waits for ${where}, which is not a step`);
    else count[["parked", "aspirational"].includes(at[where].state) ? at[where].state : at[where].stage]++;
  }
  return count;
}

const ERROR = { Weight: "weight", Seen: "seen", Links: "links", Tools: "tools", Test: "test", From: "from" };
export const RESULTS = ["fail", "no test yet", "pass", "tool not built yet", "gap Dave accepted", "not known"];

/** The kinds of error in docs/errors/, worst first. Throws, naming the file, on anything it cannot read. A state typed by hand is one of those. */
export function readErrors(files, plan) {
  const steps = Object.fromEntries(stepsOf(plan).map((s) => [s.n, s]));
  return Object.entries(files).map(([name, text]) => {
    const bad = (why) => { throw new Error(`docs/errors/${name}.md: ${why}`); };
    const [head, ...rest] = text.split(/\r?\n/), m = head.match(/^# (E\d+) (.+)/), e = {};
    if (m?.[1] !== name) bad(`the first line is # ${name} <what goes wrong>`);
    e.n = m[1]; e.name = m[2];
    for (const line of rest) {
      if (!line.trim()) continue;
      const f = line.match(/^- \*\*([^*]+):\*\* (.+)/);
      if (f?.[1] === "Accepted") { if (!/^Dave, \d{4}-\d\d-\d\d: \S/.test(f[2])) bad("Accepted says Dave, the day and why"); e.accepted = f[2]; }
      else if (f && ERROR[f[1]] && !(ERROR[f[1]] in e)) e[ERROR[f[1]]] = f[2];
      else bad(`cannot read "${line}"`);
    }
    for (const [word, f] of Object.entries(ERROR)) if (!e[f]) bad(`no ${word}`);
    if (!/^[123]\b/.test(e.weight)) bad("Weight starts with 1, 2 or 3");
    e.tools = e.tools.split(",").map((t) => t.trim());
    for (const t of e.tools) if (t !== "today" && t !== "all" && !steps[t]) bad(`${t} is not a step`);
    return e;
  }).sort((a, b) => a.weight[0] - b.weight[0] || a.n.localeCompare(b.n, "en", { numeric: true }));
}

/** What a test run's log says about each kind: { E07: "pass" }. A test names its kinds first in its title: "E07: ..." or "E07, E09: ...". One that did not pass is enough to fail its kind. */
export function readResults(log) {
  const out = {};
  for (const [, mark, names] of log.matchAll(/^.*?([✔✖﹣]) (E\d+(?:, E\d+)*): /gm)) for (const n of names.split(", ")) if (out[n] !== "fail") out[n] = mark === "✔" ? "pass" : "fail";
  return out;
}

/**
 * What the run that tested main's commit says: the merge run when the run on main left the tests to it (tools/changed.mjs),
 * else the run on main. null, not known, when neither holds a test run (tools/test.mjs ends each with RESULT).
 */
export function mainResults(id, log) {
  let text = id ? log(id) : "";
  const merged = text.match(/every test passed on this commit in merge run (\d+)/)?.[1];
  if (merged) text = log(merged);
  return /RESULT passed \d/.test(text) ? readResults(text) : null;
}

/** The state of one kind. main and pulls come from readResults: the last full run on main, and the runs of open pull requests that name the kind. A test only a pull request has can show a fail, never a pass. main is null when GitHub could not be read. */
export function stateOf(e, steps, main, pulls = {}) {
  if (pulls[e.n] === "fail" || main?.[e.n] === "fail") return "fail";
  if (main?.[e.n] === "pass") return "pass";
  if (e.accepted) return "gap Dave accepted";
  if (!e.tools.some((t) => t === "today" || t === "all" || steps[t].state === "done")) return "tool not built yet";
  return main ? "no test yet" : "not known";
}

/** A tool is not done while a kind of error it could have has no test here and Dave has not accepted the gap. titles is the text of every test file. Steps finished before the list began (24 Dec 2026) are caught up in step 2.18. */
export const untested = (plan, errors, titles) => stepsOf(plan).filter((s) => s.finished > "2026-12-24").flatMap((s) => errors
  .filter((e) => e.tools.includes(s.n) && !e.accepted && !new RegExp(`["'\`](?:E\\d+, )*${e.n}(?:, E\\d+)*: `).test(titles)).map((e) => `${s.n} is done, but no test proves it is free of ${e.n}: ${e.name}`));

const pathsOf = (step) => [...(step.files ?? "").matchAll(/`([^`]+)`/g)].map((m) => m[1].replace(/\/$/, ""));
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d ?? "") && !Number.isNaN(Date.parse(d));

/** Everything wrong with the tree, in words. */
export function problems(plan) {
  const steps = [...stepsOf(plan), ...plan.lost], by = Object.fromEntries(steps.map((s) => [s.n, s]));
  const miles = plan.stages.flatMap((s) => s.milestones), out = plan.lost.map((s) => `${s.n}: its parent ${s.parent ?? "(none)"} leads to no milestone`);
  for (const s of steps) if (s.parent && !by[s.parent] && !miles.some((m) => m.n === s.parent)) out.push(`${s.n}: its parent ${s.parent} is not a step or a milestone`);
  for (const x of [...plan.stages, ...plan.stages.flatMap((s) => s.milestones)]) if (!x.goal || !x.gate.length) out.push(`${x.name}: no goal or no exit gate`);
  const order = miles.flatMap((m) => m.order), must = plan.stages.flatMap((s) => s.must.flatMap((x) => x.steps));
  for (const [i, n] of must.entries()) if (!by[n] || must.indexOf(n) !== i) out.push(`a must have lists ${n}, which is ${by[n] ? "listed twice" : "not a step"}`);
  for (const n of order) if (!by[n]) out.push(`PLAN.md lists ${n}, which has no file in docs/steps`);
  for (const n of new Set(order.filter((n, i) => order.indexOf(n) !== i))) out.push(`PLAN.md lists ${n} twice`);
  for (const s of steps) {
    for (const [word, f] of Object.entries(FIELDS)) if (!(f in s)) out.push(`${s.n}: no ${word}`);
    if (!STATES.includes(s.state)) out.push(`${s.n}: "${s.state}" is not a state`);
    if (!isDay(s.added)) out.push(`${s.n}: Added is not a day like 2026-12-24`);
    if (s.state === "done" ? !isDay(s.finished) : s.finished) out.push(`${s.n}: Finished is a day when it is done, and is left out until then`);
    if (s.heavy && s.heavy !== "do while public") out.push(`${s.n}: Test heavy says "do while public" or is left out`);
    if (s.state === "done" && s.jobs.some((j) => !j.done)) out.push(`${s.n}: done, with a job still open`);
    for (const w of s.waits ?? []) if (!w.includes(":") && !by[w]) out.push(`${s.n} waits for ${w}, which is not a step`);
    for (const w of s.waits ?? []) if (by[w]?.state === "aspirational" && s.state !== "aspirational") out.push(`${s.n} waits for ${w}, which is aspirational and never holds anything up`);
    if (s.state === "in progress") for (const w of s.waits ?? []) if (by[w] && by[w].state !== "done") out.push(`${s.n} is in progress but ${w} is not done`);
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
  // Up to and including the first beta every open step the lead has placed has a place in a lane.
  const early = [...plan.stages[0].milestones, plan.stages[1].milestones[0]].flatMap((m) => m.steps);
  for (const s of early) if (s.placed && !["done", "cut", "parked"].includes(s.state) && !listed.has(s.n)) out.push(`${s.n} is in no lane`);
  return out;
}

/** Two live steps in different lanes that own the same file. */
export function clashes(plan) {
  const out = [], live = stepsOf(plan).filter((s) => s.state === "in progress" || (s.pr && s.state !== "done"));
  for (const a of live) for (const b of live) if (a.n < b.n && a.lane !== b.lane)
    for (const p of pathsOf(a)) for (const q of pathsOf(b)) if (p === q || p.startsWith(`${q}/`) || q.startsWith(`${p}/`)) out.push(`${a.n} and ${b.n} are both in progress and both own ${p.length > q.length ? p : q}`);
  return out;
}

const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
/** The page. built is { at: when, prs: true if GitHub was read, run: the link of the test run the states come from }. */
export function pageOf(plan, jobs, built, errors = []) {
  const rows = [];
  for (const s of plan.stages) {
    rows.push({ stage: s.name, goal: s.goal, must: s.must, gate: s.gate });
    for (const m of s.milestones) {
      rows.push({ milestone: m.n, name: m.name, goal: m.goal, gate: m.gate, notes: m.notes });
      rows.push(...m.steps);
    }
  }
  return fs.readFileSync(path.join(import.meta.dirname, "roadmap-page.html"), "utf8")
    .replace("/*NO_LIGATURES*/", () => NO_LIGATURES)
    .replace("/*FUNCTIONS*/", () => `${now}\n${progress}`)
    .replace("/*ABOUT*/", () => json({ goal: plan.goal, start: plan.start, rules: plan.rules, jobs, built }))
    .replace("/*ERRORS*/", () => errors.map(json).join(",\n"))
    .replace("/*LANES*/", () => plan.lanes.map(json).join(",\n"))
    .replace("/*ROWS*/", () => rows.map(json).join(",\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [flag, dir] = process.argv.slice(2);
  if (flag !== "--ready" && !(flag === "--out" && dir)) { console.error("Usage: node tools/roadmap.mjs --out <folder> | --ready"); process.exit(2); }
  const plan = readPlan(fs.readFileSync(path.join(ROOT, "PLAN.md"), "utf8"), readFiles(path.join(ROOT, "docs", "steps"))), wrong = problems(plan);
  if (wrong.length) { console.error(wrong.join("\n")); process.exit(1); }
  const jobs = countJobs(fs.readFileSync(path.join(ROOT, "docs", "fusion-parity.md"), "utf8"), plan);
  const errors = readErrors(readFiles(path.join(ROOT, "docs", "errors")), plan);
  let prs = true, run = null, main = null, pulls = {};
  const gh = (...args) => execFileSync("gh", [...args, "--repo", REPO], { encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 2 ** 20, stdio: ["ignore", "pipe", "pipe"] });
  const lastRun = (...args) => JSON.parse(gh("run", "list", "--workflow", "test.yml", "--status", "completed", "--limit", "10", "--json", "databaseId,conclusion,url", ...args)).find((r) => r.conclusion === "success" || r.conclusion === "failure");
  try {
    const open = JSON.parse(gh("pr", "list", "--state", "open", "--limit", "200", "--json", "number,title,url,isDraft,headRefName"));
    for (const t of markOpen(plan, open)) console.error(`Open pull request names no step in its title: ${t}`);
    if (errors.length) {
      for (const p of open.filter((p) => /\bE\d+\b/.test(p.title))) {
        const r = lastRun("--branch", p.headRefName);
        if (r) for (const [n, v] of Object.entries(readResults(gh("run", "view", String(r.databaseId), "--log")))) if (v === "fail") pulls[n] = v;
      }
      run = lastRun("--branch", "main", "--event", "push");
      main = mainResults(run?.databaseId, (id) => gh("run", "view", String(id), "--log"));
    }
  } catch (e) { prs = false; console.error(`GitHub could not be read, so the page says so: ${String(e.stderr || e.message).trim().split("\n")[0]}`); }
  for (const c of clashes(plan)) console.error(c);
  const steps = stepsOf(plan), by = Object.fromEntries(steps.map((s) => [s.n, s])), day = new Date().toLocaleDateString("sv-SE");
  for (const e of errors) {
    e.now = stateOf(e, by, main, pulls);
    // A run that failed may have stopped before this test: its absence proves nothing.
    if (e.now === "no test yet" && run?.conclusion !== "success") e.now = "not known";
  }
  for (const s of steps) if (!s.placed) console.error(`${s.n} is new and not placed: add it to its milestone and a lane in PLAN.md`);
  if (flag === "--ready") {
    for (const l of plan.lanes) {
      const say = (st) => l.steps.filter((n) => now(by[n], by) === st).join(", ") || "none";
      console.log(`${l.name}: in progress ${say("in progress")}; ready ${say("ready")}; needs Dave ${say("needs Dave")}`);
    }
    for (const s of plan.stages) {
      const count = {}, all = progress(s.milestones.flatMap((m) => m.steps), day);
      for (const m of s.milestones) for (const t of m.steps) { const k = now(t, by); count[k] = (count[k] ?? 0) + 1; }
      console.log(`${s.name}: ${all.done} of ${all.total} done, ${all.added} added this week (${Object.entries(count).map(([k, v]) => `${v} ${k}`).join(", ")})`);
      for (const m of s.milestones) { const p = progress(m.steps, day); console.log(`  ${m.n} ${m.name}: ${p.done} of ${p.total} done, ${p.added} added this week`); }
    }
    console.log(`Known errors: ${errors.length} kinds, ${RESULTS.map((r) => `${errors.filter((e) => e.now === r).length} ${r}`).join(", ")}`);
    console.log(`Fusion jobs: ${Object.entries(jobs).map(([k, v]) => `${v} ${k}`).join(", ")}`);
  } else {
    fs.mkdirSync(path.join(dir, "fonts"), { recursive: true });
    for (const f of fs.readdirSync(FONTS)) if (f.endsWith(".ttf")) fs.copyFileSync(path.join(FONTS, f), path.join(dir, "fonts", f));
    // Written beside and then renamed, so a person who loads the page meanwhile never gets half of it.
    fs.writeFileSync(path.join(dir, "index.html.new"), pageOf(plan, jobs, { at: new Date().toISOString(), prs, run: run?.url }, errors));
    fs.renameSync(path.join(dir, "index.html.new"), path.join(dir, "index.html"));
    console.log(`${path.join(dir, "index.html")}: ${steps.length} steps`);
  }
}
