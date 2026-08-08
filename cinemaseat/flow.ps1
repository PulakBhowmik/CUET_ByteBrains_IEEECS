[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Hit($url, $method = "GET", $body = $null, $headers = @{}) {
    $params = @{ Uri = $url; Method = $method; UseBasicParsing = $true; TimeoutSec = 10 }
    if ($body) {
        $params.Body = ($body | ConvertTo-Json -Depth 5)
        $params.ContentType = "application/json"
    }
    if ($headers.Count) {
        $params.Headers = $headers
    }
    try {
        $r = Invoke-WebRequest @params
        Write-Host ("[$method] $url -> $($r.StatusCode)") -ForegroundColor Green
        $r.Content
    } catch {
        Write-Host ("[$method] $url -> ERROR: $($_.Exception.Message)") -ForegroundColor Red
        $_.Exception.Response
    }
}

Write-Host "=== 1. hold seat F10 ===" -ForegroundColor Cyan
$hold = Hit "http://localhost:8090/api/shows/1/seats/1/hold" "POST"
$holdObj = $hold | ConvertFrom-Json
$ref = $holdObj.booking_ref
Write-Host "booking_ref = $ref" -ForegroundColor Yellow

Write-Host ""
Write-Host "=== 2. send OTP ===" -ForegroundColor Cyan
Hit "http://localhost:8090/api/checkout/bookings/$ref/otp/send" "POST" @{ phone = "01700000000" } @{ "X-Mock-Mode" = "deterministic" }

Write-Host ""
Write-Host "=== 3. verify OTP 123456 ===" -ForegroundColor Cyan
Hit "http://localhost:8090/api/checkout/bookings/$ref/otp/verify" "POST" @{ code = "123456" } @{ "X-Mock-Mode" = "deterministic" }

Write-Host ""
Write-Host "=== 4. pay ===" -ForegroundColor Cyan
Hit "http://localhost:8090/api/checkout/bookings/$ref/pay" "POST" @{} @{ "X-Mock-Mode" = "deterministic" }

Write-Host ""
Write-Host "=== 5. poll booking status ===" -ForegroundColor Cyan
for ($i = 0; $i -lt 10; $i++) {
    Start-Sleep -Seconds 1
    $b = Hit "http://localhost:8090/api/bookings/$ref"
    $bObj = $b | ConvertFrom-Json
    Write-Host "attempt $i  status: $($bObj.status)" -ForegroundColor Yellow
    if ($bObj.status -in @("CONFIRMED","PAYMENT_FAILED","EXPIRED")) { break }
}
Write-Host "done"
