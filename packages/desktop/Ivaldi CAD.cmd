@echo off
setlocal
rem Double-click to start Ivaldi CAD.
cd /d "%~dp0..\.." || exit /b 1
where node.exe >nul 2>nul || (
  echo Install Node.js 22.18 or newer from nodejs.org, then double-click this again.
  pause
  exit /b 1
)
node.exe "%~dp0launch.mjs" %*
set "result=%errorlevel%"
if not "%result%"=="0" if /i not "%~1"=="--no-browser" pause
exit /b %result%
