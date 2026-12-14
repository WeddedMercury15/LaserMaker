@echo off
setlocal
cd /d "%~dp0"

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

net session >nul 2>&1
if %errorlevel% neq 0 goto ELEVATE

echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -InstallDir "%DIR%"
echo.
pause
exit /b

:ELEVATE
echo [i] Requesting administrator rights - click [Yes] on the UAC prompt.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0elevate.ps1" -InstallDir "%DIR%"
echo.
pause
exit /b
