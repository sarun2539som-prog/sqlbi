@echo off
setlocal enabledelayedexpansion
title SQL BI Studio
cd /d "%~dp0"

set "BUNDLED_NODE=%LOCALAPPDATA%\OpenAI\Codex\bin\node.exe"
set "NODE_EXE="

where node >nul 2>nul
if %ERRORLEVEL% EQU 0 (
  for /f "delims=" %%i in ('where node') do (
    if not defined NODE_EXE set "NODE_EXE=%%i"
  )
)

if not defined NODE_EXE (
  if exist "%BUNDLED_NODE%" (
    set "NODE_EXE=%BUNDLED_NODE%"
  )
)

if not defined NODE_EXE (
  echo Node.js was not found.
  echo Please install Node.js from https://nodejs.org/
  pause
  exit /b 1
)

set "APP_PORT="
for /L %%P in (4173,1,4183) do (
  set "PORT_BUSY="
  for /f "tokens=5" %%A in ('netstat -ano ^| findstr /R /C:":%%P .*LISTENING"') do (
    set "PORT_BUSY=1"
  )
  if not defined PORT_BUSY if not defined APP_PORT set "APP_PORT=%%P"
)

if not defined APP_PORT (
  echo No free port found between 4173 and 4183.
  echo Close another SQL BI Studio server window, then try again.
  pause
  exit /b 1
)

set "PORT=%APP_PORT%"
set "APP_URL=http://localhost:%PORT%/"

echo Starting SQL BI Studio...
echo Project: %CD%
echo Node: %NODE_EXE%
echo URL: %APP_URL%
echo.

start "SQL BI Studio Server" /min cmd /k "cd /d ""%CD%"" && set PORT=%PORT%&& ""%NODE_EXE%"" server.js"

echo Waiting for server...
for /L %%I in (1,1,30) do (
  powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%APP_URL%api/status' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
  if !ERRORLEVEL! EQU 0 goto :open
  timeout /t 1 /nobreak >nul
)

echo Server did not become ready in time.
echo Try opening manually: %APP_URL%
pause
exit /b 1

:open
echo Opening browser...
start "" "%APP_URL%"
echo Done. You can close this launcher window.
timeout /t 2 /nobreak >nul
exit /b 0
