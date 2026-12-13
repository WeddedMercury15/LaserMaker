# Rewrite PathConfig.json without a UTF-8 BOM (Qt's JSON parser is happier without it).
$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent $PSScriptRoot
$cfg  = "D:\Program Files\LaserMaker2\Resources\Upgrade\PathConfig.json"
$log  = Join-Path $repo "deploy.log"
$out  = @()

try {
  $text = [System.IO.File]::ReadAllText($cfg)
  $text = $text.TrimStart([char]0xFEFF)
  $enc  = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($cfg, $text, $enc)
  $b = [System.IO.File]::ReadAllBytes($cfg)
  $out += "first bytes: " + (($b[0..5] | ForEach-Object { $_.ToString('x2') }) -join '')
  $out += "content: " + $text
} catch { $out += "FAILED: $($_.Exception.Message)" }
$out | Out-File $log -Encoding utf8
