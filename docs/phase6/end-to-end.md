# Phase 6 end to end: an agent's walk through the connector

_8 Dec 2026. The test is `packages/mcp/test/e2e.test.ts`; it runs in `npm test`._

## What was done

An agent's walk, done the way Claude would do it: the real connector was started as a child program (`node packages/mcp/src/server.ts --internal`), spoken to over stdio with the official MCP client, and two designs were taken from nothing to shop files **using only the tools**. No file was opened by hand and no command line was used.

- **A king platform bed** from the house template: made, changed once with a reason, checked, compared to its first version, overridden once (a nudge with a why), then cut list, parts, shop files, one render (front), price (internal) and the history.
- **A console with Client-D-like settings** (from `goldens/consoles/client-d-v3r7.case.json`): the same steps without the render.

Every run used a temporary folder for the job record (`IVALDI_DATA`, with `IVALDI_BACKUP=off`), the designs, the shop files and the render, deleted at the end. **Checked afterwards: nothing was written to `data/` in the repo (it does not exist), to `out/` in the repo (no file changed), or to the company Drive (`G:\My Drive\...\Ivaldi CAD\Job record` unchanged).** The test checks the same three places on every run.

## The walk, as a transcript

Paths are shortened to the file name. Prices are left out on purpose.

### The bed

| Call | Key part of the answer |
|---|---|
| `ivaldi_precedents { type: "bed", size: 85 }` | 32 beds we have built, the nearest 85 in first, each with its library entry and print. |
| `ivaldi_templates { template: "bed.platform@1" }` | Platform bed; size and finish required; head_h 44, foot_h 22, rail_z 6 and the rest by default. |
| `ivaldi_new { template: "bed.platform@1", params: { size: "king", finish: "black-matte" }, customer, job: "King platform", item: "Bed King", by: "Claude", why: "House platform bed, king", out: "Bed King v1.json" }` | Wrote Bed King v1.json. 73 parts, 247.7 lb. Checks PASS (12 PASS, 27 N/A). Recorded by Claude. |
| `ivaldi_set { design: v1, params: { foot_h: "24" }, by: "Dave", why: "Taller footboard" }` | Wrote Bed King v2.json beside it: foot_h (default) -> 24. 251.2 lb. Checks PASS. |
| `ivaldi_check { design: v2 }` | PASS, every check with what it measured and expected. |
| `ivaldi_compare { a: v1, b: v2 }` | params.foot_h -> 24; +3.5 lb; overall 80 x 85 x 44 (same); checks PASS -> PASS; cut list: footboard legs 21 -> 23, center post 9 -> 11, footboard panel frames 9 -> 11, footboard panels 8-3/8 -> 10-3/8 high. |
| `ivaldi_override { design: v2, action: "add", part: "slat.2", move: [0, "1/2", 0], by: "Brandon", why: "Clear the headboard bolt" }` | Wrote Bed King v3.json: slat.2 (Pine Slat 3x1 x 74) moved 0, 1/2, 0. Checks PASS. |
| `ivaldi_override { design: v3, action: "list" }` | 1 override: slat.2, with its why. |
| `ivaldi_cutlist { design: v3 }` | Steel (13 lines, side rails 80-5/8 [80.6414]), laser (end caps, bed plates), straps, wood (15 slats, 4 chevron panels), hardware; 251.2 lb. |
| `ivaldi_parts { design: v3 }` | 73 parts, overall 80 x 85 x 44 (X x Y x Z), each with its stock and weight. |
| `ivaldi_shop { pieces: [{ design: v3, qty: 1, tag: "King" }], drawn: "Claude", name, out, why }` | 14 files in 5 s: laser DXFs and zip, ProNest list, saw cut list (HTML, CSV, PDF), cut list CSV, steel list, buy list, STEP, GLB, design JSON. First line: "No drawing set for Bed King: sets are only laid out for picket beds so far." |
| `ivaldi_render { design: v3, view: "front", out }` | One 2400 x 1600 picture in 98 s on the GPU (run once by hand; the test renders it at 64 px, 1 sample). The picture shows the bed as built. |
| `ivaldi_price { design: v3 }` | The cost, price and margin table, with "INTERNAL: never send to a customer.", PLACEHOLDER on the rates that are not real yet and INCOMPLETE on the ones missing. |
| `ivaldi_history { job: "... King platform" }` | 8 entries: v1 by Claude, v2 by Dave "Taller footboard" (foot_h -> 24), v3 by Brandon "Clear the headboard bolt" (the override), each with its check, then the shop files (14 files). The same answer from the design file. |

### The console

