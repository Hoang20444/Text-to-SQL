Set-Location $PSScriptRoot
$envFile = Join-Path (Split-Path $PSScriptRoot -Parent) ".local\docker.env"
if (-not (Test-Path $envFile)) {
    Write-Error "Khong tim thay $envFile. Hay chay: python data/scripts/docker_chinook.py init"
    exit 1
}
$tokenLine = Get-Content $envFile | Where-Object { $_ -match "^FILE_SERVICE_TOKEN=" } | Select-Object -First 1
if (-not $tokenLine) {
    Write-Error "Khong tim thay FILE_SERVICE_TOKEN trong .local/docker.env. Hay chay: python data/scripts/docker_chinook.py provision-import"
    exit 1
}
$env:FILE_SERVICE_TOKEN = ($tokenLine -split "=", 2)[1].Trim()
& .\.venv\Scripts\Activate.ps1
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " DANG KHOI DONG FILE PARSER SERVICE (PORT 8011)..." -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
uvicorn app:app --host 127.0.0.1 --port 8011 --no-access-log --workers 1
