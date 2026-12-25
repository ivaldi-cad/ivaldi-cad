// Only the CLI joins the internal pricing notes to the shared help.
import { answerWords as answers, commandEntries, type CommandWords } from "@gerarden-cad/core/words/commands";

export const answerWords = [
  ...answers,
  "A design with a step that is not built (broken, or waiting on another one): check, cutlist, parts and set name each such step and why, and exit 1. shop, price, render and record approval refuse it, name the same steps, and write nothing.",
  "No command shows money except price, which is INTERNAL and never goes to a customer.",
];

// Keep price between render and record. The off/on note belongs between moving a step and removing it.
const { record, compare, history, ...throughRender } = commandEntries;
const entries: Record<string, CommandWords> = {
  ...throughRender,
  step: {
    ...throughRender.step,
    details: throughRender.step.details.toSpliced(2, 0,
      "off keeps a step in the design but builds nothing for it; on puts it back. A step made from one that is off waits, and until it is turned on or taken out the design is not finished: ivaldi check, cutlist, parts and set name each step that is not built, what it waits for and why, as the screen does, and exit 1, and nothing goes out of it (ivaldi shop, price, render and record approval refuse it).",
    ),
  },
  price: {
    tool: { name: "Price", line: "INTERNAL: cost, price and margin of a design from the dated rates file.", more: "Never send it to a customer." },
    usage: "ivaldi price <design.json>[:qty]",
    details: [
      "The only command that shows money. It says PLACEHOLDER where a rate is not real yet. Where a rate is missing it says INCOMPLETE, names each one, gives no total, price or margin, and exits 1. A modelled solid, or a part from a supplier's file, has no price yet: it is named and the answer is INCOMPLETE the same way.",
      "Steel is priced on the whole sticks (and strap blanks) the saw list pulls for one piece, not on the length of the cuts.",
      "Anything with a price on it that leaves the company goes through the quote gate first.",
    ],
    examples: ['ivaldi price "Bed King 80x85 v2.json"'],
  },
  record: {
    ...record,
    details: [...record.details, "The job record never keeps money."],
  },
  compare,
  history,
};

// A command with only a short heading gets its longer help from its own notes.
export const commandWords = Object.fromEntries(Object.entries(entries).map(([name, { tool, ...help }]) => {
  const full = !!tool.more;
  const summary = full ? `${tool.line} ${tool.more}` : tool.line;
  return [name, { ...help, summary, tool: full ? tool : { ...tool, more: help.details.join("\n") || help.usage } }];
}));
