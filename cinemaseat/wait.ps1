Start-Sleep -Seconds 15
Set-Location "d:\Hackathon\cinemaseat"
docker compose ps 2>&1 | Out-File d:\Hackathon\cinemaseat\ps.txt
Write-Host "ok"