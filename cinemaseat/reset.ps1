# Full reset of the cinemaseat compose stack
Set-Location "d:\Hackathon\cinemaseat"

"--- docker compose down (keep volumes) ---" | Out-File d:\Hackathon\cinemaseat\reset.txt
docker compose down 2>&1 | Out-File d:\Hackathon\cinemaseat\reset.txt -Append

"--- rm orphan networks ---" | Out-File d:\Hackathon\cinemaseat\reset.txt -Append
docker network rm cinemaseat_default 2>&1 | Out-File d:\Hackathon\cinemaseat\reset.txt -Append

"--- docker compose up -d ---" | Out-File d:\Hackathon\cinemaseat\reset.txt -Append
docker compose up -d 2>&1 | Out-File d:\Hackathon\cinemaseat\reset.txt -Append

"--- sleep 5 ---" | Out-File d:\Hackathon\cinemaseat\reset.txt -Append
Start-Sleep -Seconds 5

"--- ps ---" | Out-File d:\Hackathon\cinemaseat\reset.txt -Append
docker compose ps 2>&1 | Out-File d:\Hackathon\cinemaseat\reset.txt -Append

"--- inspect cinemaseat_default ---" | Out-File d:\Hackathon\cinemaseat\reset.txt -Append
docker network inspect cinemaseat_default 2>&1 | Out-File d:\Hackathon\cinemaseat\reset.txt -Append

Write-Host "reset complete"