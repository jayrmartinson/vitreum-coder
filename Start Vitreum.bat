@echo off
rem Start Vitreum.bat - one-click start for Vitreum (the Workshop Lead). Runs from its own folder; no fixed paths.
rem  1. checks that Node.js 22 or newer is installed
rem  2. starts the local llama.cpp brain when one is set up (launch_workshop_brain.cjs --if-configured);
rem     a fresh install starts none, and the page opens on the setup wizard
rem  3. opens the page. Closing this window (or pressing a key in it) stops the Lead, and the brain only if it was started here.
rem It never stops other programs: nothing here looks up or kills processes by port.
setlocal
title Vitreum
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 goto oldnode

set "OWNED="
node launch_workshop_brain.cjs --if-configured
set "RC=%errorlevel%"
if "%RC%"=="0" set "OWNED=--brain-owned"
if "%RC%"=="1" echo.
if "%RC%"=="1" echo The brain did not start - see the lines above. The page opens anyway, so you can fix it in Settings.

echo.
echo Starting Vitreum on this PC...
node --no-warnings workshop_lead.mjs --open %OWNED%
exit /b %errorlevel%

:nonode
echo.
echo Vitreum needs Node.js 22 or newer, and Node.js was not found on this PC.
echo Install the LTS version from https://nodejs.org, then double-click Start Vitreum.bat again.
echo.
pause
exit /b 1

:oldnode
for /f "delims=" %%v in ('node -v') do set "NODEV=%%v"
echo.
echo Vitreum needs Node.js 22 or newer; this PC has Node.js %NODEV%.
echo Install the current LTS version from https://nodejs.org, then double-click Start Vitreum.bat again.
echo.
pause
exit /b 1
