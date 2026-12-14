# One command to get a Windows computer ready for Ivaldi CAD (14 Dec 2026, Dave: work from any computer).
#   powershell -ExecutionPolicy Bypass -File tools\setup-windows.ps1
# Safe to run again. It installs nothing outside this folder: npm packages and Python libraries
# only. Node 22+, Python 3.10+ and Blender 4.5 LTS are checked and, when missing, named with
# the one command that installs each (winget), because they are installs on this computer.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
$todo = @()
function Say($m) { Write-Host "setup-windows: $m" }

# Node 22+
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { $todo += "Node 22+:  winget install OpenJS.NodeJS.LTS" }
elseif ([int](& node -p "process.versions.node.split('.')[0]") -lt 22) { $todo += "Node is older than 22:  winget upgrade OpenJS.NodeJS.LTS" }

# Python 3.10+ (the tests start it as "python")
$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) { $todo += "Python 3.10+:  winget install Python.Python.3.12" }

# Blender 4.5 LTS
$blender = if ($env:BLENDER) { $env:BLENDER } else { "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" }
if (-not (Test-Path $blender)) { $todo += "Blender 4.5 LTS (renders):  winget install BlenderFoundation.Blender --version 4.5.10   (or set BLENDER in .env to its blender.exe)" }

if ($todo.Count -gt 0) {
  Say "install these first, then run this again:"
  $todo | ForEach-Object { Write-Host "  - $_" }
  exit 1
}

Say "npm packages"
npm ci --no-audit --no-fund
Say "the spike folder's packages (replicad, for the exact-solid view tests)"
Push-Location spike; npm ci --no-audit --no-fund; Pop-Location
Say "Python libraries (tools\requirements.txt)"
python -m pip install --quiet --disable-pip-version-check -r tools\requirements.txt
Say "the headless browser for the app tests"
npx playwright install chromium-headless-shell
if (-not (Test-Path .env)) { Copy-Item .env.example .env; Say "made .env from .env.example (every line is optional)" }
Say "private shop data (needs a token or gh login; skipped without)"
node tools\fetch-private.mjs
Say "checking"
node tools\preflight.mjs
Say "ready. Run the tests with: npm test    Run the app with: npm run app"
