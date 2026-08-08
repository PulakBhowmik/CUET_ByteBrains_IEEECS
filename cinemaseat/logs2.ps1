Set-Location "d:\Hackathon\cinemaseat"
$services = @("catalog-service","booking-service","checkout-service","checkout-worker","nginx")
foreach ($s in $services) {
    $name = "cinemaseat-$s-1"
    "--- $name ---" | Out-File d:\Hackathon\cinemaseat\logs2.txt -Append
    docker logs $name --tail 30 2>&1 | Out-File d:\Hackathon\cinemaseat\logs2.txt -Append
}
Write-Host "ok"