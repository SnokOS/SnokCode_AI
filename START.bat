@echo off
setlocal
rem Upgrade from the old flat layout: move runtime and settings into SnokCode\ once.
if exist "%~dp0engine" if not exist "%~dp0SnokCode\engine" move "%~dp0engine" "%~dp0SnokCode\engine" >nul 2>&1
if exist "%~dp0engine" if not exist "%~dp0SnokCode\engine" mkdir "%~dp0SnokCode\engine" >nul 2>&1
if exist "%~dp0engine\node-win32-x64" if not exist "%~dp0SnokCode\engine\node-win32-x64" move "%~dp0engine\node-win32-x64" "%~dp0SnokCode\engine" >nul 2>&1
if exist "%~dp0engine\node-win32-arm64" if not exist "%~dp0SnokCode\engine\node-win32-arm64" move "%~dp0engine\node-win32-arm64" "%~dp0SnokCode\engine" >nul 2>&1
if exist "%~dp0engine\win32-x64" if not exist "%~dp0SnokCode\engine\win32-x64" move "%~dp0engine\win32-x64" "%~dp0SnokCode\engine" >nul 2>&1
if exist "%~dp0engine\win32-arm64" if not exist "%~dp0SnokCode\engine\win32-arm64" move "%~dp0engine\win32-arm64" "%~dp0SnokCode\engine" >nul 2>&1
if exist "%~dp0data" if not exist "%~dp0SnokCode\data" move "%~dp0data" "%~dp0SnokCode\data" >nul 2>&1

set "Bootstrap=%~dp0SnokCode\tools\bootstrap.ps1"
if not exist "%Bootstrap%" (
  echo.
  echo SnokCode-AI is incomplete: SnokCode\tools\bootstrap.ps1 was not found.
  if not defined PORTABLE_AI_NO_PAUSE pause
  exit /b 1
)

set "PowerShellExe="
if exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" set "PowerShellExe=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not defined PowerShellExe (
  where powershell.exe >nul 2>&1
  if not errorlevel 1 set "PowerShellExe=powershell.exe"
)
if not defined PowerShellExe if exist "%ProgramFiles%\PowerShell\7\pwsh.exe" set "PowerShellExe=%ProgramFiles%\PowerShell\7\pwsh.exe"
if not defined PowerShellExe (
  where pwsh.exe >nul 2>&1
  if not errorlevel 1 set "PowerShellExe=pwsh.exe"
)
if not defined PowerShellExe (
  echo.
  echo SnokCode-AI needs PowerShell, but neither powershell.exe nor pwsh.exe was found.
  echo Install Windows PowerShell or PowerShell 7 and run START.bat again.
  if not defined PORTABLE_AI_NO_PAUSE pause
  exit /b 1
)

"%PowerShellExe%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%Bootstrap%" %*
set "PortableExitCode=%errorlevel%"
if not "%PortableExitCode%"=="0" (
  echo.
  echo SnokCode-AI could not finish starting.
  echo The error above is important. Please take a screenshot or check:
  echo   SnokCode\data\logs\bootstrap.log
  echo   SnokCode\data\logs\runtime-install.log
  if not defined PORTABLE_AI_NO_PAUSE pause
)
exit /b %PortableExitCode%
