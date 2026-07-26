param(
  [string]$PortableZip = (Join-Path $PSScriptRoot "SharedBrainDesktop-Portable.zip"),
  [string]$Manifest = (Join-Path $PSScriptRoot "release-manifest.json"),
  [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"
$programsRoot = [IO.Path]::GetFullPath(
  (Join-Path $env:LOCALAPPDATA "Programs")
)
$target = [IO.Path]::GetFullPath(
  (Join-Path $programsRoot "SharedBrain")
)
if (-not $target.StartsWith(
  $programsRoot + [IO.Path]::DirectorySeparatorChar,
  [StringComparison]::OrdinalIgnoreCase
)) {
  throw "Destino de instalacao invalido."
}
if (-not (Test-Path -LiteralPath $PortableZip)) {
  throw "Pacote portatil nao encontrado."
}
if (-not (Test-Path -LiteralPath $Manifest)) {
  throw "Manifesto de release nao encontrado."
}
$release = Get-Content -LiteralPath $Manifest -Raw | ConvertFrom-Json
$artifact = $release.artifacts |
  Where-Object { $_.name -eq "SharedBrainDesktop-Portable.zip" } |
  Select-Object -First 1
if (-not $artifact) {
  throw "Manifesto nao contem o pacote portatil."
}
$actualHash = (Get-FileHash -LiteralPath $PortableZip -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualHash -ne [string]$artifact.sha256) {
  throw "O hash do pacote nao corresponde ao manifesto."
}

$stage = Join-Path $env:TEMP "sharedbrain-install-$PID"
if (Test-Path -LiteralPath $stage) {
  Remove-Item -LiteralPath $stage -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $stage | Out-Null
Expand-Archive -LiteralPath $PortableZip -DestinationPath $stage -Force
if (-not (Test-Path -LiteralPath (Join-Path $stage "SharedBrainDesktop.exe"))) {
  throw "Pacote invalido: executavel principal ausente."
}

$stateBackup = Join-Path $env:TEMP "sharedbrain-installed-state-$PID"
if (Test-Path -LiteralPath $stateBackup) {
  Remove-Item -LiteralPath $stateBackup -Recurse -Force
}
$installedState = Join-Path $target ".sharedbrain-live"
if (Test-Path -LiteralPath $installedState) {
  Copy-Item -LiteralPath $installedState -Destination $stateBackup -Recurse -Force
}
if (Test-Path -LiteralPath $target) {
  Remove-Item -LiteralPath $target -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item -Path (Join-Path $stage "*") -Destination $target -Recurse -Force
if (Test-Path -LiteralPath $stateBackup) {
  Copy-Item -LiteralPath $stateBackup -Destination $installedState -Recurse -Force
  Remove-Item -LiteralPath $stateBackup -Recurse -Force
}
Remove-Item -LiteralPath $stage -Recurse -Force

$shell = New-Object -ComObject WScript.Shell
$shortcutPath = Join-Path ([Environment]::GetFolderPath("Desktop")) "SharedBrain.lnk"
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $target "SharedBrainDesktop.exe"
$shortcut.WorkingDirectory = $target
$shortcut.IconLocation = "$(Join-Path $target 'SharedBrainDesktop.exe'),0"
$shortcut.Description = "SharedBrain - memoria e inteligencia distribuida"
$shortcut.Save()

if (-not $NoLaunch) {
  Start-Process -FilePath (Join-Path $target "SharedBrainDesktop.exe")
}
