@echo off
setlocal
rem Upgrade from the old flat layout: move runtime and settings into SnokCode\ once.
if exist "%~dp0engine" if not exist "%~dp0SnokCode\engine" move "%~dp0engine" "%~dp0SnokCode\engine" >nul
if exist "%~dp0data" if not exist "%~dp0SnokCode\data" move "%~dp0data" "%~dp0SnokCode\data" >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0SnokCode\tools\bootstrap.ps1" %*
set "PortableExitCode=%errorlevel%"
if not "%PortableExitCode%"=="0" (
  echo.
  echo SnokCode-AI could not finish starting.
  echo The error above is important. Please take a screenshot or check SnokCode\data\logs\runtime-install.log.
  if not defined PORTABLE_AI_NO_PAUSE pause
)
exit /b %PortableExitCode%
