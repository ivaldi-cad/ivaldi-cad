// The bed pilot's local endpoint (PLAN.md, P2): what a bed website's own server asks the engine. It answers this
// computer only, keeps nothing, and writes nothing.
//   GET  /api/beds      what can be set
//   POST /api/bed       { bed, settings }: the preview model, finished size and weight, or a refusal
//   POST /api/bed/shop  the same with our key: the design file, cut list and check result
// The first two can reach a customer, so they never repeat the engine's own words: every sentence is written here.
import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  bedPicket, bedPlatform, buildDesign, cutList, FINISH_WORDS, fraction, intentOf, Refusal, SCHEMA, stock, weight, worldBox, type Design, type Part,
} from "@gerarden-cad/core";
import { failed, isSolid, runChecks, type Check } from "@gerarden-cad/geom";
import { perRules } from "@gerarden-cad/core/rules/active";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { rulesOn } from "@gerarden-cad/core/rules/store";
import { bedPreview } from "./bed-preview.ts";
import { dataDir } from "./journal.ts";

type Params = Record<string, unknown>;
interface Choice { value: string; label: string; engine: string }
interface Pick { setting: string; param: string; label: string; choices: Choice[]; default?: string }
/** low and high: why a value under or over the range is refused. roomy: the end of the range that leaves the others most room, if one does. */
interface Amount { setting: string; param: string; label: string; unit: "inches" | "count"; low: string; high: string; roomy?: "least" | "most" }
interface Bed { bed: string; label: string; about: string; template: string; defaults: (size: bedPicket.Size) => object; picks: Pick[]; amounts: Amount[] }

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const size: Pick = {
  setting: "size", param: "size", label: "Mattress size",
  choices: Object.entries(bedPicket.SIZES).map(([value, s]) => ({ value, label: s.mattress.replace(/ \d.*$/, ""), engine: value })),
};
const FINISH_VALUES: Record<string, string> = { "gold-satin": "gold", "black-matte": "black", "raw-permalac": "clear" };
const finish: Pick = {
  setting: "finish", param: "finish", label: "Steel finish",
  choices: bedPicket.FINISHES.map((f) => ({ value: FINISH_VALUES[f] ?? f, label: capital(FINISH_WORDS[f].replace("Gerarden ", "")), engine: f })), // CAD: takes our name off a colour
};
const noThickness = (s: string) => s.replace(/ [\d/]+$/, "");
const wood: Pick = {
  setting: "wood", param: "panel_wood", label: "Panel wood", default: "walnut",
  choices: bedPlatform.PANEL_WOODS.map((w) => ({ value: noThickness(w).replace(" ", "-"), label: noThickness(stock(w).label), engine: w })),
};
const pattern: Pick = {
  setting: "pattern", param: "grain", label: "Panel pattern", default: "chevron",
  choices: bedPlatform.GRAINS.map((g) => ({ value: g, label: capital(g), engine: g })),
};
const heights = (filling: string): Amount[] => (["headboard", "footboard"] as const).map((b) => ({
  setting: `${b}_height`, param: b === "headboard" ? "head_h" : "foot_h", label: `${capital(b)} height`, unit: "inches",
  low: `That leaves no room for its ${filling}.`, high: `That is taller than we can make a ${b}.`, roomy: "most",
}));
const under: Amount = {
  setting: "space_under_bed", param: "rail_z", label: "Clear space under the bed", unit: "inches",
  low: "That puts the frame too close to the floor.", high: "That leaves no room for the headboard and footboard above it.", roomy: "least",
};
const slats: Amount = { setting: "slats", param: "slats", label: "Number of slats", unit: "count", low: "The mattress needs at least that many.", high: "That many do not fit along the bed." };
const BEDS: Bed[] = [
  {
    bed: "picket", label: "Picket bed", about: "An all steel bed with upright bars in the headboard and footboard.", template: bedPicket.ID, defaults: bedPicket.defaults,
    picks: [size, finish],
    amounts: [...heights("bars"), under, { setting: "bars", param: "pickets", label: "Number of bars", unit: "count", low: "Each board needs at least that many.", high: "That many do not fit across the bed." }, slats],
  },
  {
    bed: "platform", label: "Platform bed", about: "A steel bed with wood panels in the headboard and footboard.", template: bedPlatform.ID, defaults: bedPlatform.defaults,
    picks: [size, finish, pattern, wood],
    amounts: [...heights("panel"), under, { setting: "panel_start", param: "head_mid_z", label: "Height of the rail under the headboard panel", unit: "inches", low: "It has to sit above the side rails.", high: "That leaves no room for the headboard panel above it." }, slats],
  },
];
const STEP = { inches: 1 / 16, count: 1 }; // CAD: sizes are read to a sixteenth
const r4 = (x: number) => Math.round(x * 1e4) / 1e4; // CAD: rounding, as the commands give it

