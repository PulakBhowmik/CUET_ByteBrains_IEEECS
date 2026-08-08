Set-Location "d:\Hackathon\cinemaseat"
"--- docker compose start ---" | Out-File d:\Hackathon\cinemaseat\start.txt
docker compose start 2>&1 | Out-File d:\Hackathon\cinemaseat\start.txt -Append
Start-Sleep -Seconds 5
"--- ps after start ---" | Out-File d:\Hackathon\cinemaseat\start.txt -Append
docker compose ps 2>&1 | Out-File d:\Hackathon\cinemaseat\start.txt -Append
"--- catalog logs ---" | Out-File d:\Hackathon\cinemaseat\start.txt -Append
docker logs cinemaseat-catalog-service-1 --tail 30 2>&1 | Out-File d:\Hackathon\cinemaseat\start.txt -Append
Write-Host "ok"