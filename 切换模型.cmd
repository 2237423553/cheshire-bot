@echo off
rem Cheshire Bot - switch LLM model (local, interactive)
chcp 65001 >nul
set "BUN=%~dp0tools\bun.exe"
if not exist "%BUN%" set "BUN=bun"
cd /d "%~dp0qq-group-bot"
"%BUN%" run switch-model.mjs
echo.
pause >nul
