# Playbook: ship fast, fewer errors (14 Dec 2026)

Ranked for this repo by time and errors saved. Done = we already do it.

| # | Tip | Saves | State |
| --- | --- | --- | --- |
| 1 | Run your own tests before every push (a check Claude can run) | errors, red-run emails | rule 11 (new) |
| 2 | Balance CI shards by file time | about 1.5 min per run, one long shard no longer sets the pace | done (this PR) |
| 3 | Cache Blender, npm, browser | about 3 min per job | done |
| 4 | Cancel stale PR runs, never main | minutes | done |
| 5 | Small PRs, separate files per lane, no stacked PRs | merge conflicts | done |
| 6 | Merge only on fresh green with latest main | broken main | done |
| 7 | Lane brief, stall rule, PR packet, retro | wasted lanes | rules 9 to 14 (new) |
| 8 | Split the 485 s and 422 s files (looks-presets, app.browser) | the longest shard, about 4 min more | next: needs the test owners, not app source |
| 9 | Merge queue | repeated re-runs | needs owner's Settings, Branches |
| 10 | Affected tests only on PRs | minutes | not adopted: browser and render tests touch everything, and skips are failures |
| 11 | Hooks for rules that must never break | errors | candidate: pre-push hook that runs rules-hardcoded |

Sources: code.claude.com/docs/en/best-practices, docs.github.com (caching, concurrency, merge queue), cal.com CI blog, nx.dev flaky tests.
