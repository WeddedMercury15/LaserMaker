$ErrorActionPreference = "Continue"
Get-Process LaserMaker, CilMonitor, LaserMakerMonitor, SendPost -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
Copy-Item "D:\Projects\GitHub\WeddedMercury15\LaserMaker\LaserMaker.patched.exe" -Destination "D:\Program Files\LaserMaker2\Bin\LaserMaker.exe" -Force
"exe installed" | Out-File "D:\Projects\GitHub\WeddedMercury15\LaserMaker\deploy.log" -Encoding utf8
Get-Item "D:\Program Files\LaserMaker2\Bin\LaserMaker.exe" | ForEach-Object { "  $($_.Length) bytes  $($_.LastWriteTime)" } | Out-File "D:\Projects\GitHub\WeddedMercury15\LaserMaker\deploy.log" -Append -Encoding utf8
