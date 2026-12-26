// The CLI owns the option parser and the layout. Shared tool descriptions come from core.
// Run node packages/cli/src/write-guide.ts after editing the words.
import { answerWords, commandWords } from "./command-words.ts";

export interface CommandInfo {
  summary: string;
  usage: string;
  /** Options that take a value (repeatable ones are in repeat). */
  options: string[];
  repeat?: string[];
  /** Options that take no value (on when given). */
  flags?: string[];
  details: string[];
  examples: string[];
}

const argumentsOf: Record<string, Pick<CommandInfo, "options" | "repeat" | "flags">> = {
  precedents: { options: ["--type", "--text", "--size", "--near"], flags: ["--all"] },
  new: { options: ["--customer", "--job", "--item", "--by", "--why", "--version", "--qty", "--source", "--out"], repeat: ["--param"] },
  set: { options: ["--by", "--why", "--version", "--out"], repeat: ["--param", "--material"] },
  override: { options: ["--move", "--why", "--by", "--version", "--out"], flags: ["--force"] },
  plate: { options: ["--by", "--why", "--version", "--out"], repeat: ["--hole", "--slot", "--notch", "--corner"] },
  member: { options: ["--by", "--why", "--version", "--out"] },
  flange: { options: ["--by", "--why", "--version", "--out"], repeat: ["--hole", "--slot"] },
  step: { options: ["--by", "--why", "--version", "--out"] },
  size: { options: ["--by", "--why", "--version", "--out"] },
  sketch: { options: ["--by", "--why", "--version", "--out"], repeat: ["--rect", "--circle", "--slot", "--polygon"] },
  ...Object.fromEntries(["extrude", "revolve", "hole", "fillet", "chamfer", "shell", "combine"].map((c) => [c, { options: ["--by", "--why", "--version", "--out"] }])),
  open: { options: ["--by", "--why", "--version", "--out"] },
  bought: { options: ["--by", "--why", "--version", "--out"] },
  save: { options: ["--as", "--face", "--out"] },
  record: { options: ["--by", "--why", "--set"] },
  rules: { options: ["--by", "--why"] },
};

export const COMMANDS: Record<string, CommandInfo> = Object.fromEntries(
  Object.entries(commandWords).map(([name, { tool: _, ...help }]) => [
    name, { ...help, ...(argumentsOf[name] ?? { options: [] }) },
  ]),
);

