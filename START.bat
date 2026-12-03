@echo off
title APEX Portal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is NOT installed.
  echo  Please install it from https://nodejs.org  (green LTS button^)
  echo  Then double-click START.bat again.
  echo.
  start https://nodejs.org
  pause
  exit /b
)

if not exist node_modules (
  echo.
  echo  First time setup - downloading required files. Please wait...
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo  Setup failed. Check your internet connection and try again.
    pause
    exit /b
  )
)

echo.
echo  Starting APEX Portal...
echo  The website will open in your browser.
echo  KEEP THIS WINDOW OPEN. Close it to stop the website.
echo.
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
call npm start
pause
