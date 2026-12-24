// The pilot's local endpoint (PLAN.md, P2 and P7): what a furniture website's own server asks the engine. It answers this
// computer only, keeps nothing, and writes nothing. The kinds of furniture and their words are in kinds.ts.
//   GET  /api/pieces      what can be set, for every kind
//   POST /api/piece       { piece, settings }: the preview model, finished size and weight, or a refusal
//   POST /api/piece/shop  the same with our key: the design file, cut list and check result
//   /api/beds, /api/bed, /api/bed/shop: the beds alone as the bed website has them, byte for byte (beds-bytes.test.ts)
// The menu and the model's answer can reach a customer, so they never repeat the engine's own words.
import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { buildDesign, cutList, decimal, EPS, fraction, intentOf, Refusal, SCHEMA, weight, worldBox, type Design, type Part } from "@gerarden-cad/core";
import { failed, isSolid, runChecks, type Check } from "@gerarden-cad/geom";
import { bedPreview } from "./bed-preview.ts";
import { KINDS, type Amount, type Choice, type Kind, type Params, type Pick } from "./kinds.ts";

/** An address and the kinds it answers. own: the model stands on its own origin and the answers say what they came from. */
interface Door { one: string; many: string; kinds: Kind[]; own: boolean }
interface Route { want: "GET" | "POST"; d: Door; say: (req: http.IncomingMessage) => Promise<object> }
const doors = (kinds: Kind[]): Door[] => [
  { one: "bed", many: "beds", kinds: kinds.filter((k) => k.noun === "bed"), own: false },
  { one: "piece", many: "pieces", kinds, own: true },
];
const STEP = { inches: 1 / 16, count: 1 }; // CAD: sizes are read to a sixteenth
const r4 = (x: number) => Math.round(x * 1e4) / 1e4; // CAD: rounding, as the commands give it
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A size in words at the new addresses, never rounded: the fraction when it is one to 1/64, else its decimal to four places. */
export function inWords(inches: number): string {
  const n = Math.round(inches * 64); // CAD: sixty-fourths of an inch
  if (Math.abs(inches - n / 64) > EPS) return decimal(inches); // CAD: sixty-fourths of an inch
  let top = n % 64, under = 64; // CAD: sixty-fourths of an inch
  while (top && top % 2 === 0) { top /= 2; under /= 2; }
  const whole = Math.floor(n / 64); // CAD: sixty-fourths of an inch
  return top === 0 ? String(whole) : `${whole ? `${whole}-` : ""}${top}/${under}`;
}

// ---- asking the engine

const design = (k: Kind, p: Params): Design => ({
  schema: SCHEMA, customer: `${capital(k.noun)} website`, job: "Request", item: k.label, version: "v1", qty: 1, template: k.template, params: { ...p, ...k.fixed?.(p) }, overrides: [],
});
type Checker = typeof runChecks;

function build(k: Kind, p: Params): Part[] | undefined {
  try { return buildDesign(design(k, p)).parts; } catch (e) { if (e instanceof Refusal) return undefined; throw e; }
}
/** The piece and its checks if it builds and every check passes; a skipped check is a failed one. */
function passes(k: Kind, p: Params, check: Checker): { parts: Part[]; checks: Check[] } | undefined {
  const parts = build(k, p);
  if (!parts) return undefined;
  const checks = check(parts, intentOf(design(k, p)));
  return failed(checks).length ? undefined : { parts, checks };
}

/** The value nearest the one asked for that works, found between it and values that may work (each setting has one unbroken range). */
function nearest(p: Params, s: Amount, known: number[], works: (p: Params) => boolean): number | undefined {
  if (works(p)) return p[s.param] as number;
  const step = STEP[s.unit], asked = Math.max(-1000, Math.min(1000, p[s.param] as number)) / step; // CAD: far past any piece
  const ok = (i: number) => works({ ...p, [s.param]: i * step });
  const found = ok(Math.round(asked)) ? [Math.round(asked)] : known.map((k) => k / step).filter(ok).map((good) => {
    let bad = good > asked ? Math.floor(asked) : Math.ceil(asked);
    while (Math.abs(good - bad) > 1) { const mid = Math.trunc((good + bad) / 2); if (ok(mid)) good = mid; else bad = mid; }
    return good;
  });
  const best = found.sort((a, c) => Math.abs(a - asked) - Math.abs(c - asked))[0];
  return best === undefined ? undefined : best * step;
}

