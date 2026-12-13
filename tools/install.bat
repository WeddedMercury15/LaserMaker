@echo off
setlocal
net session >nul 2>&1
if %errorlevel% neq 0 goto ELEVATE
goto MAIN

:ELEVATE
echo [i] ��Ҫ����ԱȨ�ޣ�������Ȩ...
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
exit /b

:MAIN
set "DIR=%~1"
if not "%DIR%"=="" goto HAVE_DIR
set /p DIR=������ LaserMaker ��װĿ¼��ֱ�ӻس���Ĭ�� D:\Program Files\LaserMaker2��: 
:HAVE_DIR
if "%DIR%"=="" set "DIR=D:\Program Files\LaserMaker2"
echo.
echo [i] Ŀ��Ŀ¼: %DIR%
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -InstallDir "%DIR%"
echo.
pause
