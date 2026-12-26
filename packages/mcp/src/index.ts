// The connector for any AI (MCP server, Phase 6, docs/phase6/mcp-plan.md). Each
// ivaldi command is one tool; a call builds the argument list the command line
// would get and calls the command's own run(), so the connector and the
// command line cannot say different things. stdio only (server.ts): no port,
// no web server, no account; nothing leaves this PC.
//
// price, record, shop and render are internal: they are listed and callable
// only when the server is made with internal: true (started with --internal).
// A tool that is not internal never gives back price output: run() only prices
// for the price command, and the answer is checked for the price command's
// marks before it goes out.
//
// Shop and render take a minute or more, longer than an MCP client waits by
// default. They run on a worker thread (worker.ts, the same run()), and when the
// client asks for progress (a progressToken) the connector sends a beat every
// BEAT_MS while they run, in plain words, so a client that resets its time limit
// on progress keeps waiting. A render takes its turn on the graphics card (one
// Blender at a time on this PC): while it waits, its beats say what it waits
// for, and a beat says when its turn comes. When the client cancels the call or
// goes away, the job is told to stop, and a render ends its Blender and gives
// back its turn, so nothing is left waiting or rendering for nobody.
import path from "node:path";
import { Worker } from "node:worker_threads";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describeTemplates, designFolder, designsFolder, inside, keptFolder, run, type Result } from "@gerarden-cad/cli";
import { description, InputRefusal, inputProblems, TOOLS, type ToolDef } from "./tools.ts";

export { TOOLS, description, inputProblems, type ToolDef } from "./tools.ts";

/** How often a long job (shop, render) sends a progress beat, when the client asks for progress. IVALDI_PROGRESS_MS changes it (the tests use 250). */
export const BEAT_MS = 5000;

export const NAME = "ivaldi-cad";
export const VERSION = "0.1.0";

export interface Options {
  /** Offer the internal tools (price, record, shop, render): Dave's own AI, on this PC. */
  internal?: boolean;
  /** Milliseconds between progress beats; else IVALDI_PROGRESS_MS, else BEAT_MS. */
  beatMs?: number;
}

/** Tells the client how a long job is going: the words, and a number that goes up each beat. */
export type Progress = (message: string, progress: number) => Promise<void> | void;

/** The tools this server offers. */
export function offered(opts: Options = {}): ToolDef[] {
  return TOOLS.filter((t) => opts.internal === true || !t.internal);
}

/**
 * The words your AI reads when it connects. Some apps read only the first 512 letters and some cut at 4,096
 * (packages/mcp/test/ai-words.test.ts), so how to begin and end, and who decides, stand whole in the first two lines; ivaldi_help has the whole guide.
 */
export function instructions(opts: Options = {}): string {
  return [
    "Ivaldi CAD makes parts and furniture in inches. Start with ivaldi_new: from scratch is template blank@1, params {}. "
      + "Each change saves a new file: give it as design in the next call. End with ivaldi_check, ivaldi_parts (weights) and ivaldi_cutlist.",
    "The house checks decide, not you: say a design passes only when ivaldi_check says PASS, and tell the person every FAIL and SKIP as it stands. You can draft a change of a rule with ivaldi_rules; only a person can put one on.",
    "A step's settings go inside params; its shapes (rects, circles, holes, slots) are lists beside params.",
    "",
    "Which tool",
    "  A solid: ivaldi_sketch draws the shape on a plane, then ivaldi_extrude pulls it or ivaldi_revolve turns it. For a hole, sketch a circle on the face, then ivaldi_hole.",
    "  Sheet or a wood panel: ivaldi_plate, with its holes; ivaldi_flange bends an edge. Tube, angle, channel or strap: ivaldi_member.",
    "  Stock goes by its short name, as sheet 11ga, plate 1/4, tube 1x1 16ga or walnut 3/4; one that is not there is refused with some that are.", // CAD: how a stock is typed
    "  A named size: ivaldi_size. A length that takes a formula takes the name in place of the number.",
    `  Furniture: ivaldi_new with a template (${describeTemplates().map((t) => t.id).filter((id) => id !== "blank@1").join(", ")}). Ask ivaldi_templates for the settings of one, by its name: the list of all of them is very long.`,
    "  One tool in full: ivaldi_help with its command, as sketch. Without a command it gives everything, which is very long.",
    "",
    "How it is measured",
    "  Inches, as 12, 12.5 or 12-1/2. X is length, Y is depth from the front, Z is up from the floor at 0.", // CAD: how a size is typed
    "",
    "Answers",
    "  A refusal comes back as an error in plain words, and nothing was written: fix what it names and call again.",
    "  A failed check, or no precedent found, is an answer, not an error.",
    "  Give files as full paths. A relative path is read from the Ivaldi CAD folder.",
    opts.internal
      ? "  This connector is INTERNAL: it has price, record, shop and render. Price answers never go to a customer.\n"
        + `  Shop and render take a minute or more: ask for progress (a progressToken) and they send a beat every ${BEAT_MS / 1000} s saying what they are doing.\n`
        + "  One Blender at a time on this PC: a render waits for any other render to finish first, and its beats say so. Cancelling the call stops it."
      : "  This connector has no price, record, shop or render tools.",
  ].join("\n");
}