const take = (p: Params, s: Pick, c: Choice) => { p[s.param] = c.engine; Object.assign(p, c.with); };
const valueOf = (s: Pick, p: Params) => s.choices().find((c) => c.engine === p[s.param])!.value;
const byPick = (k: Kind) => k.picks.find((s) => s.setting === k.by);
/** The values that each have ranges of their own: a bed's sizes; one, with no name, for a kind without. */
const byValues = (k: Kind) => byPick(k)?.choices().map((c) => c.value) ?? [""];
/** The kind as it comes: each pick its usual choice or its first, and each amount as it starts. */
function asItComes(k: Kind, by: string): Params {
  const p: Params = {};
  for (const s of k.picks) take(p, s, s.choices().find((c) => c.value === (s.setting === k.by ? by : s.default)) ?? s.choices()[0]!);
  const start = k.start(p) as Params;
  for (const s of k.amounts) p[s.param] = start[s.param];
  return p;
}

interface Range { default: number; least: number; most: number }
type Ranges = Map<Kind, Record<string, Record<string, Range>>>;
/** Each amount's range, with the other settings as they come: read from the engine, so it cannot drift from it. */
function readRanges(kinds: Kind[]): Ranges {
  return new Map(kinds.map((k) => [k, Object.fromEntries(k.amounts.map((s) => [s.setting, Object.fromEntries(byValues(k).map((by) => {
    const p = asItComes(k, by);
    const d = p[s.param] as number;
    const end = (far: number) => nearest({ ...p, [s.param]: far }, s, [d], (q) => !!build(k, q)) ?? d;
    return [by, { default: d, least: end(-1000), most: end(1000) }]; // CAD: far past any piece
  }))]))]));
}

