// Each row says which parts it is about by their ids, beside the words for a person (step S4, piece B6): "Leg 2 x Top" is not about "Leg".
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildDesign, intentOf, SCHEMA, type Design, type Part } from "@gerarden-cad/core";
import { checksAbout, runChecks } from "../src/index.ts";

const plate = (name: string, at: number[]) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "top", at, w: 16, h: 9 });
const names = (parts: Part[], ids: string[] | undefined) => ids?.map((id) => (parts.find((p) => p.id === id) as { where: string }).where);

test("an overlap is about the two parts that overlap, by id, and not about one whose name is in theirs", () => {
  const d = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [plate("Leg", [0, 0, 0]), plate("Leg 2", [40, 0, 0]), plate("Top", [44, 0, 0])] } as unknown as Design;
  const b = buildDesign(d), rows = checksAbout(b.parts, intentOf(d)), clash = rows.find((c) => c.name === "No two parts overlap")!;
  assert.equal(clash.state, "FAIL");
  assert.equal(clash.parts!.length, 1);
  assert.deepEqual(names(b.parts, clash.about), ["Leg 2", "Top"]);
  assert.deepEqual(runChecks(b.parts, intentOf(d)), rows.map(({ about, ...c }) => c), "what is written out has the same words, and no ids");
  assert.ok(runChecks(b.parts, intentOf(d)).every((c) => !("about" in c)));
});

test("every rule that names what fails says which parts, on furniture with parts taken out and pushed aside", () => {
  let seed = 7; // the same pushes every time
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 2 ** 31, seen = new Set<string>();
  for (const f of ["13-cabinet", "14-bar", "12-console", "16-leg-table", "11-platform-bed"]) {
    const b = buildDesign(JSON.parse(fs.readFileSync(new URL(`../../core/test/old-files/${f}.json`, import.meta.url), "utf8")));
    for (let i = 0; i < 12; i++) {
      const parts = structuredClone(b.parts).filter(() => rnd() > 0.03), ids = new Set(parts.map((p) => p.id));
      for (const p of parts) if (p.shape !== "item" && rnd() < 0.15) { const [x, y, z] = p.place.o; p.place = { ...p.place, o: [x + 2 * rnd() - 1, y + 2 * rnd() - 1, z + 2 * rnd() - 1] }; }
      for (const c of checksAbout(parts, intentOf(b.design))) if (c.state === "FAIL" && c.parts?.length) {
        seen.add(`${c.rule} ${c.name}`);
        assert.ok(c.about!.length && c.about!.every((id) => ids.has(id)), `${f}: ${c.rule} ${c.parts[0]}`);
      }
    }
  }
  assert.ok(seen.size > 20, `${seen.size} rules failed here`);
});
