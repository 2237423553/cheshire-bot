@echo off
rem Cheshire Bot - re-run the self check (after clicking "inject")
chcp 65001 >nul
set "BUN=%~dp0tools\bun.exe"
if not exist "%BUN%" set "BUN=bun"
pushd "%~dp0qq-group-bot"
"%BUN%" run selfcheck.mjs --launch
popd
pause >nul
