# Deploy all patched binaries + generated license to a LaserMaker install.
# Run as Administrator. Safe to re-run.
#
#   powershell -ExecutionPolicy Bypass -File install.ps1 -InstallDir "C:\Program Files\LaserMaker2"
#
# Patches applied (all rebuilt from backup\Bin, version-locked to V2.1.7.2):
#   Bin\License.dll        license parsing / IsActivated / SelfTest
#   Bin\Canvas.dll         dongle check (simulation)
#   Bin\LaserMaker.exe     export status word + update dialog widgets
#   Bin\UserMgr.dll        license page action buttons
#   Bin\AutoUpgrade.exe    startup update prompt
#   Bin\license.txt        read by License.dll (baseDir is Bin)
#   Bin\signature.txt      read by License.dll SelfTest

param(
  [string]$InstallDir = "D:\Program Files\LaserMaker2",
  [switch]$KeepResidue
)

$ErrorActionPreference = "Stop"

# Mirror everything to install.log so the run stays readable even if the
# elevated window closes or scrolls away.
$logFile = Join-Path $PSScriptRoot "install.log"
try { Start-Transcript -LiteralPath $logFile -Force | Out-Null } catch {}

# install.bat may pass an empty string when the user just presses Enter.
if ([string]::IsNullOrWhiteSpace($InstallDir)) { $InstallDir = "D:\Program Files\LaserMaker2" }
$InstallDir = $InstallDir.Trim().Trim('"')

$repo = Split-Path -Parent $PSScriptRoot
$bin  = Join-Path $InstallDir "Bin"
$res  = Join-Path $InstallDir "Resources"

function Fail($msg) {
  Write-Host "[x] $msg" -ForegroundColor Red
  try { Stop-Transcript | Out-Null } catch {}
  exit 1
}
function Ok($msg)   { Write-Host "[+] $msg" -ForegroundColor Green }
function Info($msg) { Write-Host "[i] $msg" }

# --- 0. sanity -------------------------------------------------------------
$artifacts = @(
  @{ Src = "License.patched.dll";     Dst = (Join-Path $bin "License.dll") },
  @{ Src = "Canvas.patched.dll";      Dst = (Join-Path $bin "Canvas.dll") },
  @{ Src = "LaserMaker.patched.exe";  Dst = (Join-Path $bin "LaserMaker.exe") },
  @{ Src = "UserMgr.patched.dll";     Dst = (Join-Path $bin "UserMgr.dll") },
  @{ Src = "AutoUpgrade.patched.exe"; Dst = (Join-Path $bin "AutoUpgrade.exe") }
)
foreach ($a in $artifacts) {
  $p = Join-Path $repo $a.Src
  if (-not (Test-Path $p)) { Fail "missing artifact: $p (run the patch-*.js scripts first)" }
}
$licTxt = Join-Path $repo "license-out\license.txt"
$sigTxt = Join-Path $repo "license-out\signature.txt"
foreach ($f in @($licTxt, $sigTxt)) {
  if (-not (Test-Path $f)) { Fail "missing file: $f (run tools\keygen.js first)" }
}
if (-not (Test-Path (Join-Path $bin "License.dll"))) {
  Write-Host "[x] not a LaserMaker install: $bin" -ForegroundColor Red
  Write-Host "    Bin\License.dll not found. Pass the real install dir, e.g." -ForegroundColor Yellow
  Write-Host "      -InstallDir `"C:\Program Files\LaserMaker2`"" -ForegroundColor Yellow
  Write-Host "      -InstallDir `"D:\Program Files\LaserMaker2`"" -ForegroundColor Yellow
  Fail "aborted: bad install dir"
}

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
  Write-Host "    For another build: copy that build's files to backup\Bin\," -ForegroundColor Yellow
  Write-Host "    run the patch-*.js scripts, then re-run this script." -ForegroundColor Yellow
  $ans = Read-Host "continue anyway? (y/N)"
  if ($ans -ne "y") { Fail "aborted by user" }
}

# --- 2. stop processes -----------------------------------------------------
Get-Process LaserMaker, CilMonitor, LaserMakerMonitor, AutoUpgrade, SendPost -ErrorAction SilentlyContinue |
  Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

# --- 3. back up whatever is currently installed ----------------------------
$backupDir = Join-Path $repo "backup\Bin"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
foreach ($a in $artifacts) {
  $name = Split-Path $a.Dst -Leaf
  $bak  = Join-Path $backupDir $name
  if (-not (Test-Path $a.Dst)) { continue }
  if (Test-Path $bak) { Info "backup\$name already exists, left untouched"; continue }
  $curHash = (Get-FileHash $a.Dst).Hash
  $newHash = (Get-FileHash (Join-Path $repo $a.Src)).Hash
  if ($curHash -ne $newHash) {
    Copy-Item $a.Dst $bak -Force
    Ok "backed up $name -> backup\Bin\$name"
  } else {
    Info "$name already patched"
  }
}

# --- 4. clean leftovers from previous cracks / old activations -------------
if (-not $KeepResidue) {
  $residue = @(
    (Join-Path $bin "license.txt"),
    (Join-Path $bin "signature.txt"),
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

# --- 5. install patched binaries -------------------------------------------
foreach ($a in $artifacts) {
  Copy-Item (Join-Path $repo $a.Src) $a.Dst -Force
  Ok ("installed {0}  md5 {1}" -f (Split-Path $a.Dst -Leaf), (Get-FileHash $a.Dst -Algorithm MD5).Hash)
}

# --- 6. install license files ----------------------------------------------
# License.dll resolves <baseDir>/license.txt where baseDir is Bin.
$targets = @(
  $bin,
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

# --- 7. suppress the update prompt -----------------------------------------
$pathCfg = Join-Path $res "Upgrade\PathConfig.json"
if (Test-Path $pathCfg) {
  try {
    $j = Get-Content $pathCfg -Raw | ConvertFrom-Json
    $j.skip_version = "V2.1.7"
    $text = ($j | ConvertTo-Json -Depth 5)
    $enc  = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($pathCfg, $text, $enc)
    Ok "PathConfig.json skip_version = V2.1.7"
  } catch { Info "PathConfig.json update skipped: $($_.Exception.Message)" }
}

Ok "done. start LaserMaker and check Settings -> License."
try { Stop-Transcript | Out-Null } catch {}
