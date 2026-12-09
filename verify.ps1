# Cek render node hidup dan bisa diakses dari tailnet.
# Jalankan:  powershell -ExecutionPolicy Bypass -File .\verify.ps1

$ErrorActionPreference = 'Continue'

$ts = 'C:\Program Files\Tailscale\tailscale.exe'
if (-not (Test-Path $ts)) { $ts = (Get-Command tailscale).Source }
if (-not (Test-Path $ts) -and -not (Get-Command tailscale -ErrorAction SilentlyContinue)) {
  Write-Host 'FAIL: tailscale CLI tidak ketemu.' ; exit 1
}

$dns = (& $ts status --json | ConvertFrom-Json).Self.DNSName.TrimEnd('.')
Write-Host "node     : $dns"

$bridgeUp = $false
try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', 8787); $c.Close(); $bridgeUp = $true } catch { }
Write-Host ("bridge   : " + $(if ($bridgeUp) { 'listen di 127.0.0.1:8787' } else { 'TIDAK listen (jalankan setup.ps1)' }))

$nodeUp = $false
try { $nodeUp = Get-Command node -ErrorAction SilentlyContinue } catch { }
$ffmpegUp = $false
try { $ffmpegUp = Get-Command ffmpeg -ErrorAction SilentlyContinue } catch { }
Write-Host ("node     : " + $(if ($nodeUp) { (node -v) } else { 'TIDAK ADA' }))
Write-Host ("ffmpeg   : " + $(if ($ffmpegUp) { 'ada' } else { 'TIDAK ADA' }))

$health = 'n/a'
try {
  $r = Invoke-WebRequest -UseBasicParsing "https://$dns/healthz" -TimeoutSec 10
  $health = "$($r.StatusCode) $($r.Content.Trim())"
} catch { $health = 'gagal: ' + $_.Exception.Message }
Write-Host "health   : $health"

Write-Host ''
Write-Host 'tailscale serve status:'
& $ts serve status

Write-Host ''
Write-Host "SERVER URL : https://$dns/render/mcp"
