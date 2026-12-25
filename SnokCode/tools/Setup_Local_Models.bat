@echo off
setlocal
title SnokCode-AI - Local Model Setup
cls

echo.
echo Running Local Model Setup...
echo.

set "PowerShellExe="
if exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" set "PowerShellExe=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not defined PowerShellExe if exist "%ProgramFiles%\PowerShell\7\pwsh.exe" set "PowerShellExe=%ProgramFiles%\PowerShell\7\pwsh.exe"
if not defined PowerShellExe (
  where powershell.exe >nul 2>&1
  if not errorlevel 1 set "PowerShellExe=powershell.exe"
)
if not defined PowerShellExe (
  where pwsh.exe >nul 2>&1
  if not errorlevel 1 set "PowerShellExe=pwsh.exe"
)
if not defined PowerShellExe (
  echo PowerShell was not found. Install Windows PowerShell or PowerShell 7 and try again.
  if not defined PORTABLE_AI_NO_PAUSE pause
  exit /b 1
)
"%PowerShellExe%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup_local_models.ps1"
set "PortableExitCode=%errorlevel%"

echo.
if not defined PORTABLE_AI_NO_PAUSE pause
exit /b %PortableExitCode%
