# Deploy the patched License.dll + generated license to a LaserMaker install.
# Run as Administrator. Safe to re-run.
#
#   powershell -ExecutionPolicy Bypass -File install.ps1 -InstallDir "C:\Program Files\LaserMaker2"

param(
  [string]$InstallDir = "D:\Program Files\LaserMaker2",
  [switch]$KeepResidue
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$patched = Join-Path $repo "License.patched.dll"
$licTxt  = Join-Path $repo "license-out\license.txt"
$sigTxt  = Join-Path $repo "license-out\signature.txt"

function Fail($msg) { Write-Host "[x] $msg" -ForegroundColor Red; exit 1 }
function Ok($msg)   { Write-Host "[+] $msg" -ForegroundColor Green }
function Info($msg) { Write-Host "[i] $msg" }

# --- 0. sanity -------------------------------------------------------------
foreach ($f in @($patched, $licTxt, $sigTxt)) {
  if (-not (Test-Path $f)) { Fail "missing file: $f" }
}
$bin = Join-Path $InstallDir "Bin"
$res = Join-Path $InstallDir "Resources"
$dll = Join-Path $bin "License.dll"
if (-not (Test-Path $dll)) { Fail "not a LaserMaker install: $dll" }

# --- 1. version gate -------------------------------------------------------
$vercfg = Join-Path $res "Data\vercfg.ini"
$ver = "unknown"
if (Test-Path $vercfg) {
  $m = Select-String -LiteralPath $vercfg -Pattern "^VER_INFO=(.+)$"
  if ($m) { $ver = $m.Matches[0].Groups[1].Value.Trim() }
}
Info "detected version: $ver"
if ($ver -ne "V2.1.7.2") {
  Write-Host "[!] patch offsets were derived from V2.1.7.2." -ForegroundColor Yellow
  Write-Host "    For another build: copy that build's License.dll to backup\Bin\License.dll," -ForegroundColor Yellow
  Write-Host "    run 'node tools\patch.js', then re-run this script." -ForegroundColor Yellow
  $ans = Read-Host "continue anyway? (y/N)"
  if ($ans -ne "y") { exit 1 }
}

# --- 2. stop processes -----------------------------------------------------
Get-Process LaserMaker, CilMonitor, LaserMakerMonitor, SendPost -ErrorAction SilentlyContinue |
  Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

# --- 3. back up whatever License.dll is currently there --------------------
$backupDir = Join-Path $repo "backup\Bin"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$backupDll = Join-Path $backupDir "License.dll"
$curHash = (Get-FileHash $dll).Hash
$patHash = (Get-FileHash $patched).Hash
if ($curHash -ne $patHash) {
  if (-not (Test-Path $backupDll)) {
    Copy-Item $dll $backupDll -Force
    Ok "backed up current License.dll -> backup\Bin\License.dll"
  } else {
    Info "backup\Bin\License.dll already exists, left untouched"
  }
} else {
  Info "License.dll already patched"
}

# --- 4. clean leftovers from previous cracks / old activations -------------
if (-not $KeepResidue) {
  $residue = @(
    (Join-Path $res "License\license.txt"),
    (Join-Path $res "License\signature.txt"),
    (Join-Path $res "license.txt"),
    (Join-Path $res "signature.txt"),
    (Join-Path $env:LOCALAPPDATA "LaserMaker\Gis\gis.txt"),
    (Join-Path $env:LOCALAPPDATA "LaserMaker\Gis\license.txt"),
    (Join-Path $env:LOCALAPPDATA "LaserMaker\Gis\signature.txt"),
    "C:\LaserMaker\Trial\license.txt",
    "C:\LaserMaker\Trial\signature.txt",
    (Join-Path $env:LOCALAPPDATA "LaserMaker\Data\UserParam.ini")
  )
  foreach ($f in $residue) {
    if (Test-Path $f) { Remove-Item $f -Force -ErrorAction SilentlyContinue; Ok "removed residue: $f" }
  }
} else {
  Info "residue cleanup skipped (-KeepResidue)"
}

# --- 5. install ------------------------------------------------------------
Copy-Item $patched $dll -Force
Ok "installed patched License.dll"

$patchedCanvas = Join-Path $repo "Canvas.patched.dll"
$canvasDll = Join-Path $bin "Canvas.dll"
if (Test-Path $patchedCanvas) {
  if (Test-Path $canvasDll) {
    $b = Join-Path $backupDir "Canvas.dll"
    if (-not (Test-Path $b)) { Copy-Item $canvasDll $b -Force; Ok "backed up Canvas.dll" }
  }
  Copy-Item $patchedCanvas $canvasDll -Force
  Ok "installed patched Canvas.dll (dongle check bypass for 仿真)"
}

$patchedExe = Join-Path $repo "LaserMaker.patched.exe"
$mainExe = Join-Path $bin "LaserMaker.exe"
if (Test-Path $patchedExe) {
  if (Test-Path $mainExe) {
    $b = Join-Path $backupDir "LaserMaker.exe"
    if (-not (Test-Path $b)) { Copy-Item $mainExe $b -Force; Ok "backed up LaserMaker.exe" }
  }
  Copy-Item $patchedExe $mainExe -Force
  Ok "installed patched LaserMaker.exe (DXF/PLT/TL export bypass)"
}

$targets = @(
  (Join-Path $res "License"),
  "C:\LaserMaker\Trial",
  (Join-Path $env:LOCALAPPDATA "LaserMaker\Gis")
)
foreach ($d in $targets) {
  New-Item -ItemType Directory -Force -Path $d | Out-Null
  Copy-Item $licTxt (Join-Path $d "license.txt")   -Force
  Copy-Item $sigTxt (Join-Path $d "signature.txt") -Force
  Ok "license files -> $d"
}

$_ = (Get-FileHash $dll).Hash
Ok "done. start LaserMaker and check Settings -> License."
