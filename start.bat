@echo off
REM ============================================================
REM  AI Creator Lab - Windows one-click launcher
REM  - checks Node.js
REM  - installs deps on first run
REM  - creates the local database
REM  - starts the dev server
REM  All data stays inside this project folder.
REM ============================================================
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo [1/4] Checking Node.js ...
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js was not found.
  echo   Install Node.js 20+ from https://nodejs.org and run this file again.
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo   Node.js %%v detected

echo.
echo [2/4] Checking dependencies ...
if not exist "node_modules" (
  echo   node_modules missing, running npm install ...
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    echo   npm install failed. Check your network or proxy settings.
    pause
    exit /b 1
  )
) else (
  echo   node_modules already present
)

echo.
echo [3/4] Preparing local database ...
if not exist "data" mkdir data
call npm run db:migrate
if errorlevel 1 (
  echo   Database migration failed.
  pause
  exit /b 1
)

echo.
echo [4/4] Starting AI Creator Lab ...
echo   Open http://localhost:3000 in your browser.
echo   Press Ctrl+C to stop the server.
echo.
call npm run dev

endlocal
