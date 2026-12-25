# Creates SnokCode AI shortcuts on the Windows Desktop and Start Menu.
$ErrorActionPreference = 'Stop'
$snokDir = Split-Path -Parent $PSScriptRoot
$appRoot = Split-Path -Parent $snokDir
$startBat = Join-Path $appRoot 'START.bat'
$assets = Join-Path $snokDir 'dashboard\assets'
$icon = Join-Path $assets 'SnokOS.ico'
if (-not (Test-Path -LiteralPath $icon)) { $icon = Join-Path $assets 'SnokOS.png' }
if (-not (Test-Path -LiteralPath $startBat)) { throw "START.bat was not found at $startBat" }
$shell = New-Object -ComObject WScript.Shell
function New-SnokShortcut([string]$path, [string]$description, [string]$arguments) {
  $shortcut = $shell.CreateShortcut($path)
  $shortcut.TargetPath = $startBat
  $shortcut.Arguments = $arguments
  $shortcut.WorkingDirectory = $appRoot
  $shortcut.Description = $description
  $shortcut.IconLocation = "$icon,0"
  $shortcut.WindowStyle = 1
  $shortcut.Save()
  Write-Host "Created $path"
}
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
if ($desktop) {
  New-SnokShortcut (Join-Path $desktop 'SnokCode AI.lnk') 'Open SnokCode AI Studio' 'dashboard'
  New-SnokShortcut (Join-Path $desktop 'SnokCode AI Terminal.lnk') 'Launch Snok Code AI terminal' 'cli'
}
if ($programs) {
  New-SnokShortcut (Join-Path $programs 'SnokCode AI.lnk') 'Open SnokCode AI Studio' 'dashboard'
  New-SnokShortcut (Join-Path $programs 'SnokCode AI Terminal.lnk') 'Launch Snok Code AI terminal' 'cli'
}
Write-Host 'SnokCode AI shortcuts installed on the Desktop and Start Menu.'
