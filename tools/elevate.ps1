# Relaunch install.ps1 in an elevated window and keep that window open,
# so the whole run stays visible. Called by install.bat.
param([string]$InstallDir)

$ErrorActionPreference = "Stop"
$here = $PSScriptRoot

try {
  Start-Process powershell -Verb RunAs -Wait -ArgumentList @(
    '-NoProfile', '-NoExit', '-ExecutionPolicy', 'Bypass',
    '-File', (Join-Path $here 'install.ps1'),
    '-InstallDir', $InstallDir
  )
} catch {
  Write-Host "[x] elevation cancelled or failed: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "    right-click install.bat -> Run as administrator instead." -ForegroundColor Yellow
}
