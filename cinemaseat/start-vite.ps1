Set-Location "d:\Hackathon\cinemaseat\frontend"
Start-Process -FilePath "node_modules\.bin\vite.cmd" -ArgumentList "--host","127.0.0.1","--port","5173","--strictPort" -RedirectStandardOutput "d:\Hackathon\cinemaseat\frontend\vite-out.log" -RedirectStandardError "d:\Hackathon\cinemaseat\frontend\vite-err.log" -WindowStyle Hidden
Write-Host "vite started"