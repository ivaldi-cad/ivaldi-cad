// A shop run's answer (architecture review 13 Dec 2026, weak spot 1): tools/shop-files.ts hands back one exact record of
// what it made, and the words a person reads are drawn from that record in one place. "ivaldi shop" and the app's Shop
// button used to guess the folder, the files and the backup from the printed lines (an indented line was a file, the
// line before the first one the folder), so a note with an indent in it, or any change of wording, gave a wrong list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readShopRun, shopRunText, type ShopRun } from "../src/run.ts";

const RUN: ShopRun = {
  dir: "/out/Codey Gerarden Airbnb beds - Run 1",
  files: ["Laser/a.dxf", "Codey Gerarden Airbnb beds - Saw Cut List.pdf"],
  journals: ["/data/journal/Codey Gerarden Airbnb beds.jsonl"],
  notes: ["No approval set for Welding Table. The title has \"Welding\" in it. The shop files are made."],
  backups: [{ ok: true, message: "Backed up to /drive/x.jsonl and read back: it matches." }],
};

test("the words of a shop run are laid out as the shop files tool has always printed them", () => {
  assert.equal(shopRunText(RUN), [
    "No approval set for Welding Table. The title has \"Welding\" in it. The shop files are made.",
    "/out/Codey Gerarden Airbnb beds - Run 1",
    "  Laser/a.dxf",
    "  Codey Gerarden Airbnb beds - Saw Cut List.pdf",
    "Journal: /data/journal/Codey Gerarden Airbnb beds.jsonl",
    "Backup: Backed up to /drive/x.jsonl and read back: it matches.",
  ].join("\n"));
  const missed = shopRunText({ ...RUN, notes: [], journals: ["a.jsonl", "b.jsonl"], backups: [{ ok: false, message: "Could not reach the backup folder." }] });
  assert.match(missed, /^\/out\/.*\nJournal: a\.jsonl, b\.jsonl\nBACKUP MISSED: Could not reach the backup folder\.$/s);
});

test("a shop run read back is exactly the run, whatever its notes and file names hold", () => {
  // Each of these fooled the old reading of the printed lines: an indented note read as a file, a note before the
  // folder read as the folder, a note starting "Journal: " or "Backup: " read as the job record or the backup.
  const tricky: ShopRun = {
    ...RUN,
    notes: ["  an indented note", "Journal: not the job record", "Backup: not the backup", "two\n  lines"],
    files: ["Drawings/x - Shop Drawing (QTY 1).pdf"],
  };
  assert.deepEqual(readShopRun(JSON.stringify(tricky)), tricky);
});

test("a shop run that is not the tool's record is refused, never half read", () => {
  for (const bad of ["", "not json", "[]", "{}", JSON.stringify({ ...RUN, dir: "" }), JSON.stringify({ ...RUN, files: [1] }),
    JSON.stringify({ ...RUN, journals: "a" }), JSON.stringify({ ...RUN, notes: [null] }), JSON.stringify({ ...RUN, backups: [{ ok: "yes", message: "m" }] }),
    JSON.stringify({ ...RUN, backups: [{ ok: true }] })]) {
    assert.throws(() => readShopRun(bad), /shop files tool/, JSON.stringify(bad));
  }
});