interface Change { s: Amount; asked: number; nearest: number }
/** The fewest settings to change so a refused piece passes, each moved the least it can with the others as they will be. Proved before it is offered. */
function repair(k: Kind, p: Params, ranges: Ranges, check: Checker): Change[] {
  // The build alone is quick; the checks are asked at every step only when it is a check that refused.
  // shortcut: that slow way can take seconds, worth speeding up if a piece that builds ever fails a check (none does today).
  const builds = !!build(k, p);
  const works = (q: Params) => (builds ? !!passes(k, q, check) : !!build(k, q));
  const pick = byPick(k), by = pick ? valueOf(pick, p) : "";
  const range = (s: Amount) => ranges.get(k)![s.setting]![by]!;
  const moved = k.amounts.filter((s) => p[s.param] !== range(s).default);
  const groups = Array.from({ length: 1 << moved.length }, (_, bits) => moved.filter((_s, i) => bits & (1 << i)));
  for (let count = 1; count <= moved.length; count++) {
    const found = groups.filter((g) => g.length === count).flatMap((group) => {
      // Can this group alone mend it? Tried as the piece comes, then out of the others' way.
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
    if (found) return passes(k, found.q, check) ? found.changes : [];
  }
  return [];
}

// ---- the answers

/** An answer that is not a piece: the status and the words, and what else a page can use. */
class Said extends Error {
  status: number; more: object;
  constructor(status: number, words: string, more: object = {}) { super(words); this.status = status; this.more = more; }
}
const BAD = 400, NO_KEY = 401, NOT_LOCAL = 403, NOT_FOUND = 404, WRONG_WAY = 405, TOO_SLOW = 408, TOO_BIG = 413, NOT_JSON = 415, HOUSE_RULES = 422, LONG_HEADERS = 431, FAULT = 500; // CAD: HTTP status
const isObject = (o: unknown): o is Record<string, unknown> => typeof o === "object" && o !== null && !Array.isArray(o);

function menu(d: Door, ranges: Ranges): object {
  return {
    ok: true, units: "inches",
    note: `Each range holds while the other settings are as they come. Asking for a ${d.one} is the last word: a refusal names the nearest value that works.`,
    [d.many]: d.kinds.map((k) => ({
      [d.one]: k.name, label: k.label, about: k.about,
      settings: [
        ...k.picks.map(({ setting, label, choices, default: usual }) => ({
          setting, label, ...(usual ? { default: usual } : { must_choose: true }), choices: choices().map(({ value, label }) => ({ value, label })),
        })),
        ...k.amounts.map((s) => {
          const range = ranges.get(k)![s.setting]!;
          return { setting: s.setting, label: s.label, unit: s.unit, step: STEP[s.unit], ...(k.by ? { [`by_${k.by}`]: range } : { range: range[""] }) };
        }),
      ],
    })),
  };
}

/** The request's kind and its settings as the engine takes them, every one checked here. */
function read(d: Door, o: unknown): { k: Kind; p: Params } {
  const k = isObject(o) ? d.kinds.find((x) => x.name === o[d.one]) : undefined;
  if (!k) throw new Said(BAD, `Say which ${d.one}: ${d.kinds.map((x) => x.name).join(" or ")}.`, { choices: d.kinds.map((x) => x.name) });
  if (Object.keys(o as object).some((name) => name !== d.one && name !== "settings")) throw new Said(BAD, `Send only the ${d.one} and its settings.`);
  const given = (o as { settings?: unknown }).settings ?? {};
  if (!isObject(given)) throw new Said(BAD, "The settings must be a list of names and values.");
  const known = [...k.picks, ...k.amounts].map((s) => s.setting);
  for (const name of Object.keys(given)) if (!known.includes(name)) throw new Said(BAD, `The ${k.label.toLowerCase()} does not have one of those settings.`, { choices: known });
  const p: Params = {};
  for (const s of k.picks) {
    const v = Object.hasOwn(given, s.setting) ? given[s.setting] : s.default;
    const choices = s.choices();
    const c = choices.find((x) => x.value === v);
    if (!c) throw new Said(BAD, `Pick one for ${s.label.toLowerCase()}: ${choices.map((x) => x.label).join(", ")}.`, { setting: s.setting, choices: choices.map((x) => x.value) });
    take(p, s, c);
  }
  const start = k.start(p) as Params;
  for (const s of k.amounts) {
    const v = Object.hasOwn(given, s.setting) ? given[s.setting] : start[s.param];
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Said(BAD, `${s.label} must be a number${s.unit === "inches" ? " of inches" : ""}.`, { setting: s.setting });
    if (s.unit === "count" && !Number.isInteger(v)) throw new Said(BAD, `${s.label} must be a whole number.`, { setting: s.setting });
    // The rule for a typed size: four decimal places at most. The bed addresses answer as they always have.
    if (d.own && !Number.isInteger(v) && Number(decimal(v)) !== v) throw new Said(BAD, `${s.label}: ${v} has too many decimal places. Use at most four, such as ${decimal(v)}.`, { setting: s.setting });
    p[s.param] = v;
  }
  return { k, p };
}

/** The piece asked for, built and passing every check, or the refusal in a customer's words. */
function make(d: Door, o: unknown, ranges: Ranges, check: Checker): { k: Kind; p: Params; parts: Part[]; checks: Check[] } {
  const { k, p } = read(d, o);
  const made = passes(k, p, check);
  if (made) return { k, p, ...made };
  const byCheck = !!build(k, p);
  const changes = repair(k, p, ranges, check);
  const say = (s: Amount, v: number) => (s.unit === "inches" ? `${fraction(v)}"` : String(v));
  const words = changes.map(({ s, asked, nearest }) => {
    const why = byCheck ? `A ${k.noun} made that way does not pass our own checks.` : nearest > asked ? s.low : s.high;
    return `${s.label}: ${why} The nearest that works is ${say(s, nearest)}.`;
  });
  throw new Said(HOUSE_RULES, words.length ? words.join(" ") : `We cannot offer this ${k.noun}: it does not pass our own checks.`, {
    change: changes.map(({ s, nearest }) => ({ setting: s.setting, label: s.label, nearest })),
  });
}

/** What an answer was made from: the template, its version and a fingerprint of the design. */
const madeFrom = (k: Kind, p: Params) => ({
  template: k.name, template_version: Number(k.template.split("@")[1]),
  design_fingerprint: createHash("sha256").update(JSON.stringify(design(k, p))).digest("hex"),
});

function customerAnswer(d: Door, o: unknown, ranges: Ranges, check: Checker): object {
  const { k, p, parts } = make(d, o, ranges, check);
  const boxes = parts.filter(isSolid).map((x) => worldBox(x));
  const ends = [0, 2, 4].map((i) => [Math.min(...boxes.map((x) => x[i]!)), Math.max(...boxes.map((x) => x[i + 1]!))] as const); // CAD: box index
  const sizes = ends.map(([low, high]) => high - low);
  const [width, length, height] = sizes.map(r4) as [number, number, number];
  const [w, l, h] = d.own ? sizes.map(inWords) : [width, length, height].map(fraction);
  const weight_lb = r4(parts.reduce((n, x) => n + weight(x), 0));
  if (!(weight_lb > 0)) throw new Error(`no weight was worked out for a ${k.name}`);
  // At its own address the model stands on its own origin: the middle of its width and depth, the floor at 0.
  const origin = d.own ? [(ends[0]![0] + ends[0]![1]) / 2, (ends[1]![0] + ends[1]![1]) / 2, 0] : undefined;
  return {
    ok: true, [d.one]: k.name, ...Object.fromEntries(k.picks.filter((s) => s.echo).map((s) => [s.setting, valueOf(s, p)])),
    units: "inches", width, length, height, size_text: `${w}" wide, ${l}" ${k.long}, ${h}" tall`,
    weight_lb, weight_covers: k.covers,
    model_type: "model/gltf-binary, base64", model: Buffer.from(bedPreview(parts, k.seen, k.noun, origin)).toString("base64"),
    ...(d.own ? madeFrom(k, p) : {}),
  };
}

function shopAnswer(d: Door, o: unknown, ranges: Ranges, check: Checker): object {
  const { k, p, parts, checks } = make(d, o, ranges, check);
  return { ok: true, design: design(k, p), cut_list: cutList(parts), checks, ...(d.own ? madeFrom(k, p) : {}) };
}

// ---- the server

const MAX_BYTES = 16 << 10; // CAD: request size
const READ_MS = 5000; // CAD: milliseconds to read a request of a few hundred bytes
const DEEPEST = 8; // CAD: request nesting; an honest one is the request and its settings
const LOCAL = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

async function body(req: http.IncomingMessage, readMs: number, noun: string): Promise<unknown> {
  if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new Said(NOT_JSON, `Send the ${noun} as JSON.`);
  const got: Buffer[] = [];
  let n = 0, late: NodeJS.Timeout | undefined;
  await new Promise<void>((ok, no) => {
    late = setTimeout(() => (n > MAX_BYTES ? ok() : no(new Said(TOO_SLOW, "That took too long to arrive."))), readMs);
    req.on("data", (c: Buffer) => { n += c.length; if (n <= MAX_BYTES) got.push(c); }); // the rest is read and dropped, so the answer arrives
    req.on("end", ok).on("error", no);
  }).finally(() => clearTimeout(late));
  if (n > MAX_BYTES) throw new Said(TOO_BIG, `That is too big to be a ${noun}.`);
  const text = Buffer.concat(got).toString("utf8");
  let asked: unknown;
  try { asked = JSON.parse(text); } catch { throw new Said(BAD, "That cannot be read: it is not JSON."); }
  const wrong = unclear(text, noun);
  if (wrong) throw new Said(BAD, wrong);
  return asked;
}

/**
 * What JSON.parse lets through and a request may not do: hold one name twice (it quietly reads the last) or nest past any
 * honest request. The text is JSON that parsed.
 */
function unclear(text: string, noun: string): string | undefined {
  const open: Set<string>[] = []; // the names of each object or list we are inside
  // Every string is taken whole, so a brace inside one is not counted; a name is a string with a colon after it.
  for (const [t, quoted, colon] of text.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}[\]]/g)) {
    if (t === "{" || t === "[") { if (open.push(new Set()) > DEEPEST) return `That is nested too deep to be a ${noun}.`; }
    else if (t === "}" || t === "]") open.pop();
    else if (colon) {
      const name = JSON.parse(quoted!) as string;
      if (open.at(-1)!.has(name)) return `${JSON.stringify(name)} was given twice. Send each name once.`;
      open.at(-1)!.add(name);
    }
  }
  return undefined;
}

