> **History, not a plan. Do not work from this page.** `PLAN.md` is the only file that sets the order of work (Dave, 24 Dec 2026). The screen described here (look A, Workshop, the ribbon) is replaced and is not the target.

# Ivaldi CAD: handoff to the Duet channel (11 Dec 2026)

Claude Duet channels share one memory and read the rules message at the top of each channel first
(claude.com, "Work has a new rhythm with Claude Duet", 10 Dec 2026). Duet runs in the cloud: it
cannot read this repo or the laptop's Claude Code skills itself. It works on the code by starting
or messaging a Claude Code session on Dave's PC, which reads the files below.

Make a channel named **ivaldi-cad** and send two messages: **message 1** (the rules) first, then
**message 2** (the brief).

---

## Message 1: rules for this channel

Rules for the ivaldi-cad channel. Follow them in every job here.

1. This channel is Ivaldi CAD only (Ergane Group's furniture CAD for Gerarden Fabrication). Other topics go to their own channels.
2. Never contact a customer, supplier or anyone outside the company. Draft only, and never send, post, publish or schedule without asking me. Drafts for Kyle or Brandon come to me.
3. Code work happens in a Claude Code session on my computer in `%USERPROFILE%\Documents\codeBase\gerarden-cad`, which reads `CLAUDE.md` and follows it. Do not change code any other way.
4. Never use an em dash. Inches. Ask me before deciding any construction the house rules do not decide, as multiple choice with your pick first.
5. No outside accounts, hosting, domains, paid tools or installs without my yes. Costs and margins never go in anything a customer or a browser sees.
6. Keep the laptop usable: one Claude Code session on this repo at a time unless I say otherwise.
7. Message me only for a decision, a sign-off or something finished; batch questions. Plain words, result first, pictures over prose.

---

## Message 2: the brief

You are taking over **Ivaldi CAD** (code name `gerarden-cad`), Ergane Group's light, browser-based, parametric furniture CAD, built first for Gerarden Fabrication to replace Fusion. Dave Williams (COO) owns it. Codey Gerarden owns the company, Kyle Milligan runs operations and the laser, Brandon Jubert is lead fabricator.

**Repo:** GitHub `gerarden-cad`, branch `main`, on Dave's laptop at `%USERPROFILE%\Documents\codeBase\gerarden-cad`. Last commit `674d08c` (roadmap brought up to date), everything pushed.

**Read first, in this order:** `CLAUDE.md` (the rules), `HANDOFF.md` (the full brief), `STATUS.md` (where things stand, newest first), `PLAN.md`, `DECISIONS.md` (every decision Dave made, dated), `docs/roadmap.html` (printed as `docs/Ivaldi CAD Roadmap.pdf`).

## Where it stands

- **Phases 0 to 6 are built.** Core and beds, geometry and checks, shop outputs (drawings, cut lists, laser DXFs, STEP, GLB), renders, every furniture type, and the Claude connector (`ivaldi` command and the `ivaldi-cad` connector).
- **Phase 5 finished 11 Dec:** all 14 golden jobs rebuilt and passing (the pipe shelves were dropped by Dave). Each difference from the Fusion originals is logged in `goldens/KNOWN-DIFFERENCES.md` with Dave's dated OK.
- **Tests:** 892 passed, 0 failed, 0 skipped.
- **Now: Phase 7, proof in the shop** (`PROOF.md`). Four sign-offs, none in yet: Kyle nests a laser pack in ProNest, Brandon checks a print set against Fusion's, Dave signs the renders, and one live job is run both ways (Fusion and Ivaldi CAD).
- **Then Phase 8, deploy**, only after every golden passes and Dave signs off.

## Work in flight

- A separate session, "Phase 7: ready a live job both ways", is picking an upcoming job with Dave (candidates from gfd-design-agent: Client C bar v9, Client V v4, Client AD) to build in Ivaldi CAD for proof 4. Check its result before starting the same work.

## Waiting on people (nothing has been sent to anyone)

- **Kyle:** the king bed laser pack test (`docs/phase7/king-proof-asks.md`); the island caster questions, welded or bolted and the measured height (`docs/phase5/island-kyle-questions.md`).
- **Brandon:** the king bed print set check (same asks file); his markup of the Client A tower and display prints; ledgers at his next markup.
- **Dave:** sign the renders (proof 3); sign the Phase 1 bed cut-list transcriptions; real labour and shop rates for pricing (placeholders now); add the 2 x 2 keyhole plates and pads to R57's plate list in the design standards (the Drive is read-only to Claude).
- **Electrician:** driver and switch places for the Client A hutch lights.
- **Later:** the river top option for Client B's island.

## Rules that are not up for negotiation (full list in CLAUDE.md)

- Never contact a customer, supplier or anyone outside the company. Drafts go to Dave.
- Never use an em dash, anywhere.
- Inches; Z up; X length, Y depth (0 at the front), Z height.
- Costs, rates and margins never reach a browser bundle, nor core source.
- No secrets in the repo, a commit or a chat. No outside accounts, hosting or installs without Dave's yes.
- Never re-bless a golden. Skips are failures. A fault gets a test before it gets a fix.
- `gfd-design-agent` and `gorilla-tables` are read-only; Woodgrid code may never be used. The Drive design standards are read-only.
- Do not invent construction: ask Dave with a recommendation, multiple choice, recommendation first.

## How to work

- Laptop has 16 GB and runs Fusion alongside: at most two helpers, helpers run only their own test files, one full `npm test` at a time (about 15 minutes, in the background), before each commit.
- Each chunk: test first, full run, a dated `STATUS.md` entry, commit with the why (ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`), push. Run chunks back to back without asking.
- Fusion through the API only, never save.
- Post progress to Fleet (project id `gerarden-cad`) at the start, at milestones and before stopping, with an honest ETA; put every question for Dave in `waiting`.
- Talk to Dave in plain words, result first, visuals over prose.

**Now:** Dave picked proof 3, the renders, as the next Phase 7 item (11 Dec); proofs 1 and 2 (Kyle, Brandon) stay unsent until he says. The Claude Code session "Ivaldi CAD" on his PC is preparing the renders for his sign-off. Start by asking that session where they stand.
