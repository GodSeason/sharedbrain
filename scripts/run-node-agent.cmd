@echo off
setlocal
chcp 65001 >nul
title SharedBrain - Conectar computador
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0apps\node-agent\agent.mjs" %*
set "exitCode=%errorlevel%"
if not "%exitCode%"=="0" (
  echo.
  echo O SharedBrain não conseguiu conectar este computador.
  echo Revise o endereço, o código e a pasta autorizada e tente novamente.
  pause
)
exit /b %exitCode%