// ---- asking the engine

const design = (b: Bed, params: Params): Design => ({
  schema: SCHEMA, customer: "Bed website", job: "Request", item: b.label, version: "v1", qty: 1, template: b.template, params, overrides: [],
});
type Checker = typeof runChecks;

function build(b: Bed, p: Params): Part[] | undefined {
  try { return buildDesign(design(b, p)).parts; } catch (e) { if (e instanceof Refusal) return undefined; throw e; }
}
/** The bed and its checks if it builds and every check passes; a skipped check is a failed one. */
function passes(b: Bed, p: Params, check: Checker): { parts: Part[]; checks: Check[] } | undefined {
  const parts = build(b, p);
  if (!parts) return undefined;
  const checks = check(parts, intentOf(design(b, p)));
  return failed(checks).length ? undefined : { parts, checks };
}

/** The value nearest the one asked for that works, found between it and values that may work (each setting has one unbroken range). */
function nearest(p: Params, s: Amount, known: number[], works: (p: Params) => boolean): number | undefined {
  if (works(p)) return p[s.param] as number;
  const step = STEP[s.unit], asked = Math.max(-1000, Math.min(1000, p[s.param] as number)) / step; // CAD: far past any bed
  const ok = (i: number) => works({ ...p, [s.param]: i * step });
  const found = ok(Math.round(asked)) ? [Math.round(asked)] : known.map((k) => k / step).filter(ok).map((good) => {
    let bad = good > asked ? Math.floor(asked) : Math.ceil(asked);
    while (Math.abs(good - bad) > 1) { const mid = Math.trunc((good + bad) / 2); if (ok(mid)) good = mid; else bad = mid; }
    return good;
  });
  const best = found.sort((a, c) => Math.abs(a - asked) - Math.abs(c - asked))[0];
  return best === undefined ? undefined : best * step;
}

interface Range { default: number; least: number; most: number }
type Ranges = Map<Bed, Record<string, Record<string, Range>>>;
/** Each amount's range on each size, with the other settings as they come: read from the engine, so it cannot drift from it. */
function readRanges(): Ranges {
  return new Map(BEDS.map((b) => [b, Object.fromEntries(b.amounts.map((s) => [s.setting, Object.fromEntries(size.choices.map((c) => {
    const p: Params = { ...b.defaults(c.engine as bedPicket.Size), finish: finish.choices[0]!.engine };
    const d = p[s.param] as number;
    const end = (far: number) => nearest({ ...p, [s.param]: far }, s, [d], (q) => !!build(b, q)) ?? d;
    return [c.value, { default: d, least: end(-1000), most: end(1000) }]; // CAD: far past any bed
  }))]))]));
}

