@echo off
rem Puts the version from before the last update back. It uses nothing of the newer version, which may not even start,
rem and touches no design and no setting: it only replaces the file the shortcut opens, which names both versions.
setlocal
set "result=1"
cd /d "%~dp0packages\desktop" || goto end
set "before=none"
for /f "tokens=2*" %%a in ('findstr /b /c:"rem before: " "Ivaldi CAD.cmd"') do set "before=%%b"
if "%before%"=="none" (
  echo There is no earlier version to go back to. Nothing was changed.
  goto end
)
if not exist "%before%" (
  echo The earlier version is not on this computer any more. Nothing was changed.
  goto end
)
rem A second name for a file that is on the disk already, so the one move below is all there is to stop halfway.
rem A copy where the disk has no second names.
del door.tmp 2>nul
mklink /h door.tmp "%before%" >nul 2>nul || copy /b "%before%" door.tmp >nul
move /y door.tmp "Ivaldi CAD.cmd" >nul || (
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
