$ErrorActionPreference = 'Continue'

"--- docker network ls ---" | Out-File d:\Hackathon\cinemaseat\net.txt
docker network ls 2>&1 | Out-File d:\Hackathon\cinemaseat\net.txt -Append

"--- inspect cinemaseat_default ---" | Out-File d:\Hackathon\cinemaseat\net.txt -Append
docker network inspect cinemaseat_default 2>&1 | Out-File d:\Hackathon\cinemaseat\net.txt -Append

"--- ping booking from nginx ---" | Out-File d:\Hackathon\cinemaseat\net.txt -Append
docker exec cinemaseat-nginx-1 sh -c "ping -c 1 booking 2>&1 || true; ping -c 1 catalog 2>&1 || true; ping -c 1 checkout 2>&1 || true" 2>&1 | Out-File d:\Hackathon\cinemaseat\net.txt -Append

"--- /etc/hosts inside nginx ---" | Out-File d:\Hackathon\cinemaseat\net.txt -Append
docker exec cinemaseat-nginx-1 cat /etc/hosts 2>&1 | Out-File d:\Hackathon\cinemaseat\net.txt -Append

"--- nginx -t ---" | Out-File d:\Hackathon\cinemaseat\net.txt -Append
docker exec cinemaseat-nginx-1 nginx -t 2>&1 | Out-File d:\Hackathon\cinemaseat\net.txt -Append

Write-Host "done"
