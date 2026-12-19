# Run from any directory in PowerShell on Windows x64.
[CmdletBinding()]
param(
  [switch]$Offline,
  [switch]$TestBrowser,
  [switch]$CheckOnline
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Invoke-PilotBuildTool {
  param([string]$Program, [string[]]$ToolArguments)
  & $Program @ToolArguments
  if ($LASTEXITCODE -ne 0) {
    throw "$Program returned exit code $LASTEXITCODE"
  }
}
Push-Location -LiteralPath $root
$oldOffline = $env:CARGO_NET_OFFLINE
try {
  if ($Offline) { $env:CARGO_NET_OFFLINE = 'true' }
  Invoke-PilotBuildTool -Program 'node' -ToolArguments @('--test','tests/engine.test.js','tests/forecast.test.js')
  Invoke-PilotBuildTool -Program 'node' -ToolArguments @('tools/backtest.mjs')
  if ($TestBrowser) {
    Invoke-PilotBuildTool -Program 'node' -ToolArguments @('tests/ui.mjs')
  }
  $flags = @('--locked','--release','--manifest-path','desktop/Cargo.toml')
  Invoke-PilotBuildTool -Program 'cargo' -ToolArguments (@('test') + $flags)
  Invoke-PilotBuildTool -Program 'cargo' -ToolArguments (@('build') + $flags)
  $exe = Join-Path $root 'desktop\target\release\currency-pilot.exe'
  $modes = @('--check-ui')
  if ($CheckOnline) { $modes += '--check-online' }
  foreach ($mode in $modes) {
    $process = Start-Process -FilePath $exe -ArgumentList $mode -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "$mode self-test returned $($process.ExitCode)" }
    Write-Output "$mode passed"
  }
  Invoke-PilotBuildTool -Program 'python' -ToolArguments @('-B','tools/package.py')
} finally {
  $env:CARGO_NET_OFFLINE = $oldOffline
  Pop-Location
}
