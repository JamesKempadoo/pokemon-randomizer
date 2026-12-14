param(
  [int]$DefaultPort = $(if ($env:PORT) { [int]$env:PORT } else { 3000 })
)

$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$PidPath = Join-Path $RootDir 'data\.server.pid'

$savedPid = $null
$savedPort = $null

if (Test-Path $PidPath) {
  try {
    $info = Get-Content $PidPath -Raw | ConvertFrom-Json
    if ($info.pid) { $savedPid = [int]$info.pid }
    if ($info.port) { $savedPort = [int]$info.port }
  } catch {
    # ignore corrupt PID file
  }
}

function Wait-ForPidExit([int]$targetPid, [int]$timeoutMs = 2000) {
  $deadline = [DateTime]::UtcNow.AddMilliseconds($timeoutMs)
  while ([DateTime]::UtcNow -lt $deadline) {
    $p = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
    if (-not $p) { return $true }
    Start-Sleep -Milliseconds 50
  }
  return -not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)
}

function Try-HttpShutdown([int]$port) {
  foreach ($url in @("http://127.0.0.1:$port/api/shutdown", "http://[::1]:$port/api/shutdown")) {
    try {
      $resp = Invoke-WebRequest -Uri $url -Method Post -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
      if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300) {
        return $true
      }
    } catch {
      # Try next host
    }
  }
  return $false
}

$portsToTry = @()
if ($savedPort) { $portsToTry += $savedPort }
if ($portsToTry -notcontains $DefaultPort) { $portsToTry += $DefaultPort }

foreach ($p in $portsToTry) {
  if (Try-HttpShutdown $p) {
    if ($savedPid) {
      if (-not (Wait-ForPidExit $savedPid 1500)) {
        try {
          Stop-Process -Id $savedPid -Force -ErrorAction SilentlyContinue
          [void](Wait-ForPidExit $savedPid 1000)
        } catch {}
      }
    } else {
      Start-Sleep -Milliseconds 250
    }
    if (Test-Path $PidPath) { Remove-Item $PidPath -Force -ErrorAction SilentlyContinue }
    Write-Host "Stopped Pokedex Randomiser server on port $p."
    exit 0
  }
}

if ($savedPid) {
  try {
    $proc = Get-Process -Id $savedPid -ErrorAction Stop
    Stop-Process -Id $proc.Id -Force -ErrorAction Stop
    [void](Wait-ForPidExit $proc.Id 1500)
    if (Test-Path $PidPath) { Remove-Item $PidPath -Force -ErrorAction SilentlyContinue }
    Write-Host "Stopped Pokedex Randomiser server (PID $savedPid)."
    exit 0
  } catch {
    if (Test-Path $PidPath) { Remove-Item $PidPath -Force -ErrorAction SilentlyContinue }
  }
}

# Fallback: find a node/powershell process listening on the target port (in case PID file was missing)
foreach ($p in $portsToTry) {
  try {
    $listeners = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction Stop
    $stoppedAny = $false
    foreach ($conn in $listeners) {
      $ownerId = [int]$conn.OwningProcess
      if ($ownerId -le 0 -or $ownerId -eq $PID) { continue }
      $proc = Get-Process -Id $ownerId -ErrorAction SilentlyContinue
      if ($proc -and ($proc.ProcessName -in @('node', 'powershell', 'pwsh'))) {
        Stop-Process -Id $ownerId -Force -ErrorAction SilentlyContinue
        $stoppedAny = $true
      }
    }
    if ($stoppedAny) {
      if (Test-Path $PidPath) { Remove-Item $PidPath -Force -ErrorAction SilentlyContinue }
      Write-Host "Stopped Pokedex Randomiser server on port $p."
      exit 0
    }
  } catch {
    # Get-NetTCPConnection unavailable or no listener on port
  }
}

Write-Host 'Pokedex Randomiser server is not running.'
exit 0
