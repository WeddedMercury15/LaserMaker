# Copy the generated license files next to License.dll.
# License.dll resolves them as <baseDir>/license.txt where baseDir is Bin.
$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent $PSScriptRoot
$bin  = "D:\Program Files\LaserMaker2\Bin"
$log  = Join-Path $repo "deploy.log"
$out  = @()

foreach ($n in @("license.txt", "signature.txt")) {
  $src = Join-Path $repo "license-out\$n"
  $dst = Join-Path $bin $n
  try {
    Copy-Item $src $dst -Force -ErrorAction Stop
    $out += "copied $n -> $dst"
  } catch { $out += "FAILED $n : $($_.Exception.Message)" }
}
$out | Out-File $log -Encoding utf8
