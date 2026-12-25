@echo off
setlocal
rem Double-click to start Ivaldi CAD.
cd /d "%~dp0..\.." || exit /b 1
set "nodeExe=node.exe"
if exist ".ivaldi-installed" (
  set "nodeExe=%CD%\runtime\node.exe"
  if not exist "%CD%\runtime\node.exe" (
    echo The installed Node.js runtime is missing. Run Ivaldi CAD Setup again.
    if /i not "%~1"=="--no-browser" pause
    exit /b 1
  )
) else (
  where node.exe >nul 2>nul || (
    echo Install Node.js 22.18 or newer from nodejs.org, then double-click this again.
    pause
    exit /b 1
  )
)
rem Said here, because on a slow computer Node.js itself takes a while before it can say anything.
echo Ivaldi CAD is starting...
"%nodeExe%" "%~dp0start.mjs" %*
set "result=%errorlevel%"
if not "%result%"=="0" if exist ".ivaldi-installed" echo If an update did this: Start menu, Ivaldi CAD, "Go back to the last version". Your designs are not touched.
if not "%result%"=="0" if /i not "%~1"=="--no-browser" pause
exit /b %result%
