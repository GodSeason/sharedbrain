$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$state = Join-Path $root ".sharedbrain"

$uv = Get-Command uv -ErrorAction SilentlyContinue
if (-not $uv) {
  throw "uv is required to install LiteLLM"
}

$env:UV_TOOL_DIR = Join-Path $state "uv-tools"
$env:UV_TOOL_BIN_DIR = Join-Path $state "bin"
$env:UV_LINK_MODE = "copy"

& $uv.Source tool install --force --python 3.13 "litellm[proxy]==1.88.0"
if ($LASTEXITCODE -ne 0) {
  throw "LiteLLM installation failed with exit code $LASTEXITCODE"
}

& (Join-Path $env:UV_TOOL_BIN_DIR "litellm.exe") --version
