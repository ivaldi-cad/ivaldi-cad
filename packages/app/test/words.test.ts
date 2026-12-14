// QA Round B, final review (13 Dec 2026): what the app says when the server cannot answer (M19), and a refusal's code
// names turned into the words on the boxes (UX-04), in one module every panel uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerOf, plainNames, UNREACHABLE, WHO, wordsOf } from "../src/words.ts";

const leg = [
  { name: "kind", label: "Kind of table" }, { name: "L", label: "Length" }, { name: "D", label: "Depth" }, { name: "H", label: "Height" },
  { name: "legs", label: "Legs" }, { name: "top_t", label: "Top thickness" }, { name: "low_z", label: "Low frame height" },
];

test("a quoted setting name becomes the label on its box", () => {
  assert.equal(plainNames(`"top_t" is the top's thickness: 1-1/2, 2 or 3 (R17).`, leg), `"Top thickness" is the top's thickness: 1-1/2, 2 or 3 (R17).`);
  assert.equal(plainNames(`The shelf's top is too high. Lower "low_z", or make the table taller.`, leg), `The shelf's top is too high. Lower "Low frame height", or make the table taller.`);
  assert.equal(plainNames(`Leave "legs" out, or make it 2x2.`, leg), `Leave "Legs" out, or make it 2x2.`);
  // Inch marks in the same sentence never pair with the name's quotes.
  assert.equal(plainNames(`With the low frame at 40" the shelf's top is at 42-1/2", above the top frame's underside at 14-1/2". Lower "low_z", or make the table taller.`, leg),
    `With the low frame at 40" the shelf's top is at 42-1/2", above the top frame's underside at 14-1/2". Lower "Low frame height", or make the table taller.`);
  assert.equal(plainNames(`A 24" "legs" table.`, leg), `A 24" "Legs" table.`);
});

test("a one-letter setting at the start of a sentence becomes its label; the same letter elsewhere stays", () => {
  assert.equal(plainNames(`L is the long side, along the grain of the top (R48): this top is 24" deep and only 20" long. Swap them.`, leg),
    `Length is the long side, along the grain of the top (R48): this top is 24" deep and only 20" long. Swap them.`);
  assert.equal(plainNames(`Too low. H is the height.`, leg), `Too low. Height is the height.`);
  assert.equal(plainNames(`A size L shirt.`, leg), `A size L shirt.`);
});

test("the list of a template's settings is said in labels; a name that is not a setting stays as typed", () => {
  assert.equal(plainNames(`The leg table has no setting called "wings". Its settings: kind, L, D, H, legs, top_t, low_z.`, leg),
    `The leg table has no setting called "wings". Its settings: Kind of table, Length, Depth, Height, Legs, Top thickness, Low frame height.`);
});

test("who a design is for: customer, job and item as the form's boxes name them", () => {
  assert.equal(plainNames(`"customer" has a "/", which would make it a folder path: "Shop/Stock". Names become folder and file names; take it out.`, WHO),
    `"Customer" has a "/", which would make it a folder path: "Shop/Stock". Names become folder and file names; take it out.`);
  assert.equal(plainNames(`"item" must not start or end with a space or a dot: " Bracket.".`, WHO), `"Item" must not start or end with a space or a dot: " Bracket.".`);
});

test("the server's words: its refusal, its plain text, never markup or a bare JSON object", () => {
  assert.equal(wordsOf(`{"ok":false,"refusal":"The job record is locked."}`), "The job record is locked.");
  assert.equal(wordsOf("The design folder is full."), "The design folder is full.");
  for (const t of ["<html><h1>502 Bad Gateway</h1></html>", "", `{"status":502}`]) assert.match(wordsOf(t), /server had a problem and gave no reason/, t);
});

type Answer = { ok: boolean; refusal?: string; pictures?: unknown[] };
test("an answer the app cannot read is a refusal in plain words, never a SyntaxError", async () => {
  const ok = await answerOf<Answer>(new Response(`{"ok":true,"pictures":[]}`, { status: 200 }));
  assert.deepEqual(ok, { ok: true, pictures: [] });
  const markup = await answerOf<Answer>(new Response("<html>Bad Gateway</html>", { status: 502 }));
  assert.equal(markup.ok, false);
  assert.match(markup.refusal ?? "", /server had a problem and gave no reason/);
  const plain = await answerOf<Answer>(new Response("Blender is busy. Try again in a minute.", { status: 503 }));
  assert.equal(plain.refusal, "Blender is busy. Try again in a minute.");
  const refused = await answerOf<Answer>(new Response(`{"ok":false,"refusal":"Save it first."}`, { status: 400 }));
  assert.equal(refused.refusal, "Save it first.");
  assert.ok(!/TypeError|SyntaxError|Unexpected token/.test(`${markup.refusal} ${plain.refusal}`));
  assert.match(UNREACHABLE, /cannot reach its server/);
});

// UI critique 13 Dec 2026 (finding 6): the Checks tab leads with one plain line, and failing rules come first.
import { checkLine, failingFirst } from "../src/words.ts";
const chk = (rule: string, state: string) => ({ rule, name: rule, state, measured: "", expected: "" }) as never;

test("the Checks line says all passed, or which rules fail, in plain words", () => {
  assert.equal(checkLine([chk("R1", "PASS"), chk("R2", "PASS"), chk("R3", "N/A")]), "2 of 3 rules pass; 1 does not apply");
  assert.equal(checkLine([chk("R1", "PASS"), chk("R16", "FAIL"), chk("R32", "FAIL")]), "2 rules fail: R16, R32. 1 of 3 passes");
  assert.equal(checkLine([chk("R9", "FAIL")]), "1 rule fails: R9");
  assert.equal(checkLine([]), "Nothing to check yet");
});

test("failing rules are listed first, the rest keep their order", () => {
  const out = failingFirst([chk("R1", "PASS"), chk("R2", "FAIL"), chk("R3", "N/A"), chk("R4", "FAIL"), chk("R5", "PASS")]);
  assert.deepEqual(out.map((c: { rule: string }) => c.rule), ["R2", "R4", "R1", "R3", "R5"]);
});
