# Внешний пинг Render free: держит сервер и бота в сети.
$log = Join-Path $PSScriptRoot '..\data\keepalive.log'
try {
    $res = Invoke-WebRequest -Uri 'https://lootella.onrender.com/api/health' -UseBasicParsing -TimeoutSec 20
    $line = '{0} HTTP {1} {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $res.StatusCode, $res.Content
} catch {
    $line = '{0} ERROR {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $_.Exception.Message
}
Add-Content -Path $log -Value $line -Encoding UTF8