/**
 * key: ours, for the shop's answer; with none set that answer is always refused. check: the house checks (a test plants a
 * failing one). readMs: how long a request may take to arrive. kinds: what is offered (a test adds one of its own).
 */
export function start(port: number, o: { key?: string | undefined; check?: Checker; readMs?: number; kinds?: Kind[] } = {}): Promise<http.Server> {
  const key = o.key ?? process.env.IVALDI_BEDS_KEY ?? "", check = o.check ?? runChecks, readMs = o.readMs ?? READ_MS, kinds = o.kinds ?? KINDS;
  const ranges = readRanges(kinds);
  const routes = new Map<string, Route>(doors(kinds).flatMap((d): [string, Route][] => {
    const first = menu(d, ranges);
    return [
      [`/api/${d.many}`, { want: "GET", d, say: async () => first }],
      [`/api/${d.one}`, { want: "POST", d, say: async (req) => customerAnswer(d, await body(req, readMs, d.one), ranges, check) }],
      [`/api/${d.one}/shop`, {
        want: "POST", d, say: async (req) => {
          // Node keeps the first of two and drops the rest, so they are counted before it is read.
          const sent = req.headersDistinct.authorization ?? [];
          if (!key || sent.length !== 1 || !same(sent[0]!, `Bearer ${key}`)) throw new Said(NO_KEY, "That answer needs our key.");
          return shopAnswer(d, await body(req, readMs, d.one), ranges, check);
        },
      }],
    ];
  }));
  const routeOf = (req: http.IncomingMessage) => routes.get((req.url ?? "").split("?")[0]!);

  const answer = async (req: http.IncomingMessage): Promise<object> => {
    const { host = "", origin } = req.headers;
    if (!LOCAL.test(host) || (origin !== undefined && !(origin.startsWith("http://") && LOCAL.test(origin.slice("http://".length))))) throw new Said(NOT_LOCAL, "This answers only programs on this computer.");
    const route = routeOf(req);
    if (!route) throw new Said(NOT_FOUND, "There is nothing at that address.");
    if (req.method !== route.want) throw new Said(WRONG_WAY, `Ask that address with ${route.want}.`);
    return route.say(req);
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
      send(FAULT, { ok: false, refusal: `Something went wrong working out that ${routeOf(req)?.d.one ?? "bed"}. Try again.` });
    }).catch((e: unknown) => { console.error(`Ivaldi CAD beds: an answer could not be sent: ${String(e)}`); res.destroy(); });
  });
  // What Node cannot read never reaches the routes, so it is answered here, in the same shape as every other refusal.
  s.on("clientError", (err: NodeJS.ErrnoException, socket) => {
    if (!socket.writable) return void socket.destroy(err);
    const long = err.code === "HPE_HEADER_OVERFLOW", status = long ? LONG_HEADERS : BAD;
    const out = JSON.stringify({ ok: false, refusal: long ? "That request's headers are too long." : "That is not a request we can read." });
    socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(out)}\r\nConnection: close\r\n\r\n${out}`);
  });
  // One piece of each kind and size before the first customer, so that customer does not wait for the engine to warm up.
  for (const k of kinds) for (const by of byValues(k)) { const made = passes(k, asItComes(k, by), check); if (made) bedPreview(made.parts, k.seen, k.noun); }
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
