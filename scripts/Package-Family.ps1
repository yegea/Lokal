param([switch]$InitializePublisher, [string]$SyncFolder)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$runtime = Join-Path $root '.local\runtime\node.exe'
$node = & $runtime -p 'process.platform + process.arch + process.version'
if ($LASTEXITCODE -ne 0 -or $node -notmatch '^win32x64(v[\d.]+)$') { throw 'A 64-bit Windows runtime is required.' }
$license = 'docs\licenses\Node-' + $Matches[1] + '-LICENSE.txt'
$publishArgs = @()
if ($InitializePublisher) { $publishArgs += '--init' }
if ($SyncFolder) { $publishArgs += '--sync-folder',$SyncFolder }
& $runtime (Join-Path $PSScriptRoot 'publish-windows.mjs') @publishArgs
if ($LASTEXITCODE -ne 0) { throw 'Could not verify the release.' }
$outputFile = Join-Path $root ('outputs\Lokal-Family-Windows-' + $version + '.zip')
if (Test-Path -LiteralPath $outputFile) { throw 'This installer package already exists. The original is unchanged.' }
$stage = Join-Path $root ('.local\family-release-' + [Guid]::NewGuid().ToString('N'))
$app = Join-Path $stage 'Lokal'
foreach ($folder in @('assets','scripts','.local\runtime','LICENSES')) { [IO.Directory]::CreateDirectory((Join-Path $app $folder)) | Out-Null }
foreach ($name in @('Start-Lokal.ps1','Add-DesktopShortcut.ps1','START.cmd','assets\lokal.ico','scripts\windows-updates.mjs','scripts\windows-host.mjs','.local\runtime\node.exe')) {
    Copy-Item -LiteralPath (Join-Path $root $name) -Destination (Join-Path $app $name)
}
Copy-Item -LiteralPath (Join-Path $root '.local\windows-publisher\lokal-release.pub') -Destination $app
Copy-Item -LiteralPath (Join-Path $root ('outputs\windows\' + $version + '\Lokal-Windows.update')) -Destination (Join-Path $app 'Lokal-Windows.base')
Copy-Item -LiteralPath (Join-Path $root $license) -Destination (Join-Path $app 'LICENSES\Node-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $root 'docs\windows.md') -Destination (Join-Path $app 'SETUP.md')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Install-Family.ps1') -Destination $app
foreach ($command in @('radar','fire-bridge')) {
    $stub = "import {desktopCommand} from './windows-host.mjs'; await desktopCommand('$command');"
    Set-Content -LiteralPath (Join-Path $app ('scripts\' + $command + '.mjs')) -Value $stub -Encoding ASCII
}
foreach ($cmd in @('INSTALL.cmd','UPDATE-SOURCE.cmd')) {
    $arguments = if ($cmd -eq 'INSTALL.cmd') { '' } else { ' -ConnectOnly' }
    $launch = 'powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0Install-Family.ps1"' + $arguments
    Set-Content -LiteralPath (Join-Path $app $cmd) -Value @('@echo off',$launch,'pause') -Encoding ASCII
}
if ((Get-FileHash -LiteralPath $runtime).Hash -ne (Get-FileHash -LiteralPath (Join-Path $app '.local\runtime\node.exe')).Hash) { throw 'Could not verify the runtime.' }
& $runtime (Join-Path $app 'scripts\windows-host.mjs') verify | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not verify the package.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$outputFile,[IO.Compression.CompressionLevel]::Optimal,$false)
Write-Output $outputFile
