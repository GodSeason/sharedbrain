param([switch]$NoUi)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$state = Join-Path $root ".sharedbrain"
$logs = Join-Path $state "logs"
New-Item -ItemType Directory -Force -Path $logs | Out-Null

function Import-LocalEnvironment([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return }
  foreach ($line in Get-Content -LiteralPath $Path) {
    if ($line -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$') { continue }
    $name = $matches[1]
    $value = $matches[2].Trim()
    if (
      ($value.StartsWith('"') -and $value.EndsWith('"')) -or
      ($value.StartsWith("'") -and $value.EndsWith("'"))
    ) {
      $value = $value.Substring(1, $value.Length - 2)
    }
    [Environment]::SetEnvironmentVariable($name, $value, "Process")
  }
}

function Test-ProcessFile([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $false }
  $savedPid = Get-Content -LiteralPath $Path -ErrorAction SilentlyContinue
  if (-not $savedPid) { return $false }
  return $null -ne (Get-Process -Id $savedPid -ErrorAction SilentlyContinue)
}

Import-LocalEnvironment (Join-Path $root ".env.local")
$env:PYTHONUTF8 = "1"
$env:PYTHONIOENCODING = "utf-8"

try {
  & node (Join-Path $root "scripts\install-capture-connectors.mjs") |
    Out-Null
} catch {
  Add-Content -LiteralPath (Join-Path $logs "capture-error.log") `
    -Value "Capture connector install failed: $($_.Exception.Message)"
}

$litellmExe = Join-Path $state "bin\litellm.exe"
if (-not (Test-Path -LiteralPath $litellmExe)) {
  try {
    & (Join-Path $root "scripts\install-litellm.ps1")
  } catch {
    Add-Content -LiteralPath (Join-Path $logs "litellm-error.log") `
      -Value "LiteLLM install failed: $($_.Exception.Message)"
  }
}

$litellmPid = Join-Path $state "litellm.pid"
$litellmOnline = $false
if ($env:LITELLM_API_KEY) {
  try {
    Invoke-RestMethod "http://127.0.0.1:4000/health/liveliness" `
      -Headers @{ Authorization = "Bearer $env:LITELLM_API_KEY" } `
      -TimeoutSec 2 | Out-Null
    $litellmOnline = $true
  } catch {}
}
if (
  $env:LITELLM_API_KEY -and
  (Test-Path -LiteralPath $litellmExe) -and
  -not $litellmOnline -and
  -not (Test-ProcessFile $litellmPid)
) {
  $litellm = Start-Process $litellmExe `
    -ArgumentList "--config","infra/litellm/config.yaml","--host","127.0.0.1","--port","4000","--telemetry","False" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logs "litellm.log") `
    -RedirectStandardError (Join-Path $logs "litellm-error.log") `
    -PassThru
  Set-Content -LiteralPath $litellmPid -Value $litellm.Id
}

try {
  Invoke-RestMethod "http://127.0.0.1:8787/health" -TimeoutSec 2 | Out-Null
  $gatewayOnline = $true
} catch {
  $gatewayOnline = $false
}

if (-not $gatewayOnline) {
  $gateway = Start-Process node `
    -ArgumentList "apps/gateway/server.mjs" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logs "gateway.log") `
    -RedirectStandardError (Join-Path $logs "gateway-error.log") `
    -PassThru
  Set-Content -LiteralPath (Join-Path $state "gateway.pid") -Value $gateway.Id
}

$workerPid = Join-Path $state "worker.pid"
if (-not (Test-ProcessFile $workerPid)) {
  $worker = Start-Process node `
    -ArgumentList "apps/worker/worker.mjs" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logs "worker.log") `
    -RedirectStandardError (Join-Path $logs "worker-error.log") `
    -PassThru
  Set-Content -LiteralPath $workerPid -Value $worker.Id
}

$watcherPid = Join-Path $state "watcher.pid"
if (-not (Test-ProcessFile $watcherPid)) {
  $watcher = Start-Process node `
    -ArgumentList "apps/orchestrator/watcher.mjs" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logs "watcher.log") `
    -RedirectStandardError (Join-Path $logs "watcher-error.log") `
    -PassThru
  Set-Content -LiteralPath $watcherPid -Value $watcher.Id
}

$capturePid = Join-Path $state "capture.pid"
if (-not (Test-ProcessFile $capturePid)) {
  $capture = Start-Process node `
    -ArgumentList "apps/capture/bridge.mjs" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logs "capture.log") `
    -RedirectStandardError (Join-Path $logs "capture-error.log") `
    -PassThru
  Set-Content -LiteralPath $capturePid -Value $capture.Id
}

for ($attempt = 0; $attempt -lt 20; $attempt++) {
  try {
    Invoke-RestMethod "http://127.0.0.1:8787/health" -TimeoutSec 2 | Out-Null
    break
  } catch {
    Start-Sleep -Milliseconds 500
  }
}

if ($env:LITELLM_API_KEY) {
  for ($attempt = 0; $attempt -lt 40; $attempt++) {
    try {
      Invoke-RestMethod "http://127.0.0.1:4000/health/liveliness" `
        -Headers @{ Authorization = "Bearer $env:LITELLM_API_KEY" } `
        -TimeoutSec 2 | Out-Null
      break
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }
}

if (-not $NoUi) {
  Start-Process "http://127.0.0.1:8787"
  $obsidianPath = [Uri]::EscapeDataString($root)
  Start-Process "obsidian://open?path=$obsidianPath"
}