/** The settings a plate and a member take: their params is open, so the schema does not list them. */
const SETTINGS: Record<string, string[]> = {
  plate: ["stock", "plane", "at", "w", "h", "r", "finish", "color", "assembly"],
  member: ["stock", "from", "to", "ends", "turn", "finish", "color", "assembly"],
};

/** Where a box an AI guessed wrong goes, said only when it is sure: it reads the command line in the examples, and puts a setting beside params or a list inside it. */
function whereItGoes(tool: ToolDef, given: unknown): string {
  const top = tool.inputSchema.properties ?? {}, set = top.params;
  if (!set || given === null || typeof given !== "object") return "";
  const { action, params: inside, template } = given as { action?: unknown; params?: unknown; template?: unknown };
  if (action === "remove" || action === "list") return ""; // these take no settings
  const furniture = ["new", "set"].includes(tool.command) ? describeTemplates().filter((t) => template === undefined || t.id === template) : [];
  const setting = (k: string) => (furniture.length ? furniture.some((t) => t.params.some((p) => p.name === k)) : (SETTINGS[tool.command] ?? Object.keys(set.properties ?? {})).includes(k));
  const beside = (k: string) => (k === "param" ? undefined : [k, `${k}s`, `${k}es`].find((n) => n !== "params" && ["array", "object"].includes(top[n]?.type ?? "")));
  const out: string[] = [];
  const give = (k: string, from: string) => {
    const n = beside(k)!, rows = top[n]!.items?.properties;
    out.push(`Give ${n} beside params, ${from}${rows ? `as a list of { ${Object.keys(rows).join(", ")} }` : 'as { "Block": "aluminum" }'}.`);
    if (rows && action === "change") {
      out.push(tool.command === "sketch" ? "On a change the lists you give take the place of every shape in the sketch, so give each one that is to stay."
        : `On a change it takes the place of the whole list of ${n} that is there, so give each one that is to stay.`);
    }
  };
  if (inside === undefined && tool.inputSchema.required?.includes("params")) {
    out.push(`Give params as { setting: value }${furniture.length === 1 && !furniture[0]!.params.some((p) => p.required) ? ", or {} for none" : ""}.`);
  }
  for (const k of Object.keys(given)) {
    if (k in top) continue;
    if (beside(k)) give(k, `not ${k}, `);
    else if (setting(k)) out.push(`Put ${k} inside params.`);
  }
  if (inside && typeof inside === "object") for (const k of Object.keys(inside)) if (!setting(k) && beside(k)) give(k, "not inside it, ");
  return out.map((x) => `${x} `).join("");
}

/**
 * Why a call may not write where it would, or "" when it may. An AI's design goes in the designs folder only: a person at a
 * terminal has more room (packages/cli allowedOut), but one wrong file elsewhere can stop the rules or the library.
 */
