param(
  [switch]$InstallShortcut,
  [switch]$UseWorkspaceState,
  [switch]$SkipInstaller,
  [string]$SigningCertificateThumbprint = $env:SHAREDBRAIN_SIGNING_CERT_THUMBPRINT
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root "apps\desktop\SharedBrainDesktop\SharedBrainDesktop.csproj"
$output = Join-Path $root "dist\SharedBrainDesktop"

$portableDotnet = Join-Path $env:USERPROFILE ".dotnet\dotnet.exe"
$dotnetCommand = Get-Command dotnet -ErrorAction SilentlyContinue
$dotnet = if (Test-Path -LiteralPath $portableDotnet) {
  $portableDotnet
} elseif ($dotnetCommand) {
  $dotnetCommand.Source
} else {
  $portableDotnet
}
if (-not (Test-Path -LiteralPath $dotnet)) {
  throw "O .NET SDK nao foi encontrado."
}

& $dotnet build $project `
  -c Release `
  -p:Platform=x64
if ($LASTEXITCODE -ne 0) {
  throw "A compilacao do SharedBrain Desktop falhou."
}

$buildOutput = Join-Path $root "apps\desktop\SharedBrainDesktop\bin\x64\Release\net8.0-windows10.0.26100.0\win-x64"
if (-not (Test-Path -LiteralPath (Join-Path $buildOutput "SharedBrainDesktop.exe"))) {
  throw "O diretorio de build do SharedBrain Desktop nao foi encontrado."
}

$outputFull = [IO.Path]::GetFullPath($output)
$distFull = [IO.Path]::GetFullPath((Join-Path $root "dist"))
if (-not $outputFull.StartsWith($distFull + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw "O destino da distribuicao precisa permanecer dentro de dist."
}
$stateSource = Join-Path $outputFull ".sharedbrain-live"
$stateBackup = Join-Path $env:TEMP "sharedbrain-live-state-$PID"
if (Test-Path -LiteralPath $stateBackup) {
  Remove-Item -LiteralPath $stateBackup -Recurse -Force
}
if ($UseWorkspaceState) {
  if (Test-Path -LiteralPath (Join-Path $root ".sharedbrain-live")) {
    Copy-Item -LiteralPath (Join-Path $root ".sharedbrain-live") `
      -Destination $stateBackup `
      -Recurse `
      -Force
  } elseif (Test-Path -LiteralPath $stateSource) {
    Copy-Item -LiteralPath $stateSource -Destination $stateBackup -Recurse -Force
  }
}
if (Test-Path -LiteralPath $outputFull) {
  Remove-Item -LiteralPath $outputFull -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $outputFull | Out-Null
Copy-Item -Path (Join-Path $buildOutput "*") `
  -Destination $outputFull `
  -Recurse `
  -Force

Copy-Item -LiteralPath (Join-Path $root "package.json") `
  -Destination (Join-Path $output "package.json") `
  -Force
New-Item -ItemType Directory -Force -Path (Join-Path $output "apps") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $output "packages") | Out-Null
Copy-Item -LiteralPath (Join-Path $root "apps\live") `
  -Destination (Join-Path $output "apps") `
  -Recurse `
  -Force
Copy-Item -LiteralPath (Join-Path $root "apps\node-agent") `
  -Destination (Join-Path $output "apps") `
  -Recurse `
  -Force
Copy-Item -LiteralPath (Join-Path $root "packages\core") `
  -Destination (Join-Path $output "packages") `
  -Recurse `
  -Force

$nodeCandidates = @(
  @(
    $env:SHAREDBRAIN_NODE_PATH,
    (Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe")
  ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
)
if ($nodeCandidates.Count -eq 0) {
  throw "O runtime Node.js nao foi encontrado para empacotamento."
}
$runtimeDirectory = Join-Path $output "runtime"
New-Item -ItemType Directory -Force -Path $runtimeDirectory | Out-Null
Copy-Item -LiteralPath $nodeCandidates[0] `
  -Destination (Join-Path $runtimeDirectory "sharedbrain-local.exe") `
  -Force
if ($UseWorkspaceState -and (Test-Path -LiteralPath $stateBackup)) {
  Copy-Item -LiteralPath $stateBackup -Destination $stateSource -Recurse -Force
  Remove-Item -LiteralPath $stateBackup -Recurse -Force
}
foreach ($privatePath in @(
  $stateSource,
  (Join-Path $output "SharedBrainDesktop.exe.WebView2")
)) {
  if (Test-Path -LiteralPath $privatePath) {
    Remove-Item -LiteralPath $privatePath -Recurse -Force
  }
}

$executable = Join-Path $output "SharedBrainDesktop.exe"
if (-not (Test-Path -LiteralPath $executable)) {
  throw "O executavel final nao foi encontrado."
}

if ($SigningCertificateThumbprint) {
  $signtool = Get-Command signtool.exe -ErrorAction SilentlyContinue
  if (-not $signtool) {
    throw "SHAREDBRAIN_SIGNING_CERT_THUMBPRINT foi informado, mas signtool.exe nao foi encontrado."
  }
  & $signtool.Source sign `
    /sha1 $SigningCertificateThumbprint `
    /fd SHA256 `
    /tr "http://timestamp.digicert.com" `
    /td SHA256 `
    $executable
  if ($LASTEXITCODE -ne 0) {
    throw "A assinatura do executavel falhou."
  }
}

$portableStage = Join-Path $env:TEMP "sharedbrain-portable-$PID"
$portableZip = Join-Path $root "dist\SharedBrainDesktop-Portable.zip"
if (Test-Path -LiteralPath $portableStage) {
  Remove-Item -LiteralPath $portableStage -Recurse -Force
}
if (Test-Path -LiteralPath $portableZip) {
  Remove-Item -LiteralPath $portableZip -Force
}
New-Item -ItemType Directory -Force -Path $portableStage | Out-Null
Copy-Item -Path (Join-Path $output "*") `
  -Destination $portableStage `
  -Recurse `
  -Force
$portableState = Join-Path $portableStage ".sharedbrain-live"
if (Test-Path -LiteralPath $portableState) {
  Remove-Item -LiteralPath $portableState -Recurse -Force
}
Compress-Archive -Path (Join-Path $portableStage "*") `
  -DestinationPath $portableZip `
  -CompressionLevel Optimal
Remove-Item -LiteralPath $portableStage -Recurse -Force

$signature = Get-AuthenticodeSignature -LiteralPath $executable
$releaseManifest = [ordered]@{
  version = "0.2.2"
  channel = "stable"
  created_at = [DateTimeOffset]::UtcNow.ToString("O")
  signed = $signature.Status -eq "Valid"
  signature_status = $signature.Status.ToString()
  automatic_install_allowed = $signature.Status -eq "Valid"
  artifacts = @(
    [ordered]@{
      name = "SharedBrainDesktop-Portable.zip"
      sha256 = (Get-FileHash -LiteralPath $portableZip -Algorithm SHA256).Hash.ToLowerInvariant()
      size_bytes = (Get-Item -LiteralPath $portableZip).Length
    }
  )
}
$manifestPath = Join-Path $root "dist\release-manifest.json"
$releaseManifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $manifestPath -Encoding utf8

if (-not $SkipInstaller) {
  & (Join-Path $root "scripts\build-installer.ps1") `
    -PortableZip $portableZip `
    -Manifest $manifestPath `
    -SigningCertificateThumbprint $SigningCertificateThumbprint
  if ($LASTEXITCODE -ne 0) {
    throw "A criacao do instalador EXE falhou."
  }
  $installerPath = Join-Path $root "dist\SharedBrainSetup.exe"
  $manifestData = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  $manifestData.artifacts += [pscustomobject]@{
    name = "SharedBrainSetup.exe"
    sha256 = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
    size_bytes = (Get-Item -LiteralPath $installerPath).Length
  }
  $manifestData | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $manifestPath -Encoding utf8
}

if ($InstallShortcut) {
  $desktop = [Environment]::GetFolderPath("Desktop")
  $shortcutPath = Join-Path $desktop "SharedBrain.lnk"
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = $executable
  $shortcut.WorkingDirectory = $output
  $shortcut.IconLocation = "$executable,0"
  $shortcut.Description = "SharedBrain - Memoria e inteligencia local"
  $shortcut.Save()
  Write-Host "Atalho criado em $shortcutPath"
}

Write-Host "SharedBrain Desktop publicado em $executable"
Write-Host "Versao portatil publicada em $portableZip"
if (-not $SkipInstaller) {
  Write-Host "Instalador publicado em $(Join-Path $root 'dist\SharedBrainSetup.exe')"
}
