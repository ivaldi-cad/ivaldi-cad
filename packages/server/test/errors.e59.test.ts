// Step 2.18, row E59: a date is a day off in another time zone. Versions saved either side of midnight by "ivaldi new" and
// "ivaldi set" with the computer's clock and zone faked, then listed by "ivaldi history". There is no day filter yet (11.2),
// and the date a drawing prints is not tried here.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-days-"));
after(() => fs.rmSync(temp, { recursive: true, force: true }));
// The clock stands still at FAKE_NOW.
const CLOCK = "data:text/javascript," + encodeURIComponent("const at = Date.parse(process.env.FAKE_NOW), Real = Date; globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(at); } static now() { return at; } };");

test("Part of E59: versions saved at 11:55 pm and 12:05 am show their own local day, in order, with the computer set to New York, London, Sydney and a zone it does not know (no day filter yet; drawing dates not tried)", () => {
  // [zone, 31 Dec 2026 11:55 pm there, 1 Jan 2027 12:05 am there]; a zone it does not know is kept as universal time.
  for (const [zone, before, after_] of [
    ["America/New_York", "2027-01-01T04:55:00Z", "2027-01-01T05:05:00Z"],
    ["Europe/London", "2026-12-31T23:55:00Z", "2027-01-01T00:05:00Z"],
    ["Australia/Sydney", "2026-12-31T12:55:00Z", "2026-12-31T13:05:00Z"],
    ["Mars/Olympus", "2026-12-31T23:55:00Z", "2027-01-01T00:05:00Z"],
  ] as const) {
    const data = path.join(temp, zone.replace("/", "-")), file = path.join(data, "designs", "bed.json");
    const ivaldi = (now: string, ...args: string[]) => {
      const r = spawnSync(process.execPath, ["--import", CLOCK, path.join(ROOT, "packages/cli/src/ivaldi.ts"), ...args], { encoding: "utf8", env: { ...process.env, TZ: zone, FAKE_NOW: now, IVALDI_DATA: data, IVALDI_BACKUP: "off" } });
      assert.equal(r.status, 0, `${zone}: ${r.stdout}${r.stderr}`);
      return r.stdout;
    };
    ivaldi(before, "new", "bed.platform@1", "--param", "size=queen", "--param", "finish=black-matte", "--customer", "Shop Stock", "--job", "Days", "--item", "Bed", "--by", "Test", "--why", "First", "--out", file);
    ivaldi(after_, "set", file, "size=king", "--by", "Test", "--why", "Wider");
    const versions = ivaldi(after_, "history", "Shop Stock Days").split("\n").filter((l) => / design /.test(l)).map((l) => l.trim().split(/  +/).slice(0, 3));
    assert.deepEqual(versions, [
      ["12/31/2026, 11:55:00 PM", "design", "Bed v1"],
      ["1/1/2027, 12:05:00 AM", "design", "Bed v2"],
    ], zone);
  }
});
