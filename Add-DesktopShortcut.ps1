$ErrorActionPreference = 'Stop'
$projectDirectory = $PSScriptRoot
$desktopDirectory = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktopDirectory 'Lokal.lnk'
$shellObject = New-Object -ComObject WScript.Shell
if (Test-Path -LiteralPath $shortcutPath) {
    $existingShortcut = $shellObject.CreateShortcut($shortcutPath)
    if ($existingShortcut.Arguments -notlike ('*' + $projectDirectory + '*')) {
        throw 'Another Lokal shortcut already exists on the desktop. Rename it before creating this one.'
    }
}
$shortcut = $shellObject.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shortcut.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $projectDirectory 'Start-Lokal.ps1') + '" -App'
$shortcut.WorkingDirectory = $projectDirectory
$shortcut.IconLocation = (Join-Path $projectDirectory 'assets\lokal.ico')
$shortcut.Description = 'Open your personal Lokal workspace and start the local service when needed.'
$shortcut.WindowStyle = 7
$shortcut.Save()
Write-Output ('Desktop shortcut created at ' + $shortcutPath)
