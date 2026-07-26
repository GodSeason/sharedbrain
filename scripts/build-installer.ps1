param(
  [Parameter(Mandatory = $true)]
  [string]$PortableZip,
  [Parameter(Mandatory = $true)]
  [string]$Manifest,
  [string]$SigningCertificateThumbprint = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$dist = [IO.Path]::GetFullPath((Join-Path $root "dist"))
$target = [IO.Path]::GetFullPath((Join-Path $dist "SharedBrainSetup.exe"))
foreach ($inputPath in @($PortableZip, $Manifest)) {
  $resolved = [IO.Path]::GetFullPath($inputPath)
  if (-not $resolved.StartsWith(
    $dist + [IO.Path]::DirectorySeparatorChar,
    [StringComparison]::OrdinalIgnoreCase
  )) {
    throw "Artefatos do instalador precisam permanecer dentro de dist."
  }
}
if (Test-Path -LiteralPath $target) {
  Remove-Item -LiteralPath $target -Force
}

$payload = Join-Path $env:TEMP "sharedbrain-installer-payload-$PID"
if (Test-Path -LiteralPath $payload) {
  Remove-Item -LiteralPath $payload -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $payload | Out-Null
Copy-Item -LiteralPath $PortableZip `
  -Destination (Join-Path $payload "SharedBrainDesktop-Portable.zip")
Copy-Item -LiteralPath $Manifest `
  -Destination (Join-Path $payload "release-manifest.json")
Copy-Item -LiteralPath (Join-Path $root "scripts\install-desktop.ps1") `
  -Destination (Join-Path $payload "install-desktop.ps1")

$sed = Join-Path $payload "sharedbrain-installer.sed"
$escapedTarget = $target
$escapedPayload = $payload
@"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=1
HideExtractAnimation=1
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=
DisplayLicense=
FinishMessage=
TargetName=$escapedTarget
FriendlyName=SharedBrain Setup
AppLaunched=powershell.exe -NoProfile -ExecutionPolicy Bypass -File install-desktop.ps1
PostInstallCmd=<None>
AdminQuietInstCmd=
UserQuietInstCmd=
SourceFiles=SourceFiles
[SourceFiles]
SourceFiles0=$escapedPayload
[SourceFiles0]
%FILE0%=
%FILE1%=
%FILE2%=
[Strings]
FILE0="SharedBrainDesktop-Portable.zip"
FILE1="release-manifest.json"
FILE2="install-desktop.ps1"
"@ | Set-Content -LiteralPath $sed -Encoding ascii

$iexpress = Start-Process `
  -FilePath "$env:WINDIR\System32\iexpress.exe" `
  -ArgumentList @("/N", "/Q", $sed) `
  -WindowStyle Hidden `
  -Wait `
  -PassThru
if ($iexpress.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $target)) {
  throw "IExpress nao produziu o instalador esperado."
}

if ($SigningCertificateThumbprint) {
  $signtool = Get-Command signtool.exe -ErrorAction SilentlyContinue
  if (-not $signtool) {
    throw "Certificado informado, mas signtool.exe nao foi encontrado."
  }
  & $signtool.Source sign `
    /sha1 $SigningCertificateThumbprint `
    /fd SHA256 `
    /tr "http://timestamp.digicert.com" `
    /td SHA256 `
    $target
  if ($LASTEXITCODE -ne 0) {
    throw "A assinatura do instalador falhou."
  }
}

Remove-Item -LiteralPath $payload -Recurse -Force
Get-ChildItem -LiteralPath $dist -Filter "~SharedBrainSetup*" |
  Remove-Item -Force -ErrorAction SilentlyContinue
