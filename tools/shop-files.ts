// Writes a job's shop files to out/<job> - Run <n>/: the laser folder (DXFs, ProNest_Part_List.csv)
// and its zip, the saw cut list (printable page and CSV), each piece's cut list,
// the steel list for Kyle and Tone, the buy list for Brandon, each piece's
// STEP, GLB and design JSON in Exports/, and each piece's shop drawing set and
// customer approval set in Drawings/ (picket and platform beds, consoles, bars, tables and
// designs drawn from scratch so far; --drawn names who drew it).
// Each piece's design, its check result and the files made for it go in the job
// journal (data/journal/, or IVALDI_DATA; --why says why the files were made).
//
// Nothing is made for a design whose checks FAIL or SKIP: "skips are failures"
// (QA 2026-12-09, C2). Each run is made in a folder of its own and named
// "<job> - Run <n>" only once every file is written, so a run never changes a
// byte of an earlier one and no folder mixes two versions' laser files (C1).
// Every option is checked before anything is made (M6), and every file is
// written inside the run's folder (H2).
// --json prints one record of the run (packages/shop/src/run.ts) in place of the words: "ivaldi shop" and the app read it.
// Usage: node tools/shop-files.ts <design.json>[:qty[:tag]] ... --drawn "Name" [--name "Job"] [--subtitle "..."] [--date 12/8/2026] [--saw Dennis] [--out dir] [--why "..."] [--json]
// Example: node tools/shop-files.ts fixtures/beds/queen.design.json:2:Queens fixtures/beds/king.design.json:1:King --name "Codey Gerarden Beds r2"
import fs from "node:fs";
import path from "node:path";
import { activeBought, buildDesign, cutList, intentOf, nameText, nothingToMake, Refusal, safeName, solidsNotChecked, solidsNotInText, solidsWith, walk, type Design, type Part } from "@gerarden-cad/core";
import { failed, runChecks } from "@gerarden-cad/geom";
import { SCRATCH_TEMPLATE, approvalName, approvalSet, hasShopSet, layShopSet, renderCover, setName, shopDrawingSet, type LaidSet } from "@gerarden-cad/drawings";
import { renameSettled } from "./rename-settled.ts";
import { backupJob, journalFile, jobName, plainOf, recordCheck, recordDesign, recordOutput } from "../packages/server/src/journal.ts";
import { boughtShapes, readAll } from "../packages/server/src/bought.ts";
import { onlyIfBuilt } from "../packages/server/src/solids.ts";
import { cutListCSV, exportName, exportsOf, notPrinted, pieceSpec, laserPack, orderCSV, orderLists, sawList, sawListCSV, sawListHTML, sawListPDF, shopSolids, zip, NO_SOLID, SHOP_RECORDING_FAILED, shopRecordingFailureText, shopRunText, type Piece, type Shape, type ShopRun, type ShopSolid } from "@gerarden-cad/shop";

const refuse = (msg: string): never => { console.error(msg); process.exit(2); };
const EM = String.fromCharCode(0x2014);

const args = process.argv.slice(2);
const asJson = args.includes("--json");
if (asJson) args.splice(args.indexOf("--json"), 1);
const opt = (k: string) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const name = opt("--name"), subtitle = opt("--subtitle") ?? "", saw = opt("--saw") ?? "";
const given = opt("--date");
const drawn = opt("--drawn");
const why = opt("--why") ?? "Shop files made";
const out = path.resolve(opt("--out") ?? path.resolve(import.meta.dirname, "../out"));
if (args.length === 0) refuse("Give one or more design files, as file[:qty[:tag]].");
if (!drawn) refuse('Give --drawn "Name" for DRAWN in the drawing title block.');

