// Step AI3: a shop's own rules by command. "ivaldi rules ..." and the AI connector's rule tools both come here; what they
// may do differs by one thing: a person. Load, going back to the built-in rules and approve ask the person at a real
// terminal to type a word, and are refused without one. The connector never has one (packages/cli/test/rules-commands.test.ts).
//
// What this cannot stop: an AI that has a shell as the same person can open a terminal, or write the files in the data
// folder. It stops an AI that has only Ivaldi's own tools, and it stops a mistake. "ivaldi help rules" says so.
import readline from "node:readline/promises";
import { CHECK_IDS, GERARDEN, NUMBER_SCHEMA, parseInches, Refusal, type RuleSet } from "@gerarden-cad/core";
import { bendName, bendNamed } from "@gerarden-cad/core/rules/bends";
import { addDraft, approveDraft, codeToType, differences, historyOf, loadShop, localTime, openDrafts, readDraft, readSet, rulesOn, useBuiltIn, valueOf, type Change, type Draft, type Entry, type Value } from "@gerarden-cad/core/rules/store";
import { commandEntries } from "@gerarden-cad/core/words/commands";
import type { Answer } from "./index.ts";

/** The person at the terminal: asks and gives back what they typed. */
export type Person = (question: string) => Promise<string>;
export interface RulesArgs { pos: string[]; opt: Record<string, string> }
/** data: Ivaldi's data folder. person: only the ivaldi command's own main() gives one, from atTerminal(). */
export interface RulesOptions { data: string; person?: Person | undefined }

/** Runs one rules command, or refuses in words. */
export async function rulesCommand(a: RulesArgs, o: RulesOptions): Promise<Answer> {
  const said = await verb(a, o);
  return { ...said, text: printable(said.text) };
}
/** Files in the data folder may hold anything: nothing but words and new lines reaches the screen. */
const printable = (s: string) => s.replace(/[^\P{C}\n]/gu, "?");
/** Until the screen, its server and the connector hold a shop's rules too (step AI3b), every answer that a shop's are on says who does. */
const ONLY_HERE = "The ivaldi command builds and checks by them. The screen still uses the built-in rules, and the AI connector builds nothing until it can hold a shop's own.";

/** How a bend row is typed (step AI3c). */
const BEND_LINE = 'ivaldi rules draft "BENDS.steel.0.1196=inside radius 0.125, K 0.42, given 2026-12-20 by Pat" --by --why   ask for a bend row of the shop\'s own, or =waiting to take it out; in place of K: 90 degree deduction 0.21'; // CAD: an example, no shop's row
/** Said while a draft of the built-in rules is read: the shop's own copy it makes cannot bend by rows nobody at the shop gave. */
const NO_BENDS = "Approving it makes the shop's own copy of the built-in rules. The published bend rows do not go with it: a bent part is refused until the shop gives its own row for that sheet.";

const TAKES: Record<string, { words: [number, number]; needs: string[] }> = {
  on: { words: [0, 0], needs: [] }, check: { words: [1, 1], needs: [] }, load: { words: [1, 1], needs: ["--by", "--why"] }, "built-in": { words: [0, 0], needs: ["--by", "--why"] },
  draft: { words: [1, 1], needs: ["--by", "--why"] }, drafts: { words: [0, 0], needs: [] }, show: { words: [1, 1], needs: [] }, approve: { words: [1, 1], needs: ["--by"] },
  history: { words: [0, 1], needs: [] },
};

