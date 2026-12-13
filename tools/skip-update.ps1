# Mark the currently advertised version as skipped so AutoUpgrade stops prompting.
$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent $PSScriptRoot
$cfg  = "D:\Program Files\LaserMaker2\Resources\Upgrade\PathConfig.json"
$log  = Join-Path $repo "deploy.log"
$out  = @()

try {
  $j = Get-Content $cfg -Raw | ConvertFrom-Json
  $out += "before: skip_version='" + $j.skip_version + "'"
  $j.skip_version = "V2.1.7"
  ($j | ConvertTo-Json -Depth 5) | Set-Content $cfg -Encoding UTF8
  $out += "after : skip_version='" + ((Get-Content $cfg -Raw | ConvertFrom-Json).skip_version) + "'"
} catch { $out += "FAILED: $($_.Exception.Message)" }
$out | Out-File $log -Encoding utf8
