# Setup: work on Ivaldi CAD from any computer

Everything needed is in this repo. Nothing lives only on one PC.

## Windows (home PC, work laptop)

1. Install Git and Claude Code, then `git clone https://github.com/SafetyDav3/gerarden-cad` and open the folder.
2. Run one command: `powershell -ExecutionPolicy Bypass -File tools\setup-windows.ps1`
   - It checks Node 22+, Python 3.10+ and Blender 4.5 LTS. If one is missing it prints the `winget` line to install it; run that and run the setup again.
   - Then it installs npm packages, Python libraries and the test browser, makes `.env`, and runs the preflight.
3. `npm test` runs everything. `npm run app` starts the app.

## Cloud (Claude Code on the web, GitHub Actions)

Nothing to do. `.claude/hooks/session-start.sh` runs `tools/setup-cloud.sh` (npm, Python libraries, Blender 4.5.10 as the `bpy` module, headless browser). By hand: `bash tools/setup-cloud.sh`.

## Settings (`.env`)

Copy `.env.example` to `.env`. Every line is optional. `.env` is git-ignored. Real environment variables win over `.env`.
No secrets are needed to build, test or run. If one ever is, it goes in `.env` or the computer's own environment, never in git.

## Public engine, private shop data

The engine is one repo; customer and shop data is kept in a private repo, `SafetyDav3/gerarden-private-data`. On Windows, `node tools/fetch-private.mjs` (the Windows setup runs it) clones it into `private-data/` (git-ignored) when it finds a token: `IVALDI_PRIVATE_TOKEN` in `.env`, or `GH_TOKEN`, or your `gh auth login`. With no token it says so and carries on; the engine and its tests do not need it. Make the token at github.com, Settings, Developer settings, fine-grained token, read-only on that one repo, and keep it only in `.env`. Cloud sessions run it by hand when they need the data.

## What is in the repo so no PC is special

- Design agent data (precedent index, shop drawing library, geometry digest): `design-agent-data/`. Used when `IVALDI_PRECEDENTS` is unset and `Documents/codeBase/gfd-design-agent` is not in your user folder.
- Fonts: `tools/fonts`. Goldens: `goldens/`. Python pins: `tools/requirements.txt`.

## Claude Code plugins used on the home PC

agent-protocols, claude-security, desktop-commander, fusion-bridge, gfd-printer, google-multi-account, megapowers, playwright, ralph-loop, review-council, superpowers, typescript-lsp. The repo's own `.claude` (settings, hooks, skills, agents) travels with the clone. The gfd-* skills (design-check, knowledge, revision, quote-gate, approval, fab-qc, plate-check) come from `SafetyDav3/gerarden-skills` (plugins/gfd-skills), which is a separate private repo.

## What cannot live in the repo

- **`tools/precedent.py`** (the original script in `gfd-design-agent`, on Dave's PC and not in any GitHub repo). One test compares the port against it and skips without it, so a full run on a fresh clone ends `skipped 1`, which CI accepts on purpose (`EXPECTED_SKIPS`). Bring it into `gfd-design-agent` or the repo to make it 0.
- **`gfd-design-agent`** (the original folder, with `tools/precedent.py`) is on Dave's laptop, and not on the home PC. Check it is in a git remote; if it is not, copy the folder to a private repo or a USB stick.
- **The Fusion bridge** (Fusion 360 listens on 127.0.0.1:27182 on the home PC): how it is installed is not written anywhere yet. Install the `fusion-bridge` plugin on each computer that runs Fusion.
- **The company Drive backup** (`G:\My Drive\Gerarden Fabrication\Metadata\Ivaldi CAD\Job record`): needs Google Drive for desktop signed in on that computer. Without it set `IVALDI_BACKUP=off`.
- **Customer job data** (`data/`, git-ignored): copy from the Drive backup or the old PC.
- **Accounts and sign-ins** (GitHub, Claude, Google Drive): sign in on each computer.
