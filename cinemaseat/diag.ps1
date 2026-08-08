[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Hit($url) {
    Write-Host ("=== " + $url) -ForegroundColor Cyan
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5
        Write-Host ("status: " + $r.StatusCode)
        $body = $r.Content
        if ($body.Length -gt 500) { $body = $body.Substring(0, 500) + "..." }
        Write-Host ("body:   " + $body)
    } catch {
        Write-Host ("error:  " + $_.Exception.Message)
    }
    Write-Host ""
}

Hit "http://localhost:8090/health"
Hit "http://localhost:8090/api/movies"
Hit "http://localhost:8090/api/shows/1/seats"
Hit "http://localhost:8090/api/bookings/none"
