param(
  [int]$Port = $(if ($env:PORT) { [int]$env:PORT } else { 3000 }),
  [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'

$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$DataPath = Join-Path $RootDir 'data\pokemon.json'
$StatePath = Join-Path $RootDir 'data\pool-state.json'
$LastPickPath = Join-Path $RootDir 'data\last-pick.txt'
$PidPath = Join-Path $RootDir 'data\.server.pid'
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$MimeTypes = @{
  '.html'  = 'text/html; charset=utf-8'
  '.css'   = 'text/css; charset=utf-8'
  '.js'    = 'text/javascript; charset=utf-8'
  '.mjs'   = 'text/javascript; charset=utf-8'
  '.json'  = 'application/json; charset=utf-8'
  '.png'   = 'image/png'
  '.jpg'   = 'image/jpeg'
  '.jpeg'  = 'image/jpeg'
  '.gif'   = 'image/gif'
  '.webp'  = 'image/webp'
  '.svg'   = 'image/svg+xml'
  '.ico'   = 'image/x-icon'
  '.ttf'   = 'font/ttf'
  '.woff'  = 'font/woff'
  '.woff2' = 'font/woff2'
}

$StatusReasons = @{
  200 = 'OK'
  400 = 'Bad Request'
  403 = 'Forbidden'
  404 = 'Not Found'
  500 = 'Internal Server Error'
}

$ValidSpriteGens = @(
  'default', 'gen1-rb', 'gen1-yellow',
  'gen2-gold', 'gen2-silver', 'gen2-crystal',
  'gen3-frlg', 'gen3-emerald',
  'gen4-hgss', 'gen4-platinum',
  'gen5-bw', 'gen5-animated',
  'gen6-xy', 'gen7-usum', 'gen8-icons',
  'home', 'artwork', 'showdown'
)

$ValidObsBgs = @('transparent', 'green', 'dark')
$ValidObsAligns = @('centre', 'top', 'bottom')
$ValidShinyModes = @('off', 'always', 'odds')
$GenRanges = @(
  @{ id = 1; min = 1; max = 151 },
  @{ id = 2; min = 152; max = 251 },
  @{ id = 3; min = 252; max = 386 },
  @{ id = 4; min = 387; max = 493 },
  @{ id = 5; min = 494; max = 649 },
  @{ id = 6; min = 650; max = 721 },
  @{ id = 7; min = 722; max = 809 },
  @{ id = 8; min = 810; max = 905 },
  @{ id = 9; min = 906; max = 1025 }
)

function Normalise-SpriteGen([object]$val, [string]$fallback = 'default') {
  if ($null -eq $val) { return $fallback }
  $k = ([string]$val).Trim().ToLowerInvariant()
  if ($ValidSpriteGens -contains $k) { return $k }
  return $fallback
}

function Normalise-ObsBg([object]$val, [string]$fallback = 'transparent') {
  if ($null -eq $val) { return $fallback }
  $k = ([string]$val).Trim().ToLowerInvariant()
  if ($ValidObsBgs -contains $k) { return $k }
  return $fallback
}

function Clamp-Number([object]$val, [double]$min, [double]$max, [double]$fallback, [int]$decimals = 2) {
  if ($null -eq $val -or ([string]$val).Trim() -eq '') { return $fallback }
  $num = 0.0
  if (-not [double]::TryParse(([string]$val).Trim(), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$num)) {
    return $fallback
  }
  $clamped = [Math]::Max($min, [Math]::Min($max, $num))
  if ($decimals -eq 0) { return [int][Math]::Round($clamped) }
  return [Math]::Round($clamped, $decimals)
}

function Normalise-ObsScale([object]$val, [double]$fallback = 1.0) {
  return Clamp-Number $val 0.5 2.0 $fallback 2
}

function Normalise-ObsWidth([object]$val, [int]$fallback = 780) {
  return [int](Clamp-Number $val 400 1200 $fallback 0)
}

function Normalise-ObsItemScale([object]$val, [double]$fallback = 1.0) {
  return Clamp-Number $val 0.7 1.6 $fallback 2
}

function Normalise-ObsRevealScale([object]$val, [double]$fallback = 1.0) {
  return Clamp-Number $val 0.7 1.6 $fallback 2
}

function Normalise-ObsAutoHideSec([object]$val, [double]$fallback = 0.0) {
  return Clamp-Number $val 0.0 60.0 $fallback 1
}

function Normalise-ShinyMode([object]$val, [string]$fallback = 'off') {
  if ($null -eq $val) { return $fallback }
  $k = ([string]$val).Trim().ToLowerInvariant()
  if ($ValidShinyModes -contains $k) { return $k }
  return $fallback
}

function Normalise-ShinyOdds([object]$val, [double]$fallback = 2.0) {
  return Clamp-Number $val 0.1 100.0 $fallback 2
}

function Normalise-ObsAlign([object]$val, [string]$fallback = 'centre') {
  if ($null -eq $val) { return $fallback }
  $k = ([string]$val).Trim().ToLowerInvariant()
  if ($k -eq 'center') { $k = 'centre' }
  if ($ValidObsAligns -contains $k) { return $k }
  return $fallback
}

function Normalise-ObsBannerText([object]$val, [string]$fallback = '') {
  if ($null -eq $val) { return $fallback }
  $s = (([string]$val) -replace '[\r\n]+', ' ').Trim()
  if ($s.Length -gt 48) { $s = $s.Substring(0, 48) }
  return $s
}

function Normalise-ObsTextColour([object]$val, [string]$fallback = '') {
  if ($null -eq $val) { return $fallback }
  $s = ([string]$val).Trim()
  if ($s -eq '') { return '' }
  if ($s -match '^#[0-9a-fA-F]{6}$') { return $s.ToLowerInvariant() }
  return $fallback
}

function Normalise-RollCount([object]$val, [int]$fallback = 1) {
  $n = 0
  if ($null -ne $val -and [int]::TryParse(([string]$val), [ref]$n) -and ($n -in @(1, 3, 6))) {
    return $n
  }
  return $fallback
}

function Normalise-EnabledGens([object]$val, [int[]]$fallback = @(1)) {
  if ($null -eq $val) { return $fallback }
  $nums = New-Object 'System.Collections.Generic.List[int]'
  if ($val -is [string]) {
    $t = $val.Trim().ToLowerInvariant()
    if ($t -eq 'all') { return @(1, 2, 3, 4, 5, 6, 7, 8, 9) }
    foreach ($p in ($t -split '[,\s]+')) {
      $n = 0
      if ([int]::TryParse($p, [ref]$n) -and $n -ge 1 -and $n -le 9 -and (-not $nums.Contains($n))) {
        $nums.Add($n)
      }
    }
  } else {
    foreach ($item in @($val)) {
      $n = 0
      if ([int]::TryParse(([string]$item), [ref]$n) -and $n -ge 1 -and $n -le 9 -and (-not $nums.Contains($n))) {
        $nums.Add($n)
      }
    }
  }
  if ($nums.Count -eq 0) { return $fallback }
  $nums.Sort()
  return @($nums.ToArray())
}

function Get-GenerationForId([int]$id) {
  foreach ($g in $GenRanges) {
    if ($id -ge $g.min -and $id -le $g.max) { return $g.id }
  }
  return $null
}

function Parse-DurationMs([object]$val, [int]$fallback = 4000) {
  if ($null -eq $val -or ([string]$val).Trim() -eq '') { return $fallback }
  $raw = ([string]$val).Trim().ToLowerInvariant()
  $isSecSuffix = $raw.EndsWith('s') -and (-not $raw.EndsWith('ms'))
  $clean = $raw -replace 'm?s$', ''
  $num = 0.0
  if (-not [double]::TryParse($clean, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$num)) {
    return $fallback
  }
  if ($num -lt 0) { return $fallback }
  $ms = if ($isSecSuffix -or ($num -gt 0 -and $num -le 30)) { [int][Math]::Round($num * 1000) } else { [int][Math]::Round($num) }
  if ($ms -lt 0) { $ms = 0 }
  if ($ms -gt 30000) { $ms = 30000 }
  return $ms
}

function Parse-QueryString([string]$qs) {
  $map = @{}
  if (-not $qs) { return $map }
  $clean = $qs.TrimStart('?')
  foreach ($part in ($clean -split '&')) {
    if (-not $part) { continue }
    $kv = $part -split '=', 2
    $k = [Uri]::UnescapeDataString($kv[0].Replace('+', ' '))
    $v = if ($kv.Length -gt 1) { [Uri]::UnescapeDataString($kv[1].Replace('+', ' ')) } else { '' }
    $map[$k] = $v
  }
  return $map
}

# Load catalogue count & IDs from data/pokemon.json
$script:CatalogueTotal = 151
$script:CatalogueIds = New-Object 'System.Collections.Generic.List[int]'
$script:LegendaryIds = @{}
$script:MythicalIds = @{}
try {
  if (Test-Path $DataPath) {
    $parsedCatalogue = [System.IO.File]::ReadAllText($DataPath, $Utf8NoBom) | ConvertFrom-Json
    if ($parsedCatalogue -is [System.Array] -and $parsedCatalogue.Count -gt 0) {
      $script:CatalogueTotal = $parsedCatalogue.Count
      $idx = 0
      foreach ($e in $parsedCatalogue) {
        $idx++
        $n = 0
        $idVal = if ($null -ne $e.id -and [int]::TryParse(([string]$e.id), [ref]$n)) { $n } else { $idx }
        $script:CatalogueIds.Add($idVal)
        if ($e.legendary) { $script:LegendaryIds[$idVal] = $true }
        if ($e.mythical) { $script:MythicalIds[$idVal] = $true }
      }
    } elseif ($null -ne $parsedCatalogue) {
      $props = @($parsedCatalogue.PSObject.Properties)
      if ($props.Count -gt 0) {
        $script:CatalogueTotal = $props.Count
        $idx = 0
        foreach ($p in $props) {
          $idx++
          $n = 0
          $idVal = if ([int]::TryParse($p.Name, [ref]$n)) { $n } else { $idx }
          $script:CatalogueIds.Add($idVal)
          if ($null -ne $p.Value -and $p.Value.legendary) { $script:LegendaryIds[$idVal] = $true }
          if ($null -ne $p.Value -and $p.Value.mythical) { $script:MythicalIds[$idVal] = $true }
        }
      }
    }
  }
} catch {
  $script:CatalogueTotal = 151
}

# Persistent pool state
$script:RemovedList = New-Object 'System.Collections.Generic.List[string]'
$script:RollOrder = New-Object 'System.Collections.Generic.List[string]'
$script:RecentHistory = New-Object 'System.Collections.Generic.List[object]'
$script:LastResult = $null
$script:NoRepeats = $true
$script:SpinDuration = 4000
$script:SpriteGen = 'default'
$script:EnabledGens = @(1)
$script:ExcludeLegendaries = $false
$script:ExcludeMythicals = $false
$script:ObsBg = 'transparent'
$script:ObsScale = 1.0
$script:ObsWidth = 780
$script:ObsItemScale = 1.0
$script:ObsRevealScale = 1.0
$script:ObsTransparentCards = $false
$script:ObsBorderlessCards = $false
$script:ObsHideDex = $false
$script:ObsHideName = $false
$script:ObsShowCounter = $false
$script:ObsHidePointer = $false
$script:ObsAlign = 'centre'
$script:ObsBannerText = ''
$script:ObsTextColour = ''
$script:ObsAutoHideSec = 0.0
$script:ObsHidden = $false
$script:ShinyMode = 'off'
$script:ShinyOdds = 2.0

function Load-PoolState {
  if (-not (Test-Path $StatePath)) { return }
  try {
    $parsed = [System.IO.File]::ReadAllText($StatePath, $Utf8NoBom) | ConvertFrom-Json
    if ($null -eq $parsed) { return }
    $script:RemovedList.Clear()
    $script:RollOrder.Clear()
    $script:RecentHistory.Clear()
    if ($null -ne $parsed.removed) {
      $seen = @{}
      foreach ($item in @($parsed.removed)) {
        $s = [string]$item
        if ($s -and (-not $seen.ContainsKey($s))) {
          $seen[$s] = $true
          $script:RemovedList.Add($s)
        }
      }
    }
    if ($null -ne $parsed.rollOrder) {
      foreach ($item in @($parsed.rollOrder)) {
        $s = [string]$item
        if ($s -and $script:RemovedList.Contains($s)) {
          $script:RollOrder.Add($s)
        }
      }
    } else {
      foreach ($s in $script:RemovedList) { $script:RollOrder.Add($s) }
    }
    if ($null -ne $parsed.recentHistory) {
      foreach ($h in @($parsed.recentHistory)) {
        if ($script:RecentHistory.Count -lt 12) { $script:RecentHistory.Add($h) }
      }
    }
    if ($null -ne $parsed.lastResult) { $script:LastResult = $parsed.lastResult }
    [void](Apply-SettingsPatch $parsed)
  } catch {
    # Ignore corrupted state file and start fresh
  }
}

function Add-SettingsFields([System.Collections.IDictionary]$target) {
  $target['noRepeats'] = $script:NoRepeats
  $target['spinDuration'] = $script:SpinDuration
  $target['spriteGen'] = $script:SpriteGen
  $target['enabledGens'] = @($script:EnabledGens)
  $target['excludeLegendaries'] = $script:ExcludeLegendaries
  $target['excludeMythicals'] = $script:ExcludeMythicals
  $target['obsBg'] = $script:ObsBg
  $target['obsScale'] = $script:ObsScale
  $target['obsWidth'] = $script:ObsWidth
  $target['obsItemScale'] = $script:ObsItemScale
  $target['obsRevealScale'] = $script:ObsRevealScale
  $target['obsTransparentCards'] = $script:ObsTransparentCards
  $target['obsBorderlessCards'] = $script:ObsBorderlessCards
  $target['obsHideDex'] = $script:ObsHideDex
  $target['obsHideName'] = $script:ObsHideName
  $target['obsShowCounter'] = $script:ObsShowCounter
  $target['obsHidePointer'] = $script:ObsHidePointer
  $target['obsAlign'] = $script:ObsAlign
  $target['obsBannerText'] = $script:ObsBannerText
  $target['obsTextColour'] = $script:ObsTextColour
  $target['obsAutoHideSec'] = $script:ObsAutoHideSec
  $target['obsHidden'] = $script:ObsHidden
  $target['shinyMode'] = $script:ShinyMode
  $target['shinyOdds'] = $script:ShinyOdds
  return $target
}

function Get-ActivePoolMetrics {
  if ($script:CatalogueIds.Count -eq 0) {
    return @{ total = $script:CatalogueTotal; removedCount = $script:RemovedList.Count }
  }
  $activeKeys = @{}
  foreach ($id in $script:CatalogueIds) {
    if ($script:ExcludeLegendaries -and $script:LegendaryIds.ContainsKey($id)) { continue }
    if ($script:ExcludeMythicals -and $script:MythicalIds.ContainsKey($id)) { continue }
    $g = Get-GenerationForId $id
    if ($null -eq $g -or ($script:EnabledGens -contains $g)) {
      $activeKeys[$id.ToString('D3')] = $true
    }
  }
  $remCount = 0
  foreach ($k in $script:RemovedList) {
    if ($activeKeys.ContainsKey($k)) { $remCount++ }
  }
  $tot = if ($activeKeys.Count -gt 0) { $activeKeys.Count } else { $script:CatalogueTotal }
  return @{ total = $tot; removedCount = $remCount }
}

function Get-StateObject {
  $state = [ordered]@{
    removed       = @($script:RemovedList.ToArray())
    rollOrder     = @($script:RollOrder.ToArray())
    recentHistory = @($script:RecentHistory.ToArray())
    lastResult    = $script:LastResult
  }
  return Add-SettingsFields $state
}

function Write-LastPickFile($result) {
  try {
    $dir = Split-Path $LastPickPath -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $line = ''
    if ($null -ne $result) {
      $teamVal = if ($result -is [System.Collections.IDictionary]) { $result['team'] } else { $result.team }
      if ($null -ne $teamVal -and @($teamVal).Count -gt 0) {
        $parts = @()
        foreach ($m in @($teamVal)) {
          $dex = if ($null -ne $m.id) { '#' + ([int]$m.id).ToString('D3') + ' ' } else { '' }
          $star = if ($m.shiny) { ([char]0x2605) + ' ' } else { '' }
          $parts += "$dex$star$($m.name)"
        }
        $line = ($parts -join ', ') + "`n"
      } elseif ($result.name) {
        $dex = if ($null -ne $result.id) { '#' + ([int]$result.id).ToString('D3') + ' ' } else { '' }
        $star = if ($result.shiny) { ([char]0x2605) + ' ' } else { '' }
        $line = "$dex$star$($result.name)`n"
      }
    }
    [System.IO.File]::WriteAllText($LastPickPath, $line, $Utf8NoBom)
  } catch {
    # ignore disk errors
  }
}

function Save-PoolState {
  try {
    $dir = Split-Path $StatePath -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $json = (Get-StateObject | ConvertTo-Json -Depth 6) + "`n"
    [System.IO.File]::WriteAllText($StatePath, $json, $Utf8NoBom)
  } catch {
    # ignore disk errors
  }
}

function Write-PidFile {
  try {
    $dir = Split-Path $PidPath -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $json = ([ordered]@{ pid = $PID; port = $Port } | ConvertTo-Json -Compress) + "`n"
    [System.IO.File]::WriteAllText($PidPath, $json, $Utf8NoBom)
  } catch {
    # ignore
  }
}

function Remove-PidFile {
  try {
    if (Test-Path $PidPath) {
      $info = [System.IO.File]::ReadAllText($PidPath, $Utf8NoBom) | ConvertFrom-Json
      if ($info -and [int]$info.pid -eq $PID) {
        Remove-Item $PidPath -Force -ErrorAction SilentlyContinue
      }
    }
  } catch {
    # ignore
  }
}

# Active SSE clients: @{ Client = TcpClient; Stream = NetworkStream; Role = string }
$script:SseClients = New-Object 'System.Collections.Generic.List[hashtable]'

function Get-OverlayCount {
  $c = 0
  foreach ($cl in $script:SseClients) {
    if ($cl.Role -eq 'overlay') { $c++ }
  }
  return $c
}

function Send-SseToClients([string]$eventName, [object]$payload, [string]$onlyRole = '') {
  $dataJson = $payload | ConvertTo-Json -Depth 6 -Compress
  $bytes = $Utf8NoBom.GetBytes("event: $eventName`ndata: $dataJson`n`n")
  $dead = New-Object 'System.Collections.Generic.List[hashtable]'

  foreach ($cl in $script:SseClients) {
    if ($onlyRole -and $cl.Role -ne $onlyRole) { continue }
    try {
      $cl.Stream.Write($bytes, 0, $bytes.Length)
      $cl.Stream.Flush()
    } catch {
      $dead.Add($cl)
    }
  }

  foreach ($d in $dead) {
    try { $d.Client.Close() } catch {}
    [void]$script:SseClients.Remove($d)
  }
}

function Ping-SseClients {
  if ($script:SseClients.Count -eq 0) { return }
  $bytes = $Utf8NoBom.GetBytes(": ping`n`n")
  $dead = New-Object 'System.Collections.Generic.List[hashtable]'
  foreach ($cl in $script:SseClients) {
    try {
      $sock = $cl.Client.Client
      if (-not $cl.Client.Connected -or ($sock.Poll(0, [System.Net.Sockets.SelectMode]::SelectRead) -and $sock.Available -eq 0)) {
        $dead.Add($cl)
        continue
      }
      $cl.Stream.Write($bytes, 0, $bytes.Length)
      $cl.Stream.Flush()
    } catch {
      $dead.Add($cl)
    }
  }
  if ($dead.Count -gt 0) {
    foreach ($d in $dead) {
      try { $d.Client.Close() } catch {}
      [void]$script:SseClients.Remove($d)
    }
    Broadcast-Status
  }
}

function Broadcast-Status {
  $metrics = Get-ActivePoolMetrics
  $payload = [ordered]@{
    overlays     = Get-OverlayCount
    lastResult   = $script:LastResult
    removedCount = $metrics.removedCount
    canUndo      = ($script:RollOrder.Count -gt 0 -or $script:RemovedList.Count -gt 0)
    total        = $metrics.total
  }
  Send-SseToClients 'status' (Add-SettingsFields $payload)
}

function Send-HttpBytes($client, $stream, [int]$status, [string]$contentType, [byte[]]$body, [string]$cacheControl = 'no-cache', [bool]$headOnly = $false) {
  $reason = if ($StatusReasons.ContainsKey($status)) { $StatusReasons[$status] } else { 'OK' }
  $headerStr = "HTTP/1.1 $status $reason`r`n" +
    "Content-Type: $contentType`r`n" +
    "Content-Length: $($body.Length)`r`n" +
    "Cache-Control: $cacheControl`r`n" +
    "X-Content-Type-Options: nosniff`r`n" +
    "Connection: close`r`n`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headerStr)
  try {
    $stream.Write($headerBytes, 0, $headerBytes.Length)
    if (-not $headOnly -and $body.Length -gt 0) {
      $stream.Write($body, 0, $body.Length)
    }
    $stream.Flush()
  } catch {
    # client disconnected
  } finally {
    try { $client.Close() } catch {}
  }
}

function Send-JsonResponse($client, $stream, [int]$status, [object]$data) {
  $bytes = $Utf8NoBom.GetBytes(($data | ConvertTo-Json -Depth 6 -Compress))
  Send-HttpBytes $client $stream $status 'application/json; charset=utf-8' $bytes 'no-cache'
}

function Send-TextResponse($client, $stream, [int]$status, [string]$text) {
  $bytes = $Utf8NoBom.GetBytes($text)
  Send-HttpBytes $client $stream $status 'text/plain; charset=utf-8' $bytes 'no-cache'
}

function Read-HttpRequest($stream) {
  $stream.ReadTimeout = 500
  $mem = New-Object System.IO.MemoryStream
  $buf = New-Object byte[] 4096
  $headerEnd = -1

  try {
    while ($mem.Length -lt 65536) {
      $n = $stream.Read($buf, 0, $buf.Length)
      if ($n -le 0) { break }
      $mem.Write($buf, 0, $n)
      $arr = $mem.ToArray()
      for ($i = [Math]::Max(0, $arr.Length - $n - 3); $i -le $arr.Length - 4; $i++) {
        if ($arr[$i] -eq 13 -and $arr[$i + 1] -eq 10 -and $arr[$i + 2] -eq 13 -and $arr[$i + 3] -eq 10) {
          $headerEnd = $i + 4
          break
        }
      }
      if ($headerEnd -ge 0) { break }
    }
  } catch {
    return $null
  }

  if ($headerEnd -lt 0) { return $null }

  $allBytes = $mem.ToArray()
  $headerText = [System.Text.Encoding]::ASCII.GetString($allBytes, 0, $headerEnd - 4)
  $lines = $headerText -split "`r`n"
  if ($lines.Count -eq 0) { return $null }

  $reqParts = $lines[0] -split ' '
  if ($reqParts.Count -lt 2) { return $null }

  $method = $reqParts[0].ToUpperInvariant()
  $rawTarget = $reqParts[1]
  $contentLength = 0
  for ($i = 1; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^(?i)Content-Length:\s*(\d+)') {
      $contentLength = [int]$Matches[1]
    }
  }

  if ($contentLength -gt 65536) { $contentLength = 65536 }
  try {
    while (($mem.Length - $headerEnd) -lt $contentLength) {
      $need = [Math]::Min($buf.Length, $contentLength - [int]($mem.Length - $headerEnd))
      $n = $stream.Read($buf, 0, $need)
      if ($n -le 0) { break }
      $mem.Write($buf, 0, $n)
    }
  } catch {
    return $null
  }

  $finalBytes = $mem.ToArray()
  $bodyText = ''
  if ($contentLength -gt 0 -and ($finalBytes.Length -ge ($headerEnd + $contentLength))) {
    $bodyText = $Utf8NoBom.GetString($finalBytes, $headerEnd, $contentLength)
  }

  $qIdx = $rawTarget.IndexOf('?')
  $pathname = if ($qIdx -ge 0) { $rawTarget.Substring(0, $qIdx) } else { $rawTarget }
  $queryStr = if ($qIdx -ge 0) { $rawTarget.Substring($qIdx + 1) } else { '' }

  return @{
    Method   = $method
    Path     = $pathname
    Query    = Parse-QueryString $queryStr
    BodyText = $bodyText
  }
}

function Get-PatchValue($patch, [string]$key) {
  if ($null -eq $patch) { return $null }
  if ($patch -is [System.Collections.IDictionary]) {
    if ($patch.Contains($key)) { return $patch[$key] }
    return $null
  }
  if ($patch.PSObject.Properties[$key]) { return $patch.$key }
  return $null
}

function Apply-SettingsPatch($patch) {
  if ($null -eq $patch) { return $false }
  $changed = $false

  $v = Get-PatchValue $patch 'noRepeats'
  if ($null -ne $v) {
    $b = [bool]$v
    if ($script:NoRepeats -ne $b) { $script:NoRepeats = $b; $changed = $true }
  }
  $v = Get-PatchValue $patch 'spinDuration'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $d = Parse-DurationMs $v $script:SpinDuration
    if ($script:SpinDuration -ne $d) { $script:SpinDuration = $d; $changed = $true }
  }
  $v = Get-PatchValue $patch 'spriteGen'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $g = Normalise-SpriteGen $v $script:SpriteGen
    if ($script:SpriteGen -ne $g) { $script:SpriteGen = $g; $changed = $true }
  }
  $v = Get-PatchValue $patch 'enabledGens'
  if ($null -ne $v) {
    $ng = Normalise-EnabledGens $v $script:EnabledGens
    if (($script:EnabledGens -join ',') -ne ($ng -join ',')) { $script:EnabledGens = $ng; $changed = $true }
  }
  $v = Get-PatchValue $patch 'excludeLegendaries'
  if ($null -ne $v) {
    $exl = [bool]$v
    if ($script:ExcludeLegendaries -ne $exl) { $script:ExcludeLegendaries = $exl; $changed = $true }
  }
  $v = Get-PatchValue $patch 'excludeMythicals'
  if ($null -ne $v) {
    $exm = [bool]$v
    if ($script:ExcludeMythicals -ne $exm) { $script:ExcludeMythicals = $exm; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsBg'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $bg = Normalise-ObsBg $v $script:ObsBg
    if ($script:ObsBg -ne $bg) { $script:ObsBg = $bg; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsScale'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $sc = Normalise-ObsScale $v $script:ObsScale
    if ($script:ObsScale -ne $sc) { $script:ObsScale = $sc; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsWidth'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $w = Normalise-ObsWidth $v $script:ObsWidth
    if ($script:ObsWidth -ne $w) { $script:ObsWidth = $w; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsItemScale'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $is = Normalise-ObsItemScale $v $script:ObsItemScale
    if ($script:ObsItemScale -ne $is) { $script:ObsItemScale = $is; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsRevealScale'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $rs = Normalise-ObsRevealScale $v $script:ObsRevealScale
    if ($script:ObsRevealScale -ne $rs) { $script:ObsRevealScale = $rs; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsTransparentCards'
  if ($null -ne $v) {
    $tc = [bool]$v
    if ($script:ObsTransparentCards -ne $tc) { $script:ObsTransparentCards = $tc; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsBorderlessCards'
  if ($null -ne $v) {
    $bc = [bool]$v
    if ($script:ObsBorderlessCards -ne $bc) { $script:ObsBorderlessCards = $bc; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsHideDex'
  if ($null -ne $v) {
    $hdex = [bool]$v
    if ($script:ObsHideDex -ne $hdex) { $script:ObsHideDex = $hdex; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsHideName'
  if ($null -ne $v) {
    $hname = [bool]$v
    if ($script:ObsHideName -ne $hname) { $script:ObsHideName = $hname; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsShowCounter'
  if ($null -ne $v) {
    $scnt = [bool]$v
    if ($script:ObsShowCounter -ne $scnt) { $script:ObsShowCounter = $scnt; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsHidePointer'
  if ($null -ne $v) {
    $hptr = [bool]$v
    if ($script:ObsHidePointer -ne $hptr) { $script:ObsHidePointer = $hptr; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsAlign'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $al = Normalise-ObsAlign $v $script:ObsAlign
    if ($script:ObsAlign -ne $al) { $script:ObsAlign = $al; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsBannerText'
  if ($null -ne $v) {
    $bt = Normalise-ObsBannerText $v $script:ObsBannerText
    if ($script:ObsBannerText -ne $bt) { $script:ObsBannerText = $bt; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsTextColour'
  if ($null -ne $v) {
    $tcVal = Normalise-ObsTextColour $v $script:ObsTextColour
    if ($script:ObsTextColour -ne $tcVal) { $script:ObsTextColour = $tcVal; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsAutoHideSec'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $ah = Normalise-ObsAutoHideSec $v $script:ObsAutoHideSec
    if ($script:ObsAutoHideSec -ne $ah) { $script:ObsAutoHideSec = $ah; $changed = $true }
  }
  $v = Get-PatchValue $patch 'obsHidden'
  if ($null -ne $v) {
    $hd = [bool]$v
    if ($script:ObsHidden -ne $hd) { $script:ObsHidden = $hd; $changed = $true }
  }
  $v = Get-PatchValue $patch 'shinyMode'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $sm = Normalise-ShinyMode $v $script:ShinyMode
    if ($script:ShinyMode -ne $sm) { $script:ShinyMode = $sm; $changed = $true }
  }
  $v = Get-PatchValue $patch 'shinyOdds'
  if ($null -ne $v -and ([string]$v) -ne '') {
    $so = Normalise-ShinyOdds $v $script:ShinyOdds
    if ($script:ShinyOdds -ne $so) { $script:ShinyOdds = $so; $changed = $true }
  }
  return $changed
}

Load-PoolState
if ($null -ne $script:LastResult) {
  Write-LastPickFile $script:LastResult
}

$listenerV4 = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try {
  $listenerV4.Start()
} catch {
  $url = "http://localhost:$Port"
  Write-Host "Pokedex Randomiser is already running at $url - opening browser..."
  if (-not $NoOpen -and $env:NO_OPEN -ne '1') { Start-Process $url }
  exit 0
}

$listenerV6 = $null
try {
  $listenerV6 = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::IPv6Loopback, $Port)
  $listenerV6.Start()
} catch {
  $listenerV6 = $null
}

Write-PidFile
$baseUrl = "http://localhost:$Port"
Write-Host "============================================="
Write-Host "  POKEDEX RANDOMISER"
Write-Host "============================================="
Write-Host "  Main Page:    $baseUrl"
Write-Host "  OBS Overlay:  $baseUrl/?obs=1"
Write-Host "  OBS Dock:     $baseUrl/?dock=1"
Write-Host "  Reset Pool:   $baseUrl/api/reset-pool"
Write-Host "  Last Pick:    data/last-pick.txt"
if ($script:RemovedList.Count -gt 0) {
  $left = [Math]::Max(0, $script:CatalogueTotal - $script:RemovedList.Count)
  Write-Host "  Restored:     $($script:RemovedList.Count) rolled ($left / $($script:CatalogueTotal) left)"
}
Write-Host ""
Write-Host '  Keep this window open while using OBS.'
Write-Host '  Run "Stop Randomiser.bat" or close this window to stop.'
Write-Host "============================================="

if (-not $NoOpen -and $env:NO_OPEN -ne '1') {
  Start-Process $baseUrl
}

$script:KeepRunning = $true
$lastPing = [DateTime]::UtcNow

try {
  while ($script:KeepRunning) {
    $client = $null
    if ($listenerV4.Pending()) {
      $client = $listenerV4.AcceptTcpClient()
    } elseif ($null -ne $listenerV6 -and $listenerV6.Pending()) {
      $client = $listenerV6.AcceptTcpClient()
    } else {
      if (([DateTime]::UtcNow - $lastPing).TotalSeconds -ge 4) {
        Ping-SseClients
        $lastPing = [DateTime]::UtcNow
      }
      Start-Sleep -Milliseconds 15
      continue
    }

    $stream = $client.GetStream()

    try {
      $req = Read-HttpRequest $stream
      if ($null -eq $req) {
        try { $client.Close() } catch {}
        continue
      }

      $pathname = $req.Path
      $query = $req.Query

      if ($pathname -eq '/api/events') {
        $role = if ($query.ContainsKey('role') -and $query['role']) { $query['role'] } else { 'overlay' }
        $sseHeaders = "HTTP/1.1 200 OK`r`n" +
          "Content-Type: text/event-stream; charset=utf-8`r`n" +
          "Cache-Control: no-cache`r`n" +
          "Connection: keep-alive`r`n" +
          "X-Content-Type-Options: nosniff`r`n`r`n"
        $hb = [System.Text.Encoding]::ASCII.GetBytes($sseHeaders)
        $stream.Write($hb, 0, $hb.Length)
        $stream.Flush()
        $script:SseClients.Add(@{ Client = $client; Stream = $stream; Role = $role })
        Broadcast-Status
        continue
      }

      if ($pathname -eq '/api/state' -and $req.Method -eq 'GET') {
        $st = Get-StateObject
        $metrics = Get-ActivePoolMetrics
        $st['total'] = $script:CatalogueTotal
        $st['activeTotal'] = $metrics.total
        Send-JsonResponse $client $stream 200 $st
        continue
      }

      if ($pathname -eq '/api/shutdown' -and $req.Method -eq 'POST') {
        Send-JsonResponse $client $stream 200 @{ ok = $true; stopping = $true }
        $script:KeepRunning = $false
        break
      }

      if ($pathname -eq '/api/settings' -and $req.Method -eq 'POST') {
        $body = $null
        if ($req.BodyText) { try { $body = $req.BodyText | ConvertFrom-Json } catch {} }
        if ($null -ne $body -and (Apply-SettingsPatch $body)) {
          Save-PoolState
          Broadcast-Status
        }
        Send-JsonResponse $client $stream 200 (Add-SettingsFields ([ordered]@{ ok = $true }))
        continue
      }

      if ($pathname -eq '/api/spin') {
        $mode = if ($query.ContainsKey('mode')) { $query['mode'] } else { $null }
        $count = if ($query.ContainsKey('count')) { Normalise-RollCount $query['count'] 1 } else { 1 }
        $nrParam = if ($query.ContainsKey('norepeats')) { $query['norepeats'] } else { $null }
        $spinPatch = @{
          noRepeats    = if ($nrParam -eq '0') { $false } elseif ($nrParam -eq '1') { $true } else { $null }
          spinDuration = if ($query.ContainsKey('duration')) { $query['duration'] } else { $null }
          spriteGen    = if ($query.ContainsKey('gen')) { $query['gen'] } else { $null }
          shinyMode    = if ($query.ContainsKey('shiny')) { $query['shiny'] } else { $null }
          shinyOdds    = if ($query.ContainsKey('shinyodds')) { $query['shinyodds'] } else { $null }
          obsHidden    = $false
        }
        if (Apply-SettingsPatch $spinPatch) {
          Save-PoolState
          Broadcast-Status
        }
        $spinPayload = [ordered]@{
          mode         = $mode
          count        = $count
          noRepeats    = $script:NoRepeats
          spinDuration = $script:SpinDuration
          spriteGen    = $script:SpriteGen
          shinyMode    = $script:ShinyMode
          shinyOdds    = $script:ShinyOdds
          ts           = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        }
        Send-SseToClients 'spin' $spinPayload 'overlay'
        Send-JsonResponse $client $stream 200 ([ordered]@{
          ok           = $true
          overlays     = Get-OverlayCount
          count        = $count
          noRepeats    = $script:NoRepeats
          spinDuration = $script:SpinDuration
          spriteGen    = $script:SpriteGen
          shinyMode    = $script:ShinyMode
          shinyOdds    = $script:ShinyOdds
        })
        continue
      }

      if ($pathname -eq '/api/clear-history' -and $req.Method -eq 'POST') {
        $script:RecentHistory.Clear()
        Save-PoolState
        Send-SseToClients 'history-cleared' @{ ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
        Send-JsonResponse $client $stream 200 @{ ok = $true }
        continue
      }

      if ($pathname -eq '/api/reset-pool') {
        $script:RemovedList.Clear()
        $script:RollOrder.Clear()
        $script:RecentHistory.Clear()
        $script:LastResult = $null
        Save-PoolState
        Write-LastPickFile $null
        Send-SseToClients 'reset-pool' @{ ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
        Broadcast-Status
        Send-JsonResponse $client $stream 200 ([ordered]@{
          ok       = $true
          overlays = Get-OverlayCount
          removed  = @()
        })
        continue
      }

      if ($pathname -eq '/api/undo-last' -and $req.Method -eq 'POST') {
        $undoneId = $null
        while ($script:RollOrder.Count -gt 0 -and (-not $undoneId)) {
          $lastIdx = $script:RollOrder.Count - 1
          $cand = $script:RollOrder[$lastIdx]
          $script:RollOrder.RemoveAt($lastIdx)
          if ($script:RemovedList.Contains($cand)) {
            [void]$script:RemovedList.Remove($cand)
            $undoneId = $cand
          }
        }
        if (-not $undoneId -and $script:RemovedList.Count -gt 0) {
          $lastIdx = $script:RemovedList.Count - 1
          $undoneId = $script:RemovedList[$lastIdx]
          $script:RemovedList.RemoveAt($lastIdx)
        }
        if ($undoneId) {
          if ($script:RecentHistory.Count -gt 0 -and $null -ne $script:RecentHistory[0].id) {
            if (([int]$script:RecentHistory[0].id).ToString('D3') -eq $undoneId) {
              $script:RecentHistory.RemoveAt(0)
            }
          }
          if ($null -ne $script:LastResult -and $null -ne $script:LastResult.id) {
            if (([int]$script:LastResult.id).ToString('D3') -eq $undoneId) {
              if ($script:RecentHistory.Count -gt 0) {
                $prev = $script:RecentHistory[0]
                $script:LastResult = [ordered]@{
                  id       = $prev.id
                  name     = [string]$prev.name
                  filename = ''
                  shiny    = [bool]$prev.shiny
                  team     = $null
                  pickedAt = if ($prev.pickedAt) { $prev.pickedAt } else { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
                }
              } else {
                $script:LastResult = $null
              }
              Write-LastPickFile $script:LastResult
            }
          }
          Save-PoolState
          Send-SseToClients 'pool-update' @{
            removed   = @($script:RemovedList.ToArray())
            rollOrder = @($script:RollOrder.ToArray())
            undoneId  = $undoneId
          }
          Broadcast-Status
        }
        Send-JsonResponse $client $stream 200 ([ordered]@{
          ok        = $true
          undoneId  = $undoneId
          removed   = @($script:RemovedList.ToArray())
          rollOrder = @($script:RollOrder.ToArray())
        })
        continue
      }

      if ($pathname -eq '/api/reshow-last' -and $req.Method -eq 'POST') {
        if ($null -ne $script:LastResult -and ($script:LastResult.name -or $script:LastResult.team)) {
          if ($script:ObsHidden) {
            $script:ObsHidden = $false
            Save-PoolState
          }
          Broadcast-Status
          Send-SseToClients 'reshow' ([ordered]@{
            id    = $script:LastResult.id
            name  = [string]$script:LastResult.name
            shiny = [bool]$script:LastResult.shiny
            team  = $script:LastResult.team
            ts    = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
          }) 'overlay'
          Send-JsonResponse $client $stream 200 ([ordered]@{
            ok         = $true
            shown      = $true
            overlays   = Get-OverlayCount
            lastResult = $script:LastResult
          })
          continue
        }
        Send-JsonResponse $client $stream 200 ([ordered]@{
          ok       = $true
          shown    = $false
          overlays = Get-OverlayCount
        })
        continue
      }

      if ($pathname -eq '/api/pool' -and $req.Method -eq 'POST') {
        $body = $null
        if ($req.BodyText) { try { $body = $req.BodyText | ConvertFrom-Json } catch {} }
        if ($null -ne $body -and $body.PSObject.Properties['removed']) {
          $prevSet = @{}
          foreach ($s in $script:RemovedList) { $prevSet[$s] = $true }
          $nextSeen = @{}
          $nextList = New-Object 'System.Collections.Generic.List[string]'
          foreach ($item in @($body.removed)) {
            $s = [string]$item
            if ($s -and (-not $nextSeen.ContainsKey($s))) {
              $nextSeen[$s] = $true
              $nextList.Add($s)
            }
          }
          $sorted = $nextList | Sort-Object {
            $n = 0
            if ([int]::TryParse($_, [ref]$n)) { $n } else { [int]::MaxValue }
          }, { $_ }
          $script:RemovedList.Clear()
          foreach ($s in $sorted) { $script:RemovedList.Add([string]$s) }

          $newOrder = New-Object 'System.Collections.Generic.List[string]'
          if ($body.PSObject.Properties['rollOrder'] -and $null -ne $body.rollOrder) {
            $orderSeen = @{}
            foreach ($item in @($body.rollOrder)) {
              $s = [string]$item
              if ($s -and $nextSeen.ContainsKey($s) -and (-not $orderSeen.ContainsKey($s))) {
                $orderSeen[$s] = $true
                $newOrder.Add($s)
              }
            }
            foreach ($s in $script:RemovedList) {
              if (-not $orderSeen.ContainsKey($s)) { $newOrder.Add($s) }
            }
          } else {
            foreach ($s in $script:RollOrder) {
              if ($nextSeen.ContainsKey($s)) { $newOrder.Add($s) }
            }
            foreach ($s in $script:RemovedList) {
              if (-not $prevSet.ContainsKey($s)) { $newOrder.Add($s) }
            }
          }
          $script:RollOrder = $newOrder
          if ($script:RemovedList.Count -eq 0) {
            $script:LastResult = $null
            Write-LastPickFile $null
          }
          Save-PoolState
          Send-SseToClients 'pool-update' @{
            removed   = @($script:RemovedList.ToArray())
            rollOrder = @($script:RollOrder.ToArray())
          }
          Broadcast-Status
        }
        Send-JsonResponse $client $stream 200 ([ordered]@{
          ok      = $true
          removed = @($script:RemovedList.ToArray())
        })
        continue
      }

      if ($pathname -eq '/api/result' -and $req.Method -eq 'POST') {
        $body = $null
        if ($req.BodyText) { try { $body = $req.BodyText | ConvertFrom-Json } catch {} }
        $entries = @()
        if ($null -ne $body) {
          if ($body.PSObject.Properties['team'] -and $null -ne $body.team -and @($body.team).Count -gt 0) {
            $entries = @($body.team)
          } elseif ($body.PSObject.Properties['name'] -and $body.name) {
            $entries = @($body)
          }
        }
        if ($entries.Count -gt 0) {
          $poolChanged = $false
          $removeFlag = if ($body.PSObject.Properties['removeFromPool']) { [bool]$body.removeFromPool } else { $true }
          $nowMs = if ($body.PSObject.Properties['pickedAt'] -and $null -ne $body.pickedAt) {
            [long]$body.pickedAt
          } else {
            [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
          }
          foreach ($entry in $entries) {
            if ($removeFlag) {
              $persistId = if ($entry.PSObject.Properties['persistId'] -and $null -ne $entry.persistId) {
                ([string]$entry.persistId)
              } elseif ($entry.PSObject.Properties['id'] -and $null -ne $entry.id) {
                ([int]$entry.id).ToString('D3')
              } else {
                $null
              }
              if ($persistId -and (-not $script:RemovedList.Contains($persistId))) {
                $script:RemovedList.Add($persistId)
                [void]$script:RollOrder.Remove($persistId)
                $script:RollOrder.Add($persistId)
                $poolChanged = $true
              }
            }
            $entryShiny = if ($entry.PSObject.Properties['shiny']) { [bool]$entry.shiny } else { $false }
            $script:RecentHistory.Insert(0, [ordered]@{
              id       = $entry.id
              name     = [string]$entry.name
              shiny    = $entryShiny
              pickedAt = $nowMs
            })
          }
          while ($script:RecentHistory.Count -gt 12) {
            $script:RecentHistory.RemoveAt($script:RecentHistory.Count - 1)
          }
          if ($poolChanged) {
            $sorted = $script:RemovedList | Sort-Object {
              $n = 0
              if ([int]::TryParse($_, [ref]$n)) { $n } else { [int]::MaxValue }
            }, { $_ }
            $script:RemovedList.Clear()
            foreach ($s in $sorted) { $script:RemovedList.Add([string]$s) }
          }
          $first = $entries[0]
          $firstShiny = if ($first.PSObject.Properties['shiny']) { [bool]$first.shiny } else { $false }
          $teamPayload = if ($entries.Count -gt 1) {
            @($entries | ForEach-Object {
              [ordered]@{
                id    = $_.id
                name  = [string]$_.name
                shiny = if ($_.PSObject.Properties['shiny']) { [bool]$_.shiny } else { $false }
              }
            })
          } else { $null }
          $displayName = if ($entries.Count -gt 1) {
            (@($entries | ForEach-Object { [string]$_.name }) -join ', ')
          } else { [string]$first.name }
          $script:LastResult = [ordered]@{
            id        = $first.id
            name      = $displayName
            filename  = if ($first.PSObject.Properties['filename'] -and $first.filename) { [string]$first.filename } else { '' }
            shiny     = $firstShiny
            team      = $teamPayload
            pickedAt  = $nowMs
            remaining = $body.remaining
            total     = $body.total
          }
          Save-PoolState
          Write-LastPickFile $script:LastResult
          if ($poolChanged) {
            Send-SseToClients 'pool-update' @{
              removed   = @($script:RemovedList.ToArray())
              rollOrder = @($script:RollOrder.ToArray())
            }
          }
          Broadcast-Status
        }
        Send-JsonResponse $client $stream 200 ([ordered]@{
          ok      = $true
          removed = @($script:RemovedList.ToArray())
        })
        continue
      }

      if ($pathname.StartsWith('/api/')) {
        Send-JsonResponse $client $stream 404 @{ ok = $false; error = 'Not Found' }
        continue
      }

      # Static file serving
      try {
        $relPath = [Uri]::UnescapeDataString($pathname)
      } catch {
        Send-TextResponse $client $stream 400 'Bad Request'
        continue
      }
      if ($relPath -eq '/') { $relPath = '/index.html' }
      $relFs = $relPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $RootDir $relFs))

      if (-not $fullPath.StartsWith($RootDir + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
        Send-TextResponse $client $stream 403 'Forbidden'
        continue
      }

      if (-not (Test-Path $fullPath -PathType Leaf)) {
        Send-TextResponse $client $stream 404 'Not Found'
        continue
      }

      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      $mime = if ($MimeTypes.ContainsKey($ext)) { $MimeTypes[$ext] } else { 'application/octet-stream' }
      $fileBytes = [System.IO.File]::ReadAllBytes($fullPath)
      $cacheHeader = if ($ext -eq '.png' -or $ext -eq '.webp') { 'public, max-age=86400' } else { 'no-store' }
      Send-HttpBytes $client $stream 200 $mime $fileBytes $cacheHeader ($req.Method -eq 'HEAD')
    } catch {
      Send-TextResponse $client $stream 500 'Internal Server Error'
    }
  }
} finally {
  foreach ($cl in $script:SseClients) {
    try { $cl.Client.Close() } catch {}
  }
  $script:SseClients.Clear()
  try { $listenerV4.Stop() } catch {}
  if ($null -ne $listenerV6) { try { $listenerV6.Stop() } catch {} }
  Remove-PidFile
  Write-Host 'Pokedex Randomiser server stopped.'
}
