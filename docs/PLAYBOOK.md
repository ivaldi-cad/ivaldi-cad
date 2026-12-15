# Playbook: ship fast, fewer errors (15 Dec 2026)

Full cited research: `docs/PLAYBOOK-research.md` (about 80 sources read, measured vs anecdote labelled). Done = we already do it.

## Top 10 changes, ranked

1. **Harden the no-skip gate** for `todo`, `only` and `--test-skip-pattern` (Node documents that `todo` failures do not change the exit code). Not done: verify first.
2. **PreToolUse hooks** blocking `--no-verify`, force push and edits to `goldens/` (a hook gave zero slips; a CLAUDE.md line held about 80%). Not done.
3. **Terse, greppable test output** (counts, one line per failure, details to a file). Saves Claude reading cost. Not done.
4. **PR packet lists tests added, changed and removed**, so a quietly edited assertion shows. Rule 12 exists; add the line.
5. **Trim CLAUDE.md** to commands, hard rules and gotchas; history to docs.
6. **Track cycle time and rework** in each retro. METR measured developers 19 percent slower while feeling 20 percent faster.
7. **Name the files each lane owns**; `symlinkDirectories` for `node_modules` in worktrees.
8. **CI**: refresh shard weights off the PR path, `timeout-minutes` from p99, split the slowest render file.
9. **CodeRabbit free for open source** for first-pass PR review (needs Dave's yes).
10. **Golden diversity**, and use Fusion output as a bisect reference (the C compiler agents passed their tests yet were judged not production ready).

## Already done
Caching (Blender, npm, browser), PR-only run cancel, 12 shards cut by file time (PR 62), small PRs, one merger, fresh green on latest main, lane brief and stall rule (rules 9 to 14), fault gets a test first.

## Not adopted
Affected-tests-only on PRs: needs an always-run matrix plus a plan job so `test (1)` to `test (12)` still report; render and browser tests touch everything, so the saving is small and a miss is costly. Agent teams: about 7x tokens. TDD as a prompt ritual: contested.

## CI measured (PR 62)
Slowest job was 633 s before. Balanced run: 654 s, wall 10:58 against 10:36 to 10:41 on main. No gain yet: the render files vary 2x between runners (case-goods-render 294 s then 606 s), so one file sets the pace. Next step is splitting that file, not more packing.