// Every option, before anything is made.
for (const [k, v] of [["--drawn", drawn], ["--name", name], ["--subtitle", subtitle], ["--saw", saw], ["--date", given], ["--why", why]] as const) {
  if (v?.includes(EM)) refuse(`${k} has an em dash in it; the house rule is never to use one. Use a plain hyphen instead. Nothing was written.`);
  if (v !== undefined && /[\u0000-\u001f\u007f]/.test(v)) refuse(`${k} has a line break or other control character in it. Nothing was written.`);
}
if (given !== undefined) {
  const m = given.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const d = m ? new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2])) : undefined;
  if (!m || !d || d.getMonth() !== Number(m[1]) - 1 || d.getDate() !== Number(m[2])) refuse(`--date must be a date, as 12/9/2026, not "${given}". Nothing was written.`);
}
if (name !== undefined) {
  try { nameText("--name", name); } catch (e) { if (e instanceof Refusal) refuse(`${e.message} Nothing was written.`); throw e; }
}

const who = { by: drawn!, why };
const specs = args.map((a) => {
  try {
    const s = pieceSpec(a);
    if (s.tag !== undefined) nameText("the tag", s.tag);
    return s;
  } catch (e) { if (e instanceof Refusal) return refuse(e.message); throw e; }
});

// Build and check every piece first: a design that fails, or a check that is skipped, makes nothing.
const pieces: Piece[] = [];
// The day each piece's version was saved in the job record: the date on its papers, so the same design makes the same papers.
const saved = new Map<Piece, Date>();
// Each piece's modelled solids and any bought part with no shape, by name, and what some file does not have of a piece's solids, in words (PLAN.md 2.8d).
const modelled = new Map<Piece, string[]>(), leftOut: string[] = [];

/** The shapes of a design's solids, and why a bought part's could not be had. */
async function shapesOf(design: Design, parts: Part[]): Promise<{ solids: ShopSolid[]; not: { name: string; why: string }[] }> {
  const lines = solidsWith(parts), not: { name: string; why: string }[] = [], shapes = new Map<string, Shape[]>();
  if (!lines.length) return { solids: [], not };
  const { initKernel } = await import("@gerarden-cad/brep");
  await initKernel();
  let { drawn } = walk(design);
  // As the modeller has them (server solids.ts): a hole or a shell sizes its sketches first.
  if (drawn.some((s) => (s.kind === "hole" || s.kind === "shell") && !s.off)) drawn = await (await import("@gerarden-cad/solver")).solveSolidPreviewSketches(drawn);
  const bought = activeBought(drawn), files = await readAll(bought);
  for (const step of bought) {
    try {
      const { shapes: bodies, bad } = boughtShapes(step, files.get(step.name)!);
      if (bad) throw new Refusal(bad);
      shapes.set(step.name, bodies);
    } catch (e) { if (!(e instanceof Refusal)) throw e; not.push({ name: step.name, why: e.message.replace(/\.$/, "") }); }
  }
  return { solids: shopSolids(drawn, lines, shapes), not };
}
const bad: string[] = [];
const read = [];
for (const spec of specs) {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(spec.file!, "utf8")); } catch { refuse(`"${spec.file}" is not a readable design file.`); }
  let b: ReturnType<typeof buildDesign> | undefined, no: unknown, solids: string[] = [];
  try { b = buildDesign(raw); } catch (e) { no = e; }
  // Every piece is looked at before any is recorded: one step that is not built, in any of them, and nothing is written.
  try { if (b) solids = await onlyIfBuilt(b.design); } catch (e) { if (e instanceof Refusal) refuse(e.message); throw e; }
  read.push({ ...spec, raw, b, no, solids });
}
for (const { file, qty, tag, raw, b, no, solids } of read) {
  let at = "";
  // A design drawn from scratch with nothing drawn yet has nothing to make, so nothing is recorded either (QA R-08).
  if (b && b.parts.length === 0 && !solids.length) refuse(`${path.basename(file!)}: ${nothingToMake(b.design.item, solids, "shop files").message} Nothing was written.`);
  try {
    // Recorded, with its check, before a refusal is said: a design that will not build is in the job record too.
    at = recordDesign(raw, who).entry.at;
    recordCheck(raw, who.by);
    if (no !== undefined) throw no;
  } catch (e) {
    if (e instanceof Refusal) refuse(`${path.basename(file!)}: ${e.message}`);
    // The job record that cannot be read or written: its own words, with the name of its file.
    const plain = plainOf(e);
    if (plain) refuse(`${plain.why} ${plain.todo}. No shop files were made.`);
    throw e;
  }
  const fails = failed(runChecks(b!.parts, intentOf(b!.design)));
  if (fails.length) bad.push(`${b!.design.item} ${b!.design.version}: ${fails.map((c) => `${c.rule} ${c.name} (${c.state})`).join(", ")}`);
  // A solid that is not checked, or so near a limit that it may be over, is no pass: the files wait until it is settled
  // (PLAN.md 2.8c, 2.8d). A bought part is not made here, so only a part too near it holds the files back.
  const listed = solidsWith(b!.parts), unchecked = solidsNotChecked(listed.filter((s) => !s.bought)).why;
  for (const s of listed) {
    if (Object.hasOwn(unchecked, s.name)) bad.push(`${b!.design.item} ${b!.design.version}: ${s.name} is not checked: ${unchecked[s.name]}`);
    else if (s.check?.near) bad.push(`${b!.design.item} ${b!.design.version}: ${s.name} is not checked: ${s.check.why}`);
  }
  pieces.push({ design: b!.design, parts: b!.parts, ...(qty ? { qty: Number(qty) } : {}), ...(tag ? { tag } : {}) });
  saved.set(pieces.at(-1)!, new Date(at));
  modelled.set(pieces.at(-1)!, solids);
}
if (bad.length) {
  refuse([`No shop files were made: ${bad.length === 1 ? "a design does" : `${bad.length} designs do`} not pass every house-rule check, and a skipped check counts as a failure.`,
    ...bad.map((l) => `  ${l}`), `Fix the design (ivaldi check names what each rule measured and expected), or ask Dave.`].join("\n"));
}