/** The whole guide, as "ivaldi help" prints it. */
export function guide(): string {
  const w = Math.max(...Object.keys(COMMANDS).map((c) => c.length));
  return [
    "Ivaldi CAD: parametric furniture CAD for Gerarden Fabrication, driven by commands with no screen.",
    "",
    "How it works",
    "  A design is a small JSON file: a template, its settings, the customer, job, item and version.",
    "  The parts, cut list and checks are built from it every time, never stored in it.",
    "  Inches everywhere (decimal; fractions to 1/16 on cut lists). Z is up, floor at Z = 0.",
    "  Every version is a new file; no file is ever written over.",
    "",
    "Answers",
    ...answerWords.map((line) => `  ${line}`),
    "",
    "Commands",
    ...Object.entries(COMMANDS).map(([c, i]) => `  ${c.padEnd(w)}  ${i.summary}`),
    "",
    "A design, start to finish",
    "  ivaldi precedents bed --size 80                    what we have already built of the type: read it first",
    "  ivaldi templates                                   what can be made, and its settings",
    '  ivaldi new bed.picket@1 --param size=king --param finish=gold-satin --customer "Test" --job "King bed" --item "Bed King" --by Claude --why "From the sketch" --out "Bed King v1.json"',
    '  ivaldi set "Bed King v1.json" foot_h=26 --by Dave --why "Taller footboard"     writes Bed King v2.json',
    '  ivaldi check "Bed King v2.json"                    every house-rule check with its numbers',
    '  ivaldi cutlist "Bed King v2.json"',
    '  ivaldi override "Bed King v2.json" add slat.2 --move 0,1,0 --by Dave --why "Clear the bolt"     writes Bed King v3.json',
    '  ivaldi compare "Bed King v1.json" "Bed King v3.json"   what changed, and what it did to the bed',
    '  ivaldi history "Test King bed"                     every version, who and why',
    "",
    "Plates and tubes by typing them",
    '  ivaldi new blank@1 --customer "Test" --job "Stand" --item "Stand" --by Claude --why "From scratch" --out "Stand v1.json"   nothing built yet',
    '  ivaldi member "Stand v1.json" frame "Side" stock="tube 1x1 16ga" at=0,0,0 w=18 h=30 --by Claude --why "A side"   a mitred frame; writes Stand v2.json', // CAD: an example line
    '  ivaldi plate "Stand v2.json" add "Top" stock="sheet 11ga" plane=top at=0,0,30 w=18 h=12 --hole 2,2,3/8 --by Claude --why "The top"', // CAD: an example line
    '  ivaldi flange "Stand v3.json" add "Lip" plate="Top" edge=bottom height=2 --by Claude --why "A lip at the front"   an edge bent up; the answer gives the flat, the fold lines and the weight', // CAD: an example line
    '  ivaldi step "Stand v3.json" list                   the drawn steps; ivaldi step moves, turns off or takes out one',
    '  ivaldi open "Stand v3.json" "caster.step" at=0,0,0 --by Claude --why "The caster we buy"   a supplier\'s STEP as a bought part, or a DXF as a sketch',
    "",
    "Solids by typing them",
    '  ivaldi sketch "Foot v1.json" add "Outline" plane=top at=0,0,0 --rect 0,0,6,4 --by Claude --why "The block"   a sketch to stand a solid on; writes Foot v2.json', // CAD: an example line
    '  ivaldi extrude "Foot v2.json" add "Block" sketch="Outline" distance=1 --by Claude --why "The block"   steel, unless material= says another', // CAD: an example line
    '  ivaldi sketch "Foot v3.json" add "Bolt" plane=top at=0,0,1 --circle 3,2,1/2 --by Claude --why "The bolt hole"', // CAD: an example line
    '  ivaldi hole "Foot v4.json" add "Bolt hole" sketch="Bolt" into="Block" --by Claude --why "The bolt hole"   each answer gives the volume, the weight, the count and the checks',
    "",
    'Run "ivaldi help <command>" for one command in full.',
  ].join("\n");
}

/** One command in full. */
export function commandGuide(name: string): string {
  const i = COMMANDS[name]!;
  return [
    `ivaldi ${name}: ${i.summary}`,
    "",
    `Usage: ${i.usage}`,
    ...(i.details.length ? ["", ...i.details.map((d) => `  ${d}`)] : []),
    "",
    "Example" + (i.examples.length > 1 ? "s" : ""),
    ...i.examples.map((e) => `  ${e}`),
    "",
    "Add --json for one JSON object on stdout. Exit code 2 is a refusal in plain words.",
  ].join("\n");
}

/** The short guide as a document (docs/phase6/agent-guide.md): the whole guide, then every command in full. */
export function markdownGuide(): string {
  const fence = (body: string) => ["```text", body, "```"].join("\n");
  return [
    "# Ivaldi CAD: the short guide for an agent (Phase 6)",
    "",
    "_Written from `packages/cli/src/guide.ts` by `node packages/cli/src/write-guide.ts`. A test fails when the two differ, so change guide.ts, never this file. The same words are what `ivaldi help` prints and what the Claude connector (`packages/mcp`) gives as its tool descriptions; how to add the connector to the Claude app is in `docs/phase6/connector.md`._",
    "",
    "For an AI agent: everything below can be done with no screen. For Dave: this is the whole of what the agent can do, in the words it reads.",
    "",
    fence(guide()),
    "",
    ...Object.entries(COMMANDS).flatMap(([name, i]) => [
      `## ivaldi ${name}`,
      "",
      i.summary,
      "",
      fence(i.usage),
      "",
      ...(i.details.length ? [...i.details.map((d) => `- ${d}`), ""] : []),
      `Example${i.examples.length > 1 ? "s" : ""}:`,
      "",
      fence(i.examples.join("\n")),
      "",
    ]),
    "Add `--json` to any command for one JSON object on stdout. Exit code 2 is a refusal in plain words.",
    "",
  ].join("\n");
}
