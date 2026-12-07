@echo off
rem Start Vitreum.bat - one-click start for Vitreum (the Workshop Lead). Runs from its own folder; no fixed paths.
rem  1. uses bundled bin\node\node.exe if present, else system Node.js 22+, else downloads official portable Node.js LTS
rem     into bin\node\ (SHA-256 verified against nodejs.org SHASUMS256.txt) without modifying system PATH
rem  2. starts the local llama.cpp brain when one is set up (launch_workshop_brain.cjs --if-configured);
rem     a fresh install starts none, and the page opens on the setup wizard
rem  3. opens the page. Closing this window (or pressing a key in it) stops the Lead, and the brain only if it was started here.
rem It never stops other programs: nothing here looks up or kills processes by port.
setlocal
title Vitreum - Local Engine (Keep Open)
cd /d "%~dp0"

set "NODE_EXE="
if exist "%~dp0bin\node\node.exe" (
  "%~dp0bin\node\node.exe" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" >nul 2>nul
  if not errorlevel 1 (
    set "NODE_EXE=%~dp0bin\node\node.exe"
    set "PATH=%~dp0bin\node;%PATH%"
  )
)

if not defined NODE_EXE (
  where node >nul 2>nul
  if not errorlevel 1 (
    node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" >nul 2>nul
    if not errorlevel 1 set "NODE_EXE=node"
  )
)

if not defined NODE_EXE call :bootstrap_node
if not defined NODE_EXE exit /b 1

set "OWNED="
"%NODE_EXE%" launch_workshop_brain.cjs --if-configured
set "RC=%errorlevel%"
if "%RC%"=="0" set "OWNED=--brain-owned"
if "%RC%"=="1" echo.
if "%RC%"=="1" echo The brain did not start - see the lines above. The page opens anyway, so you can fix it in Settings.

echo.
echo ================================================================
echo   VITREUM - Local Engine Window
echo ================================================================
echo   What is this?   This window runs Vitreum on your own PC.
echo                   Nothing is sent to the cloud.
echo.
echo   Keep it open    Minimize it while you work. Closing this
echo                   window cleanly stops Vitreum and your model.
echo.
echo   Live status     Startup info and any errors appear below.
echo ================================================================
echo.
echo Starting Vitreum in your browser...
"%NODE_EXE%" --no-warnings workshop_lead.mjs --open %OWNED%
exit /b %errorlevel%

:bootstrap_node
echo.
echo Node.js 22+ was not found on this PC.
echo Downloading the official portable Node.js LTS runtime into bin\node\ (one-time, ~30 MB)...
set "VITREUM_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'win-arm64' } else { 'win-x64' }; $idx = Invoke-RestMethod 'https://nodejs.org/dist/index.json'; $rel = $idx | Where-Object { $_.lts -and ([int]($_.version.TrimStart('v').Split('.')[0]) -ge 22) -and ($_.files -contains ($arch + '-zip')) } | Select-Object -First 1; if (-not $rel) { throw ('No Node.js LTS release found for ' + $arch) }; $ver = $rel.version; $name = 'node-' + $ver + '-' + $arch; $zipName = $name + '.zip'; Write-Host ('Downloading Node.js ' + $ver + ' (' + $arch + ') from nodejs.org...'); $bin = Join-Path $env:VITREUM_DIR 'bin'; $tmp = Join-Path $bin '_node_tmp'; if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }; New-Item -ItemType Directory -Force -Path $tmp | Out-Null; $zip = Join-Path $tmp $zipName; Invoke-WebRequest -UseBasicParsing ('https://nodejs.org/dist/' + $ver + '/' + $zipName) -OutFile $zip; $sums = Invoke-RestMethod ('https://nodejs.org/dist/' + $ver + '/SHASUMS256.txt'); $line = ($sums -split [char]10) | Where-Object { $_ -match ('\s+' + [regex]::Escape($zipName) + '\s*$') } | Select-Object -First 1; if (-not $line) { throw 'Checksum entry not found in SHASUMS256.txt' }; $want = ($line.Trim() -split '\s+')[0].ToLower(); $got = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower(); if ($got -ne $want) { throw ('SHA-256 mismatch: expected ' + $want + ', got ' + $got) }; Write-Host 'Checksum verified. Extracting into bin\node...'; $ext = Join-Path $tmp 'ext'; New-Item -ItemType Directory -Force -Path $ext | Out-Null; tar.exe -xf $zip -C $ext; if ($LASTEXITCODE -ne 0) { Expand-Archive -Path $zip -DestinationPath $ext -Force }; $dst = Join-Path $bin 'node'; if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }; Move-Item (Join-Path $ext $name) $dst; Remove-Item -Recurse -Force $tmp; Write-Host ('Ready: portable Node.js ' + $ver + ' installed in bin\node.')"
if errorlevel 1 goto bootstrap_fail
if not exist "%~dp0bin\node\node.exe" goto bootstrap_fail
set "NODE_EXE=%~dp0bin\node\node.exe"
set "PATH=%~dp0bin\node;%PATH%"
exit /b 0

:bootstrap_fail
echo.
echo Could not download portable Node.js automatically.
echo Check your internet connection or install Node.js 22+ from https://nodejs.org, then double-click Start Vitreum.bat again.
echo.
pause
exit /b 1