// The shapes are made only once every piece has passed, and before anything is written.
for (const pc of pieces) {
  const own = (where: string, name: string, why: string) => leftOut.push(`${pc.design.item} ${pc.design.version}: ${solidsNotInText([name], where)} ${name}: ${why}.`);
  try {
    const { solids, not } = await shapesOf(pc.design, pc.parts);
    if (solids.length) pc.solids = solids;
    for (const { name, why } of not) { own(NO_SOLID.shape, name, why); modelled.get(pc)!.push(name); }
    for (const s of solids) if (s.notFlat !== undefined) own(NO_SOLID.laser, s.line.name, s.notFlat);
    for (const { name, why } of sawList([pc]).notHere) own(NO_SOLID.saw, name, why);
  } catch (e) { if (e instanceof Refusal) refuse(e.message); throw e; }
}

const first = pieces[0]!.design;
const dayOf = (d: Date) => given ?? d.toLocaleDateString("en-US");
const date = dayOf(new Date(Math.max(...[...saved.values()].map(Number))));
// The papers carry the whole name; the folder and the files the name a disk takes.
const title = name ?? `${first.customer} ${first.job}`, job = safeName(title);
// Every sheet is laid out before anything is written, so a piece too big to draw is refused with nothing on the disk (step
// 2.44c). The pictures, which need a browser, are made after the other files.
const flatOnly = new Set(pieces.filter((pc) => pc.parts.some((p) => p.shape === "sheet" && p.sheetMetal)));
const laid = new Map<Piece, LaidSet>();
for (const pc of pieces) if (!flatOnly.has(pc) && hasShopSet(pc.design.template)) {
  try { laid.set(pc, await layShopSet({ ...pc.design, qty: pc.qty ?? pc.design.qty }, { solids: modelled.get(pc)!, modelled: pc.solids ?? [] })); } catch (e) { if (e instanceof Refusal) refuse(`${e.message} No shop files were made.`); throw e; }
}

/** What a disk or a folder did not let be done, in words with the name of the file or folder; undefined for any other error. */
const DISK: Record<string, string> = {
  ENOSPC: "the disk is full", EDQUOT: "the disk is full", EACCES: "this computer does not let it be written there, or another program has it open", EPERM: "this computer does not let it be written there, or another program has it open",
  EROFS: "the disk can only be read", EBUSY: "another program has it open", ENOTDIR: "a file stands where its folder should be", EEXIST: "a file of that name is there already",
};
const disk = (file: string, e: unknown): Refusal | undefined => {
  const { code, message } = e as NodeJS.ErrnoException, why = DISK[code ?? ""] ?? Object.entries(DISK).find(([k]) => message?.includes(`${k}:`))?.[1];
  return why && !(e instanceof Refusal) ? new Refusal(`"${file}" could not be written: ${why}. The shop files were stopped there.`) : undefined;
};