function wrongPlace(tool: ToolDef, given: Record<string, unknown>): string {
  const out = given.out as string | undefined;
  if (!tool.inputSchema.properties?.out || given.action === "list") return "";
  if (tool.internal) {
    const kept = out && keptFolder(out);
    return kept ? `Nothing was made: "${out}" is in "${kept}", a folder Ivaldi keeps for itself. Give out another folder, or leave it out.` : "";
  }
  const design = given.design as string | undefined;
  const folder = out || design ? path.dirname(path.resolve((out || design)!)) : designFolder({ customer: String(given.customer).trim(), job: String(given.job).trim() });
  if (inside(folder, designsFolder())) return "";
  return `Nothing was written: through this connector a ${tool.command === "save" ? "file" : "design"} goes only in "${designsFolder()}", and ${out ? `"${out}" is` : design ? `"${design}", which its next version would stand beside, is` : `"${folder}" leads`} outside it. `
    + `Give out as a ${tool.command === "save" ? ".step, .stl or .dxf" : ".json"} file in there${out && inside(design ? path.dirname(path.resolve(design)) : designsFolder(), designsFolder()) ? ", or leave it out for the usual place" : ""}.`;
}

/** Marks only the price command's answer carries. */
const PRICED = (r: Result) => "priced" in r.json || "internal" in r.json || /INTERNAL: never send to a customer/i.test(r.text);

/** One tool call: check the inputs, run the command, and give back its words and JSON. A long job sends beats to progress while it runs, and stops when signal does. */
export async function callTool(name: string, input: unknown, opts: Options = {}, progress?: Progress, signal?: AbortSignal): Promise<CallToolResult> {
  const refusal = (text: string): CallToolResult => ({
    isError: true, content: [{ type: "text", text }], structuredContent: { ok: false, command: name.replace(/^ivaldi_/, ""), refusal: text },
  });
  const tool = offered(opts).find((t) => t.name === name);
  if (!tool) {
    const internal = TOOLS.some((t) => t.name === name);
    return refusal(internal
      ? `${name} is internal and this connector is not: it is offered only when the connector is started with --internal.`
      : `"${name}" is not an Ivaldi CAD tool. Tools: ${offered(opts).map((t) => t.name).join(", ")}.`);
  }
  const given = input ?? {};
  const problems = inputProblems(tool.inputSchema, given, "");
  if (problems.length) return refusal(`${problems.join(" ")} ${whereItGoes(tool, given)}See ivaldi_help with command "${tool.command}".`);
  const wrong = wrongPlace(tool, given as Record<string, unknown>);
  if (wrong) return refusal(wrong);
  let argv: string[];
  try { argv = tool.argv(given as Record<string, unknown>); } catch (err) {
    if (err instanceof InputRefusal) return refusal(err.message);
    throw err;
  }
  const r = LONG.has(tool.command)
    ? await long(argv, doing(tool, given as Record<string, unknown>), progress, beatEvery(opts), signal)
    : await run(argv);
  if (!tool.internal && PRICED(r)) {
    return refusal(`Withheld: this answer from ${name} had money in it, and only the internal price tool may give money. Tell Dave.`);
  }
  return {
    ...(r.json.ok === false ? { isError: true } : {}),
    content: [{ type: "text", text: r.text }],
    structuredContent: r.json,
    _meta: { "ivaldi/exit": r.exit },
  };
}

