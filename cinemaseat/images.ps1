"--- docker images ---" | Out-File d:\Hackathon\cinemaseat\images.txt
docker images 2>&1 | Out-File d:\Hackathon\cinemaseat\images.txt -Append
Write-Host "ok"