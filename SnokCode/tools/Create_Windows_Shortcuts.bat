@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install_windows_shortcuts.ps1"
echo.
if not defined PORTABLE_AI_NO_PAUSE pause
