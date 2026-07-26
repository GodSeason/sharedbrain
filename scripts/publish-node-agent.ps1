param()

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$output = Join-Path $root "dist\SharedBrainNode"
$distFull = [IO.Path]::GetFullPath((Join-Path $root "dist"))
$outputFull = [IO.Path]::GetFullPath($output)
if (-not $outputFull.StartsWith($distFull + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw "O destino do agente precisa permanecer dentro de dist."
}
if (Test-Path -LiteralPath $outputFull) {
  Remove-Item -LiteralPath $outputFull -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $outputFull | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $outputFull "apps") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $outputFull "packages") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $outputFull "runtime") | Out-Null

Copy-Item -LiteralPath (Join-Path $root "package.json") `
  -Destination (Join-Path $outputFull "package.json") `
  -Force
Copy-Item -LiteralPath (Join-Path $root "apps\node-agent") `
  -Destination (Join-Path $outputFull "apps") `
  -Recurse `
  -Force
Copy-Item -LiteralPath (Join-Path $root "packages\core") `
  -Destination (Join-Path $outputFull "packages") `
  -Recurse `
  -Force
Copy-Item -LiteralPath (Join-Path $root "scripts\run-node-agent.cmd") `
  -Destination (Join-Path $outputFull "Conectar SharedBrain.cmd") `
  -Force

$node = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if (-not (Test-Path -LiteralPath $node)) {
  throw "O runtime Node.js nao foi encontrado."
}
Copy-Item -LiteralPath $node `
  -Destination (Join-Path $outputFull "runtime\node.exe") `
  -Force

Write-Host "Agente SharedBrain publicado em $outputFull"
