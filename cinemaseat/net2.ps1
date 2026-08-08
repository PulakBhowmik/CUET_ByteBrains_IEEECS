"--- backend_default ---" | Out-File d:\Hackathon\cinemaseat\net2.txt
docker network inspect backend_default 2>&1 | Out-File d:\Hackathon\cinemaseat\net2.txt -Append

"--- docker inspect booking ---" | Out-File d:\Hackathon\cinemaseat\net2.txt -Append
docker inspect cinemaseat-booking-service-1 --format "{{json .NetworkSettings.Networks}}" 2>&1 | Out-File d:\Hackathon\cinemaseat\net2.txt -Append

"--- docker inspect nginx ---" | Out-File d:\Hackathon\cinemaseat\net2.txt -Append
docker inspect cinemaseat-nginx-1 --format "{{json .NetworkSettings.Networks}}" 2>&1 | Out-File d:\Hackathon\cinemaseat\net2.txt -Append

Write-Host "done2"
