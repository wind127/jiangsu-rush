@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "runtime\node.exe" (
  "runtime\node.exe" live.mjs --stop
) else (
  node live.mjs --stop
)
if errorlevel 1 pause
