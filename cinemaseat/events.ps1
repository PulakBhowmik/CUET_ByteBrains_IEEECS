Set-Location "d:\Hackathon\cinemaseat"
"--- docker compose ps -a ---" | Out-File d:\Hackathon\cinemaseat\events.txt
docker compose ps -a 2>&1 | Out-File d:\Hackathon\cinemaseat\events.txt -Append
"---" | Out-File d:\Hackathon\cinemaseat\events.txt -Append
"--- catalog logs ---" | Out-File d:\Hackathon\cinemaseat\events.txt -Append
docker logs cinemaseat-catalog-service-1 --tail 100 2>&1 | Out-File d:\Hackathon\cinemaseat\events.txt -Append
"---" | Out-File d:\Hackathon\cinemaseat\events.txt -Append
"--- booking logs ---" | Out-File d:\Hackathon\cinemaseat\events.txt -Append
docker logs cinemaseat-booking-service-1 --tail 100 2>&1 | Out-File d:\Hackathon\cinemaseat\events.txt -Append
"---" | Out-File d:\Hackathon\cinemaseat\events.txt -Append
"--- checkout logs ---" | Out-File d:\Hackathon\cinemaseat\events.txt -Append
docker logs cinemaseat-checkout-service-1 --tail 100 2>&1 | Out-File d:\Hackathon\cinemaseat\events.txt -Append
"---" | Out-File d:\Hackathon\cinemaseat\events.txt -Append
"--- nginx logs ---" | Out-File d:\Hackathon\cinemaseat\events.txt -Append
docker logs cinemaseat-nginx-1 --tail 100 2>&1 | Out-File d:\Hackathon\cinemaseat\events.txt -Append
Write-Host "ok"