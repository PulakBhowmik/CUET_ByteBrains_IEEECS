$files = @(
    "diag.ps1","flow.ps1","logs.ps1","logs2.ps1","net.ps1","net2.ps1",
    "reset.ps1","start.ps1","wait.ps1","wait2.ps1","events.ps1",
    "images.ps1","start-vite.ps1","clean.ps1",
    "diag.txt","nginx-logs.txt","booking-logs.txt","checkout-logs.txt",
    "catalog-logs.txt","worker-logs.txt","net.txt","net2.txt","reset.txt",
    "start.txt","ps.txt","ps2.txt","events.txt","images.txt","logs2.txt"
)
foreach ($f in $files) {
    $p = "d:\Hackathon\cinemaseat\$f"
    if (Test-Path $p) { Remove-Item $p -Force }
}
# Also frontend leftovers
$fe = @("probe.js","vite-out.log","vite-err.log")
foreach ($f in $fe) {
    $p = "d:\Hackathon\cinemaseat\frontend\$f"
    if (Test-Path $p) { Remove-Item $p -Force }
}
Write-Host "cleaned"