| Call | Key part of the answer |
|---|---|
| `ivaldi_precedents { type: "console", size: 57 }` | 52 consoles, the nearest 57 in first. |
| `ivaldi_new { template: "case.console@1", params: { W: 57, D: 20, H: 17.25, bays: [ ...three bays... ], gusset_x: [11.25, 28.5, 45.75], dividers: true, back: "closed", ... }, ... }` | **First try refused** (fixed, see below): "params.bays must be a number or a string". After the fix: wrote Console v1.json, 103 parts, 132.6 lb. Checks FAIL: R68 (SKIP, not written yet). |
| `ivaldi_set { design: v1, params: { H: "18" }, ... }` | Refused, in plain words: "The door on bay 1: its boxes add up to 9-1/4", but they must fill the 10" inside its tube frame (door height 12 - 2)." |
| `ivaldi_set { design: v1, params: { H: 18, bays: [ ...wood boxes 5-1/2... ] }, by: "Dave", why: "Taller by 3/4 for the receiver" }` | Wrote Console 57 v2.json. 135.7 lb. |
| `ivaldi_set { design: v1, params: { W: "60" }, ... }` | Refused: the bays and stiles add up to 51", the case has 54" between the legs: "make the bays add up to 46"". A good refusal: it says what to do. |
| `ivaldi_check { design: v2 }` | Every check PASS except R68 (SKIP: "check not written yet (Phase 5, chunk 5e)"). |
| `ivaldi_compare { a: v1, b: v2 }` | params.H 17.25 -> 18, params.bays[0].door.boxes[0].h 4.75 -> 5.5 (and bay 3); overall 57 x 20 x 17-1/4 -> 57 x 20 x 18; 11 cut-list lines changed (legs 15-3/4 -> 16-1/2 and so on). |
| `ivaldi_override { design: v2, action: "add", part: "door.L.handle", ... }` | Refused: "door.L.handle is a bought item and has no position to move." |
| `ivaldi_override { design: v2, action: "add", part: "top.gusset.front.2", move: ["1/2", 0, 0], by: "Brandon", why: "Clear the centre divider weld" }` | Wrote Console 57 v3.json. |
| `ivaldi_cutlist`, `ivaldi_parts { design: v3 }` | Steel, laser (gussets, floor, dividers, backer), straps, wood (butcher block top, walnut boards), hardware (hinges, magnets, handles); 103 parts, 57 x 20 x 18. |
| `ivaldi_shop { pieces: [{ design: v3, tag: "Console" }], ... }` | **Refused by the shop tool** (fixed, see below): ""Console" is not a quantity". After the fix the connector says before anything runs: "pieces[0]: a tag goes after the qty ... Give qty too (1 for one piece), or leave the tag out." With qty 1: the shop files, no drawing set (as for the bed). |
| `ivaldi_price { design: v3, qty: 2 }` | INTERNAL table. Most console rates are INCOMPLETE (butcher block, hinges, laser parts, labour), so the totals leave most of the console out. |
| `ivaldi_history { job: "... Media console" }` | v1 by Claude, v2 by Dave, v3 by Brandon, each with what changed and its check, then the shop files. |
| `ivaldi_record { kind: "approval", design: v3, by: "Dave", why: "Customer said yes" }` | Recorded the approval (by hand, not in the test). `record backup` said there is no backup folder for a temp data folder: correct. |

## What worked

