@echo off
setlocal
title SQL BI Studio Server
cd /d "%~dp0"

echo.
echo ========================================
echo   SQL BI Studio Server
echo ========================================
echo Project folder:
echo %CD%
echo.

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
  echo.
  pause
  exit /b 1
)

echo Using Node:
echo %NODE_EXE%
echo.
echo If startup succeeds, open this URL in your browser:
echo The script will choose the first free port from 4173 to 4183.
echo.
echo Keep this window open while using the app.
echo Press Ctrl+C to stop the server.
echo.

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
  echo.
  pause
  exit /b 1
)

set "PORT=%APP_PORT%"
echo Selected port: %PORT%
echo Open:
echo http://localhost:%PORT%/
echo.

"%NODE_EXE%" server.js
set "EXIT_CODE=%ERRORLEVEL%"

echo.
echo ========================================
echo Server stopped. Exit code: %EXIT_CODE%
echo ========================================
echo If this was not intentional, copy the error text above and send it to Codex.
echo Common reason: port 4173 is already occupied by another running server.
echo.
pause
exit /b %EXIT_CODE%