interface Change { s: Amount; asked: number; nearest: number }
/** The fewest settings to change so a refused bed passes, each moved the least it can with the others as they will be. Proved before it is offered. */
function repair(b: Bed, p: Params, ranges: Ranges, check: Checker): Change[] {
  // The build alone is quick; the checks are asked at every step only when it is a check that refused.
  // shortcut: that slow way can take seconds, worth speeding up if a bed that builds ever fails a check (none does today).
  const builds = !!build(b, p);
  const works = (q: Params) => (builds ? !!passes(b, q, check) : !!build(b, q));
  const range = (s: Amount) => ranges.get(b)![s.setting]![p.size as string]!;
  const moved = b.amounts.filter((s) => p[s.param] !== range(s).default);
  const groups = Array.from({ length: 1 << moved.length }, (_, bits) => moved.filter((_s, i) => bits & (1 << i)));
  for (let count = 1; count <= moved.length; count++) {
    const found = groups.filter((g) => g.length === count).flatMap((group) => {
      // Can this group alone mend it? Tried as the bed comes, then out of the others' way.
      const at = (value: (s: Amount) => number): Params => ({ ...p, ...Object.fromEntries(group.map((s) => [s.param, value(s)])) });
      const q = [at((s) => range(s).default), ...(["default", "least", "most"] as const).map((end) => at((s) => range(s)[s.roomy ?? end]))].find(works);
      if (!q) return [];
      // Moving one closer to what was asked can give another room, so go round until none moves.
      for (let still = false; !still;) {
        still = true;
        for (const s of group) {
          const v = nearest({ ...q, [s.param]: p[s.param] }, s, [q[s.param] as number], works);
          if (v !== undefined && v !== q[s.param]) { q[s.param] = v; still = false; }
        }
      }
      const changes = group.map((s): Change => ({ s, asked: p[s.param] as number, nearest: q[s.param] as number })).filter((c) => c.nearest !== c.asked);
      return [{ q, changes, far: changes.reduce((n, c) => n + Math.abs(c.asked - c.nearest), 0) }];
    }).sort((x, y) => x.far - y.far)[0];
    if (found) return passes(b, found.q, check) ? found.changes : [];
  }
  return [];
}

// ---- the answers

/** An answer that is not a bed: the status and the words, and what else a page can use. */
class Said extends Error {
  status: number; more: object;
  constructor(status: number, words: string, more: object = {}) { super(words); this.status = status; this.more = more; }
}
const BAD = 400, NO_KEY = 401, NOT_LOCAL = 403, NOT_FOUND = 404, WRONG_WAY = 405, TOO_SLOW = 408, TOO_BIG = 413, NOT_JSON = 415, HOUSE_RULES = 422, FAULT = 500; // CAD: HTTP status
const isObject = (o: unknown): o is Record<string, unknown> => typeof o === "object" && o !== null && !Array.isArray(o);

function menu(ranges: Ranges): object {
  return {
    ok: true, units: "inches",
    note: "Each range holds while the other settings are as they come. Asking for a bed is the last word: a refusal names the nearest value that works.",
    beds: BEDS.map((b) => ({
      bed: b.bed, label: b.label, about: b.about,
      settings: [
        ...b.picks.map(({ setting, label, choices, default: d }) => ({
          setting, label, ...(d ? { default: d } : { must_choose: true }), choices: choices.map(({ value, label }) => ({ value, label })),
        })),
        ...b.amounts.map((s) => ({ setting: s.setting, label: s.label, unit: s.unit, step: STEP[s.unit], by_size: ranges.get(b)![s.setting] })),
      ],
    })),
  };
}

/** The request's bed and its settings as the engine takes them, every one checked here. */
function read(o: unknown): { b: Bed; p: Params } {
  const b = isObject(o) ? BEDS.find((x) => x.bed === o.bed) : undefined;
  if (!b) throw new Said(BAD, `Say which bed: ${BEDS.map((x) => x.bed).join(" or ")}.`, { choices: BEDS.map((x) => x.bed) });
  const given = (o as { settings?: unknown }).settings ?? {};
  if (!isObject(given)) throw new Said(BAD, "The settings must be a list of names and values.");
  const known = [...b.picks, ...b.amounts].map((s) => s.setting);
  for (const k of Object.keys(given)) if (!known.includes(k)) throw new Said(BAD, `The ${b.label.toLowerCase()} does not have one of those settings.`, { choices: known });
  const p: Params = {};
  for (const s of b.picks) {
    const v = Object.hasOwn(given, s.setting) ? given[s.setting] : s.default;
    const c = s.choices.find((x) => x.value === v);
    if (!c) throw new Said(BAD, `Pick one for ${s.label.toLowerCase()}: ${s.choices.map((x) => x.label).join(", ")}.`, { setting: s.setting, choices: s.choices.map((x) => x.value) });
    p[s.param] = c.engine;
  }
  const defaults = b.defaults(p.size as bedPicket.Size) as Params;
  for (const s of b.amounts) {
    const v = Object.hasOwn(given, s.setting) ? given[s.setting] : defaults[s.param];
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Said(BAD, `${s.label} must be a number${s.unit === "inches" ? " of inches" : ""}.`, { setting: s.setting });
    if (s.unit === "count" && !Number.isInteger(v)) throw new Said(BAD, `${s.label} must be a whole number.`, { setting: s.setting });
    p[s.param] = v;
  }
  return { b, p };
}