async function verb({ pos, opt }: RulesArgs, { data, person }: RulesOptions): Promise<Answer> {
  const HELP = [...commandEntries.rules.details, BEND_LINE];
  const [name = "on", ...words] = pos, takes = Object.hasOwn(TAKES, name) ? TAKES[name]! : undefined;
  if (!takes) throw new Refusal(`"${name}" is not something ivaldi rules does.\n${HELP.join("\n")}`);
  if (words.length < takes.words[0] || words.length > takes.words[1] || takes.needs.some((n) => !opt[n]?.trim())) throw new Refusal(`"ivaldi rules ${name}" is typed like this:\n${HELP.filter((l) => l.startsWith(`ivaldi rules ${name} `)).join("\n")}`);
  const extra = Object.keys(opt).find((k) => !takes.needs.includes(k));
  if (extra) throw new Refusal(`"ivaldi rules ${name}" does not take ${extra}.`);
  const word = words[0] ?? "", who = { by: opt["--by"] ?? "", why: opt["--why"] ?? "" };
  switch (name) {
    case "on": {
      const set = rulesOn(data), drafts = openDrafts(data).length, c = counts(set);
      return { json: { ...about(set), ...c, drafts }, text: `${set.name} (${set.id}, version ${set.version}, ${set.date}).\n${countWords(c)}\n${drafts ? `${drafts} change${drafts === 1 ? "" : "s"} asked for and not approved: "ivaldi rules drafts".` : "No change is waiting to be approved."}${set === GERARDEN ? "" : `\n${ONLY_HERE}`}` };
    }
    case "check": {
      const { set } = readSet(word), now = rulesOn(data), changes = differences(now, set), c = counts(set);
      return { json: { ...about(set), ...c, changes }, text: `"${word}" is a good rule file: ${set.name} (${set.id}, version ${set.version}). It is not on.\n${countWords(c)}\nBeside ${now.name}'s rules, which are on now, ${changeWords(changes)}` };
    }
    case "load": {
      needPerson(person, "Loading a shop's rules");
      const { set } = readSet(word);
      let changes: Change[] | undefined;
      try { changes = differences(rulesOn(data), set); } catch (e) { if (!(e instanceof Refusal)) throw e; }
      await typed(person, `This puts on the rules of ${set.name} (${set.id}, version ${set.version}).\n${changes ? `Beside the rules on now, ${changeWords(changes)}` : "The rules on now cannot be read, so what changes cannot be shown."}\nType ${set.id} to put them on: `, set.id);
      const e = loadShop(data, word, who, set.key);
      return { json: { entry: e }, text: `${set.name}'s rules are on (${e.to}), put on by ${e.by}, ${localTime(e.at)}.\n${ONLY_HERE}` };
    }
    case "built-in": {
      needPerson(person, "Going back to the built-in rules");
      await typed(person, "This takes the shop's rules off and puts the built-in ones on.\nType built-in to do it: ", "built-in");
      const e = useBuiltIn(data, who);
      return { json: { entry: e }, text: `The built-in rules are on (${e.to}), put on by ${e.by}, ${localTime(e.at)}. The shop's file is kept.` };
    }
    case "draft": {
      const at = word.indexOf("="), set = rulesOn(data);
      if (at < 1) throw new Refusal(`Say what to change and to what, such as TOE=3, TOE=waiting or door.catch=off.`);
      const what = find(set, word.slice(0, at)), d = addDraft(data, what, value(what, word.slice(at + 1).trim()), who);
      return { json: { draft: d }, text: `Draft ${d.n} is written down. Nothing has changed: it is on when a person approves it with "ivaldi rules approve ${d.n}".\n${beside(set, d)}` };
    }
    case "drafts": {
      const drafts = openDrafts(data);
      return { json: { drafts }, text: drafts.length ? drafts.map((d) => ("bad" in d ? `${d.n}  cannot be read: ${d.bad}` : `${d.n}  ${line(d)}  asked for by ${d.by}, ${localTime(d.at)}: ${d.why}`)).join("\n") : "No change is waiting to be approved." };
    }
    case "show": {
      const set = rulesOn(data);
      if (/^\d+$/.test(word)) {
        const d = readDraft(data, Number(word)), approved = historyOf(data).some((e) => e.draft?.n === d.n);
        return { json: { draft: d, now: valueOf(set, d.what), approved }, text: `${beside(set, d)}${approved ? "\nIt has been approved." : ""}` };
      }
      const what = find(set, word);
      return { json: { what, now: valueOf(set, what), code: codeToType(set, what) }, text: `${called(set, what)} is ${say(what, valueOf(set, what))} in ${set.name}'s rules.` };
    }
    case "approve": {
      needPerson(person, "Approving a rule");
      if (!/^\d+$/.test(word)) throw new Refusal(`Say which draft by its number. "ivaldi rules drafts" lists them.`);
      const set = rulesOn(data), d = readDraft(data, Number(word));
      const e = approveDraft(data, d, who.by, await person(`${beside(set, d)}\nType ${codeToType(set, d.what)} to approve it: `));
      return { json: { entry: e }, text: `Approved by ${e.by}, ${localTime(e.at)}: ${line(d)}. The rules on are now ${e.to}.\n${ONLY_HERE}` };
    }
    default: {
      const what = word ? find(rulesOn(data), word) : undefined, entries = historyOf(data, what);
      let cannotUse: string | undefined; // the set that is on, changed by hand or gone: the last line of the history is not true any more
      try { rulesOn(data); } catch (e) { if (!(e instanceof Refusal)) throw e; cannotUse = e.message; }
      return { ...(cannotUse ? { exit: 1 as const } : {}), json: { entries, ...(cannotUse ? { cannotUse } : {}) }, text: [entries.length ? entries.map(past).join("\n") : `${what ?? "The rules"} ${what ? "has" : "have"} not changed since Ivaldi's data folder was made.`, ...(cannotUse ? [cannotUse] : [])].join("\n") };
    }
  }
}

