@echo off
rem Puts the version from before the last update back. It uses nothing of the newer version, which may not even start,
rem and touches no design and no setting: it only says again which version the shortcut opens.
setlocal
set "result=1"
cd /d "%~dp0packages\desktop" || goto end
if not exist "Last version.cmd" (
  echo There is no earlier version to go back to. Nothing was changed.
  goto end
)
move /y "Last version.cmd" "Ivaldi CAD.cmd" >nul || (
  echo That did not work, and nothing was changed. Close every Ivaldi CAD window and try again.
  goto end
)
set "result=0"
echo The version from before the last update is back, in "%~dp0".
echo Your designs and settings were not touched.
echo If a black Ivaldi CAD window is still open, close it first. Then open Ivaldi CAD as always.
:end
if /i not "%~1"=="--no-pause" pause
exit /b %result%
