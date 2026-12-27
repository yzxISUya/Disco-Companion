@echo off
cd /d "%~dp0companion"
if not exist "dist-electron\main.js" (
  echo Building companion app for first run...
  call pnpm run build
)
start "" "%~dp0companion\node_modules\electron\dist\electron.exe" "%~dp0companion"
