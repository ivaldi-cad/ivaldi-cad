#!/bin/bash
# Gets a Claude Code cloud session ready for the whole test run (WORKLIST A11,
# Dave 13 Dec 2026: "I should be able to work from what ever computer i am at").
# Runs at session start (.claude/hooks/session-start.sh) and by hand:
#   bash tools/setup-cloud.sh
# Each step is skipped when it is already done, so a second run takes seconds.
#
#   1. npm packages (package-lock.json)
#   2. Python libraries the tests read PDFs, DXFs and pictures back with (tools/requirements.txt)
#   3. Blender 4.5.10 LTS, the version pinned on Dave's PC, as Blender's own Python
#      module (bpy, PyPI) in /opt/blender-bpy, started by /opt/blender/blender
#      (tools/cloud/blender). Cloud sessions cannot reach download.blender.org;
#      PyPI is allowed. A real Blender already at /opt/blender/blender is kept.
#   4. The headless browser the app tests use, where Playwright expects it
#
# What it cannot bring: the design agent folder (gfd-design-agent, on Dave's PC
# only). Point IVALDI_PRECEDENTS at a copy when there is one.
set -euo pipefail
cd "$(dirname "$0")/.."

BPY_VERSION=4.5.10
BPY_HOME=/opt/blender-bpy
BLENDER_EXE=/opt/blender/blender
say() { echo "setup-cloud: $*" >&2; }

# 1. npm
hashes=node_modules/.setup-cloud.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  say "installing npm packages"
  npm install --no-audit --no-fund >&2
  sha256sum tools/setup-cloud.sh package.json package-lock.json packages/*/package.json > "$hashes"
fi
# The exact-solid view tests (tests/brep-view-orientation.test.mjs) load replicad from the spike folder.
spikehashes=spike/node_modules/.setup-cloud.sha256
if ! sha256sum --check --status "$spikehashes" 2>/dev/null; then
  rm -f "$spikehashes"
  say "installing the spike folder's npm packages (replicad)"
  (cd spike && npm ci --no-audit --no-fund >&2)
  sha256sum spike/package-lock.json > "$spikehashes"
fi

# 2. Python libraries, into the Python the tests start as "python"
# The tests start "python": where only python3 exists, make "python" be it.
if ! command -v python >/dev/null && command -v python3 >/dev/null; then ln -sf "$(command -v python3)" /usr/local/bin/python; fi
PY=$(command -v python || command -v python3)
pyhashes="$("$PY" -I -c 'import sysconfig; print(sysconfig.get_path("purelib"))')/.ivaldi-setup-cloud.sha256"
if ! sha256sum --check --status "$pyhashes" 2>/dev/null; then
  rm -f "$pyhashes"
  say "installing Python libraries (tools/requirements.txt)"
  "$PY" -m pip install --quiet --disable-pip-version-check --root-user-action=ignore -r tools/requirements.txt >&2
  sha256sum tools/requirements.txt > "$pyhashes" || rm -f "$pyhashes"
fi

# 3. Blender. bpy 4.5 is built for Python 3.11 only.
if [ -x "$BLENDER_EXE" ] && ! grep -q "bpy module" "$BLENDER_EXE" 2>/dev/null; then
  say "keeping the Blender already at $BLENDER_EXE"
else
  if ! "$BPY_HOME/bin/python" -c "import bpy, sys; sys.exit(bpy.app.version_string.split()[0] != '$BPY_VERSION')" 2>/dev/null; then
    PY311=$(command -v python3.11 || true)
    if [ -z "$PY311" ]; then
      say "no python3.11 here; trying uv for one"
      command -v uv >/dev/null && uv python install 3.11 >&2 && PY311=$(uv python find 3.11)
    fi
    [ -n "$PY311" ] || { say "Blender needs Python 3.11 and none could be found"; exit 1; }
    say "installing Blender $BPY_VERSION (bpy, about 370 MB)"
    # Built beside the old one and swapped in, so a failed install leaves what was there.
    rm -rf "$BPY_HOME.new"
    "$PY311" -m venv "$BPY_HOME.new"
    "$BPY_HOME.new/bin/python" -m pip install --quiet --disable-pip-version-check "bpy==$BPY_VERSION" >&2
    rm -rf "$BPY_HOME" && mv "$BPY_HOME.new" "$BPY_HOME"
  fi
  mkdir -p "$(dirname "$BLENDER_EXE")"
  cmp -s tools/cloud/blender "$BLENDER_EXE" || install -m 755 tools/cloud/blender "$BLENDER_EXE"
fi

# 4. The headless browser: Playwright looks for its own revision; the container
# has another one pre-installed and cannot download a new one.
if [ -d /opt/pw-browsers ]; then
  want=$(node -e "const b=JSON.parse(require('fs').readFileSync('node_modules/playwright-core/browsers.json','utf8')).browsers.find(x=>x.name==='chromium-headless-shell');console.log(b.revision)")
  have=$(ls -d /opt/pw-browsers/chromium_headless_shell-[0-9]* 2>/dev/null | grep -v -- "-$want\$" | sort -V | tail -1 || true)
  if [ ! -e "/opt/pw-browsers/chromium_headless_shell-$want" ] && [ -n "$have" ]; then
    ln -sfn "$have" "/opt/pw-browsers/chromium_headless_shell-$want"
    say "headless browser: $(basename "$have") stands in for revision $want"
  fi
fi

# BLENDER for this session (the hook passes it on through CLAUDE_ENV_FILE).
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  { grep -v "^export BLENDER=" "$CLAUDE_ENV_FILE" 2>/dev/null || true; echo "export BLENDER=$BLENDER_EXE"; } > "$CLAUDE_ENV_FILE.tmp" && mv "$CLAUDE_ENV_FILE.tmp" "$CLAUDE_ENV_FILE"
fi
say "ready: npm, Python libraries, $("$BLENDER_EXE" --version | head -1), headless browser"
