# Start SnowLuma + bot in the background, no console blocking. ASCII only.
$root    = $PSScriptRoot
$botDir  = Join-Path $root "qq-group-bot"
$snowDir = Join-Path $root "SnowLuma"
# Prefer the workspace-local bun copy (tools\bun.exe) so the stack keeps
# working even if the PATH bun (bundled with Cherry Studio) disappears.
$bun     = Join-Path $root "tools\bun.exe"
if (-not (Test-Path $bun)) { $bun = (Get-Command bun -ErrorAction SilentlyContinue).Source }
$snowNode = Join-Path $snowDir "node.exe"
if (-not $bun -or -not (Test-Path $snowNode)) {
    Write-Output "ERROR: missing bun or SnowLuma\node.exe"
    exit 1
}

# Stop existing instances before starting to prevent duplicate bots / port conflicts
Get-CimInstance Win32_Process |
    Where-Object {
        ($_.Name -eq "bun.exe" -and $_.CommandLine -like "*bot.mjs*") -or
        ($_.Name -eq "node.exe" -and $_.ExecutablePath -like "*SnowLuma*" -and $_.CommandLine -like "*index.mjs*" -and $_.CommandLine -notlike "*mcp*")
    } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1

Start-Process -FilePath $snowNode -ArgumentList "index.mjs" `
    -WorkingDirectory $snowDir -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $snowDir "snowluma.log") `
    -RedirectStandardError (Join-Path $snowDir "snowluma.err")
Start-Sleep -Seconds 4

Start-Process -FilePath $bun -ArgumentList "run", "bot.mjs" `
    -WorkingDirectory $botDir -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $botDir "bot.log") `
    -RedirectStandardError (Join-Path $botDir "bot.err")
Start-Sleep -Seconds 5

Write-Output "started"
