@echo off
chcp 65001 >nul
setlocal

net session >nul 2>&1
if %errorlevel% neq 0 (
  echo [i] 正在请求管理员权限...
  powershell -NoProfile -Command "Start-Process '%~f0' -Verb RunAs"
  exit /b
)

set "DIR=%~1"
if "%DIR%"=="" set /p DIR=请输入 LaserMaker 安装目录（直接回车用默认 D:\Program Files\LaserMaker2）: 
if "%DIR%"=="" set "DIR=D:\Program Files\LaserMaker2"

echo.
echo [i] 目标目录: %DIR%
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -InstallDir "%DIR%"

echo.
pause
