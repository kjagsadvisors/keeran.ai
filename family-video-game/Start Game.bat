@echo off
title The Fight Before Christmas
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   One thing is missing: Node.js, a free program that runs the game.
  echo   Opening nodejs.org. Install it, then open this file again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)
node server.js
pause
