docker logs cinemaseat-nginx-1 --tail 50 2>&1 | Out-File -FilePath d:\Hackathon\cinemaseat\nginx-logs.txt -Encoding utf8
"--- booking ---" | Out-File -FilePath d:\Hackathon\cinemaseat\booking-logs.txt -Encoding utf8
docker logs cinemaseat-booking-service-1 --tail 50 2>&1 | Out-File -FilePath d:\Hackathon\cinemaseat\booking-logs.txt -Append -Encoding utf8
"--- checkout ---" | Out-File -FilePath d:\Hackathon\cinemaseat\checkout-logs.txt -Encoding utf8
docker logs cinemaseat-checkout-service-1 --tail 50 2>&1 | Out-File -FilePath d:\Hackathon\cinemaseat\checkout-logs.txt -Append -Encoding utf8
"--- worker ---" | Out-File -FilePath d:\Hackathon\cinemaseat\worker-logs.txt -Encoding utf8
docker logs cinemaseat-checkout-worker-1 --tail 50 2>&1 | Out-File -FilePath d:\Hackathon\cinemaseat\worker-logs.txt -Append -Encoding utf8
"--- catalog ---" | Out-File -FilePath d:\Hackathon\cinemaseat\catalog-logs.txt -Encoding utf8
docker logs cinemaseat-catalog-service-1 --tail 50 2>&1 | Out-File -FilePath d:\Hackathon\cinemaseat\catalog-logs.txt -Append -Encoding utf8
Write-Host "logs written"