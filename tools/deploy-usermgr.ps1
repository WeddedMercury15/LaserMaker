# Replace Bin\UserMgr.dll with the patched build (hides license-page buttons).
$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent $PSScriptRoot
$src  = Join-Path $repo "UserMgr.patched.dll"
$dst  = "D:\Program Files\LaserMaker2\Bin\UserMgr.dll"
$log  = Join-Path $repo "deploy.log"
$out  = @()

for ($i = 0; $i -lt 4; $i++) {
  Get-Process LaserMaker, CilMonitor, LaserMakerMonitor, AutoUpgrade, SendPost -ErrorAction SilentlyContinue |
    Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  try {
    Copy-Item $src $dst -Force -ErrorAction Stop
    $out += "copied ok on try $i"
    break
  } catch { $out += "try $i failed: $($_.Exception.Message)" }
}
if (Test-Path $dst) { $out += "installed md5 " + (Get-FileHash $dst -Algorithm MD5).Hash }
$out | Out-File $log -Encoding utf8
