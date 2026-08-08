Start-Sleep -Seconds 20
Set-Location "d:\Hackathon\cinemaseat"
docker compose ps 2>&1 | Out-File d:\Hackathon\cinemaseat\ps2.txt
"---" | Out-File d:\Hackathon\cinemaseat\ps2.txt -Append
docker compose logs --tail=20 catalog-service booking-service checkout-service checkout-worker nginx 2>&1 | Out-File d:\Hackathon\cinemaseat\ps2.txt -Append
Write-Host "ok"