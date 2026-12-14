@echo off
setlocal
net session >nul 2>&1
if %errorlevel% neq 0 goto ELEVATE
goto MAIN

:ELEVATE
echo [i] Requesting administrator rights...
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
exit /b

:MAIN
set "DIR=%~1"
if not "%DIR%"=="" goto HAVE_DIR
echo.
echo   LaserMaker V2.1.7.2 patch installer
echo.
set /p DIR=Install dir [Enter = D:\Program Files\LaserMaker2]: 
:HAVE_DIR
set "DIR=%DIR:"=%"
if "%DIR%"=="" set "DIR=D:\Program Files\LaserMaker2"
echo.
echo [i] Target: %DIR%
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -InstallDir "%DIR%"
echo.
pause