/** The bed asked for, built and passing every check, or the refusal in a customer's words. */
function make(o: unknown, ranges: Ranges, check: Checker): { b: Bed; p: Params; parts: Part[]; checks: Check[] } {
  const { b, p } = read(o);
  const made = passes(b, p, check);
  if (made) return { b, p, ...made };
  const byCheck = !!build(b, p);
  const changes = repair(b, p, ranges, check);
  const say = (s: Amount, v: number) => (s.unit === "inches" ? `${fraction(v)}"` : String(v));
  const words = changes.map(({ s, asked, nearest }) => {
    const why = byCheck ? "A bed made that way does not pass our own checks." : nearest > asked ? s.low : s.high;
    return `${s.label}: ${why} The nearest that works is ${say(s, nearest)}.`;
  });
  throw new Said(HOUSE_RULES, words.length ? words.join(" ") : "We cannot offer this bed: it does not pass our own checks.", {
    change: changes.map(({ s, nearest }) => ({ setting: s.setting, label: s.label, nearest })),
  });
}

function customerBed(o: unknown, ranges: Ranges, check: Checker): object {
  const { b, p, parts } = make(o, ranges, check);
  const boxes = parts.filter(isSolid).map((x) => worldBox(x));
  const [width, length, height] = [0, 2, 4].map((i) => r4(Math.max(...boxes.map((x) => x[i + 1]!)) - Math.min(...boxes.map((x) => x[i]!)))) as [number, number, number]; // CAD: box index
  return {
    ok: true, bed: b.bed, size: p.size, finish: finish.choices.find((c) => c.engine === p.finish)!.value,
    units: "inches", width, length, height, size_text: `${fraction(width)}" wide, ${fraction(length)}" long, ${fraction(height)}" tall`,
    weight_lb: r4(parts.reduce((n, x) => n + weight(x), 0)), weight_covers: "The steel and the wood. The mattress and small hardware are not counted.",
    model_type: "model/gltf-binary, base64", model: Buffer.from(bedPreview(parts)).toString("base64"),
  };
}

function shopBed(o: unknown, ranges: Ranges, check: Checker): object {
  const { b, p, parts, checks } = make(o, ranges, check);
  return { ok: true, design: design(b, p), cut_list: cutList(parts), checks };
}

// ---- the server

const MAX_BYTES = 16 << 10; // CAD: request size
const READ_MS = 5000; // CAD: milliseconds to read a request of a few hundred bytes
const LOCAL = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

async function body(req: http.IncomingMessage, readMs: number): Promise<unknown> {
  if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new Said(NOT_JSON, "Send the bed as JSON.");
  const got: Buffer[] = [];
  let n = 0, late: NodeJS.Timeout | undefined;
  await new Promise<void>((ok, no) => {
    late = setTimeout(() => (n > MAX_BYTES ? ok() : no(new Said(TOO_SLOW, "That took too long to arrive."))), readMs);
    req.on("data", (c: Buffer) => { n += c.length; if (n <= MAX_BYTES) got.push(c); }); // the rest is read and dropped, so the answer arrives
    req.on("end", ok).on("error", no);
  }).finally(() => clearTimeout(late));
  if (n > MAX_BYTES) throw new Said(TOO_BIG, "That is too big to be a bed.");
  try { return JSON.parse(Buffer.concat(got).toString("utf8")); } catch { throw new Said(BAD, "That cannot be read: it is not JSON."); }
}

