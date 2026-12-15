@echo off
rem Double-click to start Ivaldi CAD. Needs Node 22 or newer (nodejs.org) and the repo folder with its packages installed (npm ci).
cd /d "%~dp0..\.."
where node >nul 2>nul || (echo Node is not installed. Get Node 22 or newer from nodejs.org, then double-click this again. & pause & exit /b 1)
node packages\desktop\launch.mjs
if errorlevel 1 pause
