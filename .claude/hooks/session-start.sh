#!/bin/bash
# Cloud sessions only: gets the machine ready for the whole test run
# (tools/setup-cloud.sh: npm, Python libraries, Blender, the headless browser).
set -euo pipefail
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then exit 0; fi
cd "${CLAUDE_PROJECT_DIR:-.}"
bash tools/setup-cloud.sh
