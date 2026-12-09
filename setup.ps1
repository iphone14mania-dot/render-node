# Render node untuk FreeMilk (agent di iPhone) — Windows.
# Jalankan:  powershell -ExecutionPolicy Bypass -File .\setup.ps1
# Idempotent: aman dijalankan berulang kali.

$ErrorActionPreference = 'Stop'

function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
              [Environment]::GetEnvironmentVariable('Path', 'User')
}
Refresh-Path

# ---------------------------------------------------------------------------
# 1. Toolchain: Node LTS + ffmpeg
# ---------------------------------------------------------------------------
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host '[1/6] install Node LTS...'
  winget install --id OpenJS.NodeJS.LTS -e --silent `
    --accept-source-agreements --accept-package-agreements | Out-Null
  Refresh-Path
}
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  Write-Host '[1/6] install ffmpeg...'
  winget install --id Gyan.FFmpeg -e --silent `
    --accept-source-agreements --accept-package-agreements | Out-Null
  Refresh-Path
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Node tidak terdeteksi setelah instalasi. Buka PowerShell baru lalu jalankan ulang script ini.'
}

# ---------------------------------------------------------------------------
# 2. Workspace render
# ---------------------------------------------------------------------------
$dir = Join-Path $env:USERPROFILE 'render-node'
New-Item -ItemType Directory -Force -Path $dir, (Join-Path $dir 'out') | Out-Null

# ---------------------------------------------------------------------------
# 3. Config bridge MCP
#    Satu proses server dipakai bareng (processSharing: all) supaya proses
#    render / dev server yang dijalankan tetap hidup antar request.
# ---------------------------------------------------------------------------
Write-Host '[3/6] tulis config bridge...'
$json = @'
{
  "port": 8787,
  "host": "127.0.0.1",
  "healthEndpoint": "/healthz",
  "mcpServers": {
    "render": {
      "stdio": "npx -y @wonderwhy-er/desktop-commander@latest",
      "outputTransport": "streamableHttp",
      "processSharing": "all"
    }
  }
}
'@
Set-Content -Path (Join-Path $dir 'servers.json') -Value $json -Encoding utf8

# ---------------------------------------------------------------------------
# 4. Launcher + autostart saat logon
# ---------------------------------------------------------------------------
$nodeDir = Split-Path (Get-Command node).Source
$launcher = @"
@echo off
set PATH=$nodeDir;%PATH%
cd /d "$dir"
npx -y supergateway --config "$dir\servers.json"
"@
Set-Content -Path (Join-Path $dir 'serve.cmd') -Value $launcher -Encoding ascii
$startup = [Environment]::GetFolderPath('Startup')
Copy-Item (Join-Path $dir 'serve.cmd') (Join-Path $startup 'render-node.cmd') -Force

# ---------------------------------------------------------------------------
# 5. Start bridge (hidden), tunggu port siap
# ---------------------------------------------------------------------------
Write-Host '[5/6] start bridge di 127.0.0.1:8787...'
Start-Process -FilePath (Join-Path $dir 'serve.cmd') -WindowStyle Hidden

$up = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  try {
    $client = New-Object Net.Sockets.TcpClient
    $client.Connect('127.0.0.1', 8787)
    $client.Close()
    $up = $true
    break
  } catch { }
}
if (-not $up) {
  throw 'Bridge tidak listen di 127.0.0.1:8787. Cek log: jalankan .\serve.cmd secara manual untuk lihat errornya.'
}

# ---------------------------------------------------------------------------
# 6. Expose ke tailnet lewat HTTPS
# ---------------------------------------------------------------------------
$ts = 'C:\Program Files\Tailscale\tailscale.exe'
if (-not (Test-Path $ts)) { $ts = (Get-Command tailscale).Source }

Write-Host '[6/6] tailscale serve https://*:443 -> 127.0.0.1:8787 ...'
& $ts serve --bg --https=443 http://127.0.0.1:8787
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host '!! tailscale serve gagal.' -ForegroundColor Yellow
  Write-Host '   Aktifkan HTTPS Certificates di https://login.tailscale.com/admin/dns (sekali saja,'
  Write-Host '   harus oleh pemilik akun Tailscale), lalu jalankan ulang script ini.'
  return
}

$dns = (& $ts status --json | ConvertFrom-Json).Self.DNSName.TrimEnd('.')
Write-Host ''
Write-Host '================ HASIL ================' -ForegroundColor Green
Write-Host "SERVER URL : https://$dns/render/mcp"
Write-Host "HEALTH     : https://$dns/healthz"
Write-Host '======================================' -ForegroundColor Green
