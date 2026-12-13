$ErrorActionPreference = "Continue"
Get-Process LaserMaker, CilMonitor, LaserMakerMonitor, SendPost -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
Copy-Item "D:\Projects\GitHub\WeddedMercury15\LaserMaker\Canvas.patched.dll" -Destination "D:\Program Files\LaserMaker2\Bin\Canvas.dll" -Force
"canvas installed" | Out-File "D:\Projects\GitHub\WeddedMercury15\LaserMaker\deploy.log" -Encoding utf8
