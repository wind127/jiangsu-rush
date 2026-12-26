@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "runtime\node.exe" (
  "runtime\node.exe" live.mjs --open %*
) else (
  node live.mjs --open %*
)
if errorlevel 1 pause
