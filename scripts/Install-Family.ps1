param(
    [switch]$ConnectOnly,
    [switch]$NoShortcut,
    [string]$UpdateFile,
    [string]$Destination = (Join-Path $env:LOCALAPPDATA 'Lokal-Family')
)
$ErrorActionPreference = 'Stop'
$source = [IO.Path]::GetFullPath($PSScriptRoot)
$target = [IO.Path]::GetFullPath($Destination)
$runtime = Join-Path $target '.local\runtime\node.exe'
$hostScript = Join-Path $target 'scripts\windows-host.mjs'
$publisher = Join-Path $target 'lokal-release.pub'
$settings = Join-Path $target '.local\updates\source.txt'

function Test-ExistingShortcut {
    $path = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Lokal.lnk'
    if (Test-Path -LiteralPath $path) {
        $link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
        if ($link.WorkingDirectory -ne $target) {
            throw 'Setup stopped to protect an existing Lokal installation. Each person should install Lokal in their own Windows account.'
        }
    }
}

if (-not $ConnectOnly) {
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'Lokal requires 64-bit Windows.' }
    if (-not $NoShortcut) { Test-ExistingShortcut }
    if (Test-Path -LiteralPath $target) {
        if (-not (Test-Path -LiteralPath $publisher) -or
            (Get-FileHash -LiteralPath $publisher).Hash -ne (Get-FileHash -LiteralPath (Join-Path $source 'lokal-release.pub')).Hash) {
            throw 'The installation folder contains other files. The existing files are unchanged.'
        }
    } else {
        $parent = [IO.Path]::GetDirectoryName($target)
        $staging = Join-Path $parent ('Lokal-Setup-' + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $staging | Out-Null
        $installFiles = @(
            'Lokal-Windows.base','lokal-release.pub','Start-Lokal.ps1','Add-DesktopShortcut.ps1','START.cmd',
            'Install-Family.ps1','UPDATE-SOURCE.cmd','SETUP.md','assets\lokal.ico',
            'scripts\windows-updates.mjs','scripts\windows-host.mjs','scripts\radar.mjs','scripts\fire-bridge.mjs',
            '.local\runtime\node.exe','LICENSES\Node-LICENSE.txt'
        )
        foreach ($name in $installFiles) {
            $to = Join-Path $staging $name
            [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($to)) | Out-Null
            $from = Join-Path $source $name
            Copy-Item -LiteralPath $from -Destination $to
            if ((Get-FileHash -LiteralPath $from).Hash -ne (Get-FileHash -LiteralPath $to).Hash) { throw 'Could not copy an installation file.' }
        }
        & (Join-Path $staging '.local\runtime\node.exe') (Join-Path $staging 'scripts\windows-host.mjs') prepare
        if ($LASTEXITCODE -ne 0) { throw 'Could not verify the initial version. Download the installer archive again and extract all files.' }
        [IO.Directory]::Move($staging,$target)
    }
    if (-not $NoShortcut) { & (Join-Path $target 'Add-DesktopShortcut.ps1') }
}
if (-not (Test-Path -LiteralPath $hostScript -PathType Leaf)) { throw 'Run INSTALL.cmd to finish installation first.' }
if ($UpdateFile -eq '') {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = 'Select Lokal-Windows.update in Google Drive or OneDrive'
    $dialog.Filter = 'Lokal update (Lokal-Windows.update)|Lokal-Windows.update'
    $dialog.CheckFileExists = $true
    $dialog.RestoreDirectory = $true
    if ($dialog.ShowDialog() -ne 'OK') {
        Write-Output 'Update settings are unchanged. Run UPDATE-SOURCE.cmd to connect later.'
        return
    }
    $UpdateFile = $dialog.FileName
    $dialog.Dispose()
}
$UpdateFile = (Resolve-Path -LiteralPath $UpdateFile).Path
& $runtime $hostScript verify $UpdateFile | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Could not verify the file. Check Drive sync and try UPDATE-SOURCE.cmd again. Your previous settings are intact.'
}
[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($settings)) | Out-Null
$tempFile = $settings + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
[IO.File]::WriteAllText($tempFile,$UpdateFile)
if (Test-Path -LiteralPath $settings) { [IO.File]::Replace($tempFile,$settings,($tempFile + '.bak')) }
else { [IO.File]::Move($tempFile,$settings) }
Write-Output 'Update folder connected. Close all Lokal windows, then reopen Lokal from the desktop.'
