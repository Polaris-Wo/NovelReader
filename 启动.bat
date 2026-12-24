@echo off
cd /d "%~dp0"
set ELECTRON_RUN_AS_NODE=
if exist "dist\NovelReader-win32-x64\NovelReader.exe" (
  start "" "dist\NovelReader-win32-x64\NovelReader.exe"
  exit /b 0
)
if exist "node_modules\electron\dist\electron.exe" (
  start "" "node_modules\electron\dist\electron.exe" "."
  exit /b 0
)
echo NovelReader runtime not found.
echo Please run: npm install
pause
