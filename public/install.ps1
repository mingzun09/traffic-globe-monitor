# ==============================================================================
# Traffic Globe Monitor Agent (tgm-agent) - Windows One-Command Installer
# Supports: Windows Server 2016/2019/2022/2025 & Windows 10/11 (x64 / ARM64)
#
# Quick Install (PowerShell):
#   irm https://mingzun09.github.io/traffic-globe-monitor/install.ps1 | iex
#
# Optional Environment Parameters before running:
#   $env:TGM_DOMAIN="monitor.example.com"; $env:TGM_CF_TOKEN="<CF_API_TOKEN>"; irm ... | iex
# ==============================================================================
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'mingzun09/traffic-globe-monitor'
$ReleaseBase = "https://github.com/$Repo/releases/latest/download"
$WebUiUrl = 'https://mingzun09.github.io/traffic-globe-monitor/'

$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)

$InstallDir = if ($IsAdmin) { Join-Path $env:ProgramData 'TrafficGlobeMonitor' } else { Join-Path $env:LOCALAPPDATA 'TrafficGlobeMonitor' }
$BinPath = Join-Path $InstallDir 'tgm-agent.exe'
$EnvFile = Join-Path $InstallDir 'env'
$TaskName = 'TrafficGlobeMonitorAgent'

if ($env:TGM_UNINSTALL -eq '1') {
  Write-Host '[*] Uninstalling Traffic Globe Monitor Agent...'
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Get-Process -Name 'tgm-agent' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Remove-Item -Force $BinPath -ErrorAction SilentlyContinue
  Write-Host "[OK] Uninstalled. (Config preserved at $EnvFile)"
  return
}

$ArchRaw = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
$GoArch = if ($ArchRaw -eq 'arm64') { 'arm64' } else { 'amd64' }
$AssetName = "tgm-agent-windows-$GoArch.exe"

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
$TmpBin = Join-Path $env:TEMP "$AssetName.tmp"
$TmpSums = Join-Path $env:TEMP 'tgm-SHA256SUMS.txt'

Write-Host "[1/5] Downloading static zero-dependency binary ($AssetName)..."
Invoke-WebRequest -Uri "$ReleaseBase/$AssetName" -OutFile $TmpBin -UseBasicParsing
Invoke-WebRequest -Uri "$ReleaseBase/SHA256SUMS" -OutFile $TmpSums -UseBasicParsing

Write-Host '[2/5] Verifying SHA-256 binary integrity...'
$ExpectedLine = Get-Content $TmpSums | Where-Object { $_ -match "\s$([Regex]::Escape($AssetName))$" } | Select-Object -First 1
if (-not $ExpectedLine) {
  throw "Could not find $AssetName in SHA256SUMS"
}
$ExpectedHash = ($ExpectedLine -split '\s+')[0].ToLowerInvariant()
$ActualHash = (Get-FileHash -Path $TmpBin -Algorithm SHA256).Hash.ToLowerInvariant()
if ($ExpectedHash -ne $ActualHash) {
  Remove-Item -Force $TmpBin -ErrorAction SilentlyContinue
  throw "SHA-256 mismatch! Expected $ExpectedHash, got $ActualHash"
}

Get-Process -Name 'tgm-agent' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Move-Item -Force $TmpBin $BinPath
Remove-Item -Force $TmpSums -ErrorAction SilentlyContinue

Write-Host '[3/5] Detecting server network & geolocation metadata...'
$PubIp = '127.0.0.1'
$City = 'Windows Server'
$Country = 'HK'
$Lat = '22.3193'
$Lon = '114.1694'
try {
  $Geo = Invoke-RestMethod -Uri 'https://ipwho.is/' -TimeoutSec 4
  if ($Geo -and $Geo.success) {
    if ($Geo.ip) { $PubIp = [string]$Geo.ip }
    if ($Geo.city) { $City = [string]$Geo.city }
    if ($Geo.country_code) { $Country = [string]$Geo.country_code }
    if ($null -ne $Geo.latitude) { $Lat = [string]$Geo.latitude }
    if ($null -ne $Geo.longitude) { $Lon = [string]$Geo.longitude }
  }
} catch {}

$HttpPort = if ($env:TGM_PORT) { $env:TGM_PORT } else { '18787' }
$UdpPort = if ($env:TGM_UDP_PORT) { $env:TGM_UDP_PORT } else { '5514' }
$Prefix = if ($env:TGM_PREFIX) { '/' + $env:TGM_PREFIX.Trim('/') } else { '/traffic-monitor' }
$BindHost = if ($env:TGM_EXPOSE -eq '1') { '0.0.0.0' } elseif ($env:TGM_BIND) { $env:TGM_BIND } else { '127.0.0.1' }
$Label = if ($env:TGM_LABEL) { $env:TGM_LABEL } else { '服务器' }
$Domain = if ($env:TGM_DOMAIN) { $env:TGM_DOMAIN.Trim() } else { '' }

