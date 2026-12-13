$ErrorActionPreference = "Continue"
$repo = "D:\Projects\GitHub\WeddedMercury15\LaserMaker"
$bin  = "D:\Program Files\LaserMaker2\Bin"
$log  = "$repo\deploy.log"
$out  = @()

for ($i = 0; $i -lt 5; $i++) {
  $p = Get-Process LaserMaker, CilMonitor, LaserMakerMonitor, SendPost -ErrorAction SilentlyContinue
  if (-not $p) { break }
  $p | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}

try {
  Copy-Item "$repo\backup\Bin\LaserMaker.exe" "$bin\LaserMaker.exe" -Force -ErrorAction Stop
  $out += "exe  copied ok"
} catch { $out += "exe  FAILED: $($_.Exception.Message)" }

try {
  Copy-Item "$repo\License.patched.dll" "$bin\License.dll" -Force -ErrorAction Stop
  $out += "lic  copied ok"
} catch { $out += "lic  FAILED: $($_.Exception.Message)" }

$out += "exe  sha1: " + (Get-FileHash "$bin\LaserMaker.exe").Hash.Substring(0,16)
$out += "lic  sha1: " + (Get-FileHash "$bin\License.dll").Hash.Substring(0,16)
$out += "repo lic : " + (Get-FileHash "$repo\License.patched.dll").Hash.Substring(0,16)
$out | Out-File $log -Encoding utf8