/** The MCP server, not yet connected to a transport. */
export function createServer(opts: Options = {}): Server {
  // The low-level Server takes the plan's JSON Schemas as they are (McpServer wants zod).
  const server = new Server({ name: NAME, version: VERSION }, { capabilities: { tools: {} }, instructions: instructions(opts) });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: offered(opts).map((t) => ({
      name: t.name,
      title: `ivaldi ${t.command}${t.internal ? " (internal)" : ""}`,
      description: description(t),
      inputSchema: t.inputSchema as { type: "object"; [k: string]: unknown },
      // Every version is a new file and none is written over, so an app need not stop a person at each step. The inside tools say nothing.
      annotations: { readOnlyHint: READ_ONLY.has(t.command), openWorldHint: false, ...(t.internal ? {} : { destructiveHint: false }) },
      _meta: { "anthropic/maxResultSizeChars": LONGEST },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (req, extra) => {
    const token = req.params._meta?.progressToken;
    const progress: Progress | undefined = token === undefined ? undefined
      : (message, n) => extra.sendNotification({ method: "notifications/progress", params: { progressToken: token, progress: n, message } });
    // extra.signal: the client cancelled the call, or the connection closed.
    return callTool(req.params.name, req.params.arguments, opts, progress, extra.signal);
  });
  return server;
}

/** Letters in the longest answer. An app that looks for this puts one over 50,000 in a file its AI may not open; the lists of every template and every command are 57,000 and 54,000. */
const LONGEST = 100_000;

/** Commands that write nothing. */
const READ_ONLY = new Set(["help", "templates", "precedents", "check", "cutlist", "parts", "compare", "history", "price"]);

// ---- long jobs: a worker thread, and progress beats while it runs

/** Commands that run a minute or more. */
const LONG = new Set(["shop", "render"]);

function beatEvery(opts: Options): number {
  const env = Number(process.env.IVALDI_PROGRESS_MS);
  return opts.beatMs ?? (Number.isInteger(env) && env > 0 ? env : BEAT_MS);
}

/** What a long job is doing, in plain words, for its beats. */
function doing(tool: ToolDef, input: Record<string, unknown>): string {
  if (tool.command === "render") {
    const view = input.view === undefined || input.view === "all" ? "all four views (iso-left, front, iso-right, back)" : `the ${String(input.view)} view`;
    return `Rendering ${view} of ${path.basename(String(input.design))} in Blender`;
  }
  const n = Array.isArray(input.pieces) ? input.pieces.length : 0;
  return `Making the shop files for ${n} piece${n === 1 ? "" : "s"} (laser files, saw list, cut lists, STEP and GLB, drawings)`;
}

/** What the worker tells the connector as a long job runs (worker.ts). */
type Told = { result: Result } | { wait: string; view: string } | { start: string };

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/**
 * Runs a long job on a worker thread. When the client asked for progress it
 * sends a beat at once and then every few seconds, in plain words: what the job
 * is doing and for how long, or, while a render waits for another to finish,
 * what it is waiting for, and then that its turn came.
 */
async function long(argv: string[], what: string, progress: Progress | undefined, every: number, signal?: AbortSignal): Promise<Result> {
  const t0 = Date.now();
  let n = 0;
  let waiting: { note: string; since: number } | undefined;
  const secs = (from: number) => Math.round((Date.now() - from) / 1000);
  const beat = (said?: string) => {
    if (!progress) return;
    n += 1;
    const now = said ?? (waiting ? `${lower(waiting.note)} Waited ${secs(waiting.since)} s so far` : n === 1 ? "started" : `${secs(t0)} s so far`);
    // A beat that cannot be sent (the client has gone) must not stop the job.
    Promise.resolve().then(() => progress(`${what}: ${now}.`, n)).catch(() => {});
  };
  const told = (m: Told) => {
    if ("wait" in m) {
      waiting = { note: m.wait, since: waiting?.since ?? Date.now() };
      beat();
    } else if ("start" in m && waiting) {
      const s = secs(waiting.since);
      waiting = undefined;
      beat(`its turn came after ${s} s of waiting: Blender has started`);
    }
  };
  beat();
  const timer = progress ? setInterval(() => beat(), every) : undefined;
  try { return await runInWorker(argv, told, signal); } finally { clearInterval(timer); }
}

/**
 * The command's own run(), on a worker thread; anything it prints goes to
 * standard error, never into the protocol. When signal goes (the client
 * cancelled the call or has gone) the worker is told to stop: a render ends its
 * Blender and gives back its turn, and the job answers that it was stopped.
 */
function runInWorker(argv: string[], told: (m: Told) => void, signal?: AbortSignal): Promise<Result> {
  const command = argv[0] ?? "";
  const failed = (msg: string): Result => ({ exit: 1, json: { ok: false, command, error: msg }, text: `Something went wrong (not a refusal, so tell Dave): ${msg}` });
  return new Promise((resolve) => {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { workerData: { argv }, stdout: true, stderr: true });
    w.stdout.pipe(process.stderr, { end: false });
    w.stderr.pipe(process.stderr, { end: false });
    // The SDK gives a cancel its reason in words; a closed connection has none.
    const stop = () => w.postMessage({ stop: typeof signal?.reason === "string" ? "the client cancelled the call" : "the client has gone" });
    signal?.addEventListener("abort", stop, { once: true });
    if (signal?.aborted) stop();
    let answered = false;
    const done = (r: Result) => {
      if (answered) return;
      answered = true;
      signal?.removeEventListener("abort", stop);
      resolve(r);
    };
    w.on("message", (m: Told) => { if ("result" in m) done(m.result); else told(m); });
    w.once("error", (err: unknown) => done(failed(err instanceof Error ? err.message : String(err))));
    w.once("exit", (code) => done(failed(`the ${command} worker stopped (exit ${code}) without an answer`)));
  });
}