// The run is made in a folder of its own, then named "<job> - Run <n>" once every file is in it.
const making = (() => {
  try {
    fs.mkdirSync(out, { recursive: true });
    return fs.mkdtempSync(path.join(out, `${job} - partial `));
  } catch (e) { const said = disk(out, e); if (said) refuse(`${said.message} Nothing was kept.`); throw e; }
})();
const root = path.resolve(making) + path.sep;
const written: string[] = [];
// What was not made, and why, in plain words: part of the run's record.
const notes: string[] = [];
// Which piece each file was made for; a file for the whole job has none.
const owner = new Map<string, Piece | undefined>();
const put = (rel: string, data: string | Buffer, piece?: Piece) => {
  const p = path.resolve(making, rel);
  if (!p.startsWith(root)) throw new Refusal(`"${rel}" would be written outside the job folder. Nothing was kept.`);
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, data, { flag: "wx" });
  } catch (e) {
    throw disk(rel, e) ?? new Refusal(`"${rel}" could not be written: ${(e as Error).message}. The shop files were stopped there.`);
  }
  written.push(rel); owner.set(rel, piece);
};

let dir: string;
try {
  const pack = laserPack(pieces, job);
  const laser = [...pack.files.map((f) => ({ name: f.name, data: f.text })), { name: "ProNest_Part_List.csv", data: pack.csv }];
  for (const f of laser) put(path.join("Laser", f.name), f.data);
  put(path.join("Laser", `${job} - Laser DXFs.zip`), zip(laser));

  const s = sawList(pieces);
  put(`${job} - Saw Cut List.html`, sawListHTML(s, { title, subtitle, date, saw }));
  put(`${job} - Saw Cut List.csv`, sawListCSV(s));
  put(`${job} - Saw Cut List.pdf`, Buffer.from(await sawListPDF(s, { title, subtitle, date, saw })));
  for (const pc of pieces) {
    const d = pc.design, n = pc.qty ?? d.qty;
    put(safeName(exportName(d), ` - Cut List${n > 1 ? ` (QTY ${n})` : ""}.csv`), cutListCSV(cutList(pc.parts), pc.solids), pc);
  }
  const o = orderLists(pieces);
  put(`${job} - Steel list (Kyle and Tone).csv`, orderCSV(o.kyleTone));
  put(`${job} - Buy list (Brandon).csv`, orderCSV(o.brandon));
  notes.push(...notPrinted(pieces, { job: title, subtitle, saw, "drawn by": drawn }));
  for (const pc of pieces) {
    if (flatOnly.has(pc)) {
      const d = pc.design;
      put(path.join("Exports", safeName(exportName(d), ".design.json")), JSON.stringify(d, null, 2) + "\n", pc);
      notes.push(`This Shop run includes the developed laser DXF for ${d.item} and omits its 3D exports and drawing sets.`);
      const names = (pc.solids ?? []).map((s) => s.line.name);
      if (names.length) leftOut.push(`${d.item} ${d.version}: ${solidsNotInText(names, NO_SOLID.bent)}`);
      continue;
    }
    const e = await exportsOf(pc.design, pc.solids);
    put(path.join("Exports", `${e.base}.step`), Buffer.from(e.step), pc);
    put(path.join("Exports", `${e.base}.glb`), Buffer.from(e.glb), pc);
    put(path.join("Exports", `${e.base}.stl`), Buffer.from(e.stl), pc);
    put(path.join("Exports", `${e.base}.design.json`), e.json, pc);
  }
  for (const pc of pieces) {
    if (flatOnly.has(pc)) continue;
    if (!hasShopSet(pc.design.template)) {
      notes.push(`No drawing set for ${pc.design.item}: sets are only laid out for picket and platform beds, consoles, bars, tables and designs drawn from scratch so far.`);
      continue;
    }
    const d = { ...pc.design, qty: pc.qty ?? pc.design.qty };
    // The browser that draws the picture keeps files of its own, so a full disk may be met there too.
    const cover = await renderCover(d, undefined, pc.solids).catch((e: unknown) => { throw disk(path.join("Drawings", setName(d)), e) ?? e; });
    const set = { drawn: drawn!, date: dayOf(saved.get(pc)!), cover, solids: modelled.get(pc)!, modelled: pc.solids ?? [] };
    put(path.join("Drawings", setName(d)), Buffer.from(await shopDrawingSet(d, set, laid.get(pc))), pc);
    // The customer's set needs the words the customer reads (drawing.customer); leg tables have none yet (WORKLIST A9). A
    // design drawn from scratch has its words made from what is drawn (QA NEW-05, Dave 12 Dec 2026), so it always has one.
    if (!(d.template === SCRATCH_TEMPLATE || buildDesign(d).customer)) {
      notes.push(`No approval set for ${d.item}: it has no customer notes yet; the shop drawing set is made.`);
      continue;
    }
    // A customer set that cannot be made (shop words in a name a person typed, "Welding Table") is said in plain words and
    // the shop's own files are kept: they need no customer words (QA R2-02; main kept them when scratch designs had no set).
    let approval: Uint8Array;
    try { approval = await approvalSet(d, set); } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      notes.push(`No approval set for ${d.item}. ${e.message} The shop files are made.`);
      continue;
    }
    put(path.join("Drawings", approvalName(d)), Buffer.from(approval), pc);
  }
  if (leftOut.length) {
    notes.push(...leftOut);
    put("Solids left out.txt", [...leftOut, "Every other file here has them, and so does the design file in Exports.", ""].join("\r\n"));
  }
  // Every file is in: the run takes the next free number.
  const runs = fs.readdirSync(out).map((f) => f.startsWith(`${job} - Run `) ? Number(f.slice(job.length + 7)) : NaN).filter((n) => Number.isInteger(n));
  let n = Math.max(0, ...runs) + 1;
  while (fs.existsSync(path.join(out, `${job} - Run ${n}`))) n++;
  dir = path.join(out, `${job} - Run ${n}`);
  // A scanner holding a new file for a moment would otherwise lose the run.
  try { renameSettled(making, dir); } catch (e) { throw disk(path.basename(dir), e) ?? e; }
} catch (e) {
  // A run that stops part way leaves nothing behind: the folder it was made in is its own.
  let left = "";
  try { fs.rmSync(making, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }); } catch { left = ` The unfinished folder "${path.basename(making)}" could not be taken away: delete it by hand.`; }
  if (e instanceof Refusal) refuse(`${e.message}${left || (/Nothing was/.test(e.message) ? "" : " Nothing was kept.")}`);
  if (left) console.error(left.trim());
  throw e;
}
function finishRun(dir: string): void {
  try {
    // One output entry per piece: its own files, then the files made for the whole job (marked shared).
    for (const pc of pieces) {
      const files = written.filter((w) => owner.get(w) === pc || owner.get(w) === undefined).map((w) => ({ name: w, ...(owner.get(w) ? {} : { shared: true }) }));
      recordOutput(pc.design, dir, files, who);
    }
  } catch {
    // The rename already placed all files. Keep the run and report only the folder name.
    const folder = path.basename(dir);
    if (asJson) console.log(JSON.stringify({ recordingFailedIn: folder }));
    else console.error(shopRecordingFailureText(folder));
    process.exitCode = asJson ? SHOP_RECORDING_FAILED : 1;
    return;
  }
  // Whether each job record reached its backup folder, said every time (QA 2026-12-09, M4).
  const record: ShopRun = {
    dir, files: written, notes,
    journals: [...new Set(pieces.map((pc) => journalFile(jobName(pc.design))))],
    backups: [...new Set(pieces.map((pc) => jobName(pc.design)))].map((j) => { const b = backupJob(j); return { ok: b.ok, message: b.message }; }),
  };
  console.log(asJson ? JSON.stringify(record) : shopRunText(record));
}
finishRun(dir);
