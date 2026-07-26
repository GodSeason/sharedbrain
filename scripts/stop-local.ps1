$root = Split-Path -Parent $PSScriptRoot
foreach ($name in @("gateway", "worker", "watcher", "capture", "litellm", "voicetree-serve")) {
  $pidPath = Join-Path $root ".sharedbrain\$name.pid"
  if (Test-Path -LiteralPath $pidPath) {
    $savedPid = Get-Content -LiteralPath $pidPath -ErrorAction SilentlyContinue
    if ($savedPid) {
      Stop-Process -Id $savedPid -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
  }
}
