$ErrorActionPreference = "Continue"
$bin   = "D:\Program Files\LaserMaker2\Bin"
$res   = "D:\Program Files\LaserMaker2\Resources"
$lic   = "$res\License"
$out   = "D:\Projects\GitHub\WeddedMercury15\LaserMaker\license-out"
$gis   = "C:\Users\wocao\AppData\Local\LaserMaker\Gis"
$trial = "C:\LaserMaker\Trial"
$logf  = "D:\Projects\GitHub\WeddedMercury15\LaserMaker\deploy.log"

Get-Process LaserMaker, CilMonitor, LaserMakerMonitor, SendPost -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

Copy-Item "D:\Projects\GitHub\WeddedMercury15\LaserMaker\License.patched.dll" -Destination "$bin\License.dll" -Force

foreach ($d in @($lic, $gis, $trial)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
foreach ($d in @($lic, $res, $gis, $trial)) {
  Copy-Item "$out\license.txt"   -Destination "$d\license.txt"   -Force -ErrorAction SilentlyContinue
  Copy-Item "$out\signature.txt" -Destination "$d\signature.txt" -Force -ErrorAction SilentlyContinue
}
Copy-Item "$out\signature.txt" -Destination "$gis\gis.txt" -Force -ErrorAction SilentlyContinue

$report = @()
$report += "dll: " + (Get-FileHash "$bin\License.dll").Hash.Substring(0,16)
foreach ($d in @($lic, $res, $gis, $trial)) {
  $report += "dir: $d"
  Get-ChildItem $d -Filter "*.txt" -ErrorAction SilentlyContinue | ForEach-Object { $report += "   $($_.Length)`t$($_.Name)" }
}
$report | Out-File $logf -Encoding utf8
