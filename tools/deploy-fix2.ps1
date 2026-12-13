$ErrorActionPreference = "Continue"
$repo = "D:\Projects\GitHub\WeddedMercury15\LaserMaker"
$bin  = "D:\Program Files\LaserMaker2\Bin"
$log  = "$repo\deploy.log"
$out  = @()

# kill every process whose image lives inside the install dir
for ($i = 0; $i -lt 6; $i++) {
  $procs = Get-Process -ErrorAction SilentlyContinue | Where-Object {
    try { $_.Path -and $_.Path.StartsWith("D:\Program Files\LaserMaker2", "OrdinalIgnoreCase") } catch { $false }
  }
  if (-not $procs) { break }
  $out += "killing: " + (($procs | ForEach-Object { "$($_.Name)($($_.Id))" }) -join ", ")
  $procs | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}

# who still holds License.dll?
Get-Process -ErrorAction SilentlyContinue | ForEach-Object {
  $p = $_
  try {
    $p.Modules | Where-Object { $_.FileName -like "*License.dll" } | ForEach-Object {
      $out += "holder: $($p.Name)($($p.Id)) -> $($_.FileName)"
    }
  } catch {}
}

try {
  Copy-Item "$repo\License.patched.dll" "$bin\License.dll" -Force -ErrorAction Stop
  $out += "lic  copied ok"
} catch { $out += "lic  FAILED: $($_.Exception.Message)" }

$out += "lic  sha1: " + (Get-FileHash "$bin\License.dll").Hash.Substring(0,16)
$out += "repo lic : " + (Get-FileHash "$repo\License.patched.dll").Hash.Substring(0,16)
$out | Out-File $log -Encoding utf8