function needPerson(person: Person | undefined, doing: string): asserts person is Person {
  if (!person) throw new Refusal(`${doing} takes a person typing at a terminal. There is none here, so nothing changed. Run the same command in a terminal window.`);
}
async function typed(person: Person, question: string, want: string): Promise<void> {
  if ((await person(printable(question))).trim() !== want) throw new Refusal(`That is not ${want}. Nothing changed.`);
}
/** The person at this terminal, or undefined when a program is at either end of it. Only main() asks. */
export function atTerminal(): Person | undefined {
  if (!process.stdin.isTTY || !process.stderr.isTTY) return undefined;
  return async (question) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr }); // standard error, so --json stays clean
    try { return await rl.question(printable(question)); } finally { rl.close(); }
  };
}

/** A number, a bend row or a check by its name, or by the shop's code where only one has it. */
function find(set: RuleSet, word: string): string {
  if (Object.hasOwn(NUMBER_SCHEMA, word) || CHECK_IDS.includes(word)) return word;
  const sheet = bendNamed(word);
  if (sheet) return bendName(sheet);
  const same = CHECK_IDS.filter((id) => set.rule(id)?.code.toLowerCase() === word.toLowerCase());
  if (same.length === 1) return same[0]!;
  throw new Refusal(same.length ? `${word} is the code of ${same.length} rules. Say which: ${same.join(", ")}.` : `There is no number or rule called "${word}". A number is written like TOE, a bend row like BENDS.steel.0.1196, a rule like door.catch or R59.`);
}
function value(what: string, text: string): Value {
  if (["waiting", "on", "off"].includes(text)) return text as Value;
  if (bendNamed(what)) return text as Value; // the store reads the row's words, or says how they are typed
  const spec = Object.hasOwn(NUMBER_SCHEMA, what) ? NUMBER_SCHEMA[what] : undefined;
  let n = NaN;
  if (spec && text) try { n = spec.unit === "in" ? parseInches(text) : Number(text); } catch { /* said below */ }
  if (!Number.isFinite(n)) throw new Refusal(spec ? `"${text}" is not a value for ${what}. Type a number (${spec.unit}), or waiting.` : `${what} is a rule: it is turned on or off, not "${text}".`);
  return n;
}
const about = (s: RuleSet) => ({ rules: `${s.id}@${s.version}`, id: s.id, version: s.version, date: s.date, name: s.name });
function counts(s: RuleSet) {
  const is = (v: Value) => CHECK_IDS.filter((id) => valueOf(s, id) === v), off = is("off"), leftOut = is("left out");
  return { ...(s === GERARDEN ? {} : { bends: s.bends.rows.map((r) => `${r.material} ${r.t}`) }), on: is("on").length, off, leftOut, waiting: s.keys().filter((k) => valueOf(s, k) === "waiting") };
}
const some = (n: number, list: string[], words: string) => (n ? `, ${n} ${words} (${list.join(", ")})` : "");
const countWords = (c: ReturnType<typeof counts>) => `${c.on} rules on, ${c.off.length} off${c.off.length ? ` (${c.off.join(", ")})` : ""}${some(c.leftOut.length, c.leftOut, "not in the file")}. ${c.waiting.length} number${c.waiting.length === 1 ? "" : "s"} waiting${c.waiting.length ? ` (${c.waiting.join(", ")})` : ""}.${c.bends ? `\n${c.bends.length ? `Bend rows for ${c.bends.join(", ")}.` : "No bend row of its own, so a bent part is refused."}` : ""}`;
const say = (what: string, v: Value) => (typeof v === "number" ? `${v}${NUMBER_SCHEMA[what]!.unit === "each" ? "" : ` ${NUMBER_SCHEMA[what]!.unit}`}` : v);
const line = (c: Change) => `${c.what}  ${say(c.what, c.from)} to ${say(c.what, c.to)}`;
const changeWords = (cs: Change[]) => (cs.length ? `${cs.length} thing${cs.length === 1 ? " is" : "s are"} different:\n${cs.map((c) => `  ${line(c)}`).join("\n")}` : "no number and no rule is different.");
const called = (set: RuleSet, what: string) => { const r = CHECK_IDS.includes(what) ? set.rule(what) : undefined; return r ? `${what} (${r.code}, ${r.name})` : what; };
/** A draft beside what is on now. */
function beside(set: RuleSet, d: Draft): string {
  const now = valueOf(set, d.what);
  return `Draft ${d.n}: ${called(set, d.what)}\n  On now:  ${say(d.what, now)}  (${set.name})\n  Draft:   ${say(d.what, d.to)}\n  Why:     ${d.why}\n  Asked for by ${d.by}, ${localTime(d.at)}${set === GERARDEN ? `\n  ${NO_BENDS}` : ""}${now === d.from ? "" : `\n  It was drafted when this was ${say(d.what, d.from)}, so it cannot be approved. Draft it again.`}`;
}
const past = (e: Entry) => `${localTime(e.at)}  ${e.from} to ${e.to}  by ${e.by}: ${e.why}${e.draft ? ` (draft ${e.draft.n}, asked for by ${e.draft.by})` : ""}${e.changes.map((c) => `\n  ${line(c)}`).join("")}`;
