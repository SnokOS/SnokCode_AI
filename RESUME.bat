@echo off
setlocal
call "%~dp0START.bat" resume %*
set "PortableExitCode=%errorlevel%"
exit /b %PortableExitCode%
