# Security review, 12 Dec 2026 (read-only)

Asked for in the STATUS handoff before anything is hosted. No code was changed for it. Branch `main-075xgj` at e43c9c0.

## The short answer

**Today, on Dave's laptop, Ivaldi CAD is safe to use.** It listens only on the laptop itself, no costs reach the browser, no secrets are in the repo or its history, and no package has a known hole.

**It is not ready to be hosted.** It has no sign-in at all. Before it goes on any server, fix 1 and 2 below must be built, and that build needs Dave's yes on a host and a sign-in service (an outside account).

**Recommendation:** fix 3 now (small, local, closes the one real hole on the laptop), fixes 4 and 5 with it, and leave 1, 2 and 6 until Dave picks a host.

**Update, same day:** fixes 3, 4 and 5 are built on `main-075xgj`, each with its test first (`packages/server/test/security.test.ts`: it failed 3 of 3 before, passes 3 of 3 after; the app's browser tests pass with the new page rules on).

**Update, 13 Dec 2026:** fix 6 is built (DECISIONS, 13 Dec): one set of shop files and one render at a time on the server, a second refused in plain words, and the server goes on answering while shop files are made. Tests first in `packages/server/test/shop.test.ts` and `render.test.ts`. Fixes 1 and 2 still wait on Dave's yes on a host and a sign-in service.

## Ranked fixes

| # | How bad | Where | What is wrong | Proposed fix |
|---|---|---|---|---|
| 1 | High, once hosted | `packages/server/src/server.ts` (every route) | No sign-in and no per-person access. Anyone who can reach the server can list every design (customer names), save, make shop files and start renders. | Sign-in in front of every route (one company login to start, per-person later), HTTPS only, each person sees only their company's data folder. Needs a host and sign-in service: Dave's yes. |
| 2 | High, once hosted | `server.ts`, `fromThisApp()` | The write checks (Host must be localhost, Origin must match) only make sense on a laptop. On a host they refuse every real request, so someone would be tempted to switch them off. | Replace with a sign-in session cookie (SameSite=Strict) plus a per-session token on every POST. Do this in the same change as fix 1, never before. |
| 3 | Medium, today | `server.ts`, GET `/api/designs`, `/api/templates`, `/api/picture` | The GET routes do not check Host. A web page Dave visits could use "DNS rebinding" (a site that pretends to be 127.0.0.1) to read the design list, which holds customer names, and saved renders. Hard to pull off, but the fix is tiny. | Run the same Host check the POST routes use on every request, GET included (allow only `127.0.0.1:<port>` and `localhost:<port>`). Add a test first: a GET with `Host: evil.example` gets 403. |
| 4 | Low | `server.ts` line 276 (render) and line 125 (templates) | These two failure answers pass the raw error message to the page. It can hold a folder path on Dave's laptop. Every other route already logs the detail and shows plain words. | Log the detail to the console, show "The render failed. Try again; if it keeps happening, tell Dave." as the others do. |
| 5 | Low | `packages/app/index.html` (served by `server.ts`) | No security headers: no Content-Security-Policy, no `X-Content-Type-Options`, no `frame-ancestors`. | Send `Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; worker-src 'self'; frame-ancestors 'none'` and `X-Content-Type-Options: nosniff` on every answer. Test that the page still loads and the worker still builds. |
| 6 | Low, once hosted | `server.ts` `/api/shop` and `/api/render` | Shop files run in a way that stops the server answering anyone else for a few seconds, and renders run as long as Blender takes. There is no limit on how many can be asked for at once. Fine for one person; a problem for many. | Queue them, one at a time per person, and refuse a second while the first runs. Move shop files off the main thread. |
| 7 | Note | `goldens/` (about 150 files) | Real customer names are in file names and contents (Codey Gerarden, Client C, Client B, Client D, Client E, Client A). The repo is private, so this is fine today. It matters if the repo or a build is ever shared outside the company, and the design list shows these names to anyone who can open the app. | Keep the repo private. If it is ever shared, or the app hosted for anyone outside the company, swap the names for job numbers in a copy and keep the real goldens on the company drive. Dave's call; no change now. |

## What was checked and came back clean

| Check | Result |
|---|---|
| Costs, rates or margins in the browser bundle (`app.js`, `worker.js`) | None. Pricing is imported only by the command line and its own test. |
| Secrets in the repo and the whole git history | None found. No `.env`, `.pem` or `.key` file ever committed. `.gitignore` covers `.env`, `data/`, `out/`, `dist`. |
| `npm audit` (the app, and `spike/`) | 0 known holes in either. |
| Packages from outside the npm registry | None, apart from the repo's own workspaces. |
| Deploy files with secrets | There are no deploy files. |
| Source maps shipped to the browser | Off (`sourcemap: false`). |
| Where the server listens | 127.0.0.1 only. Nothing on the network can reach it. |
| Reading files outside the app folder by a crafted address | Blocked: every path is resolved and must stay inside `dist`. |
| `/api/picture` | Only `.png` files under the data folder's `renders/`. |
| Save, compare, shop and render input | Designs pass `checkDesign`; names pass `safeName` (no path tricks); bodies limited to 1 to 2 MB; shop files only from a saved version that matches exactly. |
| Contact details in committed files | Only the made-up ones in a test that checks they never reach a drawing. |

## What I could not check here

- How a real host would be set up: there is none yet (Dave's yes needed).
- A real Blender render through the app: Blender is on Dave's laptop only.
