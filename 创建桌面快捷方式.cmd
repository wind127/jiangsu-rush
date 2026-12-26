@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
set "RUSH_HERE="
if /i "%~1"=="--here" set "RUSH_HERE=1"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference = 'Stop'; $root = (Get-Location).Path;" ^
  "$folder = if ($env:RUSH_HERE) { $root } else { [Environment]::GetFolderPath('DesktopDirectory') };" ^
  "if (!$folder -or !(Test-Path -LiteralPath $folder -PathType Container)) { throw '找不到桌面目录。' };" ^
  "foreach ($file in 'runtime\node.exe','live.mjs','JiangsuRush.ico','vendor\dyhub\dist\index.js','docs\index.html') {" ^
  "  if (!(Test-Path -LiteralPath (Join-Path $root $file) -PathType Leaf)) { throw '请先完整解压 Windows 免安装版。' }" ^
  "};" ^
  "$path = Join-Path $folder '苏乡冲顶.lnk'; $exists = Test-Path -LiteralPath $path;" ^
  "$target = Join-Path $root 'runtime\node.exe'; $icon = (Join-Path $root 'JiangsuRush.ico') + ',0';" ^
  "$arguments = [string][char]34 + (Join-Path $root 'live.mjs') + [char]34 + ' --open';" ^
  "$shell = New-Object -ComObject WScript.Shell; $link = $shell.CreateShortcut($path);" ^
  "if ($exists) {" ^
  "  if ($link.TargetPath -eq $target -and $link.Arguments -eq $arguments -and $link.WorkingDirectory -eq $root) { Write-Host '快捷方式已就绪。'; exit 0 };" ^
  "  throw '已存在其他同名快捷方式，未覆盖。请先为旧快捷方式改名。'" ^
  "};" ^
  "$link.TargetPath = $target; $link.Arguments = $arguments; $link.WorkingDirectory = $root;" ^
  "$link.IconLocation = $icon; $link.WindowStyle = 7; $link.Description = '苏乡冲顶 - 启动主持台和抖音直播联动';" ^
  "$link.Save(); if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw '未能创建快捷方式。' };" ^
  "Write-Host '已创建「苏乡冲顶」，双击即可打开直播接入。'"
if errorlevel 1 (
  if not defined RUSH_HERE pause
  exit /b 1
)
exit /b 0