/** key: ours, for the shop's answer; with none set that answer is always refused. check: the house checks (a test plants a failing one). readMs: how long a request may take to arrive. */
export function start(port: number, o: { key?: string | undefined; check?: Checker; readMs?: number } = {}): Promise<http.Server> {
  const key = o.key ?? process.env.IVALDI_BEDS_KEY ?? "", check = o.check ?? runChecks, readMs = o.readMs ?? READ_MS;
  // Worked out once for each set of rules, so a shop's own rules never meet another set's limits (step AI3).
  const ranges = perRules(readRanges), first = perRules(() => menu(ranges()));

  /** One request, one set of rules, from its start to its end. A set that cannot be read stops it: never another shop's bed. */
  const answer = async (req: http.IncomingMessage) => withRules(rulesOn(dataDir()), () => answerOne(req));
  const answerOne = async (req: http.IncomingMessage): Promise<object> => {
    const { host = "", origin } = req.headers;
    if (!LOCAL.test(host) || (origin !== undefined && !(origin.startsWith("http://") && LOCAL.test(origin.slice("http://".length))))) throw new Said(NOT_LOCAL, "This answers only programs on this computer.");
    const at = (req.url ?? "").split("?")[0]!;
    const want = { "/api/beds": "GET", "/api/bed": "POST", "/api/bed/shop": "POST" }[at];
    if (!want) throw new Said(NOT_FOUND, "There is nothing at that address.");
    if (req.method !== want) throw new Said(WRONG_WAY, `Ask that address with ${want}.`);
    if (at === "/api/beds") return first();
    if (at === "/api/bed") return customerBed(await body(req, readMs), ranges(), check);
    if (!key || !same(req.headers.authorization ?? "", `Bearer ${key}`)) throw new Said(NO_KEY, "That answer needs our key.");
    return shopBed(await body(req, readMs), ranges(), check);
  };
  const s = http.createServer((req, res) => {
    const send = (status: number, out: object) => {
      if (res.destroyed) return;
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(JSON.stringify(out));
      if (req.complete) return;
      // Answered before all of it came: the rest is dropped for a while so the answer is read, then the line is cut.
      req.resume();
      const cut = setTimeout(() => req.destroy(), readMs);
      req.on("close", () => clearTimeout(cut));
    };
    answer(req).then((out) => send(200, out), (e: unknown) => { // CAD: HTTP status
      if (e instanceof Said) return send(e.status, { ok: false, refusal: e.message, ...e.more });
      if (req.destroyed && !req.complete) return; // the asker went away part way through
      console.error(`Ivaldi CAD beds: a request failed: ${(e as Error)?.stack ?? String(e)}`);
      send(FAULT, { ok: false, refusal: "Something went wrong working out that bed. Try again." });
    }).catch((e: unknown) => { console.error(`Ivaldi CAD beds: an answer could not be sent: ${String(e)}`); res.destroy(); });
  });
  s.on("clientError", (err, socket) => { if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n"); else socket.destroy(err); }); // CAD: HTTP status
  // One bed of each kind and size before the first customer, so that customer does not wait for the engine to warm up.
  withRules(rulesOn(dataDir()), () => { first(); for (const b of BEDS) for (const c of size.choices) { const p = passes(b, { ...b.defaults(c.engine as bedPicket.Size), finish: finish.choices[0]!.engine }, check); if (p) bedPreview(p.parts); } });
  return new Promise((ok, no) => {
    s.once("error", no);
    s.listen(port, "127.0.0.1", () => { s.off("error", no); s.on("error", (e) => console.error(`Ivaldi CAD beds: ${e.message}`)); ok(s); });
  });
}

if (process.argv[1] === import.meta.filename) {
  const port = Number(process.env.IVALDI_BEDS_PORT || 5179); // CAD: port
  await start(port);
  console.log(`Ivaldi CAD beds: http://127.0.0.1:${port} (this computer only${process.env.IVALDI_BEDS_KEY ? "" : "; no IVALDI_BEDS_KEY, so the shop's answer is off"})`);
}