$MonitorToken = ''
if (Test-Path $EnvFile) {
  $Line = Get-Content $EnvFile | Where-Object { $_ -match '^MONITOR_TOKEN=' } | Select-Object -First 1
  if ($Line) {
    $MonitorToken = ($Line -replace '^MONITOR_TOKEN=', '').Trim('"', "'")
  }
}
if ($MonitorToken.Length -lt 16) {
  $Bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($Bytes)
  $MonitorToken = ($Bytes | ForEach-Object { $_.ToString('x2') }) -join ''
}

if ($Domain) {
  $PublicWsUrl = "wss://$Domain$Prefix/ws"
  $PublicSseUrl = "https://$Domain$Prefix/events"
} elseif ($BindHost -eq '0.0.0.0') {
  $PublicWsUrl = "ws://${PubIp}:${HttpPort}${Prefix}/ws"
  $PublicSseUrl = "http://${PubIp}:${HttpPort}${Prefix}/events"
} else {
  $PublicWsUrl = "ws://127.0.0.1:${HttpPort}${Prefix}/ws"
  $PublicSseUrl = "http://127.0.0.1:${HttpPort}${Prefix}/events"
}

if (-not (Test-Path $EnvFile)) {
  @"
UDP_HOST="127.0.0.1"
UDP_PORT="$UdpPort"
HTTP_HOST="$BindHost"
HTTP_PORT="$HttpPort"
ROUTE_PREFIX="$Prefix"
MONITOR_TOKEN="$MonitorToken"
WS_ALLOW_QUERY_TOKEN="0"
PUBLIC_WS_URL="$PublicWsUrl"
SERVER_IP="$PubIp"
SERVER_LABEL="$Label"
SERVER_CITY="$City"
SERVER_COUNTRY="$Country"
SERVER_LAT="$Lat"
SERVER_LON="$Lon"
"@ | Set-Content -Path $EnvFile -Encoding UTF8
}

if ($env:TGM_CF_TOKEN) {
  Write-Host '[3.5/5] Running Cloudflare Edge one-step auto-configuration...'
  $CfArgs = @('cf-setup', '--env', $EnvFile, '--token', $env:TGM_CF_TOKEN)
  if ($Domain) { $CfArgs += @('--domain', $Domain) }
  if ($env:TGM_CF_ZONE) { $CfArgs += @('--zone-id', $env:TGM_CF_ZONE) }
  & $BinPath @CfArgs
}

Write-Host '[4/5] Registering background daemon...'
try {
  $Action = New-ScheduledTaskAction -Execute $BinPath -Argument "serve --env `"$EnvFile`""
  $Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1)
  if ($IsAdmin) {
    $Trigger = New-ScheduledTaskTrigger -AtStartup
    $Principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Principal $Principal -Force | Out-Null
  } else {
    $Trigger = New-ScheduledTaskTrigger -AtLogOn
    Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Force | Out-Null
  }
  Start-ScheduledTask -TaskName $TaskName
} catch {
  Start-Process -FilePath $BinPath -ArgumentList "serve --env `"$EnvFile`"" -WindowStyle Hidden
}

Write-Host '[5/5] Generating One-Key Quick Connect credentials...'
$QuickKey = (& $BinPath key --env $EnvFile --endpoint $PublicWsUrl --raw).Trim()

Write-Host ''
Write-Host '========================================================================'
Write-Host '  Traffic Globe Monitor · 部署成功 (Windows Deployment Complete)'
Write-Host '========================================================================'
Write-Host "  服务器 IP / 本地端口 : $PubIp ($BindHost`:$HttpPort, UDP Syslog :$UdpPort)"
Write-Host '  接入模式             : WebSocket 实时流 (首帧加密鉴权) / 备选 SSE'
Write-Host "  WS 实时流地址        : $PublicWsUrl"
Write-Host "  SSE 备选流地址       : $PublicSseUrl"
Write-Host "  鉴权 Token           : $MonitorToken"
Write-Host '------------------------------------------------------------------------'
Write-Host '  ★ 一键接入密钥 (复制下方整行粘贴至监控网页「一键密钥接入」即可直接查看)：'
Write-Host ''
Write-Host "  $QuickKey"
Write-Host ''
Write-Host "  3D 监控面板网址      : $WebUiUrl"
Write-Host '========================================================================'