- Every step of both walks can be done through the tools alone, with who and why on every version, and the history reads back exactly that.
- Refusals are tool errors in plain words, and most say what to do instead (W 60: "make the bays add up to 46"").
- Money: only `ivaldi_price` gave a figure. No other answer in either walk had a dollar figure or a money key, the job record has none, and price is not offered without `--internal` (the plain connector refuses it).
- Nothing reached the real job record, the repo's `out/` or the company Drive.
- No em dash in any answer.

## What broke, and was fixed in the connector (`packages/mcp`)

Each got a test first (`e2e.test.ts`, and the argument test in `mcp.test.ts`), then the fix.

1. **A list or a yes/no parameter could not be given the natural way.** The console's `bays` and `gusset_x` written as JSON arrays, and `dividers: true`, were refused ("must be a number or a string"), although the template describes them as JSON. The agent had to know to write JSON inside a text. Now an array or object goes to the command as JSON text and true or false as yes or no. The plan's schema (`mcp-plan.md`) says so.
2. **A shop piece with a tag but no qty failed in the shop tool.** The connector built `file.json:Console`, which the command's own usage does not allow (`design.json[:qty[:tag]]`), and the shop tool answered ""Console" is not a quantity". Now the connector refuses before anything runs and says to give qty. The old test that expected `c.json:King` had the fault written into it; it now expects the refusal.
3. Small: input refusals said "a array", "a object"; now "an".

## Faults outside the connector (not fixed here: for whoever owns `packages/cli`, `packages/core` and the tools)

| # | Failing call | What came back | Expected |
|---|---|---|---|
| A | `ivaldi_templates { template: "case.console@1" }` (in-progress work on 8 Dec) | "Something went wrong (not a refusal, so tell Dave): case.console@1: the parameter "shelves" has no words in packages/cli/src/templates.ts" | The console template with shelves described, or listed under "Not built yet". Gone by the full `npm test` the same evening (the e2e test's templates call passed). |
| B | `ivaldi_set { design: console v1, params: { H: 18, bays: [...] }, ... }` | Text: "bays [object Object],[object Object],[object Object] -> [object Object],..." (`set` in `packages/cli/src/index.ts` shows a list with `String()`) | The changed paths as `compare` names them (bays[0].door.boxes[0].h 4-3/4 -> 5-1/2), or the list as JSON. |
| C | `ivaldi_precedents { near: console v3 }` | 4 matches for "case" (a bookcase, cabinets): the type is taken as the template's first word, `case` from `case.console@1` | The consoles (52 match "console"): take the type word from the template's name, not its family. |
| D | `ivaldi_templates { template: "case.console@1" }` (before the in-progress change) | "top_wood ... default undefined" (also top_stain, gusset_x, gusset_y, dividers) | "no default" or what happens when left out (the words are already in the line below it). |
| E | `ivaldi_check` on any console | FAIL, because R68 (door and drawer travel) is a SKIP until chunk 5e. `new`, `set` and `override` all answer exit 1 for every console, so an agent cannot tell a good console from a bad one by the result alone. | Known, Phase 5 chunk 5e. The test accepts R68 SKIP and nothing else, so it tightens by itself when 5e lands. |
| F | `ivaldi_override { part: "door.L.handle", ... }` | "door.L.handle is a bought item and has no position to move." | Plus what to do instead: where its place comes from (R38: the latch tube at mid-height) and that the door it is on can be moved. |
| G | `ivaldi_override { part: "no.such.part", ... }` | "The override names "no.such.part", but no part has that name." | Plus "See ivaldi parts for the roles (slat.2, door.L.tube.left ...)." |
| H | `ivaldi_shop` for a platform bed or a console | Files made, but "No drawing set ... sets are only laid out for picket beds so far." The shop summary in the guide promises a "shop drawing set and customer approval set". | The sets for these types, or the summary saying "(picket beds so far)" so the agent does not promise Dave an approval set. |
| I | `ivaldi shop "x.json:King"` on the command line | The command reads it as a tag, then the shop tool refuses it as a quantity. | The command refuses it itself with its usage, before the tool runs (the connector now never sends it). |
| J | `ivaldi_check` text | Every N/A row ends "expected " with nothing after it. | Cosmetic: leave out "expected" when there is nothing. |

**Fixed the same evening** in `packages/cli`, each with a test first (`packages/cli/test/walk-faults.test.ts`): B, C, D, F, G (with "Did you mean" for a role cut short), I and J. E: R68 is a real check since chunk 5e, so a good console now answers exit 0. H: the guide now says the sets are for picket beds so far; building them for platform beds and consoles is a question for Dave.

## What an agent still cannot do through the tools

1. **Make the shop drawing set or customer approval set for a platform bed or a console** (H above). The approval step therefore cannot be finished for these types without the picket-bed layout being extended.
2. **Open a precedent's full entry.** `ivaldi_precedents` points to a library file and says "open the full entry before drawing", but no tool reads it. Claude Code can open the file; the Claude app with only the connector cannot.
3. **Find a job's design files later.** `ivaldi_history` lists every version with who and why, but not where its file is. In a new conversation the agent has to know the path. Recommendation: the design entry in the record carries its file path.
4. **Change one field inside a list** (one door box's height). The whole `bays` list has to be sent again. Workable, since `compare` shows exactly what changed, but easy to get wrong by hand.
5. **See the render.** `ivaldi_render` answers with the picture's path, not the picture. Recommendation: also give it back as an image in the answer (a small copy).
6. **Wait for a long job with a default client.** The full-size render took 98 s. The MCP client library's default time limit is 60 s, so a client left at its default gives up before the picture is done. Claude Code and the Claude app use their own limits (not checked here). **Done the same day:** shop and render now run on a worker thread and, when the client asks for progress, send a beat every 5 s saying what they are doing; a client that resets its time limit on progress keeps waiting (`packages/mcp/test/progress.test.ts`). A client that does not ask for progress, or does not reset on it, still has its own limit.
7. **Shelves** in a console (not built yet, by decision) and **a real price for a console** (most of its rates are missing).

## How the test runs

`packages/mcp/test/e2e.test.ts`: three tests in one file. One connector over stdio with `--internal`, one temp folder deleted at the end. The render is in the test at 64 px and 1 sample (a few seconds of Blender, as the render package's own tests do); no Blender is a failure, not a skip. The full-size front view (about a minute and a half) was run once by hand on 8 Dec and is not in the test.

Open: twice in a full `npm test` on 8 Dec, the e2e test's temp folder (and once the progress test's) was left in the Windows temp folder with no error, although each test deletes its own at the end and does so when the two files run alone or together. Only the temp folder is affected (never `data/`, `out/` or the Drive); the leftovers were deleted by hand. Likely cause: the MCP library's `close()` waits for the server's close on a timer that does not keep Node running, so the test process could end inside its clean-up without an error. Since the same evening both tests keep Node running while they close, read the server's standard error (an unread pipe can hold up the close), and delete the folder on exit as well. Not yet confirmed in a full `npm test` (the graphics card was held by stuck Blender runs that night).
